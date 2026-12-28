/* =========================================================================
 * 体鉴 Metamarker - 年度总结（v1.8.0）
 * 把一整年的健康数据浓缩成一页回顾：记录量、指标覆盖、异常变化、
 * 睡眠/运动/疾病/用药全景，支持导出 PNG 长图（html2canvas）。
 * 全部本地计算，无网络请求。
 * ========================================================================= */
(function (global) {
  'use strict';

  var S = global.MT.store;

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toast(m, k) { if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(m, k); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  var year = new Date().getFullYear();
  var years = [];

  /* ---------------- 数据汇总 ---------------- */
  function buildData(y) {
    var from = y + '-01-01', to = y + '-12-31';
    var recs = S.sorted().filter(function (r) {
      var d = String(r.date).slice(0, 10);
      return d >= from && d <= to;
    });

    /* 指标聚合：每个指标的出现次数、首末值、异常次数 */
    var byMetric = {};
    recs.forEach(function (r) {
      for (var k in r.metrics) {
        var m = global.MT.metric(k); if (!m) continue;
        if (!byMetric[k]) byMetric[k] = { key: k, count: 0, abn: 0, warn: 0, first: null, last: null, firstDate: '', lastDate: '' };
        var it = r.metrics[k];
        var st = global.MT.evaluate(k, it.value, S.profile());
        byMetric[k].count++;
        if (st.level === 'abnormal') byMetric[k].abn++;
        else if (st.level === 'warn') byMetric[k].warn++;
        if (!byMetric[k].first) { byMetric[k].first = it.value; byMetric[k].firstDate = String(r.date).slice(0, 10); }
        byMetric[k].last = it.value; byMetric[k].lastDate = String(r.date).slice(0, 10);
      }
    });

    /* 睡眠 */
    var sleeps = (S.sleeps ? S.sleeps() : []).filter(function (s) {
      return String(s.start).slice(0, 4) === String(y);
    });
    var sleepStat = { nights: sleeps.length, totalH: 0, avgH: 0, avgDeep: 0, avgNoise: 0 };
    sleeps.forEach(function (s) {
      if (s.durationSec) sleepStat.totalH += s.durationSec / 3600;
      if (s.deepPct) sleepStat.avgDeep += s.deepPct;
      if (s.noise) sleepStat.avgNoise += s.noise;
    });
    if (sleeps.length) {
      sleepStat.avgH = sleepStat.totalH / sleeps.length;
      sleepStat.avgDeep = sleepStat.avgDeep / sleeps.length;
      sleepStat.avgNoise = sleepStat.avgNoise / sleeps.length;
    }

    /* 运动 */
    var acts = (S.activities ? S.activities() : []).filter(function (a) {
      return String(a.day).slice(0, 4) === String(y);
    });
    var actStat = { days: acts.length, steps: 0, km: 0, activeMin: 0, kcal: 0 };
    acts.forEach(function (a) {
      actStat.steps += (a.steps || 0);
      actStat.km += (a.distanceKm || 0);
      actStat.activeMin += (a.activeMin || 0);
      actStat.kcal += (a.calories || 0);
    });

    /* 疾病 / 用药 */
    var dz = (S.diseases ? S.diseases() : []).filter(function (d) {
      return String(d.diagnoseDate || d.createdAt || '').slice(0, 4) === String(y);
    });
    var meds = (S.meds ? S.meds() : []);

    /* 报告档案 */
    var arcs = (S.archives ? S.archives() : []).filter(function (a) {
      return String(a.reportDate || '').slice(0, 4) === String(y);
    });

    /* 月度录入热力 */
    var months = [];
    for (var mo = 0; mo < 12; mo++) months.push(0);
    recs.forEach(function (r) {
      var mo = parseInt(String(r.date).slice(5, 7), 10) - 1;
      if (mo >= 0 && mo < 12) months[mo]++;
    });

    return {
      year: y,
      recs: recs.length,
      byMetric: byMetric,
      sleep: sleepStat,
      act: actStat,
      diseases: dz,
      meds: meds,
      archives: arcs,
      months: months
    };
  }

  /* ---------------- 渲染 ---------------- */
  function render(container) {
    /* 可选年份：数据中出现过的年份 + 当前年 */
    var ys = {};
    S.sorted().forEach(function (r) { ys[String(r.date).slice(0, 4)] = 1; });
    ys[String(new Date().getFullYear())] = 1;
    years = Object.keys(ys).sort().reverse();
    if (!years.length) years = [String(new Date().getFullYear())];
    if (years.indexOf(String(year)) < 0) year = parseInt(years[0], 10);

    container.innerHTML =
      '<div class="panel">' +
      '  <div class="panel-title">年度总结</div>' +
      '  <p class="muted small">把这一年的健康数据浓缩成一页回顾，可导出 PNG 长图保存或分享给医生。</p>' +
      '  <div class="form-row two">' +
      '    <div><label>选择年份</label><select id="annual-year">' +
      years.map(function (y) { return '<option value="' + y + '"' + (parseInt(y, 10) === year ? ' selected' : '') + '>' + y + ' 年</option>'; }).join('') +
      '    </select></div>' +
      '    <div><label>&nbsp;</label><button class="btn primary" id="annual-export" style="width:100%">导出 PNG 长图</button></div>' +
      '  </div>' +
      '</div>' +
      '<div class="paper-host"><div id="annual-paper"></div></div>';

    var sel = $('#annual-year');
    if (sel) sel.addEventListener('change', function () {
      year = parseInt(this.value, 10);
      paintPaper();
    });
    var ex = $('#annual-export');
    if (ex) ex.onclick = exportPNG;

    paintPaper();
  }

  function paintPaper() {
    var paper = $('#annual-paper'); if (!paper) return;
    var D = buildData(year);
    var prof = S.profile();

    var metricList = Object.keys(D.byMetric).map(function (k) { return D.byMetric[k]; });
    metricList.sort(function (a, b) { return b.count - a.count; });

    /* 改善/恶化统计：首末值都在、且状态等级变化的指标 */
    var improved = 0, worsened = 0, stableN = 0;
    var rank = { normal: 0, warn: 1, abnormal: 2 };
    metricList.forEach(function (mi) {
      if (mi.first === null || mi.last === null || mi.count < 2) return;
      var a = global.MT.evaluate(mi.key, mi.first, prof);
      var b = global.MT.evaluate(mi.key, mi.last, prof);
      var ra = rank[a.level], rb = rank[b.level];
      if (rb < ra) improved++;
      else if (rb > ra) worsened++;
      else stableN++;
    });

    var h = '<div class="annual-paper">';
    /* 头部 */
    h += '<div class="annual-head">' +
      '<div class="annual-title">🌿 ' + year + ' 年度健康总结</div>' +
      '<div class="annual-sub">' + esc(prof.name ? prof.name + ' · ' : '') + '体鉴 Metamarker · 生成于 ' + new Date().toISOString().slice(0, 10) + '</div>' +
      '</div>';

    /* 总览数字 */
    h += '<div class="annual-stats">' +
      '<div class="annual-stat"><b>' + D.recs + '</b><span>条记录</span></div>' +
      '<div class="annual-stat"><b>' + metricList.length + '</b><span>项指标</span></div>' +
      '<div class="annual-stat"><b>' + D.archives.length + '</b><span>份报告</span></div>' +
      '<div class="annual-stat"><b>' + D.sleep.nights + '</b><span>晚睡眠</span></div>' +
      '<div class="annual-stat"><b>' + D.act.days + '</b><span>天运动</span></div>' +
      '<div class="annual-stat"><b style="color:var(--ok,#3aa876)">' + improved + '</b><span>项改善</span></div>' +
      '<div class="annual-stat"><b style="color:var(--abnormal)">' + worsened + '</b><span>项需关注</span></div>' +
      '</div>';

    /* 月度热力条 */
    var maxM = Math.max.apply(null, D.months.concat([1]));
    var moNames = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
    h += '<div class="annual-sec"><div class="annual-sec-t">月度记录热力</div><div class="annual-months">';
    for (var i = 0; i < 12; i++) {
      var pct = Math.round(D.months[i] / maxM * 100);
      h += '<div class="annual-month"><div class="annual-mbar"><i style="height:' + Math.max(pct, D.months[i] ? 8 : 0) + '%"></i></div><span>' + moNames[i] + '</span><em>' + (D.months[i] || '') + '</em></div>';
    }
    h += '</div></div>';

    /* 指标变化表（前 12 个最常记录） */
    if (metricList.length) {
      h += '<div class="annual-sec"><div class="annual-sec-t">指标变化（按记录次数）</div><div class="annual-table">';
      h += '<div class="annual-tr annual-th"><span>指标</span><span>次数</span><span>年初</span><span>年末</span><span>趋势</span></div>';
      metricList.slice(0, 12).forEach(function (mi) {
        var m = global.MT.metric(mi.key);
        var unit = S.unitFor(mi.key);
        var trend = '—', tcls = '';
        if (mi.count >= 2 && mi.first !== null && mi.last !== null) {
          var dv = mi.last - mi.first;
          if (Math.abs(dv) < 1e-9) { trend = '持平'; tcls = 'flat'; }
          else {
            /* 越高越坏的指标（如血压血脂）：下降为改善 */
            var zs = global.MT.zonesFor(mi.key, prof);
            var hiBad = zs && zs.length && zs[0].level === 'abnormal';
            var good = hiBad ? dv < 0 : dv > 0;
            trend = (dv > 0 ? '↑ ' : '↓ ') + global.MT.formatNum(mi.key, Math.abs(dv), unit);
            tcls = good ? 'down' : 'up';
          }
        }
        h += '<div class="annual-tr"><span>' + esc(m.name) + '</span><span>' + mi.count + '</span>' +
          '<span>' + (mi.first !== null ? global.MT.formatNum(mi.key, mi.first, unit) : '—') + '</span>' +
          '<span>' + (mi.last !== null ? global.MT.formatNum(mi.key, mi.last, unit) : '—') + '</span>' +
          '<span class="annual-trend ' + tcls + '">' + trend + '</span></div>';
      });
      h += '</div></div>';
    }

    /* 睡眠 */
    if (D.sleep.nights) {
      h += '<div class="annual-sec"><div class="annual-sec-t">🌙 睡眠</div><p class="annual-p">共记录 ' + D.sleep.nights + ' 晚，平均每晚 ' +
        D.sleep.avgH.toFixed(1) + ' 小时，平均深睡占比 ' + D.sleep.avgDeep.toFixed(0) + '%。</p></div>';
    }

    /* 运动 */
    if (D.act.days) {
      h += '<div class="annual-sec"><div class="annual-sec-t">🏃 运动</div><p class="annual-p">共 ' + D.act.days + ' 天有运动记录，累计步数 ' +
        D.act.steps.toLocaleString() + ' 步（约 ' + D.act.km.toFixed(0) + ' km），活动分钟 ' + D.act.activeMin + ' 分钟。</p></div>';
    }

    /* 疾病 */
    if (D.diseases.length) {
      h += '<div class="annual-sec"><div class="annual-sec-t">🗂️ 本年新增疾病档案</div><ul class="annual-ul">';
      D.diseases.forEach(function (d) {
        h += '<li>' + esc(d.name) + (d.diagnoseDate ? '（' + esc(String(d.diagnoseDate).slice(0, 10)) + '）' : '') + '</li>';
      });
      h += '</ul></div>';
    }

    /* 用药 */
    if (D.meds.length) {
      h += '<div class="annual-sec"><div class="annual-sec-t">💊 在管用药</div><ul class="annual-ul">';
      D.meds.forEach(function (m) {
        h += '<li>' + esc(m.name) + (m.dose ? ' ' + esc(m.dose) : '') + ' · ' + (m.times || []).length + ' 次/日' + (m.enabled === false ? ' · 已停用' : '') + '</li>';
      });
      h += '</ul></div>';
    }

    if (!D.recs && !D.sleep.nights && !D.act.days) {
      h += '<div class="annual-empty">' + year + ' 年还没有任何数据。去「录入」页添加第一条记录，明年这里就会丰富起来。</div>';
    }

    h += '<div class="annual-foot">本总结由 体鉴 Metamarker 在本机生成 · 仅用于个人记录回顾，不构成医疗建议</div>';
    h += '</div>';

    paper.innerHTML = h;
  }

  /* ---------------- 导出 PNG ---------------- */
  function exportPNG() {
    var paper = $('#annual-paper');
    if (!paper || !paper.innerHTML) { toast('请先生成总结', 'error'); return; }
    toast('正在生成长图…');
    var stage = document.getElementById('report-stage');
    var host = paper.parentNode;
    var moved = false;
    if (stage && host !== stage) { stage.appendChild(paper); moved = true; }
    global.html2canvas(paper, {
      scale: 2, backgroundColor: '#ffffff', useCORS: true,
      logging: false, windowWidth: 820, scrollX: 0, scrollY: 0
    }).then(function (canvas) {
      if (moved && host) host.appendChild(paper);
      var url = canvas.toDataURL('image/png');
      var b64 = url.split(',')[1];
      var name = '年度健康总结_' + year + '.png';
      var R = global.MT.report;
      if (R && R.saveBinary) {
        R.saveBinary(name, 'image/png', b64).then(function () { toast('已导出 ' + name, 'ok'); });
      } else {
        var bin = global.atob(b64);
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        var blob = new Blob([arr], { type: 'image/png' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
        toast('已导出 ' + name, 'ok');
      }
    }).catch(function (e) {
      if (moved && host) host.appendChild(paper);
      toast('导出失败：' + (e && e.message), 'error');
    });
  }

  global.MT = global.MT || {};
  global.MT.Annual = { render: render, buildData: buildData };
})(window);
