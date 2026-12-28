/* =========================================================================
 * MetaboTrack - 界面与交互
 * ========================================================================= */
(function (global) {
  'use strict';

  var S = global.MT.store;
  var LV = { normal: '正常', warn: '预警', abnormal: '异常' };

  var state = {
    view: 'dashboard',
    entryMode: 'single',
    group: 'body',
    metric: 'weight',
    numBuf: '',
    entrySys: '',
    metricSearch: '',
    trendMetric: null,
    trendRange: 90,
    trendMode: 'single',
    cmpA: 'weight', cmpB: 'fbg',
    reportRange: '',
    cmpDateA: '', cmpDateB: ''   /* v1.6.0 两报告对比时点 */
  };

  /* ---------------- 工具 ---------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function nowTime() { var d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function fmtDateShort(iso) { return String(iso).slice(5, 10).replace('-', '/'); }
  function greet() {
    var h = new Date().getHours();
    if (h < 5 || h >= 23) return '夜深了';
    if (h < 11) return '早上好';
    if (h < 13) return '中午好';
    if (h < 18) return '下午好';
    return '晚上好';
  }
  function fmtDateCN(d) {
    d = d ? new Date(d) : new Date();
    var wd = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 · 星期' + wd;
  }
  /* 仪表盘 Hero 的"有逼格"短句：依时段与指标状态给出克制、贴合的祝福/建议 */
  function elegantPhrase(greetWord, ctx) {
    var bank = {
      '夜深了': ['万籁俱寂，把明天交给睡眠。', '深夜的安静，是身体最好的修复剂。', '灯熄灭之后，身体才开始真正的工作。'],
      '早上好': ['新的一天，先和自己的身体打个招呼。', '清晨的光，值得被认真对待。', '把昨晚的疲惫，留给昨天的自己。'],
      '中午好': ['饭后来一杯温水，给代谢一点余地。', '午间的从容，从好好吃饭开始。', '此刻的安稳，是身体给的回礼。'],
      '下午好': ['午后的倦意，是身体在提醒你慢下来。', '把进度交给时间，把节奏留给自己。', '不疾不徐，身体自会给出答案。'],
      '晚上好': ['夜色渐浓，今天的坚持身体都记得。', '收工之前，先给身体一个喘息。', '今天的风吹过，明天又是新的刻度。']
    };
    var pool = bank[greetWord] || bank['下午好'];
    if (ctx.abn) return '有 ' + ctx.abn + ' 项指标亮起红灯，别急，我们一步步来。';
    if (ctx.warn) return '有 ' + ctx.warn + ' 项指标在预警，留意最近的饮食与作息。';
    if (!ctx.items) return '一切尚未开始，而开始本身就很珍贵。';
    var idx = (new Date().getDate() + pool.length) % pool.length;
    return pool[idx];
  }

  var toastTimer = null;
  function toast(msg, kind) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    /* 先摘掉 show 触发重排，保证连续弹出的动画每次都能重播；kind 单独管理，不清掉其它类 */
    t.classList.remove('show');
    t.classList.remove('error'); t.classList.remove('ok');
    if (kind) t.classList.add(kind);
    void t.offsetWidth;                    /* 强制 reflow，重启动画 */
    t.classList.add('show');
    clearTimeout(toastTimer);
    /* 自动消失：到点摘掉 show；再兜底 400ms 后彻底清理（防 transition 被打断残留） */
    toastTimer = setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { t.classList.remove('error'); t.classList.remove('ok'); }, 400);
    }, 2600);
  }

  var _modalCloseTimer = 0;
  function modal(html) {
    var box = $('#modal-box');
    if (_modalCloseTimer) { clearTimeout(_modalCloseTimer); _modalCloseTimer = 0; }
    box.classList.remove('closing');
    box.innerHTML = html;
    $('#modal').hidden = false;
  }
  /* v1.8.1：关闭前播对称出场动画（Apple 出入场对称），210ms 后真正隐藏 */
  function closeModal() {
    /* v1.9.0：语音弹窗被 Esc / 点遮罩关闭时停麦（旧版只停了取消按钮，
     * 用户按 Esc 关弹窗 → 麦克风指示灯常亮，直到下一次识别才停）。 */
    try { if (global.MT.OCR && global.MT.OCR.stopVoiceSession) global.MT.OCR.stopVoiceSession(); } catch (e) { }
    var box = $('#modal-box');
    if (box && !$('#modal').hidden) {
      box.classList.add('closing');
      if (_modalCloseTimer) clearTimeout(_modalCloseTimer);
      _modalCloseTimer = setTimeout(function () {
        _modalCloseTimer = 0;
        box.classList.remove('closing');
        $('#modal').hidden = true;
      }, 210);
    } else if ($('#modal')) {
      $('#modal').hidden = true;
    }
  }

  /* 通用确认弹窗（v1.5.0）：疾病档案 / 药品删除等破坏性操作使用
   * v1.9.0：改走 modal()/closeModal()（旧版直接改 innerHTML + hidden，
   * 绕过 _modalCloseTimer 竞态保护——快速连续开关时出场动画类残留）。 */
  function confirmDlg(title, msg, onOk, okText) {
    modal(
      '<h3>' + esc(title) + '</h3>' +
      '<p class="muted" style="line-height:1.8">' + esc(msg) + '</p>' +
      '<div class="row end" style="margin-top:16px">' +
      '<button class="btn ghost" id="cf-no">取消</button>' +
      '<button class="btn danger" id="cf-yes">' + esc(okText || '确认删除') + '</button></div>');
    $('#cf-no').onclick = closeModal;
    $('#cf-yes').onclick = function () {
      closeModal();
      try { onOk(); } catch (e) { }
    };
  }
  var confirmBox = confirmDlg;   /* 别名（v1.6.0 密码锁等复用） */

  /* ---------------- 主题 ---------------- */
  function resolveTheme() {
    var p = S.prefs().theme || 'auto';
    if (p === 'auto') {
      return (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    }
    return p;
  }
  function applyTheme() {
    var t = resolveTheme();
    document.documentElement.setAttribute('data-theme', t);
    /* 主题氛围粒子背景（v1.4.3）：跟随主题切换行为，reduced-motion 时内部自动禁用 */
    if (global.MT.ambient) {
      try {
        /* v1.6.0：先应用用户设置的强度档位，再套用主题 */
        var lv = S.prefs().particles;
        if (lv && global.MT.ambient.setLevel) global.MT.ambient.setLevel(lv);
        global.MT.ambient.apply(t);
      } catch (e) { }
    }
  }
  /* 老年人模式：整体放大 + 高对比 + 更醒目导航（保留全部功能），通过根元素属性切换 CSS */
  function isElder() { return !!(S.prefs() && S.prefs().elder); }
  function applyElder(on) {
    var v = (on === undefined) ? isElder() : !!on;
    if (v) document.documentElement.setAttribute('data-elder', '1');
    else document.documentElement.removeAttribute('data-elder');
    var bar = document.getElementById('elder-bar');
    if (bar) bar.hidden = !v;
    /* v1.8.0 深度适配：老年模式自动降级粒子（省电 + 减少视觉干扰），退出恢复用户档位 */
    try {
      if (global.MT.ambient && global.MT.ambient.setLevel) {
        if (v) {
          var cur = S.prefs().particles || 'medium';
          if (cur === 'high' || cur === 'medium') global.MT.ambient.setLevel('low');
        } else {
          global.MT.ambient.setLevel(S.prefs().particles || 'medium');
        }
        if (S.prefs().particles !== 'off') global.MT.ambient.apply(resolveTheme());
      }
    } catch (e) { }
  }
  global.MT.ui = {
    theme: resolveTheme, toast: toast, isElder: isElder, applyElder: applyElder,
    modal: modal, closeModal: closeModal, confirm: confirmDlg
  };

  function appVersion() {
    return (global.MT.report && global.MT.report.APP_VERSION) || '1.0.0';
  }
  function appName() {
    return (global.MT.report && global.MT.report.APP_NAME) || 'Metamarker';
  }

  /* 开源许可与版权声明（保留原作者版权） */
  var LICENSES = [
    ['Apache ECharts', 'Apache License 2.0', '© Apache Software Foundation'],
    ['html2canvas', 'MIT License', '© Niklas von Hertzen'],
    ['jsPDF', 'MIT License', '© James Hall and contributors'],
    ['PDF.js (pdfjs-dist)', 'Apache License 2.0', '© Mozilla Foundation'],
    ['Tesseract.js', 'Apache License 2.0', '© Tesseract.js contributors'],
    ['tesseract.js-core', 'Apache License 2.0', '© Tesseract.js contributors'],
    ['tessdata（chi_sim / eng 语言包）', 'Apache License 2.0', '© Tesseract OCR contributors'],
    ['PP-OCRv3 检测/识别模型（经 RapidOCR 转换）', 'Apache License 2.0', '© PaddlePaddle（PaddleOCR）与 RapidAI（RapidOCR）'],
    ['onnxruntime-web（ort.min.js）', 'MIT License', '© Microsoft Corporation'],
    ['.NET 7 / Microsoft WebView2', 'MIT License', '© Microsoft Corporation'],
    ['HarmonyOS ArkWeb / OpenHarmony', 'Apache License 2.0', '© Huawei / OpenHarmony 社区'],
    ['Vosk 离线语音识别（vosk-android 0.3.45 / libvosk）', 'Apache License 2.0', '© Alpha Cephei Inc.（alphacep/vosk-api）'],
    ['vosk-model-small-cn-0.22 中文语音模型', 'Apache License 2.0', '© Alpha Cephei Inc.'],
    ['JNA（Java Native Access，libjnidispatch）', 'Apache License 2.0 / LGPL 2.1 双许可', '© JNA 贡献者（Todd Fast 等）'],
    ['Kotlin 标准库与协程（kotlin-stdlib / kotlinx-coroutines）', 'Apache License 2.0', '© JetBrains s.r.o. 及协程贡献者'],
    ['Material Design 3（通知与提醒设计规范）', 'Apache License 2.0', '© The Android Open Source Project（设计规范参考）'],
    ['Liquid Glass 视觉设计参考（kevinbism/liquid-glass-effect）', 'MIT License', '© kevinbism（仅借鉴 CSS 手法，未直接捆绑代码）'],
    ['Material Design 折叠态顶部栏规范（Android edge-to-edge）', 'Apache License 2.0', '© The Android Open Source Project（设计规范参考）'],
    ['Apple Human Interface Guidelines · Materials（磨砂玻璃材质）', '设计规范参考', '© Apple Inc.（仅设计参考，未使用其代码与资源）'],
    ['Apple Human Interface Guidelines · Motion（sheet 弹簧参数：阻尼 0.8 / 响应 0.3s，WWDC 流体交互）', '设计规范参考', '© Apple Inc.（仅参数参考，实现为自研 CSS）'],
    ['Material Design 3 · Focus states & Navigation bar（焦点环与导航指示条规范）', 'Apache License 2.0', '© The Android Open Source Project（设计规范参考）'],
    ['Sadeh et al. (1994) 体动记录睡眠/觉醒判别算法（sleep-algo.js 睡眠/觉醒判别采用）', '学术文献方法', '© Sadeh A, Sharkey KM, Carskadon MA. Sleep. 1994;17(3):201-207'],
    ['Cole-Kripke (1992) 体动记录睡眠/觉醒判别算法（sleep-algo.js 双算法表决采用）', '学术文献方法', '© Cole RJ, Kripke DF, et al. Sleep. 1992;15(5):461-469'],
    ['Webster (1982) 睡眠重评分规则（sleep-algo.js 平滑采用）', '学术文献方法', '© Webster JB, et al. Behavior Research Methods & Instrumentation. 1982'],
    ['Borbély (1982) 睡眠双过程模型（sleep-algo.js 分期采用）', '学术文献方法', '© Borbély AA. Human Neurobiology. 1982;1(3):195-204']
  ];
  function renderLicenses() {
    var el = $('#licenses'); if (!el) return;
    el.innerHTML = LICENSES.map(function (l) {
      return '<div class="lic-row"><b>' + esc(l[0]) + '</b><span class="lic-sp">' + esc(l[1]) + '</span>' +
        '<span class="muted small">' + esc(l[2]) + '</span></div>';
    }).join('') +
    '<p class="muted small" style="margin-top:8px">以上项目版权归其各自作者所有。Apache-2.0 与 MIT 许可均要求保留版权与许可声明；完整许可文本请参见各项目官方仓库。</p>';
  }

  /* 某个指标"越低越好"还是"越高越好" */
  function betterHigh(key) {
    var zs = global.MT.zonesFor(key, S.profile());
    if (!zs || !zs.length) return false;
    return zs[0].level === 'abnormal';
  }

  /* ---------------- 路由 ---------------- */
  /* v1.8.2 容错：渲染出错只影响当前页 —— 上报错误码 + toast，并回落仪表盘；
   * 全局兜底（横幅/恢复面板）由 index.html 的运行期监听负责，两层互不干扰。 */
  function go(view) {
    state.view = view;
    $$('.nav-item').forEach(function (b) { b.classList.toggle('active', b.dataset.view === view); });
    $$('.view').forEach(function (v) { v.hidden = (v.id !== 'view-' + view); });
    $('#main').scrollTop = 0;
    var fell = false;
    try {
      if (view === 'dashboard') renderDashboard();
      if (view === 'entry') renderEntry();
      if (view === 'trend') renderTrend();
      if (view === 'body') { MT.Body.render($('#body-root')); if (MT.Library) MT.Library.render($('#library-root')); }
      if (view === 'sleep') { MT.Sleep.render($('#sleep-root')); }
      if (view === 'health') { MT.Health.render($('#health-root')); MT.Health.bindView('health'); }
      /* v1.5.0：疾病档案库 / 用药提醒 */
      if (view === 'disease') { if (MT.Disease) MT.Disease.render($('#disease-root')); }
      if (view === 'meds') {
        if (MT.Meds) MT.Meds.render($('#meds-root'));
        if (MT.Health) MT.Health.bindView('meds');   /* 让运动页的定时器停掉 */
      }
      /* v1.8.0：临床词典 / 公式计算器（v1.8.1 收进工具抽屉，仍是独立视图） */
      if (view === 'dict') { if (MT.Dict) MT.Dict.render($('#dict-root')); }
      if (view === 'calc') { if (MT.Calc) MT.Calc.render($('#calc-root')); }
      /* v1.8.1：年度总结并入身体档案页 Tab（body 页内切换，不再独立路由）；
         批量识别 / 跨格式导入并入录入页（弹层承载）；病历摘要并入报告页按钮 */
      if (view !== 'meds' && MT.Meds) MT.Meds.stopTicker();
      if (view === 'report') { renderReport(); }
      if (view === 'settings') renderSettings();
    } catch (e) {
      fell = true;
      try { if (global.MT.err && global.MT.err.toastErr) global.MT.err.toastErr('E0001', e); } catch (e2) { }
      try { console.warn('[MT:render]', e); } catch (e3) { }
    }
    /* 当前页炸了 → 回落仪表盘（防递归：仅当不是从仪表盘本身炸出来） */
    if (fell && view !== 'dashboard' && !go._rec) {
      go._rec = true;
      try { go('dashboard'); } catch (e) { }
      go._rec = false;
    }
  }

  /* 通知点击 → 跳转指定模块（安卓 MedReminder 的 PendingIntent 带 goto=meds） */
  global.__mtGo = function (view) {
    try {
      var nav = document.querySelector('.nav-item[data-view="' + view + '"]');
      if (nav) nav.click();
      else go(view);
    } catch (e) { }
  };

  /* =======================================================================
   *  仪表盘
   * ===================================================================== */
  function renderDashboard() {
    var items = S.dashboardItems();
    var abn = items.filter(function (i) { return i.status.level === 'abnormal'; });
    var warn = items.filter(function (i) { return i.status.level === 'warn'; });
    var last = S.sorted().length ? S.sorted()[S.sorted().length - 1] : null;

    $('#dash-sub').textContent = '共 ' + S.all().length + ' 条记录 · 覆盖 ' +
      (S.sorted().length ? String(S.sorted()[0].date).slice(0, 10) + ' 至 ' + String(S.sorted()[S.sorted().length - 1].date).slice(0, 10) : '—');

    /* Hero 问候 + 有逼格的短句 */
    var prof = S.profile();
    var phrase = elegantPhrase(greet(), { abn: abn.length, warn: warn.length, items: items.length });
    var nextStep;
    if (items.length === 0) nextStep = '录入第一条指标，开始记录你的身体变化';
    else if (abn.length) nextStep = '有 ' + abn.length + ' 项指标异常，建议就医咨询';
    else if (warn.length) nextStep = '有 ' + warn.length + ' 项指标预警，留意最近的饮食与作息';
    else nextStep = '各项指标都在正常范围内，继续保持';
    $('#hero').innerHTML =
      '<div class="hero-greet">' + greet() + (prof.name ? '，' + esc(prof.name) : '') + '</div>' +
      '<div class="hero-date">' + fmtDateCN() + (items.length ? ' · 已记录 ' + S.all().length + ' 条' : ' · 暂无记录') + '</div>' +
      '<div class="hero-phrase">“' + esc(phrase) + '”</div>' +
      '<div class="hero-next">🌿 下一步：<b>' + esc(nextStep) + '</b></div>';

    /* 身体档案快捷访问 */
    var bq = $('#body-quick');
    if (bq) {
      var html = MT.Body.quickHTML();
      bq.innerHTML = html; bq.hidden = !html;
      MT.Body.bindQuick(bq);
    }

    /* 老年人模式：常用大按钮（更大的点击目标、文字标签，不用小图标） */
    var eq = $('#elder-quick');
    if (eq) {
      if (isElder()) {
        eq.hidden = false;
        eq.innerHTML = '<div class="elder-quick">' +
          '<button class="eq-btn" data-go="entry"><b>＋</b><span>录入数据</span></button>' +
          '<button class="eq-btn" data-go="body"><b>📄</b><span>上传报告</span></button>' +
          '<button class="eq-btn" data-go="trend"><b>📈</b><span>看趋势</span></button>' +
          '<button class="eq-btn" data-go="report"><b>🖨️</b><span>生成报告</span></button>' +
          '<button class="eq-btn" data-go="sleep"><b>🌙</b><span>睡眠</span></button>' +
          '<button class="eq-btn" data-go="settings"><b>⚙️</b><span>设置</span></button>' +
          '</div>' +
          /* v1.8.0 深度适配：TTS 朗读今日概况 + 子女协助卡 */
          '<div class="elder-quick" style="margin-top:10px">' +
          '<button class="eq-btn eq-tts" data-tts-stop data-tts-label="🔊 朗读今日概况">🔊 朗读今日概况</button>' +
          '<button class="eq-btn" id="eq-assist"><b>👨‍👩‍👧</b><span>子女协助卡</span></button>' +
          '</div>';
        var ttsBtn = eq.querySelector('[data-tts-stop]');
        if (ttsBtn) ttsBtn.onclick = function () {
          if (global.MT.Elder) {
            if (global.MT.Elder.isSpeaking()) { global.MT.Elder.stop(); return; }
            global.MT.Elder.speak(global.MT.Elder.dashboardText());
          }
        };
        var assistBtn = $('#eq-assist');
        if (assistBtn) assistBtn.onclick = function () {
          if (global.MT.Elder && global.MT.Elder.assistCard) global.MT.Elder.assistCard();
        };
      } else { eq.hidden = true; eq.innerHTML = ''; }
    }

    /* v1.8.4：统计 2×2 / 一行四格均分（旧版"三上一下"难看）；
       语音录入并入「录入 / 语音 / 上传」三联操作行，不再单独悬着 */
    $('#today-card').innerHTML =
      '<div class="today"><div class="today-stats">' +
      '<div class="today-stat"><b>' + S.todayCount() + '</b><span>今日已录入</span></div>' +
      '<div class="today-stat"><b>' + (last ? fmtDateShort(last.date) : '—') + '</b><span>最近记录</span></div>' +
      '<div class="today-stat"><b style="color:var(--abnormal)">' + abn.length + '</b><span>异常指标</span></div>' +
      '<div class="today-stat"><b style="color:var(--warn)">' + warn.length + '</b><span>预警指标</span></div>' +
      '</div><div class="today-actions">' +
      '<button class="btn primary" data-go="entry">＋ 录入数据</button>' +
      '<button class="btn" id="dash-voice" title="说出指标名称与数值，自动识别录入">🎤 语音录入</button>' +
      '<button class="btn" data-go="body">📄 上传报告</button>' +
      '</div></div>';

    /* 告警 */
    var ah = '';
    items.forEach(function (it) {
      var hi = betterHigh(it.key);
      if (it.alert && it.status.level !== 'normal') {
        var unit = S.unitFor(it.key);
        ah += '<div class="alert ' + (it.metric.stealth ? 'stealth' : it.status.level) + '">' +
          '<span class="a-ico">' + (it.metric.stealth ? '👁' : (it.status.level === 'abnormal' ? '⚠' : '●')) + '</span>' +
          '<div><b>' + esc(it.metric.name) + ' 连续 3 次上升</b>，当前 ' +
          global.MT.format(it.key, it.alert.current.value, unit) +
          '（' + LV[it.status.level] + '区间）。建议关注饮食与运动，并考虑就医咨询。</div></div>';
      } else if (it.firstTime) {
        ah += '<div class="alert ' + (it.metric.stealth ? 'stealth' : it.status.level) + '">' +
          '<span class="a-ico">◷</span><div><b>' + esc(it.metric.name) + ' 首次超出参考范围</b>（' +
          esc(it.status.label) + '）。' + esc(global.MT.reviewText(it.key)) + '</div></div>';
      } else if (it.metric.stealth && it.status.level !== 'normal') {
        ah += '<div class="alert stealth"><span class="a-ico">👁</span><div><b>' + esc(it.metric.name) + ' 提示胰岛素抵抗</b>（当前 ' +
          global.MT.format(it.key, it.latest.value, S.unitFor(it.key)) + '）。这是"隐形风险"指标，常早于血糖异常出现，' +
          '建议结合腰围、血脂、血压一起评估并咨询医生。</div></div>';
      }
    });
    $('#alerts').innerHTML = ah;
    $('#alerts-wrap').hidden = (ah.trim() === '');
    $('#alerts-sub').textContent = (abn.length ? abn.length + ' 项异常' : '') +
      (abn.length && warn.length ? ' · ' : '') + (warn.length ? warn.length + ' 项预警' : '');

    /* 卡片 */
    if (global.echarts) {
      $$('[data-spark]').forEach(function (el) {
        try { global.echarts.dispose(el); } catch (e) { }
      });
    }
    $('#dash-empty').hidden = items.length > 0;
    $('#dash-cards').hidden = items.length === 0;
    var h = '';
    items.forEach(function (it) {
      var unit = S.unitFor(it.key);
      var dv = it.prev ? it.latest.value - it.prev.value : null;
      var cls = 'flat', dtxt = '—';
      if (dv !== null) {
        var good = betterHigh(it.key) ? dv > 0 : dv < 0;
        cls = Math.abs(dv) < 1e-9 ? 'flat' : (good ? 'down' : 'up');
        dtxt = (dv > 0 ? '↑ ' : (dv < 0 ? '↓ ' : '')) +
          global.MT.formatNum(it.key, Math.abs(dv), unit) + ' ' + unit;
      }
      /* 指标目标管理：有目标值的指标展示进度条（仅数值展示，不给达标方案） */
      var tgtHtml = '';
      var tgt = (it.metric.targetAble && S.profile().targets) ? S.profile().targets[it.key] : null;
      if (tgt !== null && tgt !== undefined && tgt !== '' && !isNaN(Number(tgt))) {
        tgt = Number(tgt);
        var cur = it.latest.value;
        /* 方向：betterHigh=高值异常（如血压血脂），数值越接近 0 越好 → 目标为上限；
           否则（如体重、HbA1c）目标为下限，达到或越过即 100% */
        var hiBad = betterHigh(it.key);
        var pct, gap;
        if (hiBad) {
          /* 上限型：当前 ≤ 目标 → 已达标；超出越多进度越低 */
          pct = tgt > 0 ? Math.round((tgt / cur) * 100) : 0;
          gap = cur - tgt;
        } else {
          /* 下限型：当前 ≥ 目标 → 已达标 */
          pct = cur > 0 ? Math.round((cur / tgt) * 100) : 0;
          gap = tgt - cur;
        }
        if (pct < 0) pct = 0; if (pct > 100) pct = 100;
        var reached = hiBad ? cur <= tgt : cur >= tgt;
        var gapAbs = Math.abs(gap);
        tgtHtml = '<div class="card-target">' +
          '<div class="ct-row"><span class="ct-label">🎯 目标 ' +
          global.MT.formatNum(it.key, tgt, unit) + ' ' + esc(unit) + '</span>' +
          '<span class="ct-pct ' + (reached ? 'ok' : '') + '">' + (reached ? '已达标' : pct + '%') + '</span></div>' +
          '<div class="ct-bar"><i class="' + (reached ? 'full' : '') + '" style="width:' + pct + '%"></i></div>' +
          (reached ? '' : '<div class="ct-gap">距目标还差 ' + global.MT.formatNum(it.key, gapAbs, unit) + ' ' + esc(unit) + '</div>') +
          '</div>';
      }
      h += '<div class="card ' + it.status.level + '" data-key="' + it.key + '">' +
        '<div class="card-top"><div class="card-name">' + (it.metric.icon || '') + ' ' + esc(it.metric.name) + '</div>' +
        '<span class="badge ' + it.status.level + '">' + esc(it.status.label) + '</span></div>' +
        '<div class="card-val">' + global.MT.formatNum(it.key, it.latest.value, unit) +
        '<span class="u">' + esc(unit) + '</span></div>' +
        '<div class="card-delta ' + cls + '">' + (it.prev ? dtxt + ' 较上次' : '首次记录') + '</div>' +
        tgtHtml +
        '<div class="card-spark" data-spark="' + it.key + '"></div>' +
        '<div class="card-foot"><span>' + fmtDateShort(it.latest.date) + '</span>' +
        '<span>' + it.count + ' 条' + (it.metric.derived ? ' · 计算值' : '') + '</span></div>' +
        '</div>';
    });
    $('#dash-cards').innerHTML = h;
    $('#cards-label').hidden = items.length === 0;
    $('#cards-sub').textContent = items.length ? items.length + ' 项指标' : '';
    items.forEach(function (it) {
      var el = $('[data-spark="' + it.key + '"]');
      /* 老年人模式下 .card-spark 为 display:none，跳过初始化避免 0 尺寸画布 */
      if (el && el.offsetParent !== null) global.MT.charts.sparkline(el, it.spark, { theme: resolveTheme(), color: it.status.level === 'normal' ? undefined : global.MT.charts.levelColor(resolveTheme(), it.status.level) });
    });
  }

  /* =======================================================================
   *  录入
   * ===================================================================== */
  var nonDerived = null;
  function entryMetrics() {
    if (!nonDerived) nonDerived = global.MT.METRICS.filter(function (m) { return !m.derived; });
    return nonDerived;
  }

  function renderEntry() {
    $('#entry-single').hidden = state.entryMode !== 'single';
    $('#entry-batch').hidden = state.entryMode !== 'batch';
    $$('#entry-mode .seg-i').forEach(function (b) { b.classList.toggle('active', b.dataset.mode === state.entryMode); });
    if (state.entryMode === 'single') renderEntrySingle(); else renderEntryBatch();
    renderRecent();
  }

  function renderEntrySingle() {
    /* 分组标签 */
    var gh = global.MT.GROUPS.map(function (g) {
      return '<button class="tab-pill' + (g.key === state.group ? ' active' : '') + '" data-group="' + g.key + '">' +
        g.icon + ' ' + g.name + '</button>';
    }).join('');
    $('#group-tabs').innerHTML = gh;

    var q = (state.metricSearch || '').trim().toLowerCase();
    var all = entryMetrics();
    var list = q
      ? all.filter(function (m) { return (m.name + ' ' + m.key + ' ' + (m.desc || '')).toLowerCase().indexOf(q) >= 0; })
      : all.filter(function (m) { return m.group === state.group; });
    if (!list.length) list = all.filter(function (m) { return m.group === state.group; });
    if (list.length && !list.some(function (m) { return m.key === state.metric; })) state.metric = list[0].key;
    var ch = list.map(function (m) {
      var cur = S.latest(m.key);
      var st = cur ? global.MT.evaluate(m.key, cur.value, S.profile()) : null;
      var dot = st ? '<span class="dot" style="background:' + (st.level === 'normal' ? 'var(--normal)' : st.level === 'warn' ? 'var(--warn)' : 'var(--abnormal)') + '"></span>' : '';
      return '<button class="chip' + (m.key === state.metric ? ' active' : '') + '" data-metric="' + m.key + '">' + dot + esc(m.name) + '</button>';
    }).join('');
    $('#metric-chips').innerHTML = ch;
    var ms = $('#metric-search');
    if (ms && ms.value !== (state.metricSearch || '')) ms.value = state.metricSearch || '';

    var m = global.MT.metric(state.metric);
    $('#cur-metric-name').innerHTML = (m.icon || '') + ' ' + esc(m.name) +
      ' <span class="muted small">' + (m.desc || '') + '</span>';

    /* 所属身体系统（默认按项目自动归类，可手动覆盖） */
    var sysSel = $('#e-system');
    if (sysSel) {
      var autoSys = global.MT.systemOf(m.key);
      var autoObj = global.MT.system(autoSys);
      sysSel.innerHTML = '<option value="">自动归类（' + (autoObj ? autoObj.icon + ' ' + esc(autoObj.name) : '其他') + '）</option>' +
        global.MT.SYSTEMS.map(function (s) {
          return '<option value="' + s.id + '">' + s.icon + ' ' + esc(s.name) + '</option>';
        }).join('');
      sysSel.value = state.entrySys || '';
    }

    /* 单位切换 */
    var units = m.units.map(function (u) { return u.u; });
    var cur = S.unitFor(m.key);
    $('#unit-switch').innerHTML = units.map(function (u) {
      return '<button class="' + (u === cur ? 'active' : '') + '" data-unit="' + esc(u) + '">' + esc(u || '—') + '</button>';
    }).join('');

    if (!$('#e-date').value) $('#e-date').value = todayStr();
    if (!$('#e-time').value) $('#e-time').value = nowTime();
    updateFeedback();
  }

  function currentValue() {
    var v = parseFloat(state.numBuf);
    return isNaN(v) ? null : v;
  }

  function updateFeedback() {
    var m = global.MT.metric(state.metric);
    var unit = S.unitFor(m.key);
    var v = currentValue();
    var el = $('#entry-feedback');
    if (v === null) {
      el.innerHTML = '<span class="fb-muted">参考范围：' + esc(global.MT.refText(m.key, S.profile())) + ' ' + esc(unit) + '</span>';
      return;
    }
    var base = global.MT.toBase(m.key, v, unit);
    var prev = S.latest(m.key);
    var st = global.MT.evaluate(m.key, base, S.profile());
    var html = '';
    if (prev) {
      var dv = base - prev.value;
      var good = betterHigh(m.key) ? dv > 0 : dv < 0;
      var cls = Math.abs(dv) < 1e-9 ? 'fb-muted' : (good ? 'fb-ok' : 'fb-bad');
      html += '<span class="' + cls + '">' + (dv > 0 ? '比上次高 ' : (dv < 0 ? '比上次低 ' : '与上次持平 ')) +
        global.MT.formatNum(m.key, Math.abs(dv), unit) + ' ' + esc(unit) + '</span> · ';
    } else {
      html += '<span class="fb-muted">首次记录</span> · ';
    }
    var lcls = st.level === 'normal' ? 'fb-ok' : (st.level === 'warn' ? 'fb-warn' : 'fb-bad');
    html += '<span class="' + lcls + '">' + esc(st.label) + '</span>';
    if (m.plausible && (base < m.plausible[0] || base > m.plausible[1])) {
      html += ' · <span class="fb-bad">数值超出常见范围，请核对</span>';
    }
    if (m.key === 'weight' && S.profile().height) {
      var b = global.MT.computeDerived('bmi', { weight: base }, S.profile());
      if (b !== null) html += ' · <span class="fb-muted">BMI ' + b.toFixed(1) + '</span>';
    }
    if (m.key === 'fbg') {
      var f = S.latest('fins');
      if (f) {
        var homa = global.MT.computeDerived('homa_ir', { fbg: base, fins: f.value }, S.profile());
        if (homa !== null) html += ' · <span class="fb-muted">按最近一次胰岛素估算 HOMA-IR ' + homa.toFixed(2) + '</span>';
      } else {
        html += ' · <span class="fb-muted">同日录入空腹胰岛素可自动计算 HOMA-IR</span>';
      }
    }
    el.innerHTML = html;
  }

  function renderEntryBatch() {
    if (!$('#b-date').value) $('#b-date').value = todayStr();
    var h = '';
    global.MT.GROUPS.forEach(function (g) {
      var list = entryMetrics().filter(function (m) { return m.group === g.key; });
      if (!list.length) return;
      h += '<div class="panel-title" style="margin-top:12px">' + g.icon + ' ' + g.name + '</div>';
      list.forEach(function (m) {
        var unit = S.unitFor(m.key);
        h += '<div class="batch-item"><label><input type="checkbox" data-batch="' + m.key + '" />' +
          esc(m.name) + '</label>' +
          '<input type="text" inputmode="decimal" data-batch-in="' + m.key + '" placeholder="数值" />' +
          '<span class="u">' + esc(unit) + '</span></div>';
      });
    });
    $('#batch-list').innerHTML = h;
    $('#b-source').placeholder = '如：XX医院体检中心';
  }

  function renderRecent() {
    var rs = S.sorted().slice(-8).reverse();
    $('#recent-count').textContent = '（共 ' + S.all().length + ' 条）';
    if (!rs.length) { $('#recent-list').innerHTML = '<p class="muted small">暂无记录</p>'; return; }
    var h = '';
    rs.forEach(function (r) {
      var vs = [];
      for (var k in r.metrics) {
        var m = global.MT.metric(k); if (!m) continue;
        var st = global.MT.evaluate(k, r.metrics[k].value, S.profile());
        /* 每一项都可单独点击编辑 / 删除（报告解析结果解耦） */
        vs.push('<button class="rec-chip" style="color:var(--' + st.level + ')" ' +
          'data-edit="' + esc(r.id) + '|' + esc(k) + '" title="点击修改或删除这一项">' +
          esc(m.name) + ' <b>' + global.MT.format(k, r.metrics[k].value, S.unitFor(k)) + '</b></button>');
      }
      h += '<div class="rec"><div class="rec-l"><div class="rec-chips">' + vs.join('') + '</div>' +
        '<div class="rec-d">' + String(r.date).replace('T', ' ') + (r.source ? ' · ' + esc(r.source) : '') +
        (r.note ? ' · ' + esc(r.note) : '') + '</div></div>' +
        '<button class="btn sm ghost" data-del="' + esc(r.id) + '">删除整条</button></div>';
    });
    $('#recent-list').innerHTML = h;
    $('#recent-list').querySelectorAll('[data-edit]').forEach(function (b) {
      b.onclick = function () { editOneItem(b.dataset.edit); };
    });
  }

  /* ---------------- 单独编辑一条记录里的某一项 ---------------- */
  function editOneItem(idKey) {
    var p = String(idKey || '').split('|');
    var id = p[0], key = p[1];
    var r = S.findRecord(id);
    var m = global.MT.metric(key);
    if (!r || !m || !r.metrics[key]) { renderRecent(); return; }
    var unit = S.unitFor(key);
    var shown = global.MT.fromBase(key, r.metrics[key].value, unit);
    if (!isFinite(shown)) shown = r.metrics[key].value;
    var uopts = (m.units || []).map(function (u) {
      return '<option value="' + esc(u.u) + '"' + (u.u === unit ? ' selected' : '') + '>' + esc(u.u || '—') + '</option>';
    }).join('');
    $('#modal-box').innerHTML =
      '<h3>修改 ' + esc(m.name) + '</h3>' +
      '<p class="muted small">只修改这一项，同一条记录里的其他指标不受影响。</p>' +
      '<div class="form-row"><label>数值</label><input type="number" step="0.01" id="one-val" value="' + shown + '" />' +
      '<select id="one-unit">' + uopts + '</select></div>' +
      '<div class="row end"><button class="btn ghost" id="one-cancel">取消</button>' +
      '<button class="btn danger ghost" id="one-del">删除这一项</button>' +
      '<button class="btn primary" id="one-save">保存</button></div>';
    $('#modal').hidden = false;
    $('#one-cancel').onclick = function () { $('#modal').hidden = true; };
    $('#one-del').onclick = function () {
      if (!global.confirm('删除「' + m.name + '」这一项？同条记录的其他指标会保留。')) return;
      S.setRecordMetric(id, key, null);
      $('#modal').hidden = true;
      renderRecent(); renderDashboard();
      toast('已删除 ' + m.name, 'ok');
    };
    $('#one-save').onclick = function () {
      var v = parseFloat($('#one-val').value);
      if (isNaN(v)) { toast('请输入数值', 'error'); return; }
      var u = $('#one-unit').value;
      var base = global.MT.toBase(key, v, u);
      S.setRecordMetric(id, key, base, m.base);
      $('#modal').hidden = true;
      renderRecent(); renderDashboard();
      toast('已更新 ' + m.name, 'ok');
    };
  }

  /* =======================================================================
   *  趋势
   * ===================================================================== */
  function renderTrend() {
    $('#trend-single').hidden = state.trendMode !== 'single';
    $('#trend-compare').hidden = state.trendMode !== 'compare';
    var th = $('#trend-health'); if (th) th.hidden = state.trendMode !== 'health';
    $$('#trend-mode .seg-i').forEach(function (b) { b.classList.toggle('active', b.dataset.mode === state.trendMode); });
    if (state.trendMode === 'single') renderTrendSingle();
    else if (state.trendMode === 'compare') renderCompare();
    else renderTrendHealth();
  }

  function metricsWithData() {
    return global.MT.METRICS.filter(function (m) { return S.series(m.key).length > 0; });
  }

  function renderTrendSingle() {
    var withData = metricsWithData();
    if (!withData.length) {
      $('#trend-chips').innerHTML = '<p class="muted small">暂无数据，请先录入。</p>';
      $('#trend-chart').innerHTML = '';
      $('#trend-name').textContent = '—';
      $('#trend-datalist').innerHTML = '';
      $('#trend-ranges').innerHTML = '';
      return;
    }
    if (!state.trendMetric || !withData.some(function (m) { return m.key === state.trendMetric; })) {
      state.trendMetric = withData[0].key;
    }
    /* 分组 */
    var groups = global.MT.GROUPS.filter(function (g) {
      return withData.some(function (m) { return m.group === g.key; });
    });
    var m0 = global.MT.metric(state.trendMetric);
    $('#trend-group-tabs').innerHTML = groups.map(function (g) {
      return '<button class="tab-pill' + (g.key === m0.group ? ' active' : '') + '" data-tgroup="' + g.key + '">' +
        g.icon + ' ' + g.name + '</button>';
    }).join('');
    $('#trend-chips').innerHTML = withData.filter(function (m) { return m.group === m0.group; }).map(function (m) {
      return '<button class="chip' + (m.key === state.trendMetric ? ' active' : '') + '" data-tmetric="' + m.key + '">' + esc(m.name) + '</button>';
    }).join('');

    var ranges = [['7', '近1周'], ['30', '近1月'], ['90', '近3月'], ['180', '近6月'], ['0', '全部']];
    $('#trend-ranges').innerHTML = ranges.map(function (r) {
      return '<button class="chip' + (String(state.trendRange) === r[0] ? ' active' : '') + '" data-range="' + r[0] + '">' + r[1] + '</button>';
    }).join('');

    var all = S.series(state.trendMetric);
    var pts = state.trendRange > 0 ? all.filter(function (p) {
      return String(p.date).slice(0, 10) >= new Date(Date.now() - state.trendRange * 86400000).toISOString().slice(0, 10);
    }) : all;
    if (!pts.length) pts = all;

    var m = global.MT.metric(state.trendMetric);
    var unit = S.unitFor(state.trendMetric);
    var cur = pts.length ? pts[pts.length - 1] : null;
    var st = cur ? global.MT.evaluate(state.trendMetric, cur.value, S.profile()) : null;
    $('#trend-name').innerHTML = (m.icon || '') + ' ' + esc(m.name) +
      (st ? ' <span class="badge ' + st.level + '">' + esc(st.label) + '</span>' : '');
    $('#trend-sub').innerHTML = cur ? ('最新 ' + global.MT.format(state.trendMetric, cur.value, unit) +
      ' · ' + String(cur.date).slice(0, 10) + ' · 参考范围 ' + esc(global.MT.refText(state.trendMetric, S.profile())) + ' ' + esc(unit)) : '';

    var el = $('#trend-chart');
    el.style.height = (global.MT.ui && global.MT.ui.isElder && global.MT.ui.isElder()) ? '380px' : '320px';
    global.MT.charts.trend(el, {
      key: state.trendMetric, points: pts, unit: unit, theme: resolveTheme(),
      target: (S.profile().targets || {})[state.trendMetric]
    });

    var alert = S.trendAlert(state.trendMetric);
    $('#trend-alert').innerHTML = alert ?
      '<div class="alert ' + st.level + '" style="margin-top:12px"><span class="a-ico">⚠</span><div>该指标连续 3 次上升，当前处于' +
      LV[st.level] + '区间。建议关注饮食与运动，并考虑就医咨询。</div></div>' : '';

    $('#trend-dp-count').textContent = '（' + pts.length + ' 个点）';
    var dh = '';
    pts.slice().reverse().forEach(function (p) {
      var s = global.MT.evaluate(state.trendMetric, p.value, S.profile());
      dh += '<div class="rec"><div class="rec-l"><div><b>' + global.MT.format(state.trendMetric, p.value, unit) + '</b> ' +
        '<span class="badge ' + s.level + '">' + esc(s.label) + '</span></div>' +
        '<div class="rec-d">' + String(p.date).replace('T', ' ') + (p.recordId ? '' : ' · 系统计算') + '</div></div>' +
        (p.recordId ? '<button class="btn sm ghost" data-del="' + p.recordId + '">删除</button>' : '<span></span>') + '</div>';
    });
    $('#trend-datalist').innerHTML = dh;
  }

  function renderCompare() {
    var withData = metricsWithData();
    var opts = withData.map(function (m) { return '<option value="' + m.key + '">' + esc(m.name) + '</option>'; }).join('');
    if ($('#cmp-a').dataset.init !== '1') { $('#cmp-a').innerHTML = opts; $('#cmp-b').innerHTML = opts; $('#cmp-a').dataset.init = '1'; }
    if (!withData.some(function (m) { return m.key === state.cmpA; })) state.cmpA = withData.length ? withData[0].key : '';
    if (!withData.some(function (m) { return m.key === state.cmpB; })) state.cmpB = withData.length ? withData[withData.length - 1].key : '';
    $('#cmp-a').value = state.cmpA; $('#cmp-b').value = state.cmpB;
    var el = $('#cmp-chart');
    el.style.height = (global.MT.ui && global.MT.ui.isElder && global.MT.ui.isElder()) ? '400px' : '340px';
    global.MT.charts.compare(el, {
      keyA: state.cmpA, keyB: state.cmpB, theme: resolveTheme(),
      pointsA: S.series(state.cmpA), pointsB: S.series(state.cmpB)
    });
    $('#cmp-ranges').innerHTML = '';
  }

  /* =======================================================================
   *  健康趋势（综合所有已录入数据的分析视图）
   * ===================================================================== */
  function avg(a) { if (!a.length) return 0; return a.reduce(function (x, y) { return x + y; }, 0) / a.length; }
  function fmtMin(min) { min = Math.round(min) % 1440; var h = Math.floor(min / 60), m = min % 60; return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m; }
  function stColor(lv) { return lv === 'normal' ? '#2e9e6b' : lv === 'warn' ? '#d99a2b' : '#d9665f'; }
  function deltaText(key, delta, lowerBetter) {
    var unit = S.unitFor(key);
    var up = delta > 0, down = delta < 0;
    var better = lowerBetter ? down : up;
    var cls = Math.abs(delta) < 1e-9 ? 'flat' : (better ? 'good' : 'bad');
    var arrow = up ? '↑' : (down ? '↓' : '→');
    return '<span class="ht-change ' + cls + '">' + arrow + ' ' + global.MT.formatNum(key, Math.abs(delta), unit) + ' ' + esc(unit) + '</span>';
  }

  function renderTrendHealth() {
    var host = $('#trend-health'); if (!host) return;
    var theme = resolveTheme();
    var blocks = [];

    /* --- 睡眠规律（排除示例数据，只统计真实记录） --- */
    var sleeps = S.sleeps().filter(function (s) { return !s.demo; });
    if (sleeps.length) {
      var recent7 = sleeps.slice(0, 7).reverse();
      var deep = recent7.map(function (s) { return s.deepPct || 0; });
      var slLabels = recent7.map(function (s) { return fmtDateShort(s.end || s.start); });
      var bedMin = [], wakeMin = [];
      recent7.forEach(function (s) {
        var st = new Date(s.start), en = new Date(s.end);
        var b = st.getHours() * 60 + st.getMinutes();
        if (b < 12 * 60) b += 24 * 60;
        bedMin.push(b); wakeMin.push(en.getHours() * 60 + en.getMinutes());
      });
      var avgDeep = Math.round(avg(deep));
      var avgBed = bedMin.length ? avg(bedMin) : null;
      var avgWake = wakeMin.length ? avg(wakeMin) : null;
      var sleepNote;
      if (avgDeep >= 55) sleepNote = '深睡比例理想，身体修复充分。';
      else if (avgDeep >= 35) sleepNote = '深睡比例正常。';
      else sleepNote = '深睡偏少，建议规律作息、睡前少看屏幕。';
      if (avgBed != null) {
        var bh = Math.floor((Math.round(avgBed) % 1440) / 60);
        sleepNote += (bh >= 23 || bh < 2) ? ' 入睡偏晚，建议尽量提前就寝。' : ' 入睡时间尚可，保持规律。';
      }
      blocks.push({
        id: 'ht-sleep', icon: '🌙', title: '睡眠规律',
        sub: '近 ' + recent7.length + ' 次 · 平均深睡 ' + avgDeep + '%' + (avgBed != null ? ' · 平均入睡 ' + fmtMin(avgBed) + ' · 平均起床 ' + fmtMin(avgWake) : ''),
        note: sleepNote,
        values: deep, labels: slLabels, color: '#7c6fd6', unit: '%'
      });
    }

    /* --- 步数 / 消耗趋势 --- */
    var acts = S.activities();
    if (acts.length) {
      var a14 = acts.slice(-14);
      var steps = a14.map(function (a) { return (a.data && a.data.steps) || 0; });
      var kcal = a14.map(function (a) { return (a.data && a.data.calories) || 0; });
      var aLabels = a14.map(function (a) { return String(a.day).slice(5); });
      var half = Math.floor(steps.length / 2) || 0;
      var prevSteps = avg(steps.slice(0, half)), curSteps = avg(steps.slice(half));
      var dSteps = Math.round(curSteps - prevSteps);
      var stepNote = !half ? '数据还少，继续记录即可看到趋势。'
        : (dSteps > 500 ? '步数较前期明显增加，活动量在提升，继续保持。'
        : (dSteps > 0 ? '步数较前期略有增加。'
        : (dSteps < -500 ? '步数较前期明显减少，建议增加日常走动。' : '步数较前期基本持平。')));
      if (half && Math.round(curSteps) < 4000) stepNote += ' 日均不足 4000 步，偏少，建议每天多走一些。';
      blocks.push({
        id: 'ht-steps', icon: '🏃', title: '步数趋势',
        sub: '日均步数 ' + Math.round(curSteps) + ' 步' + (half ? '，较前 ' + Math.round(prevSteps) + ' 步' + (dSteps > 0 ? '增加' : (dSteps < 0 ? '减少' : '持平')) + (dSteps ? ' ' + Math.abs(dSteps) + ' 步' : '') : ''),
        note: stepNote,
        values: steps, labels: aLabels, color: '#3fb27f', unit: '步'
      });
      var prevK = avg(kcal.slice(0, half)), curK = avg(kcal.slice(half));
      var dK = Math.round(curK - prevK);
      var kcalNote = !half ? '数据还少，继续记录即可看到趋势。'
        : (dK > 100 ? '日均消耗增加，说明活动量在上升。'
        : (dK < -100 ? '日均消耗下降，注意保持日常活动量。' : '日均消耗基本稳定。'));
      blocks.push({
        id: 'ht-kcal', icon: '🔥', title: '消耗趋势',
        sub: '日均消耗 ' + Math.round(curK) + ' kcal' + (half ? '，较前' + (dK > 0 ? '增加' : (dK < 0 ? '减少' : '持平')) + (dK ? ' ' + Math.abs(dK) + ' kcal' : '') : ''),
        note: kcalNote,
        values: kcal, labels: aLabels, color: '#e0863f', unit: 'kcal'
      });
    }

    /* --- 各指标趋势（≥2 个数据点） --- */
    var metricCards = [];
    global.MT.METRICS.forEach(function (m) {
      var ser = S.series(m.key);
      if (ser.length < 2) return;
      var cur = ser[ser.length - 1], prev = ser[ser.length - 2];
      metricCards.push({ m: m, ser: ser, cur: cur, delta: cur.value - prev.value, lowerBetter: !betterHigh(m.key) });
    });
    var rk = { abnormal: 0, warn: 1, normal: 2 };
    metricCards.sort(function (a, b) {
      return rk[global.MT.evaluate(a.m.key, a.cur.value, S.profile()).level] -
             rk[global.MT.evaluate(b.m.key, b.cur.value, S.profile()).level];
    });

    if (!blocks.length && !metricCards.length) {
      host.innerHTML = '<div class="panel"><p class="muted small">还没有足够的数据生成健康趋势。录入或上传一些指标、运动、睡眠数据后再来看吧。</p></div>';
      return;
    }

    var h = '';
    if (blocks.length) {
      h += '<div class="sec-label">生活趋势 <span class="sec-sub">睡眠 · 步数 · 消耗</span></div>';
      blocks.forEach(function (b) {
        h += '<div class="ht-card"><div class="ht-head"><span class="ht-ico">' + b.icon + '</span><b>' + esc(b.title) + '</b></div>' +
          '<div class="ht-sub">' + esc(b.sub) + '</div>' +
          '<div class="ht-chart" id="' + b.id + '"></div>' +
          (b.note ? '<div class="ht-note">💡 ' + esc(b.note) + '</div>' : '') + '</div>';
      });
    }
    if (metricCards.length) {
      h += '<div class="sec-label">指标趋势 <span class="sec-sub">' + metricCards.length + ' 项</span></div>';
      metricCards.forEach(function (c) {
        var st = global.MT.evaluate(c.m.key, c.cur.value, S.profile());
        var unit = S.unitFor(c.m.key);
        var lvNote = st.level === 'normal' ? '当前在参考范围内。'
          : (st.level === 'warn' ? '已进入预警区间，建议留意最近的饮食与作息。'
          : '已超出参考范围，建议就医咨询。');
        var dirNote = Math.abs(c.delta) < 1e-9 ? ''
          : ((c.lowerBetter ? c.delta < 0 : c.delta > 0) ? ' 较上次变化方向良好。' : ' 较上次变化方向需关注。');
        var note = lvNote + dirNote + (st.level !== 'normal' ? ' ' + global.MT.reviewText(c.m.key) : '');
        h += '<div class="ht-card"><div class="ht-head"><span class="ht-ico">' + (c.m.icon || '') + '</span><b>' + esc(c.m.name) + '</b>' +
          '<span class="badge ' + st.level + '" style="margin-left:auto">' + esc(st.label) + '</span></div>' +
          '<div class="ht-sub">最新 <b>' + global.MT.format(c.m.key, c.cur.value, unit) + '</b> · ' +
          deltaText(c.m.key, c.delta, c.lowerBetter) + ' 较上次 · 参考 ' + esc(global.MT.refText(c.m.key, S.profile())) + ' ' + esc(unit) + '</div>' +
          '<div class="ht-chart" id="ht-m-' + c.m.key + '"></div>' +
          '<div class="ht-note">💡 ' + esc(note) + '</div></div>';
      });
    }
    host.innerHTML = h;

    var elder = !!(global.MT.ui && global.MT.ui.isElder && global.MT.ui.isElder());
    blocks.forEach(function (b) {
      var el = $('#' + b.id); if (!el) return;
      el.style.height = elder ? '180px' : '150px';
      global.MT.charts.miniBar(el, { values: b.values, labels: b.labels, color: b.color, unit: b.unit, theme: theme });
    });
    metricCards.forEach(function (c) {
      var el = $('#ht-m-' + c.m.key); if (!el) return;
      el.style.height = elder ? '120px' : '92px';
      var pts = c.ser.slice(-12);
      var unit = S.unitFor(c.m.key);
      global.MT.charts.miniBar(el, {
        values: pts.map(function (p) { return global.MT.fromBase(c.m.key, p.value, unit); }),
        labels: pts.map(function (p) { return fmtDateShort(p.date); }),
        theme: theme, unit: unit,
        color: stColor(global.MT.evaluate(c.m.key, c.cur.value, S.profile()).level)
      });
    });
  }

  /* =======================================================================
   *  报告
   * ===================================================================== */
  function renderReport() {
    var from = state.reportRange ? new Date(Date.now() - parseInt(state.reportRange, 10) * 86400000).toISOString().slice(0, 10) : null;
    var host = $('#report-paper');
    global.MT.report.render(host, { from: from });
    $('#rpt-hash').innerHTML = '内容校验值 SHA-256：<code>' + global.MT.report.getHash() + '</code>';
    renderCompareReports();
  }

  /* =======================================================================
   *  两报告对比（v1.6.0）：纯本地计算两个时点的指标差异
   * ===================================================================== */
  function renderCompareReports() {
    var box = $('#cmp-result'); if (!box) return;
    var a = $('#cmp-date-a'), b = $('#cmp-date-b');
    if (a && !a.value) { a.value = defaultCmpDate(-90); }
    if (b && !b.value) { b.value = todayStr(); }
    if (a) { if (state.cmpDateA) a.value = state.cmpDateA; else state.cmpDateA = a.value; }
    if (b) { if (state.cmpDateB) b.value = state.cmpDateB; else state.cmpDateB = b.value; }
    if (!a || !b || !a.value || !b.value) {
      box.innerHTML = '<div class="cmp-empty">请先选择两个对比日期。</div>';
      return;
    }
    if (!global.MT.report.buildCompare) {
      box.innerHTML = '<div class="cmp-empty">对比功能加载中，请刷新页面重试。</div>';
      return;
    }
    var C = global.MT.report.buildCompare(a.value, b.value);
    box.innerHTML = global.MT.report.compareHTML(C);
  }
  /* 默认对比起点：往前推 n 天（有记录的日期优先，无则直接用日期） */
  function defaultCmpDate(daysAgo) {
    var all = S.sorted();
    if (!all.length) return todayStr();
    var target = new Date(Date.now() + daysAgo * 86400000).toISOString().slice(0, 10);
    /* 找 target 附近最近的有记录日期 */
    var best = null;
    for (var i = 0; i < all.length; i++) {
      var d = String(all[i].date).slice(0, 10);
      if (d <= target) best = d; else break;
    }
    return best || String(all[0].date).slice(0, 10);
  }

  /* =======================================================================
   *  设置
   * ===================================================================== */
  /* =======================================================================
   *  设置页：密码锁管理（v1.6.0）
   * ===================================================================== */
  function renderLockControls() {
    var box = $('#lock-controls'); if (!box) return;
    var has = S.hasPass();
    if (has) {
      box.innerHTML =
        '<span class="sys-chip" style="--c:var(--ok,#3aa876)">🔒 密码锁已开启 · 数据已加密</span> ' +
        '<button class="btn ghost" id="lock-change">修改密码</button>' +
        '<button class="btn danger ghost" id="lock-disable">关闭密码锁</button>';
      $('#lock-change').onclick = function () { lockPrompt('change'); };
      $('#lock-disable').onclick = function () {
        confirmBox('关闭密码锁与数据加密？', '关闭后本地数据将以明文保存在设备上。', function () {
          S.clearPass();
          toast('密码锁已关闭，数据已恢复明文保存', 'ok');
          renderLockControls();
        });
      };
    } else {
      box.innerHTML = '<button class="btn" id="lock-enable">🔒 开启应用密码锁</button>';
      $('#lock-enable').onclick = function () { lockPrompt('set'); };
    }
  }
  /** 弹窗式密码输入：mode = set（首次设置，输两遍）| change（先验证旧密码再设新）
   *  v1.9.0 修复：旧版 change 模式只有两个输入框（新密码×2），却拿新密码去
   *  verifyPass —— 永远验证失败，"修改密码"功能实际不可用。现在 change 模式
   *  有三个字段：当前密码 + 新密码 + 确认新密码。 */
  function lockPrompt(mode) {
    var isChange = mode === 'change';
    var html =
      '<h3>' + (isChange ? '修改应用密码' : '设置应用密码') + '</h3>' +
      (isChange
        ? '<div class="form-row"><label>当前密码</label>' +
        '<input type="password" id="lp-0" inputmode="numeric" maxlength="12" autocomplete="off" style="letter-spacing:0.3em" /></div>'
        : '') +
      '<div class="form-row"><label>' + (isChange ? '新密码（4~12 位数字）' : '密码（4~12 位数字）') + '</label>' +
      '<input type="password" id="lp-1" inputmode="numeric" maxlength="12" autocomplete="off" style="letter-spacing:0.3em" /></div>' +
      '<div class="form-row"><label>再输入一遍确认</label>' +
      '<input type="password" id="lp-2" inputmode="numeric" maxlength="12" autocomplete="off" style="letter-spacing:0.3em" /></div>' +
      '<p class="muted small">密码仅用于本机解锁，不落盘、无法找回；忘记密码只能卸载重装或导入旧备份恢复数据。</p>' +
      '<div class="row end" style="margin-top:14px">' +
      '<button class="btn ghost" id="lp-cancel">取消</button>' +
      '<button class="btn primary" id="lp-ok">' + (isChange ? '验证并修改' : '开启加密') + '</button></div>';
    modal(html);
    function submit() {
      var v0 = isChange ? ($('#lp-0') ? $('#lp-0').value.trim() : '') : '';
      var v1 = $('#lp-1').value.trim(), v2 = $('#lp-2').value.trim();
      if (isChange && !/^\d{4,12}$/.test(v0)) { toast('请输入当前密码（4~12 位数字）', 'error'); return; }
      if (!/^\d{4,12}$/.test(v1)) { toast('密码需为 4~12 位数字', 'error'); return; }
      if (v1 !== v2) { toast('两次输入不一致', 'error'); return; }
      if (isChange && !S.verifyPass(v0)) { toast('当前密码不正确', 'error'); return; }
      if (isChange && v0 === v1) { toast('新密码不能与当前密码相同', 'error'); return; }
      closeModal();
      if (S.setPass(v1)) {
        lockArmed = true;
        toast(isChange ? '密码已修改，数据已用新密码重新加密' : '密码锁已开启，本地数据已加密', 'ok');
        renderLockControls();
      } else toast('设置失败，请重试', 'error');
    }
    $('#lp-cancel').onclick = closeModal;
    $('#lp-ok').onclick = submit;
    var enterBind = function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); submit(); }
    };
    $('#lp-1').onkeydown = $('#lp-2').onkeydown = enterBind;
    if (isChange) { var i0 = $('#lp-0'); if (i0) i0.onkeydown = enterBind; }
    setTimeout(function () { var i = $(isChange ? '#lp-0' : '#lp-1'); if (i) i.focus(); }, 60);
  }

  /* =======================================================================
   *  设置页：多用户本地档案（v1.8.0）
   * ===================================================================== */
  function renderProfilesBox() {
    var box = $('#profiles-box'); if (!box) return;
    var o = S.profiles();
    /* v1.8.2：旧版把「名字 chip + 切换/改名/删除」全部内联平铺在一个 row 里，
       手机窄屏换行后按钮与名字分离、排版错乱。改为每档案一张独立卡片：
       左侧名字（当前档案高亮 + "当前"徽标），右侧操作按钮组，窄屏自动换行不散架。 */
    var html = '<div class="pf-list">';
    o.list.forEach(function (p) {
      var cur = p.id === o.current;
      html += '<div class="pf-row' + (cur ? ' cur' : '') + '">' +
        '<span class="pf-name"><i>' + (cur ? '●' : '○') + '</i>' + esc(p.name) +
        (cur ? '<b class="pf-badge">当前</b>' : '') + '</span>' +
        '<span class="pf-acts">';
      if (!cur) {
        html += '<button class="btn sm ghost" data-pf-switch="' + esc(p.id) + '">切换</button>' +
          '<button class="btn sm ghost" data-pf-rename="' + esc(p.id) + '">改名</button>' +
          '<button class="btn sm danger ghost" data-pf-del="' + esc(p.id) + '">删除</button>';
      } else {
        html += '<button class="btn sm ghost" data-pf-rename="' + esc(p.id) + '">改名</button>';
      }
      html += '</span></div>';
    });
    html += '</div>';
    if (o.list.length < 8) {
      html += '<div class="row" style="margin-top:10px"><button class="btn" id="pf-new">＋ 新建档案</button></div>';
    }
    box.innerHTML = html;
    var newBtn = $('#pf-new');
    if (newBtn) newBtn.onclick = function () {
      modal('<h3>新建健康档案</h3>' +
        '<div class="form-row"><label>档案名称（如：爸爸、妈妈、我）</label>' +
        '<input type="text" id="pf-name" maxlength="12" placeholder="最多 12 字" /></div>' +
        '<p class="muted small">新档案为空白，切换后可分别录入各自的数据；所有档案仅保存在本机。</p>' +
        '<div class="row end"><button class="btn ghost" id="pf-cancel">取消</button>' +
        '<button class="btn primary" id="pf-ok">创建</button></div>');
      $('#pf-cancel').onclick = closeModal;
      $('#pf-ok').onclick = function () {
        var name = $('#pf-name').value.trim();
        if (!name) { toast('请输入档案名称', 'error'); return; }
        var id = S.createProfile(name);
        closeModal();
        if (id) { toast('档案已创建', 'ok'); renderProfilesBox(); }
        else toast('创建失败（已达上限或处于锁定状态）', 'error');
      };
      setTimeout(function () { var i = $('#pf-name'); if (i) i.focus(); }, 60);
    };
    box.querySelectorAll('[data-pf-switch]').forEach(function (b) {
      b.onclick = function () {
        var id = b.dataset.pfSwitch;
        confirmBox('切换健康档案？', '当前档案的数据会自动保存，切换后进入所选档案。', function () {
          if (S.switchProfile(id)) {
            toast('已切换档案', 'ok');
            /* 整体重载界面（数据全换） */
            applyTheme(); applyElder();
            go('dashboard');
            renderSettings();
            renderProfilesBox();
            setTimeout(function () { global.MT.charts.resizeAll(); }, 80);
          } else toast('切换失败（处于锁定状态）', 'error');
        }, '确认切换');
      };
    });
    box.querySelectorAll('[data-pf-rename]').forEach(function (b) {
      b.onclick = function () {
        var id = b.dataset.pfRename;
        var o2 = S.profiles();
        var cur = null;
        o2.list.forEach(function (p) { if (p.id === id) cur = p; });
        if (!cur) return;
        modal('<h3>档案改名</h3>' +
          '<div class="form-row"><label>档案名称</label>' +
          '<input type="text" id="pf-rn" maxlength="12" value="' + esc(cur.name) + '" /></div>' +
          '<div class="row end"><button class="btn ghost" id="pf-rn-no">取消</button>' +
          '<button class="btn primary" id="pf-rn-ok">保存</button></div>');
        $('#pf-rn-no').onclick = closeModal;
        $('#pf-rn-ok').onclick = function () {
          var v = $('#pf-rn').value.trim();
          if (!v) { toast('请输入名称', 'error'); return; }
          S.renameProfile(id, v);
          closeModal(); toast('已改名', 'ok'); renderProfilesBox();
        };
      };
    });
    box.querySelectorAll('[data-pf-del]').forEach(function (b) {
      b.onclick = function () {
        var id = b.dataset.pfDel;
        confirmBox('删除该档案？', '将删除该档案的全部本地数据，删除后不可恢复！建议先切换到该档案导出 JSON 备份。', function () {
          if (S.deleteProfile(id)) { toast('档案已删除', 'ok'); renderProfilesBox(); }
          else toast('删除失败', 'error');
        });
      };
    });
  }

  function renderSettings() {
    var p = S.profile();
    $('#s-name').value = p.name || '';
    $('#s-height').value = p.height || '';
    $('#s-birth').value = p.birthDate || '';
    $('#s-sex').value = p.sex || '';
    $('#s-theme').value = S.prefs().theme || 'auto';
    var partSel = $('#s-particles');
    if (partSel) {
      partSel.value = S.prefs().particles || 'medium';
      partSel.onchange = function () {
        S.setPref('particles', partSel.value);
        if (global.MT.ambient && global.MT.ambient.setLevel) {
          global.MT.ambient.setLevel(partSel.value);
          if (partSel.value !== 'off') global.MT.ambient.apply(resolveTheme());
        }
        toast('粒子效果已调整为「' + partSel.options[partSel.selectedIndex].text + '」', 'ok');
      };
    }
    var elderBox = $('#s-elder');
    if (elderBox) elderBox.checked = isElder();

    /* v1.6.0：自动备份开关（仅安卓壳显示） */
    var bkPanel = $('#autobk-panel');
    if (bkPanel) {
      var isAndroid = !!(global.MTAndroid && global.MTAndroid.autoBackup);
      bkPanel.hidden = !isAndroid;
      var bkBox = $('#s-autobk');
      if (bkBox && isAndroid) bkBox.checked = !!S.prefs().autoBackup;
    }

    /* 目标值 */
    var th = '';
    global.MT.METRICS.filter(function (m) { return m.targetAble; }).forEach(function (m) {
      var unit = S.unitFor(m.key);
      var val = (p.targets || {})[m.key];
      th += '<div class="form-row"><label>' + esc(m.name) + '</label>' +
        '<input type="number" step="0.1" data-target="' + m.key + '" value="' +
        (val ? global.MT.fromBase(m.key, val, unit).toFixed(1) : '') + '" placeholder="未设置" />' +
        '<span class="muted small" style="width:70px">' + esc(unit) + '</span></div>';
    });
    $('#targets').innerHTML = th;

    /* 单位偏好 */
    var uh = '';
    global.MT.METRICS.forEach(function (m) {
      if (m.units.length < 2) return;
      uh += '<div class="form-row"><label>' + esc(m.name) + '</label><select data-unitpref="' + m.key + '">' +
        m.units.map(function (u) {
          return '<option value="' + esc(u.u) + '"' + (S.unitFor(m.key) === u.u ? ' selected' : '') + '>' + esc(u.u) + '</option>';
        }).join('') + '</select></div>';
    });
    $('#unit-prefs').innerHTML = uh;

    /* 阈值 */
    var zh = '';
    global.MT.METRICS.forEach(function (m) {
      var bs = global.MT.customBoundaries(m.key, S.profile());
      if (!bs.length) return;
      zh += '<div class="panel-title" style="margin-top:10px;font-size:13px">' + (m.icon || '') + ' ' + esc(m.name) +
        ' <span class="muted small">' + esc(m.base) + '</span></div>';
      zh += '<div class="form-row wrap" style="gap:8px">';
      bs.forEach(function (b, i) {
        zh += '<div style="flex:1 1 150px"><label style="font-size:11.5px">' + esc(b.label) + ' ≤</label>' +
          '<input type="number" step="0.01" data-thr="' + m.key + '" data-idx="' + i + '" value="' + b.upTo + '" /></div>';
      });
      zh += '</div>';
    });
    $('#thresholds').innerHTML = zh;

    var bytes = 0;
    try { bytes = (global.localStorage.getItem(S.KEY) || '').length; } catch (e) { }
    $('#db-stat').textContent = '当前共 ' + S.all().length + ' 条记录，占用约 ' + (bytes / 1024).toFixed(1) + ' KB（localStorage）';
    renderLockControls();
    renderProfilesBox();
    $('#about').textContent = appName() + ' v' + appVersion() +
      ' · 纯本地运行，不上传任何数据 · 报告内置内容校验值以便核对是否被修改。';
    renderLicenses();
    renderErrLog();
    var ec = $('#err-clear');
    if (ec) ec.onclick = function () { if (global.MT.err) { global.MT.err.clear(); renderErrLog(); toast('诊断记录已清空', 'ok'); } };
    /* v1.8.4：自检入口 —— 用户可亲自验证记录真实写入并持久化 */
    var es = $('#err-selftest');
    if (es) es.onclick = function () {
      if (!global.MT.err) { toast('诊断模块未加载', 'error'); return; }
      global.MT.err.report('E0001', '诊断自检：本条由用户点击写入');
      renderErrLog();
      toast('已写入 1 条测试记录；重启应用后仍可见即代表持久化正常', 'ok');
    };
  }

  /* 诊断面板：最近错误（错误码 + 时间 + 摘要） */
  function renderErrLog() {
    var el = $('#err-log'); if (!el) return;
    if (!global.MT.err) { el.innerHTML = '<p class="muted small">诊断模块未加载。</p>'; return; }
    var rows = global.MT.err.entries();
    el.innerHTML = rows.length ? rows.map(function (r) {
      return '<div class="err-row"><b class="err-code">' + esc(r.code) + '</b>' +
        '<span class="err-time">' + esc(r.t) + '</span><span class="err-msg">' + esc(r.msg) + '</span>' +
        (r.detail ? '<span class="err-detail" title="' + esc(r.detail) + '">' + esc(r.detail.slice(0, 80)) + '</span>' : '') +
        '</div>';
    }).join('') : '<p class="muted small">一切正常，暂无错误记录。</p>';
  }

  /* =======================================================================
   *  首次启动隐私同意
   * ===================================================================== */
  function consentDone() { var c = S.prefs().consent; return !!(c && c.agreed); }
  function showConsent(onAgree) {
    var el = $('#consent'); if (!el) { onAgree(); return; }
    el.hidden = false;
    $('#consent-ok').onclick = function () {
      S.setPref('consent', { agreed: true, at: new Date().toISOString(), version: 2 });
      el.hidden = true;
      onAgree();
    };
    /* 不同意 → 直接退出应用（安卓由原生桥退出；桌面给出提示后关闭窗口） */
    $('#consent-deny').onclick = function () {
      try {
        if (global.MTAndroid && typeof global.MTAndroid.exitApp === 'function') {
          global.MTAndroid.exitApp();
          return;
        }
      } catch (e) { }
      var b = el.querySelector('.consent-body');
      if (b && !el.dataset.denied) {
        el.dataset.denied = '1';
        b.insertAdjacentHTML('beforeend',
          '<p class="muted small" style="margin-top:10px;color:var(--abnormal)">未同意隐私权政策，无法继续使用本软件，请直接关闭本窗口。</p>');
      }
      try { global.close(); } catch (e) { }
    };
    /* 同意弹窗内可直接阅读《隐私权政策》全文（复用设置页内容，避免两处维护） */
    var polLink = $('#consent-policy');
    if (polLink) {
      polLink.onclick = function (ev) {
        ev.preventDefault();
        var box = $('#consent-policy-full'); if (!box) return;
        var src = $('#view-policy .policy-body');
        if (src && !box.dataset.filled) { box.innerHTML = src.innerHTML; box.dataset.filled = '1'; }
        box.hidden = !box.hidden;
        polLink.textContent = box.hidden ? '《隐私权政策》' : '▲ 收起《隐私权政策》';
      };
    }
  }

  /* =======================  手机端：抽屉导航 ======================= */
  function closeNav() {
    document.body.classList.remove('nav-open');
  }
  function bindMobileNav() {
    var btn = $('#btn-nav'), bd = $('#nav-backdrop');
    if (btn) btn.onclick = function () {
      document.body.classList.toggle('nav-open');
    };
    if (bd) bd.onclick = closeNav;
    $$('.nav-item').forEach(function (b) { b.addEventListener('click', closeNav); });

    /* 顶栏沉浸式：下滑超过 8px 渐入高斯模糊玻璃，回顶渐隐为透明（rAF 节流防卡顿） */
    var tb = $('#topbar'), mainEl = $('#main');
    if (tb && mainEl) {
      /* 顶栏常驻遮罩（v1.4.4）：高度与顶栏实时同步，滚动时垫住顶栏
         半透明玻璃下的区域，状态栏与内容之间永远不透缝 */
      var mask = $('#topbar-mask');
      function syncMask() {
        if (!mask || !tb) return;
        var h = tb.offsetHeight;
        if (h > 0) document.documentElement.style.setProperty('--tb-mask-h', h + 'px');
      }
      syncMask();
      global.addEventListener('resize', syncMask);
      if (global.ResizeObserver) { try { new ResizeObserver(syncMask).observe(tb); } catch (e) { } }
      var ticking = false;
      function onScroll() {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(function () {
          tb.classList.toggle('scrolled', mainEl.scrollTop > 8);
          ticking = false;
        });
      }
      mainEl.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }
    var tbv = $('#tb-ver'); if (tbv) tbv.textContent = 'v' + appVersion();
    var op = $('#btn-open-policy');
    if (op) op.onclick = function () { closeNav(); go('policy'); };
    var pb = $('#policy-back');
    if (pb) pb.onclick = function () { go('settings'); };
    /* 说明：本应用不含任何广告，故不提供「个性化广告推荐」开关 */
  }

  /* =======================================================================
   *  首次使用引导
   * ===================================================================== */
  function maybeOnboard() {
    var p = S.profile();
    if (p.height && p.birthDate) return;
    modal('<h3>先完善两项基础信息</h3>' +
      '<p class="muted small">身高用于计算 BMI，出生日期用于计算年龄。这些信息只保存在你的电脑上，可以随时在设置里修改。</p>' +
      '<div class="form-row" style="margin-top:14px"><label>身高 (cm)</label><input type="number" id="ob-h" step="0.5" placeholder="170" /></div>' +
      '<div class="form-row"><label>出生日期</label><input type="date" id="ob-b" /></div>' +
      '<div class="form-row"><label>性别</label><select id="ob-s"><option value="">未设置</option><option value="male">男</option><option value="female">女</option></select></div>' +
      '<div class="row end"><button class="btn ghost" id="ob-skip">以后再说</button><button class="btn primary" id="ob-ok">保存</button></div>');
    $('#ob-ok').onclick = function () {
      var h = parseFloat($('#ob-h').value);
      if (!h || h < 80 || h > 250) { toast('请填写有效身高（80–250 cm）', 'error'); return; }
      S.saveProfile({ height: h, birthDate: $('#ob-b').value, sex: $('#ob-s').value });
      closeModal(); toast('已保存', 'ok'); renderDashboard();
    };
    $('#ob-skip').onclick = function () { closeModal(); };
  }

  /* =======================================================================
   *  v1.8.1 工具弹层：批量识别 / 跨格式导入（从主导航收进录入页，弹层承载）
   * ===================================================================== */
  function openToolModal(kind) {
    var title = kind === 'batchocr' ? '📑 批量识别报告' : '📥 跨格式导入';
    /* v1.8.5：彻底弃用通用弹层承载 —— 弹层自身是白底卡片，内部 panel 又是
       另一种底色，用户连续三轮反馈"两个叠着的卡片、两种颜色"。
       改为直接挂一层独立全屏面板（tool-layer）：整屏单一底色，
       内部 panel 强制透明，视觉上永远只有"一张"面板。 */
    var old = $('.tool-layer'); if (old && old.parentNode) old.parentNode.removeChild(old);
    var layer = document.createElement('div');
    layer.className = 'tool-layer';
    layer.innerHTML =
      '<div class="tool-layer-head"><b>' + title + '</b>' +
      '<button class="btn sm ghost" id="tool-layer-close">关闭</button></div>' +
      '<div class="tool-layer-body" id="tool-modal-root"></div>';
    document.body.appendChild(layer);
    $('#tool-layer-close').onclick = function () { layer.parentNode.removeChild(layer); };
    var root = $('#tool-modal-root');
    if (kind === 'batchocr' && MT.BatchOCR) MT.BatchOCR.render(root);
    if (kind === 'importer' && MT.Importer) MT.Importer.render(root);
  }

  /* =======================================================================
   *  事件绑定
   * ===================================================================== */
  function bind() {
    /* 导航 */
    $('#nav').addEventListener('click', function (e) {
      var b = e.target.closest('.nav-item'); if (b) go(b.dataset.view);
    });
    document.addEventListener('click', function (e) {
      /* v1.8.3 修复：仪表盘「语音录入」按钮是 renderDashboard 动态生成的，
         bind() 执行时元素尚不存在，旧的单点绑定永远落空（安卓端点了没反应）。
         改为事件委托，任何时刻渲染出来的按钮都能响应。 */
      var dv = e.target.closest('#dash-voice');
      if (dv) {
        go('entry');
        setTimeout(function () { if (MT.OCR && MT.OCR.startVoice) MT.OCR.startVoice(); }, 260);
        return;
      }
      var g = e.target.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
    });

    /* v1.8.5：工具抽屉已取消 —— 临床词典 / 公式计算器改为与其他模块
       完全相同的两行导航项（见 index.html），点击即跳，无二级菜单。 */

    /* v1.8.1 身体档案页内 Tab：系统档案 ⇄ 年度总结 */
    var bodyMode = $('#body-mode');
    if (bodyMode) bodyMode.addEventListener('click', function (e) {
      var b = e.target.closest('.seg-i'); if (!b) return;
      var m = b.dataset.bmode;
      bodyMode.querySelectorAll('.seg-i').forEach(function (x) { x.classList.toggle('active', x === b); });
      $('#body-pane').hidden = (m !== 'body');
      $('#annual-pane').hidden = (m !== 'annual');
      if (m === 'annual' && MT.Annual) MT.Annual.render($('#annual-root'));
    });

    /* v1.8.1 录入页批量工具：批量识别 / 跨格式导入（弹层承载） */
    var bocrBtn = $('#btn-batchocr');
    if (bocrBtn) bocrBtn.addEventListener('click', function () { openToolModal('batchocr'); });
    var impBtn = $('#btn-importer');
    if (impBtn) impBtn.addEventListener('click', function () { openToolModal('importer'); });

    /* v1.8.1 报告页：生成病历摘要（展开/收起面板） */
    var mpdfBtn = $('#btn-rpt-mpdf');
    if (mpdfBtn) mpdfBtn.addEventListener('click', function () {
      var panel = $('#mpdf-panel');
      var host = $('#mpdf-host');
      var show = panel.hidden;
      panel.hidden = !show;
      host.hidden = !show;
      if (show && MT.MedPDF) MT.MedPDF.paintPaper();
      if (show) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    var mpdfClose = $('#mpdf-close');
    if (mpdfClose) mpdfClose.addEventListener('click', function () {
      $('#mpdf-panel').hidden = true;
      $('#mpdf-host').hidden = true;
    });
    var mpdfRange = $('#mpdf-range');
    if (mpdfRange) mpdfRange.addEventListener('change', function () {
      if (MT.MedPDF && MT.MedPDF.setRange) MT.MedPDF.setRange(parseInt(this.value, 10));
    });
    var mpdfExport = $('#mpdf-export');
    if (mpdfExport) mpdfExport.addEventListener('click', function () {
      if (MT.MedPDF && MT.MedPDF.exportPDF) MT.MedPDF.exportPDF();
    });

    /* 仪表盘卡片 */
    $('#dash-cards').addEventListener('click', function (e) {
      var c = e.target.closest('.card'); if (!c) return;
      state.trendMetric = c.dataset.key;
      state.trendMode = 'single';
      go('trend');
    });
    $('#btn-demo').addEventListener('click', function () {
      S.loadDemo(); toast('已载入示例数据', 'ok'); renderDashboard();
    });
    var uploadBtn = $('#btn-upload');
    if (uploadBtn) uploadBtn.addEventListener('click', function () { if (MT.OCR) MT.OCR.openPicker(); });
    var voiceBtn = $('#btn-voice');
    if (voiceBtn) voiceBtn.addEventListener('click', function () { if (MT.OCR && MT.OCR.startVoice) MT.OCR.startVoice(); });
    var archBtn = $('#btn-archive');
    if (archBtn) archBtn.addEventListener('click', function () { if (MT.OCR && MT.OCR.pickArchive) MT.OCR.pickArchive(); });
    var micBtn = $('#btn-mic');
    if (micBtn) micBtn.addEventListener('click', function () { if (MT.OCR && MT.OCR.startVoice) MT.OCR.startVoice(); });
    /* 仪表盘"语音录入"：跳到录入页并直接唤起语音识别 */
    var dashVoice = $('#dash-voice');
    if (dashVoice) dashVoice.addEventListener('click', function () {
      go('entry');
      setTimeout(function () { if (MT.OCR && MT.OCR.startVoice) MT.OCR.startVoice(); }, 260);
    });
    var rptUp = $('#btn-rpt-up');
    if (rptUp) rptUp.addEventListener('click', function () { if (MT.OCR) MT.OCR.openPicker(); });
    var msearch = $('#metric-search');
    if (msearch) msearch.addEventListener('input', function () { state.metricSearch = this.value; renderEntrySingle(); });
    var esys = $('#e-system');
    if (esys) esys.addEventListener('change', function () { state.entrySys = this.value; });

    /* 录入 - 模式 */
    $('#entry-mode').addEventListener('click', function (e) {
      var b = e.target.closest('.seg-i'); if (!b) return;
      state.entryMode = b.dataset.mode; renderEntry();
    });
    $('#group-tabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-group]'); if (!b) return;
      state.group = b.dataset.group;
      var list = entryMetrics().filter(function (m) { return m.group === state.group; });
      if (list.length) state.metric = list[0].key;
      state.numBuf = ''; syncInput(); renderEntrySingle();
    });
    $('#metric-chips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-metric]'); if (!b) return;
      state.metric = b.dataset.metric; state.numBuf = ''; syncInput(); renderEntrySingle();
    });
    $('#unit-switch').addEventListener('click', function (e) {
      var b = e.target.closest('[data-unit]'); if (!b) return;
      S.setUnitPref(state.metric, b.dataset.unit); renderEntrySingle();
    });

    /* 数字键盘 */
    var keys = ['1', '2', '3', '←', '4', '5', '6', '.', '7', '8', '9', '0'];
    $('#keypad').innerHTML = keys.map(function (k) {
      return '<button data-k="' + esc(k) + '" class="' + (k === '←' ? 'acc' : '') + '">' + esc(k) + '</button>';
    }).join('');
    $('#keypad').addEventListener('click', function (e) {
      var b = e.target.closest('[data-k]'); if (!b) return;
      var k = b.dataset.k;
      if (k === '←') state.numBuf = state.numBuf.slice(0, -1);
      else if (k === '.') { if (state.numBuf.indexOf('.') < 0) state.numBuf += (state.numBuf === '' ? '0' : '') + '.'; }
      else state.numBuf += k;
      syncInput(); updateFeedback();
    });
    var ni = $('#num-input');
    ni.readOnly = false;
    ni.addEventListener('input', function () {
      state.numBuf = ni.value.replace(/[^0-9.]/g, '');
      updateFeedback();
    });
    ni.addEventListener('keydown', function (e) { if (e.key === 'Enter') doSave(); });
    $('#btn-clear-num').addEventListener('click', function () { state.numBuf = ''; syncInput(); updateFeedback(); });

    $('#btn-save').addEventListener('click', doSave);

    /* 批量 */
    $('#batch-list').addEventListener('input', function () { updateBatchCount(); });
    $('#batch-list').addEventListener('change', function () { updateBatchCount(); });
    $('#btn-batch-save').addEventListener('click', function () {
      var date = $('#b-date').value || todayStr();
      var src = $('#b-source').value.trim();
      var note = $('#b-note').value.trim();
      var metrics = {}, n = 0, bad = [];
      $$('[data-batch]').forEach(function (cb) {
        if (!cb.checked) return;
        var k = cb.dataset.batch;
        var inp = $('[data-batch-in="' + k + '"]');
        var v = parseFloat(String(inp.value).trim());
        if (isNaN(v)) { bad.push(global.MT.metric(k).name); return; }
        var unit = S.unitFor(k);
        var base = global.MT.toBase(k, v, unit);
        var m = global.MT.metric(k);
        if (m.plausible && (base < m.plausible[0] || base > m.plausible[1])) bad.push(m.name + '(数值异常)');
        metrics[k] = { value: base, unit: m.base };
        n++;
      });
      if (!n) { toast('请至少勾选并填写一项指标', 'error'); return; }
      if (bad.length) { toast('以下项数值无效：' + bad.join('、'), 'error'); return; }
      S.addRecord({ date: date + 'T' + nowTime(), metrics: metrics, source: src, note: note });
      toast('已保存 ' + n + ' 项指标', 'ok');
      state.entryMode = 'single'; state.numBuf = ''; syncInput();
      renderEntry(); renderDashboard();
    });

    /* 最近记录删除 */
    $('#recent-list').addEventListener('click', function (e) {
      var b = e.target.closest('[data-del]'); if (!b) return;
      confirmDel(b.dataset.del);
    });
    $('#trend-datalist').addEventListener('click', function (e) {
      var b = e.target.closest('[data-del]'); if (!b) return;
      confirmDel(b.dataset.del);
    });

    /* 趋势 */
    $('#trend-mode').addEventListener('click', function (e) {
      var b = e.target.closest('.seg-i'); if (!b) return;
      state.trendMode = b.dataset.mode; renderTrend();
    });
    $('#trend-group-tabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tgroup]'); if (!b) return;
      var list = metricsWithData().filter(function (m) { return m.group === b.dataset.tgroup; });
      if (list.length) state.trendMetric = list[0].key;
      renderTrendSingle();
    });
    $('#trend-chips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tmetric]'); if (!b) return;
      state.trendMetric = b.dataset.tmetric; renderTrendSingle();
    });
    $('#trend-ranges').addEventListener('click', function (e) {
      var b = e.target.closest('[data-range]'); if (!b) return;
      state.trendRange = parseInt(b.dataset.range, 10); renderTrendSingle();
    });
    $('#cmp-a').addEventListener('change', function () { state.cmpA = this.value; renderCompare(); });
    $('#cmp-b').addEventListener('change', function () { state.cmpB = this.value; renderCompare(); });

    /* 报告 */
    $('#btn-rpt-refresh').addEventListener('click', function () { renderReport(); toast('报告已重新生成', 'ok'); });
    $('#rpt-range').addEventListener('change', function () { state.reportRange = this.value; renderReport(); });
    $('#btn-rpt-png').addEventListener('click', function () {
      toast('正在生成长图…');
      global.MT.report.exportPNG().then(function (n) { toast('已导出 ' + n, 'ok'); })
        .catch(function (e) { toast('导出失败：' + e.message, 'error'); });
    });
    $('#btn-rpt-pdf').addEventListener('click', function () {
      toast('正在生成 PDF…');
      global.MT.report.exportPDF().then(function (n) { toast('已导出 ' + n, 'ok'); })
        .catch(function (e) { toast('导出失败：' + e.message, 'error'); });
    });
    $('#btn-rpt-csv').addEventListener('click', function () {
      global.MT.report.exportCSV().then(function () { toast('CSV 已导出', 'ok'); });
    });
    $('#btn-rpt-json').addEventListener('click', function () {
      global.MT.report.exportJSON().then(function () { toast('JSON 备份已导出', 'ok'); });
    });
    /* v1.6.0：系统分享（安卓原生分享 / 其他端回退导出 PNG） */
    $('#btn-rpt-share').addEventListener('click', function () {
      if (global.MT.report.sharePNG) {
        toast('正在生成长图…');
        global.MT.report.sharePNG().then(function (n) { toast('已分享 ' + n, 'ok'); })
          .catch(function (e) { toast('分享失败：' + e.message, 'error'); });
      } else {
        $('#btn-rpt-png').click();
      }
    });
    /* v1.6.0：两报告对比 */
    $('#btn-cmp-run').addEventListener('click', function () {
      state.cmpDateA = $('#cmp-date-a').value; state.cmpDateB = $('#cmp-date-b').value;
      renderCompareReports();
    });
    $('#cmp-date-a').addEventListener('change', function () { state.cmpDateA = this.value; });
    $('#cmp-date-b').addEventListener('change', function () { state.cmpDateB = this.value; });
    /* v1.8.0：报告要点朗读（TTS） */
    var rptTTS = $('#btn-rpt-tts');
    if (rptTTS) rptTTS.addEventListener('click', function () {
      if (!global.MT.Elder) return;
      if (global.MT.Elder.isSpeaking()) { global.MT.Elder.stop(); return; }
      global.MT.Elder.speak(global.MT.Elder.reportText());
    });

    /* 设置 */
    ['#s-name', '#s-height', '#s-birth', '#s-sex'].forEach(function (sel) {
      $(sel).addEventListener('change', function () {
        S.saveProfile({
          name: $('#s-name').value.trim(),
          height: parseFloat($('#s-height').value) || null,
          birthDate: $('#s-birth').value,
          sex: $('#s-sex').value
        });
        toast('已保存', 'ok'); renderSettings();
      });
    });
    $('#s-theme').addEventListener('change', function () {
      S.setPref('theme', this.value); applyTheme(); renderDashboard(); renderTrendIfVisible(); renderSettings();
    });
    var elderToggle = $('#s-elder');
    if (elderToggle) elderToggle.addEventListener('change', function () {
      S.setPref('elder', this.checked);
      applyElder(this.checked);
      /* 布局尺寸变了：所有已渲染视图都要重绘，否则 ECharts 画布尺寸过期（图表挤压/空白） */
      renderDashboard();
      renderTrendIfVisible();
      if (state.view === 'body' && MT.Body) MT.Body.render($('#body-root'));
      if (state.view === 'sleep' && MT.Sleep) MT.Sleep.render($('#sleep-root'));
      if (state.view === 'report') renderReport();
      setTimeout(function () { global.MT.charts.resizeAll(); }, 60);
      toast(this.checked ? '已开启老年人模式' : '已关闭老年人模式', 'ok');
    });
    /* v1.8.2：预览按钮——临时开启 3 秒让用户直观看到效果，再自动恢复 */
    var elderPreview = $('#elder-preview');
    if (elderPreview) elderPreview.addEventListener('click', function () {
      var facts = $('#elder-facts');
      if (facts) facts.hidden = false;
      if (isElder()) { toast('老年人模式已开启中', 'ok'); return; }
      applyElder(true);
      renderDashboard(); renderTrendIfVisible();
      setTimeout(function () { global.MT.charts.resizeAll(); }, 60);
      toast('正在预览老年人模式（3 秒后自动恢复）…', 'ok');
      setTimeout(function () {
        if (!isElder()) { applyElder(false); renderDashboard(); renderTrendIfVisible(); }
      }, 3000);
    });
    /* v1.6.0：自动备份开关 */
    var bkToggle = $('#s-autobk');
    if (bkToggle) bkToggle.addEventListener('change', function () {
      S.setPref('autoBackup', this.checked);
      if (this.checked) {
        toast('已开启每周自动备份', 'ok');
        autoBackupCheck();   /* 开启即检查一次：满 7 天立即备份 */
      } else {
        toast('已关闭自动备份', 'ok');
      }
    });
    var elderExit = $('#elder-exit');
    if (elderExit) elderExit.addEventListener('click', function () {
      S.setPref('elder', false); applyElder(false);
      var cb = $('#s-elder'); if (cb) cb.checked = false;
      renderDashboard();
      renderTrendIfVisible();
      if (state.view === 'body' && MT.Body) MT.Body.render($('#body-root'));
      if (state.view === 'sleep' && MT.Sleep) MT.Sleep.render($('#sleep-root'));
      if (state.view === 'report') renderReport();
      setTimeout(function () { global.MT.charts.resizeAll(); }, 60);
      toast('已退出老年人模式', 'ok');
    });
    $('#targets').addEventListener('change', function (e) {
      var t = e.target.closest('[data-target]'); if (!t) return;
      var k = t.dataset.target, v = parseFloat(t.value);
      var tg = S.profile().targets || {};
      if (isNaN(v)) delete tg[k]; else tg[k] = global.MT.toBase(k, v, S.unitFor(k));
      S.saveProfile({ targets: tg }); toast('目标值已保存', 'ok');
    });
    $('#unit-prefs').addEventListener('change', function (e) {
      var t = e.target.closest('[data-unitpref]'); if (!t) return;
      S.setUnitPref(t.dataset.unitpref, t.value); toast('单位已切换', 'ok');
      renderSettings(); renderDashboard();
    });
    $('#thresholds').addEventListener('change', function (e) {
      var t = e.target.closest('[data-thr]'); if (!t) return;
      var k = t.dataset.thr;
      var arr = $$('[data-thr="' + k + '"]').map(function (i) { return i.value === '' ? '' : parseFloat(i.value); });
      S.setThreshold(k, arr);
      toast('参考范围已更新', 'ok');
      renderSettings(); renderDashboard();
    });

    $('#btn-export-json').addEventListener('click', function () {
      S.nativeSave('代谢数据备份_' + global.MT.report.fileStamp() + '.json', 'application/json', S.exportJSON())
        .then(function () { toast('已导出', 'ok'); });
    });
    $('#btn-export-csv').addEventListener('click', function () {
      S.nativeSave('代谢数据_' + global.MT.report.fileStamp() + '.csv', 'text/csv', S.exportCSV())
        .then(function () { toast('已导出', 'ok'); });
    });
    $('#btn-import').addEventListener('click', function () {
      S.nativeOpen('.json').then(function (f) {
        if (!f) return;
        modal('<h3>导入数据</h3><p class="muted small">文件：' + esc(f.name) + '</p>' +
          '<p class="small">请选择导入方式：<br/>· <b>合并</b>：把文件中的记录追加到现有数据<br/>· <b>覆盖</b>：清空现有数据后导入</p>' +
          '<div class="row end"><button class="btn ghost" id="imp-cancel">取消</button>' +
          '<button class="btn" id="imp-merge">合并</button><button class="btn primary" id="imp-replace">覆盖</button></div>');
        $('#imp-cancel').onclick = closeModal;
        $('#imp-merge').onclick = function () { doImport(f, 'merge'); };
        $('#imp-replace').onclick = function () { doImport(f, 'replace'); };
      });
    });
    $('#btn-wipe').addEventListener('click', wipeAllModal);
    $('#btn-wipe-entry') && $('#btn-wipe-entry').addEventListener('click', wipeAllModal);

    $('#modal').addEventListener('click', function (e) { if (e.target === this) closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
  }

  function doImport(f, mode) {
    try {
      var n = S.importJSON(f.content, mode);
      closeModal(); toast('导入成功，当前 ' + n + ' 条记录', 'ok');
      applyTheme(); go('dashboard');
    } catch (err) {
      toast('导入失败：' + err.message, 'error');
    }
  }

  function renderTrendIfVisible() {
    if (state.view === 'trend') renderTrend();
  }

  /* ============ 一键清空全部数据（v1.4.3）：红色警示 + 5 秒倒计时 ============ */
  function wipeAllModal() {
    var nRec = S.all().length;
    var nArc = (S.archives ? S.archives().length : 0);
    var nSlp = (S.sleeps ? S.sleeps().length : 0);
    var nAct = (S.activities ? S.activities().length : 0);
    var nDz = (S.diseases ? S.diseases().length : 0);
    var nMd = (S.meds ? S.meds().length : 0);
    var parts = [];
    if (nRec) parts.push('指标记录 ' + nRec + ' 条');
    if (nArc) parts.push('报告档案 ' + nArc + ' 份');
    if (nSlp) parts.push('睡眠记录 ' + nSlp + ' 晚');
    if (nAct) parts.push('运动记录 ' + nAct + ' 天');
    if (nDz) parts.push('疾病档案 ' + nDz + ' 条');
    if (nMd) parts.push('用药计划 ' + nMd + ' 种');
    var summary = parts.length ? '将删除：' + parts.join('、') + '。' : '当前没有数据。';

    modal(
      '<h3 style="color:var(--abnormal)">⚠️ 一键删除全部身体数据</h3>' +
      '<p class="wipe-warn"><b>此操作将删除本地全部身体指标数据，删除后不可恢复！</b></p>' +
      '<p class="small muted">' + esc(summary) + ' 建议先在「设置 → 数据管理」导出 JSON 备份。</p>' +
      '<div class="row end"><button class="btn ghost" id="w-no">取消</button>' +
      '<button class="btn danger" id="w-yes" disabled>确认删除（5）</button></div>'
    );

    var btn = $('#w-yes');
    $('#w-no').onclick = closeModal;
    /* 弹窗被关闭时停表 */
    var mo = $('#modal');
    var obs = new MutationObserver(function () {
      if (mo.hidden) { clearInterval(timer); obs.disconnect(); }
    });
    obs.observe(mo, { attributes: true, attributeFilter: ['hidden'] });

    var left = 5;
    var timer = setInterval(function () {
      left--;
      if (left > 0) { btn.textContent = '确认删除（' + left + '）'; return; }
      clearInterval(timer); obs.disconnect();
      btn.disabled = false;
      btn.textContent = '确认删除';
    }, 1000);

    btn.onclick = function () {
      if (btn.disabled) return;
      clearInterval(timer); obs.disconnect();
      S.clearAll();
      /* 报告档案 / 睡眠 / 运动一并清空（"全部身体数据"） */
      try {
        S.archives().forEach(function (a) { S.deleteArchive(a.id); });
        S.sleeps().forEach(function (s) { S.deleteSleep(s.id); });
        S.activities().forEach(function (d) { S.setActivity(d.day, null); });
        /* v1.5.0：疾病档案与用药计划一并清空 */
        S.diseases().forEach(function (d) { S.deleteDisease(d.id); });
        S.meds().forEach(function (m) { S.deleteMed(m.id); });
      } catch (e) { global.MT.err && global.MT.err.report && global.MT.err.report('E1101', e); }
      closeModal();
      toast('已清空全部身体数据', 'ok');
      go('dashboard');
    };
  }


  function confirmDel(id) {
    var r = S.all().filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    var names = Object.keys(r.metrics).map(function (k) {
      var m = global.MT.metric(k);
      return m ? m.name + ' ' + global.MT.format(k, r.metrics[k].value, S.unitFor(k)) : '';
    }).join('、');
    modal('<h3>删除这条记录？</h3><p class="small">' + esc(String(r.date).replace('T', ' ')) + ' · ' + esc(names) + '</p>' +
      '<div class="row end"><button class="btn ghost" id="d-no">取消</button><button class="btn danger" id="d-yes">删除</button></div>');
    $('#d-no').onclick = closeModal;
    $('#d-yes').onclick = function () {
      S.deleteRecord(id); closeModal(); toast('已删除', 'ok');
      if (state.view === 'entry') renderEntry(); else renderTrend();
      renderDashboard();
    };
  }

  function syncInput() { $('#num-input').value = state.numBuf; }
  function updateBatchCount() {
    var n = 0;
    $$('[data-batch]').forEach(function (cb) { if (cb.checked) n++; });
    $('#batch-count').textContent = n;
  }

  function doSave() {
    var m = global.MT.metric(state.metric);
    var v = currentValue();
    if (v === null) { toast('请输入数值', 'error'); return; }
    var unit = S.unitFor(m.key);
    var base = global.MT.toBase(m.key, v, unit);
    if (m.plausible && (base < m.plausible[0] || base > m.plausible[1])) {
      modal('<h3>数值看起来不太对</h3><p class="small">' + esc(m.name) + ' = ' + v + ' ' + esc(unit) +
        ' 超出了常见范围（' + global.MT.formatNum(m.key, m.plausible[0], unit) + ' – ' +
        global.MT.formatNum(m.key, m.plausible[1], unit) + ' ' + esc(unit) + '）。</p>' +
        '<div class="row end"><button class="btn ghost" id="v-no">返回修改</button><button class="btn primary" id="v-yes">仍然保存</button></div>');
      $('#v-no').onclick = closeModal;
      $('#v-yes').onclick = function () { closeModal(); commitSave(base, m); };
      return;
    }
    commitSave(base, m);
  }
  function commitSave(base, m) {
    var date = $('#e-date').value || todayStr();
    var time = $('#e-time').value || nowTime();
    /* v1.6.0：录入标签（逗号分隔，中英文逗号均可，去空去重） */
    var tagsIn = $('#e-tags') ? $('#e-tags').value : '';
    var tags = [];
    (tagsIn || '').split(/[,，]/).forEach(function (t) {
      t = t.replace(/^\s+|\s+$/g, '');
      if (t && tags.indexOf(t) < 0) tags.push(t);
    });
    S.addRecord({
      date: date + 'T' + time,
      metrics: (function () { var o = {}; o[m.key] = { value: base, unit: m.base }; return o; })(),
      source: $('#e-source').value.trim(),
      note: $('#e-note').value.trim(),
      tags: tags,
      systemId: state.entrySys || ''
    });
    var st = global.MT.evaluate(m.key, base, S.profile());
    toast('已保存 · ' + m.name + ' ' + global.MT.format(m.key, base, S.unitFor(m.key)) + '（' + st.label + '）', 'ok');
    state.numBuf = ''; syncInput();
    $('#e-source').value = ''; $('#e-note').value = '';
    if ($('#e-tags')) $('#e-tags').value = '';
    if (state.entrySys) { state.entrySys = ''; var ss = $('#e-system'); if (ss) ss.value = ''; }
    renderEntry(); renderDashboard();
  }

  /* =======================================================================
   *  应用密码锁（v1.6.0）
   *  · 数据已加密且未解锁 → 全屏锁定层，解锁后才进入应用；
   *  · 切回前台（visibilitychange）时若已加密但会话密码被清（桌面端长挂）则重新验证。
   * ===================================================================== */
  var lockArmed = false;    /* 本次会话已通过验证 */
  function showLockscreen(onUnlocked) {
    var el = $('#lockscreen'); if (!el) { onUnlocked(); return; }
    el.hidden = false;
    var inp = $('#lock-pin'), err = $('#lock-err');
    if (err) err.textContent = '';
    setTimeout(function () { try { inp.focus(); } catch (e) { } }, 60);
    function tryUnlock() {
      var v = (inp.value || '').trim();
      if (!v) return;
      if (S.unlock(v)) {
        el.hidden = true;
        inp.value = '';
        lockArmed = true;
        S.load();          /* 解锁后重新载入明文数据（needUnlock 复位，persist 防护解除） */
        /* v1.6.1：解锁载入真实数据后，若用户从未同意过隐私声明，此时再补弹同意页 */
        if (!consentDone()) { showConsent(onUnlocked); }
        else { onUnlocked(); }
        /* v1.6.0：锁定期间跳过的自动备份，解锁载入数据后立即补查一次 */
        setTimeout(autoBackupCheck, 3000);
      } else {
        if (err) err.textContent = '密码不正确，请重试';
        inp.value = '';
        inp.focus();
      }
    }
    $('#lock-ok').onclick = tryUnlock;
    inp.onkeydown = function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); tryUnlock(); } };
  }
  /* 切回前台重新验证（v1.6.0）：已设密码且本会话未验证过 → 上锁重验。
   * 两种情形：①桌面端刷新页面后 needUnlock 重新置位；②安卓端从后台切回
   *  （会话密码仍在内存，但按规格要求切回前台必须重新验证）→ relock()
   *  清掉会话密码并弹锁定层。已解锁（lockArmed）不重复弹。 */
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    if (!S.hasPass() || lockArmed) return;
    if (S.isLocked()) return;               /* 已处于锁定态，锁定层已显示 */
    if (S.relock()) {
      lockArmed = false;
      $('#app').hidden = true;
      showLockscreen(function () {
        $('#app').hidden = false;
        renderDashboard();                   /* 解锁后数据已重新载入，刷新主界面 */
        toast('已解锁', 'ok');
      });
    }
  });

  /* =======================================================================
   *  零网络徽章（v1.8.0）
   *  · 启动即挂全局钩子：任何脚本发起 fetch / XMLHttpRequest / WebSocket / EventSource
   *    都会被记录并弹提示（应用本身零网络，出现即异常）；
   *  · 侧栏徽章实时显示"已拦截 N 次外部连接尝试"；
   *  · 注意：OCR 的 ort.min.js / tesseract 若误配远程模型会在此暴露。
   * ===================================================================== */
  var netAttempts = 0;
  function reportNetAttempt(kind, url) {
    netAttempts++;
    try {
      var b = $('#net-badge');
      if (b) {
        b.textContent = '🔒 本地运行 · 已拦截 ' + netAttempts + ' 次外部连接';
        b.style.color = 'var(--abnormal)';
      }
      global.MT.err && global.MT.err.report && global.MT.err.report('E1602', kind + ' ' + String(url || '').slice(0, 120));
      toast('已阻止一次外部网络连接（应用承诺零网络）', 'error');
    } catch (e) { }
  }
  /* v1.9.0：本地资源白名单。OCR 引擎（onnxruntime-web / Tesseract worker）
   * 需要用 fetch / XHR 加载同源的 .onnx / .wasm / 字典 / tessdata——
   * 这些是应用自带的本地文件（Windows 虚拟主机 app.metabo.local、
   * 安卓 WebViewAssetLoader appassets.androidplatform.net，均与页面同源），
   * 不是外部网络。只放行"与当前页面同源"的 URL 与 blob:/data: 内存对象，
   * 其余一律拦截，零网络承诺不变。 */
  function isLocalUrl(u) {
    if (u === null || u === undefined) return false;
    var s = String(u);
    if (!s) return false;
    try {
      var url = new URL(s, document.baseURI || document.location.href);
      var p = url.protocol;
      if (p === 'blob:' || p === 'data:') return true;      /* 本地内存对象 */
      if (p !== 'https:' && p !== 'http:') return false;
      return url.origin === document.location.origin;       /* 同源 = 应用自带资源 */
    } catch (e) { return true; }   /* 解析不了的按相对路径处理（本地） */
  }
  function armNetGuard() {
    try {
      if (typeof global.fetch === 'function') {
        var _fetch = global.fetch;
        global.fetch = function (u) {
          if (isLocalUrl(u)) return _fetch.apply(global, arguments);
          reportNetAttempt('fetch', u);
          return Promise.reject(new Error('blocked: zero-network app'));
        };
      }
      if (global.XMLHttpRequest) {
        var _open = global.XMLHttpRequest.prototype.open;
        global.XMLHttpRequest.prototype.open = function (m, u) {
          if (isLocalUrl(u)) return _open.apply(this, arguments);
          reportNetAttempt('xhr', u);
          throw new Error('blocked: zero-network app');
        };
      }
      if (global.WebSocket) {
        var _WS = global.WebSocket;
        global.WebSocket = function (u) { reportNetAttempt('websocket', u); throw new Error('blocked: zero-network app'); };
      }
      if (global.EventSource) {
        var _ES = global.EventSource;
        global.EventSource = function (u) { reportNetAttempt('eventsource', u); throw new Error('blocked: zero-network app'); };
      }
    } catch (e) { }
  }

  /* =======================================================================
   *  启动
   * ===================================================================== */
  function init() {
    try {
      boot2();
    } catch (err) {
      if (global.__mtFail) global.__mtFail('初始化失败', (err && err.stack) || String(err));
      else throw err;
    }
  }

  function boot2() {
    armNetGuard();   /* v1.8.0：零网络监控必须在任何业务代码前挂上 */
    S.load();
    applyTheme();
    applyElder();
    if (global.matchMedia) {
      global.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
        if ((S.prefs().theme || 'auto') === 'auto') { applyTheme(); renderDashboard(); }
      });
    }
    var verEl = $('#ver'); if (verEl) verEl.textContent = 'v' + appVersion();
    bind();
    bindMobileNav();
    /* v1.5.0：用药提醒后台同步（安卓端排程与漏服快照，不打开该页也生效） */
    if (global.MT.Meds && global.MT.Meds.boot) { try { global.MT.Meds.boot(); } catch (e) { } }
    var withData = metricsWithData();
    if (withData.length) state.trendMetric = withData[0].key;
    $('#boot').remove();
    function enter() {
      $('#app').hidden = false;
      /* v1.8.2：启动成功 → 通知 index.html 关闭启动保护，此后错误走运行期容错 */
      try { if (global.__mtBootOK) global.__mtBootOK(); } catch (e) { }
      go('dashboard');
      /* v1.6.1：锁定占位空档案不弹引导（否则保存会把空档案写盘覆盖密文） */
      if (!S.isLocked()) maybeOnboard();
      setTimeout(function () { global.MT.charts.resizeAll(); }, 120);
    }
    function afterConsent() {
      /* v1.6.0：数据已加密且未解锁 → 先密码验证 */
      if (S.isLocked()) {
        $('#app').hidden = true;
        showLockscreen(function () { enter(); });
      } else {
        if (S.hasPass()) lockArmed = true;
        enter();
      }
    }
    /* v1.6.1 修复（恶性数据丢失）：锁定态下内存是占位空档案，consent 判断必然为"未同意"，
     * 若此时弹同意页，用户点"同意"会触发 setPref 落盘，把磁盘上的真实密文覆盖成空档案明文。
     * → 锁定态一律跳过同意页，先解锁（解锁后 S.load() 会载入真实数据再做判断）。 */
    if (!consentDone() && !S.isLocked()) {
      $('#app').hidden = true;
      showConsent(afterConsent);
    } else if (S.isLocked()) {
      afterConsent();
    } else {
      afterConsent();
    }
    /* v1.6.0：安卓端自动周备份（静默写入 Download/Metamarker，仅本机） */
    scheduleAutoBackup();
  }

  /* =======================================================================
   *  自动备份（v1.6.0，仅安卓端）
   *  · 首次启动延迟 8 秒做一次检查，之后每 24 小时检查一次；
   *  · 距上次备份 ≥ 7 天且有新数据时，静默导出 JSON 到系统下载目录；
   *  · 备份时间戳存 localStorage（与业务数据分离，清空数据不影响周期）。
   * ===================================================================== */
  var BK_KEY = 'metamarker.lastBackup';
  function autoBackupCheck() {
    if (!(global.MTAndroid && global.MTAndroid.autoBackup)) return;     /* 仅安卓壳 */
    if (!(S.prefs().autoBackup)) return;                                /* 设置页开关未开 */
    try {
      var last = parseInt(global.localStorage.getItem(BK_KEY) || '0', 10) || 0;
      var now = Date.now();
      if (now - last < 7 * 86400000) return;                            /* 未满 7 天 */
      if (!S.all().length) return;                                     /* 无数据（含未解锁）不备份 */
      var name = 'Metamarker自动备份_' + global.MT.report.fileStamp() + '.json';
      global.MTAndroid.autoBackup(name, b64encodeFor(S.exportJSON()));
      global.localStorage.setItem(BK_KEY, String(now));
    } catch (e) {
      try { global.MT.err && global.MT.err.report && global.MT.err.report('E1601', e); } catch (e2) { }
    }
  }
  function scheduleAutoBackup() {
    setTimeout(autoBackupCheck, 8000);
    setInterval(autoBackupCheck, 24 * 3600 * 1000);
  }
  function b64encodeFor(str) {
    try {
      return global.btoa(unescape(encodeURIComponent(str)));
    } catch (e) { return ''; }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  global.MT.app = { go: go, state: state, refresh: function () { renderDashboard(); renderEntry(); renderTrend(); renderSettings(); } };
})(window);
