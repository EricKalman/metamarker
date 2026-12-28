/* ==========================================================================
 * Metamarker v2.0 UI Polish & Dashboard Insight Boards (additive module)
 * 零侵入：不修改 store 数据结构、不改原业务函数；仅做图标替换、快捷主题与客观数据概览展示。
 * ========================================================================== */
(function (global) {
  'use strict';

  function safe(fn) { try { return fn(); } catch (e) { return null; } }

  var ICONS = {
    dashboard: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
    entry: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    trend: '<path d="M3.5 16.5l5-5 3.8 3.2 8.2-8.2"/><path d="M15.5 6.5h5v5"/>',
    body: '<circle cx="12" cy="6" r="3"/><path d="M6.5 21v-2.5a5.5 5.5 0 0 1 11 0V21"/><path d="M12 10.5v5.5"/>',
    sleep: '<path d="M20.2 14.2A8.4 8.4 0 0 1 9.8 3.8a8.4 8.4 0 1 0 10.4 10.4z"/>',
    health: '<path d="M2.8 12h4.4l2.8-7.5 4.2 15 2.8-7.5h4.2"/>',
    disease: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v8A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z"/><path d="M12 11v5M9.5 13.5h5"/>',
    meds: '<rect x="2.6" y="8.4" width="18.8" height="7.2" rx="3.6" transform="rotate(-32 12 12)"/><path d="M9.7 7.2l4.6 9.6"/>',
    report: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
    dict: '<path d="M3 5.5A2.5 2.5 0 0 1 5.5 3H11v16H5.5A2.5 2.5 0 0 0 3 21.5zM21 5.5A2.5 2.5 0 0 0 18.5 3H13v16h5.5a2.5 2.5 0 0 1 2.5 2.5z"/>',
    calc: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M8.5 6.8h7M8.3 12h.01M12 12h.01M15.7 12h.01M8.3 15.6h.01M12 15.6h.01M15.7 15.6h.01M8.3 18.6h.01M12 18.6h.01M15.7 18.6h.01"/>',
    settings: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2.2" fill="var(--surface,#fff)"/><circle cx="15" cy="12" r="2.2" fill="var(--surface,#fff)"/><circle cx="8" cy="18" r="2.2" fill="var(--surface,#fff)"/>'
  };

  function svgWrap(inner) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + inner + '</svg>';
  }

  function enhanceNavIcons() {
    safe(function () {
      var items = document.querySelectorAll('.nav-item[data-view]');
      for (var i = 0; i < items.length; i++) {
        var key = items[i].getAttribute('data-view');
        var slot = items[i].querySelector('i');
        if (slot && ICONS[key] && slot.getAttribute('data-mm-svg') !== '1') {
          slot.innerHTML = svgWrap(ICONS[key]);
          slot.setAttribute('data-mm-svg', '1');
        }
      }
    });
  }

  /* ---------------- Quick theme toggle (syncs with native #s-theme) ---------------- */
  var SUN_SVG = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.2M12 19.8V22M2 12h2.2M19.8 12H22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M19.1 4.9l-1.6 1.6M6.5 17.5l-1.6 1.6"/></svg>';
  var MOON_SVG = '<svg viewBox="0 0 24 24"><path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.2 8.2 0 1 0 10.2 10.2z"/></svg>';

  function currentThemeIsDark() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function toggleThemeQuick() {
    safe(function () {
      var isDark = currentThemeIsDark();
      var nextPref = isDark ? 'light' : 'dark';
      var sel = document.getElementById('s-theme');
      if (sel) {
        sel.value = nextPref;
        var ev;
        try { ev = new Event('change', { bubbles: true }); } catch (e) { ev = document.createEvent('Event'); ev.initEvent('change', true, false); }
        sel.dispatchEvent(ev);
      } else if (global.MT && MT.store) {
        MT.store.setPref('theme', nextPref);
        document.documentElement.setAttribute('data-theme', nextPref);
      }
      setTimeout(function () { syncThemeBtns(); renderInsight(); }, 120);
    });
  }

  function syncThemeBtns() {
    var dark = currentThemeIsDark();
    var txt = dark ? '浅色模式' : '深色模式';
    var icon = dark ? SUN_SVG : MOON_SVG;
    var sideBtn = document.getElementById('mm-side-theme');
    if (sideBtn) sideBtn.innerHTML = icon + '<span>' + txt + '</span>';
    var mobBtn = document.getElementById('mm-top-theme');
    if (mobBtn) mobBtn.innerHTML = icon;
  }

  function mountThemeButtons() {
    safe(function () {
      var foot = document.querySelector('.side-foot');
      if (foot && !document.getElementById('mm-side-theme')) {
        var b = document.createElement('button');
        b.type = 'button'; b.id = 'mm-side-theme'; b.className = 'mm-theme-quick';
        b.title = '切换浅色 / 深色护眼模式';
        b.onclick = toggleThemeQuick;
        foot.insertBefore(b, foot.firstChild);
      }
      var topbar = document.getElementById('topbar');
      if (topbar && !document.getElementById('mm-top-theme')) {
        var mb = document.createElement('button');
        mb.type = 'button'; mb.id = 'mm-top-theme'; mb.className = 'mm-theme-quick icon-only';
        mb.title = '切换浅色 / 深色模式'; mb.setAttribute('aria-label', '切换浅色或深色模式');
        mb.onclick = toggleThemeQuick;
        // Insert right after version span, push against right with margin-left:auto on first of tail buttons
        var ver = document.getElementById('tb-ver');
        if (ver && ver.nextSibling) topbar.insertBefore(mb, ver.nextSibling);
        else topbar.appendChild(mb);
      }
      syncThemeBtns();
    });
  }

  /* ---------------- Data helpers (pure local store reads) ---------------- */
  function todayStr() {
    var d = new Date(), m = String(d.getMonth() + 1), day = String(d.getDate());
    return d.getFullYear() + '-' + (m.length < 2 ? '0' + m : m) + '-' + (day.length < 2 ? '0' + day : day);
  }
  function dayIndex(dateStr) {
    var p = String(dateStr).slice(0, 10).split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return Math.floor(d.getTime() / 86400000);
  }
  function isDoseDay(med, day) {
    var cycle = Math.max(1, Number(med.cycle) || 1);
    var start = med.startDate || day;
    var diff = dayIndex(day) - dayIndex(start);
    if (diff < 0) return false;
    return (diff % cycle) === 0;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function computeStats() {
    var S = global.MT && global.MT.store;
    if (!S) return null;
    var out = {};
    var items = safe(function () { return S.dashboardItems() || []; }) || [];
    out.totalMetrics = items.length;
    out.levels = { normal: 0, warn: 0, abnormal: 0 };
    var activeRecent = 0;
    var cutoff = dayIndex(todayStr()) - 7;
    items.forEach(function (it) {
      var lv = (it.status && it.status.level) || 'normal';
      if (lv !== 'normal' && lv !== 'warn' && lv !== 'abnormal') lv = 'warn';
      out.levels[lv]++;
      if (it.latest && it.latest.date && dayIndex(it.latest.date) >= cutoff) activeRecent++;
    });
    out.activeRecent = activeRecent;

    // Today's meds due & taken
    var day = todayStr(), due = 0, taken = 0;
    safe(function () {
      (S.meds() || []).forEach(function (m) {
        if (m.enabled === false || !isDoseDay(m, day)) return;
        (m.times || []).forEach(function (t) {
          due++;
          if (S.medTaken(day, m.id, t)) taken++;
        });
      });
    });
    out.medDue = due; out.medTaken = taken;

    out.sleepNights = safe(function () { return (S.sleeps() || []).length; }) || 0;
    out.archiveCount = safe(function () { return (S.archives() || []).length; }) || 0;

    // Next checkup
    var nextCheck = null;
    safe(function () {
      var list = (S.checkups() || []).filter(function (c) { return c && c.date && String(c.date).slice(0, 10) >= day; });
      if (list.length) {
        list.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
        nextCheck = list[0];
      }
    });
    out.nextCheckDays = nextCheck ? (dayIndex(String(nextCheck.date).slice(0, 10)) - dayIndex(day)) : null;
    out.nextCheckDate = nextCheck ? String(nextCheck.date).slice(0, 10) : '';

    // Recent record days grouped locally by day (never assumes record schema fields)
    var byDay = {};
    safe(function () {
      (S.all() || []).forEach(function (r) {
        var d = S.dayOf ? S.dayOf(r.date || r.createdAt || '') : String(r.date || '').slice(0, 10);
        if (!d || d.length < 8) return;
        byDay[d] = (byDay[d] || 0) + 1;
      });
    });
    var days = Object.keys(byDay).sort().reverse().slice(0, 5);
    out.recentDays = days.map(function (d) { return { day: d, count: byDay[d] }; });
    return out;
  }

  /* ---------------- Render dashboard insight boards ---------------- */
  function renderInsight() {
    safe(function () {
      var dash = document.getElementById('view-dashboard');
      if (!dash || !(global.MT && global.MT.store)) return;
      var panel = document.getElementById('mm-insight-panel');
      if (!panel) {
        panel = document.createElement('div');
        panel.id = 'mm-insight-panel';
        panel.className = 'mm-insight mm-mount-anim';
        // Place right after #today-card (prominent near top, above long alert lists)
        var anchor = document.getElementById('today-card') || document.getElementById('hero');
        if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(panel, anchor.nextSibling);
        else dash.insertBefore(panel, dash.firstChild);
      }
      var st = computeStats();
      if (!st) return;

      var n = st.levels.normal, w = st.levels.warn, a = st.levels.abnormal;
      var tot = Math.max(1, n + w + a);
      var np = st.totalMetrics ? Math.round(n * 100 / tot) : 0;
      var wp = st.totalMetrics ? Math.round(w * 100 / tot) : 0;
      var ap = st.totalMetrics ? Math.max(0, 100 - np - wp) : 0;
      if (!st.totalMetrics) np = wp = ap = 0;

      // KPI 1: metrics tracked
      var k1sub = st.totalMetrics ? ('近 7 天有新记录 ' + st.activeRecent + ' 项') : '开始录入第一条指标吧';

      // KPI 2: meds
      var k2val = st.medDue ? (st.medTaken + '<small>/ ' + st.medDue + ' 次</small>') : '<small>未设计划</small>';
      var medPct = st.medDue ? Math.round(st.medTaken * 100 / st.medDue) : 0;
      var k2sub = st.medDue ? ('今日已确认 ' + medPct + '% 的服药提醒') : '可在「用药提醒」中添加计划';

      // KPI 3: sleep & files
      var k3val = st.sleepNights + '<small>晚睡眠</small>';
      var k3sub = '已归档检测报告原件 ' + st.archiveCount + ' 份';

      // KPI 4: next checkup
      var k4val = (st.nextCheckDays !== null) ? ((st.nextCheckDays === 0 ? '今天' : st.nextCheckDays + '<small>天后</small>')) : '<small>暂无计划</small>';
      var k4sub = st.nextCheckDate ? ('复诊日期：' + st.nextCheckDate) : '可在「设置」中添加复诊提醒';

      var dayRows = st.recentDays.length
        ? st.recentDays.map(function (r) {
            return '<button type="button" class="mm-tl-row" data-mm-go="trend"><span class="mm-tl-dot"></span><span class="mm-tl-date">' + esc(r.day) + '</span><span class="mm-tl-count">' + r.count + ' 条记录 →</span></button>';
          }).join('')
        : '<div class="mm-empty-line">还没有历史记录足迹，从录入或上传报告开始。</div>';

      panel.innerHTML =
        '<div class="mm-kpi-grid">' +
          '<div class="mm-kpi" style="--kpi-color:#319d84"><div class="mm-kpi-top"><span>跟踪指标</span><span class="mm-kpi-ico"><svg viewBox="0 0 24 24"><path d="M3 16l5-5 4 4 8-9"/></svg></span></div><div class="mm-kpi-val">' + st.totalMetrics + '<small>项</small></div><div class="mm-kpi-sub">' + esc(k1sub) + '</div></div>' +
          '<div class="mm-kpi" style="--kpi-color:#d99a2b"><div class="mm-kpi-top"><span>今日用药确认</span><span class="mm-kpi-ico"><svg viewBox="0 0 24 24"><rect x="3" y="9" width="18" height="6" rx="3"/></svg></span></div><div class="mm-kpi-val">' + k2val + '</div><div class="mm-kpi-sub">' + esc(k2sub) + '</div><div class="mm-mini-bar"><span style="width:' + medPct + '%"></span></div></div>' +
          '<div class="mm-kpi" style="--kpi-color:#6f5fb0"><div class="mm-kpi-top"><span>睡眠与报告档案</span><span class="mm-kpi-ico"><svg viewBox="0 0 24 24"><path d="M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z"/></svg></span></div><div class="mm-kpi-val">' + k3val + '</div><div class="mm-kpi-sub">' + esc(k3sub) + '</div></div>' +
          '<div class="mm-kpi" style="--kpi-color:#4d8fd6"><div class="mm-kpi-top"><span>下次复诊</span><span class="mm-kpi-ico"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg></span></div><div class="mm-kpi-val">' + k4val + '</div><div class="mm-kpi-sub">' + esc(k4sub) + '</div></div>' +
        '</div>' +
        '<div class="mm-two-col">' +
          '<div class="mm-panel">' +
            '<div class="mm-panel-h"><span>指标状态构成</span><small>按各指标最近一次结果</small></div>' +
            '<div class="mm-stack-bar">' +
              '<span style="width:' + np + '%;background:var(--normal)" title="正常 ' + n + '"></span>' +
              '<span style="width:' + wp + '%;background:var(--warn)" title="预警 ' + w + '"></span>' +
              '<span style="width:' + ap + '%;background:var(--abnormal)" title="异常 ' + a + '"></span>' +
            '</div>' +
            '<div class="mm-legend">' +
              '<div class="mm-leg-item"><span class="mm-dot" style="background:var(--normal)"></span><div class="mm-leg-txt"><b>' + n + '</b><small>正常 · ' + np + '%</small></div></div>' +
              '<div class="mm-leg-item"><span class="mm-dot" style="background:var(--warn)"></span><div class="mm-leg-txt"><b>' + w + '</b><small>预警 · ' + wp + '%</small></div></div>' +
              '<div class="mm-leg-item"><span class="mm-dot" style="background:var(--abnormal)"></span><div class="mm-leg-txt"><b>' + a + '</b><small>异常 · ' + ap + '%</small></div></div>' +
            '</div>' +
            '<div class="mm-foot-note">仅对已录入指标做客观区间归类展示，不构成任何疾病诊断或治疗建议；如有不适请及时就医。</div>' +
          '</div>' +
          '<div class="mm-panel">' +
            '<div class="mm-panel-h"><span>近期记录足迹</span><button type="button" class="mm-link-btn" data-mm-go="trend">查看趋势 →</button></div>' +
            '<div class="mm-tl">' + dayRows + '</div>' +
          '</div>' +
        '</div>';

      // Event delegation for navigation inside panel (re-bind once via panel onclick)
      if (!panel.dataset.bound) {
        panel.dataset.bound = '1';
        panel.addEventListener('click', function (ev) {
          var t = ev.target;
          while (t && t !== panel && !(t.getAttribute && t.getAttribute('data-mm-go'))) t = t.parentNode;
          if (t && t !== panel) {
            var target = t.getAttribute('data-mm-go');
            var nav = document.querySelector('.nav-item[data-view="' + target + '"]');
            if (nav) nav.click();
          }
        });
      }
    });
  }


  /* ---------------- About & Open-Source card on Settings page ---------------- */
  function mountAboutCard() {
    safe(function () {
      var stView = document.getElementById('view-settings');
      if (!stView || document.getElementById('mm-about-card')) return;
      var card = document.createElement('div');
      card.id = 'mm-about-card';
      card.className = 'panel mm-about-card';
      card.innerHTML =
        '<div class="mm-about-head">' +
          '<img src="img/logo.png" alt="体鉴" class="mm-about-logo" />' +
          '<div><div class="mm-about-title">体鉴 Metamarker <span class="mm-about-ver">开源社区版 · v2.0.0</span></div>' +
          '<div class="mm-about-badges"><span>完全免费开源</span><span>MIT License</span><span>100% 本机离线 · 零上传</span></div></div>' +
        '</div>' +
        '<p class="mm-about-p">本软件为开源社区项目，不设任何付费墙、内购或广告。你的全部健康档案数据只保存在本机浏览器本地存储（或密码锁加密数据）中，不上传任何服务器。</p>' +
        '<div class="mm-about-links">' +
          '<div><b>开发者 GitHub：</b><span class="mm-mono">https://github.com/EricKalman</span>（@EricKalman）</div>' +
          '<div style="margin-top:5px"><b>开源仓库地址：</b><span class="mm-mono">https://github.com/EricKalman/metamarker</span></div>' +
        '</div>' +
        '<div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn sm" id="mm-copy-repo">复制开源仓库链接</button>' +
          '<button type="button" class="btn ghost sm" id="mm-copy-author">复制作者 GitHub</button>' +
        '</div>' +
        '<details class="mm-about-det" style="margin-top:12px"><summary>开源许可与第三方组件声明</summary>' +
          '<p class="muted small">本项目主体以 MIT License 开源。内嵌第三方开源组件包括：Apache ECharts、PDF.js、Tesseract.js / OCR 模型、PaddleOCR 模型（Apache License 2.0）；html2canvas、jsPDF、ONNX Runtime Web（MIT License）；安卓原生端使用 Vosk（Apache License 2.0）与 JNA（本项目按 Apache License 2.0 条款使用）。完整声明见开源仓库 THIRD_PARTY_NOTICES.md。</p>' +
        '</details>' +
        '<details class="mm-about-det" style="margin-top:8px"><summary>医疗与免责声明</summary>' +
          '<p class="muted small">本工具仅用于个人健康数据记录与客观趋势展示，<b>不具备医疗诊断功能，不提供任何诊疗或用药建议</b>。参考区间为通用范围（可自定义），个体情况存在差异；用药提醒仅为时间提醒工具，请严格遵医嘱服药。任何身体不适请及时前往正规医疗机构就诊。</p>' +
        '</details>';

      stView.appendChild(card);

      function copyTxt(t) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(t).then(function () { alert('已复制：' + t); }, function () { prompt('请手动复制：', t); });
        } else {
          prompt('请手动复制：', t);
        }
      }
      card.querySelector('#mm-copy-repo').onclick = function () { copyTxt('https://github.com/EricKalman/metamarker'); };
      card.querySelector('#mm-copy-author').onclick = function () { copyTxt('https://github.com/EricKalman'); };
    });
  }

  function init() {
    enhanceNavIcons();
    mountThemeButtons();
    mountAboutCard();
    renderInsight();

    // Watch #dash-sub text updates (app rewrites #dash-sub on every dashboard refresh) — zero polling!
    safe(function () {
      var sub = document.getElementById('dash-sub');
      if (sub && typeof MutationObserver !== 'undefined') {
        var timer = null;
        var mo = new MutationObserver(function () {
          clearTimeout(timer);
          timer = setTimeout(function () { enhanceNavIcons(); renderInsight(); syncThemeBtns(); }, 220);
        });
        mo.observe(sub, { childList: true, characterData: true, subtree: true });
      }
    });
    // Also refresh icons after route changes (cheap, throttled)
    safe(function () {
      var nav = document.getElementById('nav');
      if (nav) nav.addEventListener('click', function () {
        setTimeout(function () { enhanceNavIcons(); renderInsight(); }, 350);
      });
    });
    // Theme changes from settings dropdown update icon on our quick buttons
    safe(function () {
      var sel = document.getElementById('s-theme');
      if (sel) sel.addEventListener('change', function () { setTimeout(syncThemeBtns, 200); });
    });
  }

  // Bootstrap after app scripts have booted; also retry until dashboard DOM exists
  var tries = 0;
  function tryInit() {
    tries++;
    if (document.getElementById('view-dashboard') && global.MT && global.MT.store) {
      init();
    } else if (tries < 40) {
      setTimeout(tryInit, 250);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(tryInit, 100); });
  else setTimeout(tryInit, 100);
})(window);
