/* =========================================================================
 * Metamarker - 主题氛围粒子背景（v1.4.3）
 * 设计原则：
 *   1. 低干扰：粒子小、透明度低、运动慢，绝不抢占内容注意力
 *   2. 主题匹配：每套主题一套粒子行为与配色（薄荷薄荷叶 / 晨雾微光 /
 *      樱花花瓣 / 海盐气泡 / 暖阳光斑 / 松林孢子 / 石墨暗夜星尘）
 *   3. 不影响交互：canvas 位于最底层，pointer-events:none
 *   4. 不卡顿：粒子数按屏幕面积自适应（上限 26），单 rAF 循环，
 *      页面不可见时自动暂停；prefers-reduced-motion 时整体禁用
 * ========================================================================= */
(function (global) {
  'use strict';

  var canvas = null, ctx = null, raf = null;
  var parts = [], W = 0, H = 0, DPR = 1;
  var running = false, curTheme = null;
  var reduced = false;

  /* ---------- 主题粒子配置 ---------- */
  var THEMES = {
    /* 薄荷纸感（默认浅色）：薄荷叶轻浮 —— 叶片上浮摇曳（v1.4.4 增强可见度） */
    mint: {
      count: 0.000042, max: 52,          /* 每 px² 密度 → 上限 */
      kind: 'leaf',
      palette: ['#63c3a8', '#8fd4bd', '#4fae92', '#a8e0cf'],
      alpha: [0.22, 0.45], size: [8, 18],
      vy: [-0.34, -0.12], sway: 2.2, rot: true
    },
    /* 暗夜星尘：深空里明灭的星点（v1.4.4 增强） */
    night: {
      count: 0.000056, max: 64,
      kind: 'star',
      palette: ['#6fc7ad', '#9fd8c6', '#c8e8dd', '#5eb89b'],
      alpha: [0.28, 0.60], size: [1.8, 4.2],
      vy: [-0.05, 0.05], sway: 0.5, twinkle: true
    },
    /* 海盐蓝 · 晨雾波光：气泡上浮（v1.4.4 增强） */
    ocean: {
      count: 0.000042, max: 50,
      kind: 'bubble',
      palette: ['#4e9ad8', '#7db8e6', '#a9cfee', '#2f6fa8'],
      alpha: [0.18, 0.42], size: [4, 10],
      vy: [-0.45, -0.14], sway: 1.4
    },
    /* 樱花粉 · 云霞：花瓣飘落（v1.4.4 增强） */
    sakura: {
      count: 0.000042, max: 50,
      kind: 'petal',
      palette: ['#e88fb0', '#f2b3c9', '#d9739a', '#f7d3e0'],
      alpha: [0.26, 0.52], size: [8, 16],
      vy: [0.22, 0.55], sway: 2.6, rot: true
    },
    /* 暖阳橙 · 黄昏：光斑漂移（v1.4.4 增强） */
    amber: {
      count: 0.000036, max: 40,
      kind: 'glow',
      palette: ['#e6a24a', '#f0be7c', '#d98a2b', '#f7d9ac'],
      alpha: [0.14, 0.32], size: [22, 52],
      vy: [-0.08, 0.08], sway: 1.0
    },
    /* 松林绿 · 纸纹：林间孢子 / 光尘下落（v1.4.4 增强） */
    forest: {
      count: 0.000046, max: 54,
      kind: 'spore',
      palette: ['#4fa66e', '#7cc094', '#a5d4b5', '#3f8f5e'],
      alpha: [0.18, 0.40], size: [2.6, 5.6],
      vy: [0.10, 0.30], sway: 1.1
    },
    /* 石墨灰 · 暗夜极光：冷蓝星尘流动（v1.4.4 增强） */
    slate: {
      count: 0.000056, max: 64,
      kind: 'star',
      palette: ['#7aa7cf', '#a8cbe8', '#8fb8dc', '#5f8db8'],
      alpha: [0.24, 0.55], size: [1.8, 4.6],
      vy: [-0.06, 0.06], sway: 0.6, twinkle: true
    }
  };

  /* data-theme 值 → 粒子配置键 */
  function themeKey(t) {
    switch (t) {
      case 'dark': return 'night';
      case 'ocean': case 'sakura': case 'amber':
      case 'forest': case 'slate': return t;
      default: return 'mint';          /* light / auto-light */
    }
  }

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

  function spawn(cfg, anywhere) {
    var p = {
      x: rand(0, W),
      y: anywhere ? rand(0, H) : (cfg.vy && cfg.vy[0] > 0 ? -20 : H + 20),
      c: pick(cfg.palette),
      a: rand(cfg.alpha[0], cfg.alpha[1]),
      s: rand(cfg.size[0], cfg.size[1]),
      vy: rand(cfg.vy[0], cfg.vy[1]),
      vx: rand(-0.08, 0.08),
      ph: rand(0, Math.PI * 2),
      phs: rand(0.004, 0.012),
      r: rand(0, Math.PI * 2),
      rs: rand(-0.012, 0.012)
    };
    return p;
  }

  /* ---------- 强度档位（v1.6.0）：弱 / 中（默认）/ 强 / 关闭 ---------- */
  var LEVELS = {
    low:    { countMul: 0.5,  alphaMul: 0.6, speedMul: 0.6 },
    medium: { countMul: 1.0,  alphaMul: 1.0, speedMul: 1.0 },
    high:   { countMul: 1.6,  alphaMul: 1.35, speedMul: 1.8 },
    off:    null
  };
  var curLevel = 'medium';

  function build(cfg) {
    parts = [];
    var lv = LEVELS[curLevel] || LEVELS.medium;
    var n = Math.min(Math.round(cfg.max * lv.countMul), Math.max(6, Math.round(W * H * cfg.count * lv.countMul)));
    for (var i = 0; i < n; i++) parts.push(spawn(cfg, true));
  }

  /* ---------- 绘制 ---------- */
  function drawLeaf(ctx, p, t) {
    var sway = Math.sin(t * 0.001 + p.ph) * (arguments[3] || 1);
    ctx.save();
    ctx.translate(p.x + sway * 10, p.y);
    ctx.rotate(p.r);
    ctx.globalAlpha = p.a;
    ctx.fillStyle = p.c;
    /* 两段贝塞尔拼一片小叶子 */
    ctx.beginPath();
    ctx.moveTo(0, -p.s / 2);
    ctx.bezierCurveTo(p.s * 0.55, -p.s * 0.28, p.s * 0.5, p.s * 0.35, 0, p.s / 2);
    ctx.bezierCurveTo(-p.s * 0.5, p.s * 0.35, -p.s * 0.55, -p.s * 0.28, 0, -p.s / 2);
    ctx.fill();
    /* 叶脉 */
    ctx.globalAlpha = p.a * 0.5;
    ctx.strokeStyle = p.c;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(0, -p.s / 2);
    ctx.lineTo(0, p.s / 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawCircle(ctx, p, t, cfg, rMul) {
    var tw = 1;
    if (cfg && cfg.twinkle) tw = 0.55 + 0.45 * Math.sin(t * 0.0016 + p.ph * 3);
    ctx.globalAlpha = p.a * tw;
    ctx.fillStyle = p.c;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.s * (rMul || 1), 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGlow(ctx, p, t) {
    var tw = 0.7 + 0.3 * Math.sin(t * 0.001 + p.ph);
    var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s);
    g.addColorStop(0, p.c);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = p.a * tw;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = p.a * 0.5 * tw;
    ctx.fillStyle = p.c;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.s * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPetal(ctx, p, t) {
    ctx.save();
    ctx.translate(p.x + Math.sin(t * 0.001 + p.ph) * 14, p.y);
    ctx.rotate(p.r);
    ctx.globalAlpha = p.a;
    ctx.fillStyle = p.c;
    ctx.beginPath();
    ctx.ellipse(0, 0, p.s * 0.62, p.s * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function frame(t) {
    if (!running) return;
    var cfg = THEMES[curTheme];
    if (!cfg) { raf = null; return; }
    var lv = LEVELS[curLevel] || LEVELS.medium;
    var spd = lv.speedMul;
    ctx.clearRect(0, 0, W, H);
    var i, p;
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      p.y += p.vy * spd;
      p.x += (p.vx + Math.sin(t * 0.0006 + p.ph) * 0.22) * spd;
      p.r += p.rs * spd;
      /* 出界回收 */
      if (p.y < -30 || p.y > H + 30 || p.x < -40 || p.x > W + 40) {
        parts[i] = spawn(cfg, false);
        continue;
      }
      switch (cfg.kind) {
        case 'leaf': drawLeaf(ctx, p, t, cfg.sway); break;
        case 'petal': drawPetal(ctx, p, t); break;
        case 'glow': drawGlow(ctx, p, t); break;
        case 'bubble':
          drawCircle(ctx, p, t, null, 1);
          ctx.globalAlpha = p.a * 0.7;
          ctx.strokeStyle = p.c;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2);
          ctx.stroke();
          break;
        default: drawCircle(ctx, p, t, cfg, 1); break;   /* star / spore */
      }
    }
    raf = global.requestAnimationFrame(frame);
  }

  /* ---------- 生命周期 ---------- */
  function resize() {
    if (!canvas) return;
    DPR = Math.min(global.devicePixelRatio || 1, 2);
    W = global.innerWidth; H = global.innerHeight;
    canvas.width = W * DPR; canvas.height = H * DPR;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (curTheme) build(THEMES[curTheme]);
  }

  function start() {
    if (running || reduced || !ctx) return;
    running = true;
    raf = global.requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    if (raf) { global.cancelAnimationFrame(raf); raf = null; }
  }

  function apply(themeName) {
    if (reduced || curLevel === 'off') { stop(); return; }
    var key = themeKey(themeName);
    if (!canvas) init();
    if (!ctx) return;
    if (key !== curTheme) { curTheme = key; build(THEMES[key]); }
    start();
  }

  /** v1.6.0：设置粒子强度档位（low | medium | high | off），立即重建 */
  function setLevel(lv) {
    if (!LEVELS.hasOwnProperty(lv)) lv = 'medium';
    curLevel = lv;
    if (lv === 'off') { stop(); parts = []; if (ctx) ctx.clearRect(0, 0, W, H); return; }
    if (curTheme && ctx) { build(THEMES[curTheme]); start(); }
  }
  function level() { return curLevel; }

  var inited = false;
  function init() {
    if (inited) return;
    inited = true;
    try {
      if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        reduced = true; return;
      }
      canvas = document.createElement('canvas');
      canvas.id = 'ambient-bg';
      canvas.setAttribute('aria-hidden', 'true');
      ctx = canvas.getContext('2d');
      if (!ctx) { canvas = null; return; }
      /* 插到 body 最前，配合 CSS 置于所有内容之下 */
      if (document.body.firstChild) document.body.insertBefore(canvas, document.body.firstChild);
      else document.body.appendChild(canvas);
      resize();
      global.addEventListener('resize', function () {
        /* 防抖：停止后 200ms 重建 */
        stop();
        clearTimeout(init._rt);
        init._rt = setTimeout(function () { resize(); if (curTheme) start(); }, 200);
      });
      /* 页面不可见时暂停（省电） */
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) stop();
        else if (curTheme) start();
      });
    } catch (e) { canvas = null; ctx = null; }
  }

  /* ---------- 对外接口 ---------- */
  global.MT = global.MT || {};
  global.MT.ambient = {
    apply: apply,
    stop: stop,
    start: start,
    setLevel: setLevel,
    level: level,
    disabled: function () { return reduced; }
  };
})(window);
