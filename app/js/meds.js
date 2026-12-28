/* =========================================================================
 * 体鉴 Metamarker - 用药提醒（v1.5.0）
 *
 * 药品与服药时间管理：支持每天 / 隔天 / 每 N 天，多个服药时间点。
 * 当日贴片按时刷新状态：待服用 → 到点待服 → 已错过（显示错过时长）→ 已服用。
 * 未确认服药的贴片会持续显示并累计；安卓端由 MedReminder 每 30 分钟
 * 巡检一次并下发系统通知，直到用户确认或当日周期结束。
 *
 * 强约束：本模块仅做时间与记录管理，不提供任何用药方案、剂量或诊疗建议；
 *        药品与剂量以医生处方和药品说明书为准。
 * ========================================================================= */
(function (global) {
  'use strict';
  var S = global.MT.store;

  var DISCLAIMER = '本软件不具备医疗诊断功能，不提供任何诊疗建议，所有内容仅供参考，身体不适请及时就医';

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function toast(m, k) { if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(m, k); }

  var ticker = null;

  /* ---------------- 周期判断 ---------------- */
  function dayIndex(dateStr) {   /* 距 1970-01-01 的天数 */
    var p = String(dateStr).split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return Math.floor(d.getTime() / 86400000);
  }
  /** 该药品在 day 这天是否需要服用 */
  function isDoseDay(med, day) {
    var cycle = Math.max(1, Number(med.cycle) || 1);
    var start = med.startDate || day;
    var diff = dayIndex(day) - dayIndex(start);
    if (diff < 0) return false;          /* 还没到开始日期 */
    return (diff % cycle) === 0;
  }
  function parseHM(t) {
    var p = String(t || '').split(':');
    return { h: Number(p[0]) || 0, m: Number(p[1]) || 0 };
  }
  function minutesOfDay(d) { return d.getHours() * 60 + d.getMinutes(); }

  /* ---------------- 服药时机标签（v1.6.0，仅备注用途） ---------------- */
  var TIMING = {
    '': '未标注',
    before: '餐前', after: '餐后', with: '随餐', empty: '空腹', night: '睡前'
  };
  function timingText(k) { return TIMING[k] || '未标注'; }

  /* ---------------- 库存计算（v1.6.0） ----------------
   * stock: 剩余数量（片/粒/支，用户自填）；perDose: 每次服用数量（数字，可空）
   * 可用天数 = stock ÷ (每日次数 × perDose)，按周期折算 */
  function stockDaysLeft(med) {
    if (!med || med.stock == null || med.stock === '' || Number(med.stock) <= 0) return null;
    var perDose = Number(med.perDose) > 0 ? Number(med.perDose) : 1;
    var times = (med.times || []).length || 1;
    var cycle = Math.max(1, Number(med.cycle) || 1);
    var perDay = (times * perDose) / cycle;
    if (perDay <= 0) return null;
    return Math.floor(Number(med.stock) / perDay);
  }

  /* ---------------- 依从率统计（v1.6.0，纯数据展示） ---------------- */
  function adherence(days) {
    var logs = S.medLogs();
    var total = 0, taken = 0, missed = 0;
    var today = new Date();
    for (var i = 0; i < days; i++) {
      var d = new Date(today.getTime() - i * 86400000);
      var day = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
      var nowMin = (i === 0) ? (d.getHours() * 60 + d.getMinutes()) : (24 * 60);
      S.meds().forEach(function (med) {
        if (med.enabled === false) return;
        if (!isDoseDay(med, day)) return;
        (med.times || []).forEach(function (t) {
          var hm = parseHM(t);
          var at = hm.h * 60 + hm.m;
          /* 只统计已到点的时间点（今天未来的不算） */
          if (day === todayStr() && nowMin < at) return;
          total++;
          if (S.medTaken(day, med.id, t)) taken++;
          else if (nowMin > at + 119) missed++;   /* 超过 2 小时未确认算漏服 */
        });
      });
    }
    return {
      days: days, total: total, taken: taken, missed: missed,
      rate: total ? Math.round(taken / total * 100) : null
    };
  }

  /* ---------------- 贴片状态 ----------------
   * state: taken | missed | due | upcoming
   * ---------------------------------------- */
  function buildPatches(day) {
    var now = new Date();
    var nowMin = minutesOfDay(now);
    var out = [];
    S.meds().forEach(function (med) {
      if (med.enabled === false) return;
      if (!isDoseDay(med, day)) return;
      var times = med.times || [];
      times.forEach(function (t) {
        var hm = parseHM(t);
        var at = hm.h * 60 + hm.m;
        var taken = S.medTaken(day, med.id, t);
        var state;
        if (taken) state = 'taken';
        else if (nowMin < at - 1) state = 'upcoming';
        else if (nowMin <= at + 119) state = 'due';        /* 到点后 2 小时内算"待服" */
        else state = 'missed';
        out.push({
          medId: med.id, name: med.name, dose: med.dose || '', time: t,
          atMin: at, state: state,
          missMin: state === 'missed' ? Math.max(0, nowMin - at) : 0,
          note: med.note || '',
          timing: med.timing || '',
          stockDays: stockDaysLeft(med)
        });
      });
    });
    out.sort(function (a, b) { return a.atMin - b.atMin; });
    return out;
  }

  function missText(mins) {
    if (mins < 60) return '已错过 ' + mins + ' 分钟';
    var h = Math.floor(mins / 60), m = mins % 60;
    return '已错过 ' + h + ' 小时' + (m ? ' ' + m + ' 分' : '');
  }

  /* ---------------- 原生推送同步 ---------------- */
  function native() { return global.MTAndroid || null; }

  function syncPlan() {
    var A = native();
    if (!A || typeof A.medsSchedule !== 'function') return;
    var plan = S.meds().filter(function (m) { return m.enabled !== false; }).map(function (m) {
      return {
        id: m.id, name: m.name, dose: m.dose || '',
        times: m.times || [], cycle: Math.max(1, Number(m.cycle) || 1),
        startDate: m.startDate || todayStr()
      };
    });
    try { A.medsSchedule(JSON.stringify(plan)); } catch (e) { }
  }

  function syncPending(patches) {
    var A = native();
    if (!A || typeof A.medsSetPending !== 'function') return;
    var pend = patches.filter(function (p) { return p.state === 'missed' || p.state === 'due'; })
      .map(function (p) { return { name: p.name, time: p.time, missMin: p.missMin }; });
    try { A.medsSetPending(JSON.stringify(pend)); } catch (e) { }
  }

  /* ---------------- 体检 / 复诊提醒同步（v1.6.0） ---------------- */
  function syncCheckups() {
    var A = native();
    if (!A || typeof A.medsSetCheckups !== 'function') return;
    var list = S.checkups().map(function (c) {
      return { id: c.id, title: c.title, date: c.date, time: c.time || '08:00', note: c.note || '' };
    });
    try { A.medsSetCheckups(JSON.stringify(list)); } catch (e) { }
  }

  /* ---------------- 渲染 ---------------- */
  function render(container) {
    /* v1.6.0：首次进入需确认免责声明。
     * v1.9.0 修复：旧版在"任何页面"都可能弹（#modal 是全局元素，与当前 view 无关），
     * 报告/趋势页也会被用药免责弹窗盖住。现在校验当前确实在用药视图。 */
    var ack = (S.prefs().disclaimerAck) || {};
    if (!ack.meds) {
      var host = container || $('#meds-root');
      var inMedsView = !!(host && !host.hidden && (host.closest ? host.closest('.view') : host));
      if (inMedsView) {
        var box = $('#modal-box');
        box.innerHTML =
          '<h3>用药提醒 · 重要声明</h3>' +
          '<p class="muted" style="line-height:1.9">本软件<b>不具备医疗诊断功能，不提供任何诊疗建议</b>，' +
          '所有内容仅供参考，身体不适请及时就医。用药提醒仅为本地时间提醒工具，' +
          '药品名称、剂量与服药安排请严格按医生处方和药品说明书执行。</p>' +
          '<p class="muted small">本模块数据仅保存在你的设备本地，不上传、不联网；提醒通过本机系统通知下发。</p>' +
          '<div class="row end" style="margin-top:16px">' +
          '<button class="btn ghost" id="fd-exit">暂不使用</button>' +
          '<button class="btn primary" id="fd-ok">我已阅读并同意</button></div>';
        $('#modal').hidden = false;
        $('#fd-exit').onclick = function () { $('#modal').hidden = true; global.MT.app.go('dashboard'); };
        $('#fd-ok').onclick = function () {
          $('#modal').hidden = true;
          var a2 = S.prefs().disclaimerAck || {};
          a2.meds = new Date().toISOString();
          S.setPref('disclaimerAck', a2);
          render(container);
        };
        return;
      }
    }
    if (ticker) { clearInterval(ticker); ticker = null; }
    var day = todayStr();
    var patches = buildPatches(day);
    var meds = S.meds();

    syncPlan();
    syncPending(patches);
    syncCheckups();

    var missed = patches.filter(function (p) { return p.state === 'missed'; }).length;
    var due = patches.filter(function (p) { return p.state === 'due'; }).length;
    var taken = patches.filter(function (p) { return p.state === 'taken'; }).length;
    var upcoming = patches.filter(function (p) { return p.state === 'upcoming'; }).length;

    var h = '';
    h += '<div class="panel dz-disclaimer">' +
      '<div class="dz-dc-icon">⚕️</div>' +
      '<div class="muted small">' + esc(DISCLAIMER) +
      '药品名称、剂量与服药时间请以医生处方和药品说明书为准。</div></div>';

    h += notifyBanner();

    h += '<div class="row wrap" style="margin-bottom:14px">' +
      '<button class="btn primary" id="md-add">＋ 添加药品</button>' +
      '<button class="btn ghost" id="md-test">测试通知</button>' +
      '<span class="muted small" style="align-self:center">今日 ' + patches.length + ' 贴片</span>' +
      '</div>';

    if (patches.length) {
      h += '<div class="md-sum">' +
        '<div class="md-sum-n md-s-miss"><b>' + missed + '</b><span>已错过</span></div>' +
        '<div class="md-sum-n md-s-due"><b>' + due + '</b><span>待服用</span></div>' +
        '<div class="md-sum-n md-s-up"><b>' + upcoming + '</b><span>未到时间</span></div>' +
        '<div class="md-sum-n md-s-ok"><b>' + taken + '</b><span>已服用</span></div>' +
        '</div>';
    }

    h += '<div class="sec-label">今日服药贴片 <span class="sec-sub">' + esc(day) + '</span></div>';
    if (!patches.length) {
      h += '<div class="panel"><p class="muted">今天没有需要服用的药品。点「添加药品」设置药名、剂量与服药时间。</p></div>';
    } else {
      h += '<div class="md-grid" id="md-grid">' + patches.map(function (p) {
        return patchHtml(p);
      }).join('') + '</div>';
    }

    /* v1.6.0：依从率统计（纯数据展示，不做健康结论） */
    if (meds.length) {
      var wk = adherence(7), mo = adherence(30);
      h += '<div class="panel" style="margin-top:14px">' +
        '<div class="panel-title">服药依从率 <span class="muted small">（纯数据统计，仅供参考）</span></div>' +
        '<div class="md-adh">' +
        '<div class="md-adh-item"><b>' + (wk.rate === null ? '—' : wk.rate + '%') + '</b><span>近 7 天</span>' +
        '<div class="muted small">应服 ' + wk.total + ' · 已服 ' + wk.taken + ' · 漏服 ' + wk.missed + '</div></div>' +
        '<div class="md-adh-item"><b>' + (mo.rate === null ? '—' : mo.rate + '%') + '</b><span>近 30 天</span>' +
        '<div class="muted small">应服 ' + mo.total + ' · 已服 ' + mo.taken + ' · 漏服 ' + mo.missed + '</div></div>' +
        '</div></div>';
    }

    h += '<div class="sec-label">药品清单 <span class="sec-sub">' + meds.length + ' 种</span></div>';

    /* v1.6.0：体检 / 复诊提醒 */
    var cks = S.checkups();
    var today = todayStr();
    var future = cks.filter(function (c) { return c.date >= today; });
    var past = cks.filter(function (c) { return c.date < today; });
    h += '<div class="panel" style="margin-top:16px">' +
      '<div class="panel-title">体检 / 复诊提醒</div>' +
      '<p class="muted small">到点通过系统通知提醒；可关联到疾病档案，形成完整病程。</p>' +
      '<div class="row wrap" style="margin:10px 0">' +
      '<button class="btn" id="ck-add">＋ 新建提醒</button></div>';
    if (future.length) {
      h += future.map(function (c) {
        var dz = c.diseaseId ? S.findDisease(c.diseaseId) : null;
        var days = dayIndex(c.date) - dayIndex(today);
        return '<div class="md-med">' +
          '<div class="md-med-l"><b>' + esc(c.title) + '</b>' +
          '<div class="muted small">' + esc(c.date) + ' ' + esc(c.time || '') +
          (days === 0 ? ' · <b style="color:var(--abnormal)">就是今天</b>' : ' · 还有 ' + days + ' 天') +
          (dz ? ' · 关联：' + esc(dz.name) : '') + '</div>' +
          (c.note ? '<div class="muted small">备注：' + esc(c.note) + '</div>' : '') + '</div>' +
          '<div class="md-med-r">' +
          '<button class="btn sm ghost" data-ckedit="' + esc(c.id) + '">编辑</button>' +
          '<button class="btn sm ghost danger" data-ckdel="' + esc(c.id) + '">删除</button>' +
          '</div></div>';
      }).join('');
    } else {
      h += '<p class="muted small">暂无 upcoming 的体检 / 复诊提醒。</p>';
    }
    if (past.length) {
      h += '<details style="margin-top:8px"><summary class="muted small" style="cursor:pointer">已过期（' + past.length + '）</summary>' +
        past.slice(-10).map(function (c) {
          return '<div class="md-med" style="opacity:.6"><div class="md-med-l"><b>' + esc(c.title) + '</b>' +
            '<div class="muted small">' + esc(c.date) + ' ' + esc(c.time || '') + '</div></div>' +
            '<div class="md-med-r"><button class="btn sm ghost danger" data-ckdel="' + esc(c.id) + '">删除</button></div></div>';
        }).join('') + '</details>';
    }
    h += '</div>';
    if (!meds.length) {
      h += '<p class="muted small">还没有添加药品。</p>';
    } else {
      h += meds.map(function (m) {
        var cycleTxt = (Number(m.cycle) || 1) === 1 ? '每天' :
          ((Number(m.cycle) || 1) === 2 ? '隔天' : '每 ' + m.cycle + ' 天');
        var sd = stockDaysLeft(m);
        return '<div class="md-med">' +
          '<div class="md-med-l"><b>' + esc(m.name) + '</b>' +
          '<div class="muted small">' + esc(m.dose || '未填剂量') + ' · ' + esc(cycleTxt) +
          ' · ' + esc((m.times || []).join('、')) +
          (m.timing ? ' · ' + esc(timingText(m.timing)) : '') +
          ' · 自 ' + esc(m.startDate || '') + '</div>' +
          (sd !== null ? '<div class="muted small' + (sd <= 7 ? '" style="color:var(--abnormal)">📦 库存约剩 ' + sd + ' 天' : '">📦 库存约剩 ' + sd + ' 天') + '</div>' : '') +
          (m.note ? '<div class="muted small">备注：' + esc(m.note) + '</div>' : '') + '</div>' +
          '<div class="md-med-r">' +
          '<button class="btn sm ghost" data-mdtoggle="' + esc(m.id) + '">' + (m.enabled === false ? '已暂停' : '启用中') + '</button>' +
          '<button class="btn sm ghost" data-mdedit="' + esc(m.id) + '">编辑</button>' +
          '<button class="btn sm ghost danger" data-mddel="' + esc(m.id) + '">删除</button>' +
          '</div></div>';
      }).join('');
    }

    container.innerHTML = h;

    /* ---- 事件 ---- */
    $('#md-add').onclick = function () { openEditor(null); };
    $('#md-test').onclick = function () {
      var A = native();
      if (A && typeof A.medsTestNotify === 'function') { A.medsTestNotify(); toast('已发送测试通知，请看通知栏', 'ok'); }
      else toast('当前环境不支持系统通知（安卓端可用）', 'error');
    };

    (container.querySelectorAll('[data-mdtake]') || []).forEach(function (b) {
      b.onclick = function () {
        var p = b.getAttribute('data-mdtake').split('|');
        S.markMedTaken(day, p[0], p[1]);
        toast('已记录：' + p[1] + ' 已服药', 'ok');
        render(container);
      };
    });
    (container.querySelectorAll('[data-mdundo]') || []).forEach(function (b) {
      b.onclick = function () {
        var p = b.getAttribute('data-mdundo').split('|');
        S.unmarkMedTaken(day, p[0], p[1]);
        render(container);
      };
    });
    (container.querySelectorAll('[data-mdtoggle]') || []).forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-mdtoggle');
        var m = null;
        S.meds().forEach(function (x) { if (x.id === id) m = x; });
        if (m) S.updateMed(id, { enabled: m.enabled === false ? true : false });
        render(container);
      };
    });
    (container.querySelectorAll('[data-mdedit]') || []).forEach(function (b) {
      b.onclick = function () { openEditor(b.getAttribute('data-mdedit'), container); };
    });
    (container.querySelectorAll('[data-ckadd], #ck-add') || []).forEach(function () { });
    var ckAdd = container.querySelector('#ck-add');
    if (ckAdd) ckAdd.onclick = function () { openCheckupEditor(null, container); };
    (container.querySelectorAll('[data-ckedit]') || []).forEach(function (b) {
      b.onclick = function () { openCheckupEditor(b.getAttribute('data-ckedit'), container); };
    });
    (container.querySelectorAll('[data-ckdel]') || []).forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-ckdel');
        var del = function () { S.deleteCheckup(id); render(container); toast('已删除该提醒', 'ok'); };
        if (global.MT.ui && global.MT.ui.confirm) {
          global.MT.ui.confirm('删除提醒', '确认删除该体检 / 复诊提醒？', del);
        } else if (global.confirm('确认删除该提醒？')) del();
      };
    });
    (container.querySelectorAll('[data-mddel]') || []).forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-mddel');
        var del = function () { S.deleteMed(id); render(container); toast('已删除该药品', 'ok'); };
        if (global.MT.ui && global.MT.ui.confirm) {
          global.MT.ui.confirm('删除药品', '确认删除该药品及其服药计划？历史服药记录会保留。', del);
        } else if (global.confirm('确认删除该药品？')) del();
      };
    });

    var nb = container.querySelector('#md-notify-req');
    if (nb) nb.onclick = function () {
      var A = native();
      if (A && typeof A.medsRequestNotify === 'function') A.medsRequestNotify();
      else toast('当前环境无需申请通知权限', 'error');
    };
    var bb = container.querySelector('#md-battery');
    if (bb) bb.onclick = function () {
      var A = native();
      if (A && typeof A.medsOpenBatterySettings === 'function') A.medsOpenBatterySettings();
      else toast('请在系统设置中允许本应用后台运行', 'error');
    };

    /* 每秒刷新漏服时长（只更新文本，不整页重绘） */
    ticker = setInterval(function () {
      var grid = $('#md-grid');
      if (!grid) { clearInterval(ticker); ticker = null; return; }
      var now = new Date();
      var nowMin = minutesOfDay(now);
      (grid.querySelectorAll('[data-missof]') || []).forEach(function (el) {
        var p = el.getAttribute('data-missof').split('|');
        var atMin = Number(p[1]);
        var miss = Math.max(0, nowMin - atMin);
        el.textContent = missText(miss);
      });
      /* 跨过某个时间点或跨天时整页重绘 */
      if (now.getSeconds() === 0) render(container);
    }, 1000);
  }

  function patchHtml(p) {
    var cls = 'md-patch md-' + p.state;
    var tag = p.state === 'taken' ? '已服用' :
      (p.state === 'missed' ? '已错过' : (p.state === 'due' ? '待服用' : '未到时间'));
    var body =
      '<div class="md-p-top"><b>' + esc(p.name) + '</b><span class="md-p-tag">' + tag + '</span></div>' +
      '<div class="md-p-time">' + esc(p.time) +
      (p.timing ? ' <span class="md-p-timing">' + esc(timingText(p.timing)) + '</span>' : '') + '</div>' +
      '<div class="muted small">' + esc(p.dose || '未填剂量') + '</div>' +
      (p.stockDays !== null && p.stockDays !== undefined && p.stockDays <= 7 ?
        '<div class="md-p-stock">📦 库存约剩 ' + p.stockDays + ' 天，记得补充</div>' : '') +
      (p.state === 'missed' ?
        '<div class="md-p-miss" data-missof="' + esc(p.medId) + '|' + p.atMin + '">' + missText(p.missMin) + '</div>' : '') +
      (p.state === 'upcoming' ? '<div class="md-p-up">还有 ' + Math.max(0, p.atMin - minutesOfDay(new Date())) + ' 分钟</div>' : '') +
      '<div class="md-p-act">' +
      (p.state === 'taken'
        ? '<button class="btn sm ghost" data-mdundo="' + esc(p.medId) + '|' + esc(p.time) + '">撤销</button>'
        : '<button class="btn sm primary" data-mdtake="' + esc(p.medId) + '|' + esc(p.time) + '">确认已服药</button>') +
      '</div>';
    return '<div class="' + cls + '">' + body + '</div>';
  }

  /* 通知权限 / 电池优化提示条 */
  function notifyBanner() {
    var A = native();
    if (!A) return '';
    var h = '';
    var perm = 'not-needed';
    try { if (typeof A.medsNotifyPermission === 'function') perm = A.medsNotifyPermission(); } catch (e) { }
    var opt = 'no';
    try { if (typeof A.medsBatteryOptimized === 'function') opt = A.medsBatteryOptimized(); } catch (e) { }
    if (perm === 'denied') {
      h += '<div class="md-banner warn">系统通知权限未开启，服药提醒将无法弹出。' +
        '<button class="btn sm" id="md-notify-req">去开启</button></div>';
    }
    if (opt === 'yes') {
      h += '<div class="md-banner">当前开启了电池优化，部分机型会延迟或收不到提醒。' +
        '<button class="btn sm ghost" id="md-battery">去设置</button></div>';
    }
    return h;
  }

  /* ---------------- 新增 / 编辑药品 ---------------- */
  function openEditor(id, container) {
    var m = null;
    if (id) S.meds().forEach(function (x) { if (x.id === id) m = x; });
    var times = m ? (m.times || []).slice() : ['08:00'];

    var box = $('#modal-box');
    box.innerHTML =
      '<h3>' + (m ? '编辑药品' : '添加药品') + '</h3>' +
      '<p class="muted small">' + esc(DISCLAIMER) + '剂量与服药时间请按处方填写。</p>' +

      '<div class="form-row two">' +
      '<div><label>药品名称</label><input type="text" id="md-name" placeholder="如：二甲双胍" value="' + esc(m ? m.name : '') + '" /></div>' +
      '<div><label>服用剂量</label><input type="text" id="md-dose" placeholder="如：1 片 / 0.5g" value="' + esc(m ? (m.dose || '') : '') + '" /></div>' +
      '</div>' +

      '<div class="form-row two">' +
      '<div><label>服药时机（备注用）</label>' +
      '<select id="md-timing">' +
      Object.keys(TIMING).map(function (k) {
        return '<option value="' + esc(k) + '"' + ((m && (m.timing || '') === k) ? ' selected' : '') + '>' + esc(TIMING[k]) + '</option>';
      }).join('') + '</select></div>' +
      '<div><label>每次服用数量（片/粒，库存估算用）</label>' +
      '<input type="number" id="md-perdose" min="0.5" step="0.5" placeholder="如：1" value="' + esc(m ? (m.perDose != null ? m.perDose : '') : '') + '" /></div>' +
      '</div>' +

      '<div class="form-row"><label>剩余库存数量（片/粒/支，可留空）</label>' +
      '<input type="number" id="md-stock" min="0" step="1" placeholder="如：30" value="' + esc(m ? (m.stock != null ? m.stock : '') : '') + '" />' +
      '<span class="muted small" style="align-self:center">低于 7 天用量时会在贴片上提醒补充</span></div>' +

      '<div class="form-row"><label>服药周期</label>' +
      '<select id="md-cycle">' +
      [1, 2, 3, 4, 7, 14, 30].map(function (n) {
        var t = n === 1 ? '每天' : (n === 2 ? '隔天（每 2 天）' : '每 ' + n + ' 天');
        return '<option value="' + n + '"' + ((m && Number(m.cycle) === n) ? ' selected' : '') + '>' + t + '</option>';
      }).join('') + '</select>' +
      '<span class="muted small" style="width:120px">开始日期</span>' +
      '<input type="date" id="md-start" value="' + esc(m ? (m.startDate || todayStr()) : todayStr()) + '" /></div>' +

      '<div class="form-row"><label>服药时间点</label>' +
      '<div id="md-times" class="md-times"></div>' +
      '<button class="btn ghost" id="md-time-add" style="white-space:nowrap">＋ 增加时间点</button></div>' +

      '<div class="form-row"><label>备注</label>' +
      '<input type="text" id="md-note" placeholder="如：随餐服用（按医嘱）" value="' + esc(m ? (m.note || '') : '') + '" /></div>' +

      '<div class="row end" style="margin-top:14px">' +
      '<button class="btn ghost" id="md-cancel">取消</button>' +
      '<button class="btn primary" id="md-save">保存</button></div>';
    $('#modal').hidden = false;

    function renderTimes() {
      $('#md-times').innerHTML = times.map(function (t, i) {
        return '<span class="md-time-chip"><input type="time" value="' + esc(t) + '" data-ti="' + i + '" />' +
          (times.length > 1 ? '<button class="md-time-x" data-tdel="' + i + '">×</button>' : '') + '</span>';
      }).join('');
      ($('#md-times').querySelectorAll('[data-ti]') || []).forEach(function (inp) {
        inp.onchange = function () { times[Number(inp.getAttribute('data-ti'))] = inp.value; };
      });
      ($('#md-times').querySelectorAll('[data-tdel]') || []).forEach(function (b) {
        b.onclick = function () { times.splice(Number(b.getAttribute('data-tdel')), 1); renderTimes(); };
      });
    }
    renderTimes();

    $('#md-time-add').onclick = function () { times.push('20:00'); renderTimes(); };
    $('#md-cancel').onclick = function () { $('#modal').hidden = true; };
    $('#md-save').onclick = function () {
      var name = ($('#md-name').value || '').trim();
      if (!name) { toast('请填写药品名称', 'error'); return; }
      var clean = times.filter(function (t) { return !!t; }).sort();
      if (!clean.length) { toast('请至少设置一个服药时间点', 'error'); return; }
      var data = {
        name: name,
        dose: ($('#md-dose').value || '').trim(),
        cycle: Number($('#md-cycle').value) || 1,
        startDate: $('#md-start').value || todayStr(),
        times: clean,
        note: ($('#md-note').value || '').trim(),
        timing: $('#md-timing').value || '',
        perDose: $('#md-perdose').value === '' ? null : Number($('#md-perdose').value),
        stock: $('#md-stock').value === '' ? null : Number($('#md-stock').value)
      };
      if (m) { S.updateMed(m.id, data); toast('已更新药品', 'ok'); }
      else { data.enabled = true; S.addMed(data); toast('已添加药品', 'ok'); }
      $('#modal').hidden = true;
      render(container || $('#meds-root'));
    };
  }

  /* ---------------- 体检 / 复诊提醒编辑器（v1.6.0） ---------------- */
  function openCheckupEditor(id, container) {
    var c = id ? S.findCheckup(id) : null;
    var dzs = S.diseases();
    var box = $('#modal-box');
    box.innerHTML =
      '<h3>' + (c ? '编辑提醒' : '新建体检 / 复诊提醒') + '</h3>' +
      '<p class="muted small">' + esc(DISCLAIMER) + '提醒仅为时间管理工具，具体检查项目与复诊安排请遵医嘱。</p>' +
      '<div class="form-row"><label>标题</label>' +
      '<input type="text" id="ck-title" placeholder="如：年度体检 / 内分泌科复诊" value="' + esc(c ? c.title : '') + '" /></div>' +
      '<div class="form-row two">' +
      '<div><label>日期</label><input type="date" id="ck-date" value="' + esc(c ? c.date : todayStr()) + '" /></div>' +
      '<div><label>时间</label><input type="time" id="ck-time" value="' + esc(c ? (c.time || '08:00') : '08:00') + '" /></div>' +
      '</div>' +
      '<div class="form-row"><label>关联疾病档案（可选）</label>' +
      '<select id="ck-dz"><option value="">不关联</option>' +
      dzs.map(function (d) {
        return '<option value="' + esc(d.id) + '"' + (c && c.diseaseId === d.id ? ' selected' : '') + '>' + esc(d.name) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="form-row"><label>备注</label>' +
      '<input type="text" id="ck-note" placeholder="如：空腹 / 带上次的检查报告" value="' + esc(c ? (c.note || '') : '') + '" /></div>' +
      '<div class="row end" style="margin-top:14px">' +
      '<button class="btn ghost" id="ck-cancel">取消</button>' +
      '<button class="btn primary" id="ck-save">保存</button></div>';
    $('#modal').hidden = false;
    $('#ck-cancel').onclick = function () { $('#modal').hidden = true; };
    $('#ck-save').onclick = function () {
      var title = ($('#ck-title').value || '').trim();
      var date = $('#ck-date').value;
      if (!title) { toast('请填写标题', 'error'); return; }
      if (!date) { toast('请选择日期', 'error'); return; }
      var data = {
        title: title, date: date, time: $('#ck-time').value || '08:00',
        note: ($('#ck-note').value || '').trim(),
        diseaseId: $('#ck-dz').value || ''
      };
      if (c) { S.updateCheckup(c.id, data); toast('已更新提醒', 'ok'); }
      else { S.addCheckup(data); toast('已新建提醒，到点会推送系统通知', 'ok'); }
      $('#modal').hidden = true;
      render(container || $('#meds-root'));
    };
  }

  /* ---------------- 后台同步（不打开用药页也要生效） ----------------
   * 应用启动即排一次闹钟，之后每 5 分钟刷新一次「未服药」快照，
   * 保证安卓端每 30 分钟的漏服巡检能读到最新状态。 */
  var bootTimer = null;
  function boot() {
    var A = native();
    if (!A) return;
    try { syncPlan(); syncPending(buildPatches(todayStr())); syncCheckups(); } catch (e) { }
    if (bootTimer) clearInterval(bootTimer);
    bootTimer = setInterval(function () {
      try { syncPlan(); syncPending(buildPatches(todayStr())); syncCheckups(); } catch (e) { }
    }, 300000);
  }

  /* ---------------- 对外：当日服药概览（报告 / 仪表盘用） ---------------- */
  function todaySummary() {
    var day = todayStr();
    var p = buildPatches(day);
    return {
      day: day, total: p.length,
      taken: p.filter(function (x) { return x.state === 'taken'; }).length,
      missed: p.filter(function (x) { return x.state === 'missed'; }).length,
      meds: S.meds().length
    };
  }

  /* ---------------- v1.8.2：权限提示自动消失 ----------------
   * 用户从系统设置开启通知权限 / 关闭电池优化回到应用后，
   * 提示条不会自行消失（旧版只在进页时渲染一次）。
   * 监听 visibilitychange / pageshow / focus，回到前台时重查权限：
   * · 权限状态变化 → 重绘整页（横幅消失）
   * · 权限没变     → 只更新缓存，不动页面
   * 防抖 500ms，避免 Android WebView 切换时连续触发。 */
  var permSnapshot = '';
  function permState() {
    var A = native();
    if (!A) return 'no-native';
    var perm = 'not-needed', opt = 'no';
    try { if (typeof A.medsNotifyPermission === 'function') perm = A.medsNotifyPermission(); } catch (e) { }
    try { if (typeof A.medsBatteryOptimized === 'function') opt = A.medsBatteryOptimized(); } catch (e) { }
    return perm + '|' + opt;
  }
  function refreshPermBanner() {
    var cur = permState();
    if (cur === permSnapshot) return;      /* 状态没变，不打扰页面 */
    var wasWarned = permSnapshot !== '' && permSnapshot !== 'no-native' && permSnapshot !== 'not-needed|no';
    permSnapshot = cur;
    var root = $('#meds-root');
    if (!root || root.hidden) return;       /* 不在用药页就不重绘 */
    render(root);
    if (wasWarned) toast('权限状态已更新', 'ok');
  }
  var permTimer = null;
  function armPermWatch() {
    if (permTimer) clearTimeout(permTimer);
    permTimer = setTimeout(refreshPermBanner, 500);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') armPermWatch();
  });
  global.addEventListener('pageshow', armPermWatch);
  global.addEventListener('focus', armPermWatch);
  /* v1.8.4：部分国产 ROM 的 WebView 从系统设置返回时不触发上面任一事件，
   * 用药页可见期间每 2 秒轮询一次，确保"开启一项、对应横幅立即消失一项"
   * （通知权限 / 电池优化两条横幅各自独立判断）。 */
  setInterval(function () {
    var r = document.getElementById('meds-root');
    if (r && !r.hidden) refreshPermBanner();
  }, 2000);

  global.MT = global.MT || {};
  global.MT.Meds = {
    render: render, openEditor: openEditor, buildPatches: buildPatches,
    todaySummary: todaySummary, syncPlan: syncPlan, boot: boot, DISCLAIMER: DISCLAIMER,
    adherence: adherence, stockDaysLeft: stockDaysLeft, timingText: timingText,
    openCheckupEditor: openCheckupEditor, syncCheckups: syncCheckups,
    refreshPermBanner: refreshPermBanner,
    stopTicker: function () { if (ticker) { clearInterval(ticker); ticker = null; } }
  };
})(window);
