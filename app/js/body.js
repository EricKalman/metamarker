/* =========================================================================
 * Metamarker - 人体系统结构图 / 身体档案 (v1.4.1 精细版)
 * 解剖级人体模型：器官轮廓 + 系统热点 + 引线指向 + 呼吸/能量流动效。
 * 点击热点 → 自动滚动到下方对应系统详情。
 * ========================================================================= */
(function (global) {
  'use strict';
  var S = global.MT.store;
  var focusSys = null;

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function hasData(key) { return S.series(key).length > 0; }

  /* ------------------------------------------------------------------
   * 系统热点（解剖学位置）：
   *   nervous 头脑 / sensory 眼 / endocrine 颈胸(甲状腺胰腺) / respiratory 胸(肺)
   *   circulatory 胸(心) / immune 胸腺区 / digestive 腹(肝胃肠) / motor 四肢
   *   urogenital 盆腔 / other 全身(右下角)
   * label 侧：l=左 r=右，引线从热点拉到图两侧的编号标签
   * ------------------------------------------------------------------ */
  var HOT = [
    { id: 'nervous',    x: 150, y: 52,  r: 15, lx: 46,  ly: 44,  side: 'l' },
    { id: 'sensory',    x: 172, y: 66,  r: 9,  lx: 46,  ly: 92,  side: 'l' },
    { id: 'endocrine',  x: 150, y: 128, r: 11, lx: 46,  ly: 140, side: 'l' },
    { id: 'respiratory',x: 128, y: 118, r: 13, lx: 46,  ly: 188, side: 'l' },
    { id: 'circulatory',x: 172, y: 122, r: 12, lx: 254, ly: 96,  side: 'r' },
    { id: 'immune',     x: 150, y: 158, r: 10, lx: 254, ly: 140, side: 'r' },
    { id: 'digestive',  x: 150, y: 196, r: 13, lx: 254, ly: 184, side: 'r' },
    { id: 'motor',      x: 106, y: 288, r: 12, lx: 46,  ly: 288, side: 'l' },
    { id: 'urogenital', x: 150, y: 262, r: 11, lx: 254, ly: 258, side: 'r' },
    { id: 'other',      x: 196, y: 320, r: 9,  lx: 254, ly: 320, side: 'r' }
  ];

  function sysIndex(id) { return global.MT.SYSTEMS.findIndex(function (s) { return s.id === id; }) + 1; }

  /* 精细人体 SVG：头/脑沟回、颈、锁骨、胸腔（双肺+心）、肋弓、膈肌、
   * 腹腔（肝/胃/肠）、骨盆、四肢肌肉线条 —— 全部矢量路径 + 渐变 + 发光滤镜 */
  function figureSVG() {
    var hot = HOT.map(function (h, i) {
      var s = global.MT.system(h.id);
      var n = sysIndex(h.id);
      /* 引线：热点 → 边缘标签（贝塞尔，带端点光晕） */
      var midX = h.side === 'l' ? (h.lx + 26) : (h.lx - 26);
      var lead = '<path class="hs-lead" d="M' + h.x + ' ' + h.y + ' Q' + midX + ' ' + h.y + ' ' + h.lx + ' ' + h.ly + '" fill="none" stroke="' + s.color + '" stroke-opacity="0.5" stroke-width="1.1" stroke-dasharray="3 3"/>';
      /* 边缘编号标签（胶囊） */
      var tag = '<g class="hs-tag" data-sys="' + h.id + '" style="cursor:pointer">' +
        '<rect x="' + (h.side === 'l' ? h.lx - 34 : h.lx - 6) + '" y="' + (h.ly - 11) + '" width="40" height="22" rx="11" fill="' + s.color + '" fill-opacity="0.16" stroke="' + s.color + '" stroke-opacity="0.55" stroke-width="1"/>' +
        '<circle cx="' + (h.side === 'l' ? h.lx - 22 : h.lx + 6) + '" cy="' + h.ly + '" r="7.5" fill="' + s.color + '"/>' +
        '<text x="' + (h.side === 'l' ? h.lx - 22 : h.lx + 6) + '" y="' + (h.ly + 3.4) + '" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">' + n + '</text>' +
        '<text x="' + (h.side === 'l' ? h.lx + 10 : h.lx - 12) + '" y="' + (h.ly + 4) + '" text-anchor="' + (h.side === 'l' ? 'start' : 'end') + '" font-size="10" font-weight="600" fill="' + s.color + '" fill-opacity="0.95">' + s.name + '</text></g>';
      return '<g class="hs" data-sys="' + h.id + '" style="cursor:pointer">' + lead + tag +
        /* 热点本体：脉冲光环 + 玻璃芯 */
        '<circle class="hs-pulse" cx="' + h.x + '" cy="' + h.y + '" r="' + h.r + '" fill="' + s.color + '" fill-opacity="0.35" style="animation:hsPulse 3.2s ease-in-out ' + (i * 0.27).toFixed(2) + 's infinite"/>' +
        '<circle class="hs-core" cx="' + h.x + '" cy="' + h.y + '" r="' + (h.r - 4) + '" fill="' + s.color + '" fill-opacity="0.95" stroke="#fff" stroke-width="1.6" stroke-opacity="0.9"/>' +
        '<text x="' + h.x + '" y="' + (h.y + 3.6) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">' + n + '</text>' +
        '</g>';
    }).join('');

    return '<svg viewBox="0 0 300 420" class="body-svg" width="100%" role="img" aria-label="人体系统示意图">' +
      '<defs>' +
      /* 深空生物感背景 */
      '<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#0c1e19"/><stop offset="0.55" stop-color="#0e281f"/><stop offset="1" stop-color="#113a2c"/></linearGradient>' +
      '<radialGradient id="bgGlow" cx="0.5" cy="0.32" r="0.75">' +
      '<stop offset="0" stop-color="#2dd4bf" stop-opacity="0.10"/><stop offset="1" stop-color="#2dd4bf" stop-opacity="0"/></radialGradient>' +
      /* 人体主体：青绿生物光渐变（多层） */
      '<linearGradient id="flesh" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#5eead4" stop-opacity="0.20"/>' +
      '<stop offset="0.5" stop-color="#2dd4bf" stop-opacity="0.11"/>' +
      '<stop offset="1" stop-color="#14b8a6" stop-opacity="0.05"/></linearGradient>' +
      '<linearGradient id="fleshDeep" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#134e4a" stop-opacity="0.55"/>' +
      '<stop offset="1" stop-color="#0f3d38" stop-opacity="0.30"/></linearGradient>' +
      '<linearGradient id="edge" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#99f6e4"/><stop offset="0.6" stop-color="#2dd4bf"/><stop offset="1" stop-color="#0d9488"/></linearGradient>' +
      /* 器官渐变 */
      '<radialGradient id="lung" cx="0.5" cy="0.4" r="0.7">' +
      '<stop offset="0" stop-color="#5bb6a0" stop-opacity="0.42"/><stop offset="1" stop-color="#5bb6a0" stop-opacity="0.10"/></radialGradient>' +
      '<radialGradient id="heart" cx="0.42" cy="0.38" r="0.75">' +
      '<stop offset="0" stop-color="#f87171" stop-opacity="0.75"/><stop offset="1" stop-color="#b91c1c" stop-opacity="0.28"/></radialGradient>' +
      '<radialGradient id="liver" cx="0.5" cy="0.5" r="0.75">' +
      '<stop offset="0" stop-color="#d99a2b" stop-opacity="0.42"/><stop offset="1" stop-color="#92400e" stop-opacity="0.14"/></radialGradient>' +
      '<radialGradient id="brain" cx="0.5" cy="0.42" r="0.72">' +
      '<stop offset="0" stop-color="#a78bfa" stop-opacity="0.5"/><stop offset="1" stop-color="#6d28d9" stop-opacity="0.12"/></radialGradient>' +
      /* 中轴能量流 */
      '<linearGradient id="core" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#5eead4" stop-opacity="0"/>' +
      '<stop offset="0.3" stop-color="#5eead4" stop-opacity="0.6"/>' +
      '<stop offset="0.7" stop-color="#2dd4bf" stop-opacity="0.6"/>' +
      '<stop offset="1" stop-color="#5eead4" stop-opacity="0"/></linearGradient>' +
      '<filter id="glow" x="-60%" y="-60%" width="220%" height="220%">' +
      '<feGaussianBlur stdDeviation="3.2" result="b"/>' +
      '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '<filter id="softGlow" x="-40%" y="-40%" width="180%" height="180%">' +
      '<feGaussianBlur stdDeviation="1.6" result="b"/>' +
      '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '</defs>' +

      /* 背景 + 网格 + 光晕 */
      '<rect x="0" y="0" width="300" height="420" rx="22" fill="url(#bg)"/>' +
      '<rect x="0" y="0" width="300" height="420" rx="22" fill="url(#bgGlow)"/>' +
      '<g stroke="#2dd4bf" stroke-opacity="0.055">' +
      '<path d="M0 70 H300 M0 140 H300 M0 210 H300 M0 280 H300 M0 350 H300"/>' +
      '<path d="M60 0 V420 M120 0 V420 M180 0 V420 M240 0 V420"/></g>' +
      /* 四角装饰刻度（科技感） */
      '<g stroke="#5eead4" stroke-opacity="0.35" stroke-width="1.4" fill="none">' +
      '<path d="M14 26 V14 H26"/><path d="M274 14 H286 V26"/><path d="M286 394 V406 H274"/><path d="M26 406 H14 V394"/></g>' +

      /* ===== 人体（呼吸动画组） ===== */
      '<g class="body-anim">' +
      /* 头骨 + 脑沟回（神经系统） */
      '<ellipse cx="150" cy="52" rx="26" ry="29" fill="url(#flesh)" stroke="url(#edge)" stroke-width="1.6"/>' +
      '<ellipse cx="150" cy="46" rx="17" ry="15" fill="url(#brain)" stroke="#a78bfa" stroke-opacity="0.4" stroke-width="0.8"/>' +
      '<path d="M141 38 Q146 33 152 37 Q158 33 159 40 Q163 45 158 49 Q159 55 152 54 Q146 57 143 51 Q138 47 141 38" fill="none" stroke="#c4b5fd" stroke-opacity="0.55" stroke-width="0.9"/>' +
      /* 眼睛（感觉系统，右眼位） */
      '<path d="M164 66 Q168 62 173 66 Q168 70 164 66 Z" fill="#99f6e4" fill-opacity="0.5" stroke="#5eead4" stroke-opacity="0.5" stroke-width="0.6"/>' +
      /* 颈 + 甲状腺示意 */
      '<path d="M142 80 L142 92 L158 92 L158 80" fill="url(#flesh)" stroke="url(#edge)" stroke-width="1.2"/>' +
      '<path d="M146 88 Q150 91 154 88" fill="none" stroke="#e0719b" stroke-opacity="0.5" stroke-width="2" stroke-linecap="round"/>' +
      /* 锁骨与肩 */
      '<path d="M118 96 Q134 102 146 98 M182 96 Q166 102 154 98" fill="none" stroke="#5eead4" stroke-opacity="0.4" stroke-width="1.2" stroke-linecap="round"/>' +
      /* 躯干（解剖轮廓：肩-胸廓-腰-髋） */
      '<path d="M116 98 Q150 88 184 98 L192 152 Q188 184 182 206 Q168 216 150 218 Q132 216 118 206 Q112 184 108 152 Z" fill="url(#fleshDeep)" stroke="url(#edge)" stroke-width="1.6"/>' +
      /* 双肺（呼吸系统，左右两叶，支气管分叉） */
      '<path d="M136 108 Q126 112 124 132 Q123 152 131 158 Q137 154 138 138 Q139 120 136 108 Z" fill="url(#lung)" stroke="#5bb6a0" stroke-opacity="0.55" stroke-width="1"/>' +
      '<path d="M164 108 Q174 112 176 132 Q177 152 169 158 Q163 154 162 138 Q161 120 164 108 Z" fill="url(#lung)" stroke="#5bb6a0" stroke-opacity="0.55" stroke-width="1"/>' +
      '<path d="M150 106 L150 116 M150 116 Q144 118 141 122 M150 116 Q156 118 159 122" fill="none" stroke="#99f6e4" stroke-opacity="0.5" stroke-width="1"/>' +
      /* 心脏（循环系统，心尖朝左下，带发光） */
      '<path d="M172 118 Q180 112 183 120 Q186 128 176 136 Q170 141 168 134 Q166 126 172 118 Z" fill="url(#heart)" stroke="#f87171" stroke-opacity="0.7" stroke-width="1" filter="url(#softGlow)"/>' +
      /* 主动脉弓 */
      '<path d="M172 116 Q170 108 162 108 Q158 108 157 114" fill="none" stroke="#e0655f" stroke-opacity="0.5" stroke-width="1.4" stroke-linecap="round"/>' +
      /* 胸腺（免疫系统，胸骨后） */
      '<path d="M150 142 Q146 148 150 154 Q154 148 150 142 Z" fill="#56b3c9" fill-opacity="0.35" stroke="#56b3c9" stroke-opacity="0.5" stroke-width="0.8"/>' +
      /* 肋弓（6 对渐开弧线） */
      '<g fill="none" stroke="#5eead4" stroke-opacity="0.20" stroke-width="1">' +
      '<path d="M122 112 Q150 120 178 112"/>' +
      '<path d="M119 124 Q150 132 181 124"/>' +
      '<path d="M118 136 Q150 144 182 136"/>' +
      '<path d="M119 150 Q150 158 181 150"/>' +
      '<path d="M122 164 Q150 171 178 164"/>' +
      '<path d="M127 178 Q150 184 173 178"/></g>' +
      /* 膈肌分界线 */
      '<path d="M118 168 Q150 178 182 168" fill="none" stroke="#5eead4" stroke-opacity="0.3" stroke-width="1.2" stroke-dasharray="4 3"/>' +
      /* 肝脏（消化系统，右上腹两叶） */
      '<path d="M126 178 Q150 172 174 178 Q172 190 158 194 Q138 196 126 190 Z" fill="url(#liver)" stroke="#d99a2b" stroke-opacity="0.5" stroke-width="1"/>' +
      '<path d="M158 178 Q160 186 158 193" fill="none" stroke="#d99a2b" stroke-opacity="0.45" stroke-width="0.9"/>' +
      /* 胃（左上腹，J 形） */
      '<path d="M138 182 Q132 186 133 193 Q134 199 141 200 Q147 200 148 194 Q148 187 144 184 Q141 182 138 182 Z" fill="#e0719b" fill-opacity="0.22" stroke="#e0719b" stroke-opacity="0.45" stroke-width="0.9"/>' +
      /* 肠道（盘绕波浪线） */
      '<path d="M136 204 Q150 210 164 204 Q150 216 136 210 Q150 220 164 214 Q152 224 140 218" fill="none" stroke="#d99a2b" stroke-opacity="0.4" stroke-width="1.3" stroke-linecap="round"/>' +
      /* 脊柱能量流（中轴发光） */
      '<path d="M150 96 Q152 150 150 216" stroke="url(#core)" stroke-width="4" fill="none" stroke-linecap="round" filter="url(#glow)" class="spine-flow"/>' +
      /* 骨盆 */
      '<path d="M126 210 Q150 224 174 210 Q176 228 170 238 Q160 246 150 246 Q140 246 130 238 Q124 228 126 210 Z" fill="url(#flesh)" stroke="url(#edge)" stroke-width="1.3"/>' +
      /* 手臂（肌肉双线：外轮廓+内高光） */
      '<path d="M116 102 Q94 150 86 200" stroke="url(#flesh)" stroke-width="16" fill="none" stroke-linecap="round"/>' +
      '<path d="M116 102 Q94 150 86 200" stroke="url(#edge)" stroke-width="1.4" fill="none" stroke-linecap="round" opacity="0.85"/>' +
      '<path d="M118 108 Q99 150 92 194" stroke="#5eead4" stroke-opacity="0.25" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M184 102 Q206 150 214 200" stroke="url(#flesh)" stroke-width="16" fill="none" stroke-linecap="round"/>' +
      '<path d="M184 102 Q206 150 214 200" stroke="url(#edge)" stroke-width="1.4" fill="none" stroke-linecap="round" opacity="0.85"/>' +
      '<path d="M182 108 Q201 150 208 194" stroke="#5eead4" stroke-opacity="0.25" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      /* 手掌 */
      '<circle cx="86" cy="204" r="7" fill="url(#flesh)" stroke="url(#edge)" stroke-width="1.1"/>' +
      '<circle cx="214" cy="204" r="7" fill="url(#flesh)" stroke="url(#edge)" stroke-width="1.1"/>' +
      /* 腿（股骨-胫骨双段，肌肉高光） */
      '<path d="M132 244 Q124 300 120 356 Q118 380 116 392" stroke="url(#flesh)" stroke-width="18" fill="none" stroke-linecap="round"/>' +
      '<path d="M132 244 Q124 300 120 356 Q118 380 116 392" stroke="url(#edge)" stroke-width="1.4" fill="none" stroke-linecap="round" opacity="0.85"/>' +
      '<path d="M134 250 Q127 300 123 350" stroke="#5eead4" stroke-opacity="0.22" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
      '<path d="M168 244 Q176 300 180 356 Q182 380 184 392" stroke="url(#flesh)" stroke-width="18" fill="none" stroke-linecap="round"/>' +
      '<path d="M168 244 Q176 300 180 356 Q182 380 184 392" stroke="url(#edge)" stroke-width="1.4" fill="none" stroke-linecap="round" opacity="0.85"/>' +
      '<path d="M166 250 Q173 300 177 350" stroke="#5eead4" stroke-opacity="0.22" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
      /* 膝盖关节 */
      '<circle cx="121" cy="322" r="5.5" fill="none" stroke="#5eead4" stroke-opacity="0.35" stroke-width="1"/>' +
      '<circle cx="179" cy="322" r="5.5" fill="none" stroke="#5eead4" stroke-opacity="0.35" stroke-width="1"/>' +
      /* 脚掌 */
      '<path d="M116 392 Q112 400 104 402 L116 404 Z" fill="url(#flesh)" stroke="url(#edge)" stroke-width="0.9"/>' +
      '<path d="M184 392 Q188 400 196 402 L184 404 Z" fill="url(#flesh)" stroke="url(#edge)" stroke-width="0.9"/>' +
      '</g>' +

      hot +
      /* 底部标题条 */
      '<g>' +
      '<rect x="70" y="404" width="160" height="12" rx="6" fill="#2dd4bf" fill-opacity="0.10"/>' +
      '<text x="150" y="413" text-anchor="middle" font-size="8" letter-spacing="3" fill="#5eead4" fill-opacity="0.7">METAMARKER · BODY MAP</text></g>' +
      '</svg>';
  }

  function sysStats(id) {
    var ms = global.MT.metricsOfSystem(id).filter(function (m) { return hasData(m.key); });
    return { metrics: ms, archives: S.archiveCountForSystem(id) };
  }

  function render(container) {
    container.innerHTML =
      '<div class="body-layout">' +
      '  <div class="body-fig">' + figureSVG() + '<p class="muted small" style="text-align:center">点击身体上的编号或名称查看对应系统</p></div>' +
      '  <div class="body-systems" id="body-systems"></div>' +
      '</div>' +
      '<div class="panel" id="body-detail" hidden></div>';

    var fig = container.querySelector('.body-fig');
    /* 热点 + 边缘标签都可点击 */
    fig.querySelectorAll('.hs, .hs-tag').forEach(function (g) {
      g.addEventListener('click', function () { showDetail(g.dataset.sys, true); });
    });
    renderSystems();
    if (focusSys) { showDetail(focusSys, true); focusSys = null; }
  }

  function renderSystems() {
    var el = $('#body-systems');
    el.innerHTML = global.MT.SYSTEMS.map(function (s) {
      var st = sysStats(s.id);
      var has = st.metrics.length || st.archives;
      return '<div class="sys-card' + (has ? ' has' : '') + '" data-sys="' + s.id + '" style="--c:' + s.color + '">' +
        '<div class="sys-ico" style="background:' + s.color + '22;color:' + s.color + '">' + s.icon + '</div>' +
        '<div class="sys-body"><div class="sys-name">' + esc(s.name) + ' <span class="muted small">' + esc(s.en) + '</span></div>' +
        '<div class="sys-sub">' + (st.metrics.length ? st.metrics.length + ' 项有数据' : '暂无指标') +
        (st.archives ? ' · ' + st.archives + ' 份报告' : '') + '</div></div>' +
        '<div class="sys-num" style="color:' + s.color + '">' + sysIndex(s.id) + '</div></div>';
    }).join('');
    el.querySelectorAll('.sys-card').forEach(function (c) {
      c.addEventListener('click', function () { showDetail(c.dataset.sys, true); });
    });
  }

  /* showDetail(id, scroll)：scroll=true 时平滑滚动到详情面板（热点点击/仪表盘进入时） */
  function showDetail(id, scroll) {
    var s = global.MT.system(id); if (!s) return;
    var detail = $('#body-detail'); detail.hidden = false;
    var st = sysStats(id);
    var mrows = st.metrics.length ? st.metrics.map(function (m) {
      var lv = S.latest(m.key); var unit = S.unitFor(m.key);
      var ev = lv ? global.MT.evaluate(m.key, lv.value, S.profile()) : null;
      return '<div class="rec"><div class="rec-l"><div>' + (m.icon || '') + ' ' + esc(m.name) +
        (lv ? ' <b>' + global.MT.format(m.key, lv.value, unit) + '</b>' : ' <span class="muted">未录入</span>') + '</div>' +
        '<div class="rec-d">' + (ev ? ev.label : '') + '</div></div>' +
        (lv ? '<button class="btn sm ghost" data-trend="' + m.key + '">趋势</button>' : '<span></span>') + '</div>';
    }).join('') : '<p class="muted small">该系统暂无直接指标，可上传检测报告或手动录入。</p>';

    var arch = S.archivesForSystem(id);
    var arows = arch.length ? arch.slice().reverse().map(function (a) {
      return '<div class="rec"><div class="rec-l"><div>' + (a.thumb ? '<img class="arch-thumb" src="' + a.thumb + '"/>' : (a.type === 'pdf' ? '📄' : '🖼️')) +
        ' <b>' + esc(a.fileName) + '</b></div><div class="rec-d">报告日期 ' + esc(a.reportDate || '—') + (a.recordId ? ' · 已入档' : '') + '</div></div>' +
        '<button class="btn sm ghost" data-delarch="' + a.id + '">删除</button></div>';
    }).join('') : '<p class="muted small">还没有上传到该系统的报告。</p>';

    detail.innerHTML = '<div class="panel-title" style="color:' + s.color + '">' + s.icon + ' ' + esc(s.name) +
      ' <span class="muted small">' + esc(s.en) + '</span></div>' +
      '<p class="muted small">' + esc(s.desc) + '</p>' +
      '<div class="sec-label" style="margin-top:8px">相关指标</div>' + mrows +
      '<div class="sec-label" style="margin-top:8px">上传的报告</div>' + arows +
      '<div class="row end" style="margin-top:10px">' +
      '<button class="btn ghost" id="bd-entry">录入指标</button>' +
      '<button class="btn primary" id="bd-upload">上传报告到此系统</button></div>';

    detail.querySelectorAll('[data-trend]').forEach(function (b) {
      b.onclick = function () { global.MT.app.state && (global.MT.app.state.trendMetric = b.dataset.trend); global.MT.app.go('trend'); };
    });
    detail.querySelectorAll('[data-delarch]').forEach(function (b) {
      b.onclick = function () {
        if (global.confirm('删除这份报告档案？')) { S.deleteArchive(b.dataset.delarch); showDetail(id, false); renderSystems(); }
      };
    });
    $('#bd-entry').onclick = function () { global.MT.app.go('entry'); };
    /* 上传到此系统：报告直接归档到当前系统，不会出现在其他系统下 */
    $('#bd-upload').onclick = function () { if (global.MT.OCR) global.MT.OCR.openPicker(id); };

    /* 点击人体热点 → 平滑滚到详情（手机上详情在系统网格下方） */
    if (scroll) {
      try {
        detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (e) {
        detail.scrollIntoView();
      }
    }
  }

  /* 仪表盘快捷访问：返回有数据/报告的系统 chips */
  function quickHTML() {
    var chips = global.MT.SYSTEMS.filter(function (s) {
      var st = sysStats(s.id); return st.metrics.length || st.archives;
    }).map(function (s) {
      var st = sysStats(s.id);
      return '<button class="sys-chip" data-sys="' + s.id + '" style="--c:' + s.color + '">' +
        '<span class="sys-chip-ico">' + s.icon + '</span>' + esc(s.name) +
        '<span class="sys-chip-n">' + (st.metrics.length + st.archives) + '</span></button>';
    }).join('');
    if (!chips) return '';
    return '<div class="sec-label">身体档案 <span class="sec-sub">点击系统查看部位档案</span></div>' +
      '<div class="sys-chips" id="sys-chips">' + chips +
      '<button class="sys-chip more" data-go="body">全部系统 ›</button></div>';
  }
  function bindQuick(root) {
    var c = root.querySelector('#sys-chips'); if (!c) return;
    c.querySelectorAll('[data-sys]').forEach(function (b) {
      b.onclick = function () { focusSys = b.dataset.sys; global.MT.app.go('body'); };
    });
  }

  global.MT = global.MT || {};
  global.MT.Body = { render: render, quickHTML: quickHTML, bindQuick: bindQuick, sysStats: sysStats };
})(window);
