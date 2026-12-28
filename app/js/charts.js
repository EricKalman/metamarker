/* =========================================================================
 * MetaboTrack - 图表（ECharts）
 * 阈值带（markArea）+ 异常点着色 + 迷你 sparkline
 * ========================================================================= */
(function (global) {
  'use strict';

  var PALETTE = {
    light: {
      text: '#475569', sub: '#94a3b8', line: '#e2e8f0', split: '#eef2f7',
      primary: '#0d9488',
      normal: '#16a34a', normalBg: 'rgba(34,197,94,0.13)',
      warn: '#e08c00', warnBg: 'rgba(245,158,11,0.16)',
      abnormal: '#dc2626', abnormalBg: 'rgba(239,68,68,0.13)',
      area: 'rgba(13,148,136,0.10)',
      target: '#6366f1'
    },
    dark: {
      text: '#cbd5e1', sub: '#64748b', line: '#334155', split: '#273449',
      primary: '#2dd4bf',
      normal: '#4ade80', normalBg: 'rgba(74,222,128,0.14)',
      warn: '#fbbf24', warnBg: 'rgba(251,191,36,0.16)',
      abnormal: '#f87171', abnormalBg: 'rgba(248,113,113,0.16)',
      area: 'rgba(45,212,191,0.12)',
      target: '#a5b4fc'
    }
  };
  var DARK_THEMES = { dark: 1, slate: 1, midnight: 1 };
  function isDark(theme) { return !!DARK_THEMES[theme]; }
  /* 各主题强调色（图表主色跟随主题，而不是永远 teal） */
  var THEME_PRIMARY = {
    light: '#0d9488', dark: '#2dd4bf',
    ocean: '#3b82c4', sakura: '#d9739a', amber: '#d98a2b',
    forest: '#3f8f5e', slate: '#7aa7cf'
  };
  function pal(theme) {
    var p;
    if (PALETTE[theme]) p = PALETTE[theme];
    else p = (DARK_THEMES[theme] && PALETTE.dark) ? PALETTE.dark : PALETTE.light;
    /* 主题强调色覆盖（克隆，避免污染共享调色板） */
    if (THEME_PRIMARY[theme]) {
      p = {
        primary: THEME_PRIMARY[theme], area: hexA(THEME_PRIMARY[theme], 0.10),
        normal: p.normal, normalBg: p.normalBg, warn: p.warn, warnBg: p.warnBg,
        abnormal: p.abnormal, abnormalBg: p.abnormalBg, text: p.text, sub: p.sub,
        line: p.line, split: p.split, target: p.target
      };
    }
    return p;
  }
  /* #rrggbb -> rgba(r,g,b,a) */
  function hexA(hex, a) {
    try {
      var n = parseInt(hex.slice(1), 16);
      return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
    } catch (e) { return hex; }
  }
  function levelColor(p, lv) {
    return lv === 'abnormal' ? p.abnormal : (lv === 'warn' ? p.warn : p.normal);
  }

  var registry = [];
  function reg(c) { registry.push(c); return c; }
  function resizeAll() { registry.forEach(function (c) { try { c.resize(); } catch (e) { } }); }
  global.addEventListener('resize', function () { clearTimeout(global.__mtRz); global.__mtRz = setTimeout(resizeAll, 120); });

  /* 老年人模式：字号 / 符号同步放大，保证图表文字与界面其余部分一样可读 */
  function elderOn() {
    return !!(global.MT && global.MT.ui && global.MT.ui.isElder && global.MT.ui.isElder());
  }
  function fs(n) { return elderOn() ? Math.round(n * 1.4) : n; }
  function sym(n) { return elderOn() ? Math.round(n * 1.35) : n; }
  /* 每次渲染后立即 resize：容器尺寸随老年人模式 / 视图切换变化时，画布不再过期 */
  function fit(c) { try { if (c && c.resize) c.resize(); } catch (e) { } }

  function fmtDate(iso, withTime) {
    var s = String(iso).replace('T', ' ');
    var d = s.slice(5, 10).replace('-', '/');
    return withTime ? d + ' ' + s.slice(11, 16) : d;
  }
  /* 时间戳 -> 本地时区字符串（避免 toISOString 造成的日期偏移） */
  function localIso(v) {
    var d = new Date(v);
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
      'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* 依据 zones 生成阈值带（升序、连续覆盖） */
  function buildBands(zones, p) {
    if (!zones || !zones.length) return [];
    var bands = [], lo = 'min';
    zones.forEach(function (z) {
      var hi = (z.upTo === null) ? 'max' : z.upTo;
      var bg = z.level === 'abnormal' ? p.abnormalBg : (z.level === 'warn' ? p.warnBg : p.normalBg);
      bands.push([{ yAxis: lo, itemStyle: { color: bg }, label: { show: false } },
                  { yAxis: hi }]);
      lo = hi;
    });
    return bands;
  }

  /* ---------------- 迷你趋势线 ---------------- */
  function sparkline(el, values, opts) {
    opts = opts || {};
    var p = pal(opts.theme || 'light');
    if (!values || values.length < 2) {
      el.innerHTML = '<svg viewBox="0 0 100 28" preserveAspectRatio="none" style="width:100%;height:100%">' +
        '<line x1="0" y1="14" x2="100" y2="14" stroke="' + p.line + '" stroke-width="2" stroke-dasharray="3 3"/></svg>';
      return null;
    }
    var chart = global.echarts.getInstanceByDom(el) || global.echarts.init(el, null, { renderer: 'svg' });
    var min = Math.min.apply(null, values), max = Math.max.apply(null, values);
    if (max - min < 1e-9) { min -= 1; max += 1; }
    chart.setOption({
      animation: false,
      grid: { left: 1, right: 1, top: 3, bottom: 3, containLabel: false },
      xAxis: { type: 'category', show: false, boundaryGap: false, data: values.map(function (_, i) { return i; }) },
      yAxis: { type: 'value', show: false, min: min - (max - min) * 0.15, max: max + (max - min) * 0.15 },
      series: [{
        type: 'line', data: values, showSymbol: false, smooth: true,
        lineStyle: { width: elderOn() ? 3 : 2, color: opts.color || p.primary },
        areaStyle: { color: opts.color || p.primary, opacity: 0.10 }
      }]
    }, true);
    fit(chart);
    return reg(chart);
  }

  /* ---------------- 主趋势图 ---------------- */
  /* cfg: { key, points, unit, theme, height, showLabel, target } */
  function trend(el, cfg) {
    var p = pal(cfg.theme || 'light');
    var m = global.MT.metric(cfg.key);
    var unit = cfg.unit || (m ? m.base : '');
    var zones = global.MT.zonesFor(cfg.key, global.MT.store.profile());
    var pts = cfg.points || [];
    var chart = global.echarts.getInstanceByDom(el) || global.echarts.init(el, null, { renderer: 'canvas' });

    var data = pts.map(function (o) {
      return {
        value: [o.date, o.value],
        itemStyle: { color: levelColor(p, o.level), borderColor: '#fff', borderWidth: 1 },
        symbolSize: o.level === 'normal' ? sym(7) : sym(11),
        _label: o.label, _raw: o.value
      };
    });

    var min = pts.length ? Math.min.apply(null, pts.map(function (o) { return o.value; })) : 0;
    var max = pts.length ? Math.max.apply(null, pts.map(function (o) { return o.value; })) : 1;
    var zmin = zones && zones.length ? null : null;
    if (zones && zones.length) {
      var nums = zones.filter(function (z) { return z.upTo !== null; }).map(function (z) { return z.upTo; });
      min = Math.min(min, Math.min.apply(null, nums));
      max = Math.max(max, Math.max.apply(null, nums));
    }
    var padV = (max - min) * 0.12 || 1;

    var option = {
      animation: false,
      backgroundColor: 'transparent',
      grid: { left: 8, right: 16, top: 18, bottom: elderOn() ? 14 : 8, containLabel: true },
      tooltip: {
        trigger: 'axis',
        backgroundColor: isDark(cfg.theme) ? '#1e293b' : '#ffffff',
        borderColor: isDark(cfg.theme) ? '#334155' : '#e2e8f0',
        textStyle: { color: p.text, fontSize: fs(12) },
        formatter: function (ps) {
          if (!ps || !ps.length) return '';
          var o = ps[0].data;
          var raw = o._raw;
          var s = fmtDate(o.value[0], true) + '<br/>';
          s += '<b>' + global.MT.formatNum(cfg.key, raw, unit) + '</b> ' + unit;
          if (o._label) s += ' · <span style="color:' + levelColor(p, _lvl(o)) + '">' + o._label + '</span>';
          return s;
        }
      },
      xAxis: {
        type: 'time',
        axisLine: { lineStyle: { color: p.line } },
        /* 老年人模式下标签放大 1.4 倍后极易互相重叠：自动隐藏放不下的标签 */
        axisLabel: {
          color: p.sub, fontSize: fs(11), hideOverlap: true,
          interval: elderOn() ? 'auto' : undefined,
          formatter: function (v) { return fmtDate(localIso(v)); }
        },
        axisTick: { alignWithLabel: true },
        splitLine: { show: false }
      },
      yAxis: {
        type: 'value',
        min: Math.floor((min - padV) * 100) / 100,
        max: Math.ceil((max + padV) * 100) / 100,
        scale: true,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: p.sub, fontSize: fs(11) },
        splitLine: { lineStyle: { color: p.split } }
      },
      series: [{
        type: 'line',
        data: data,
        smooth: 0.25,
        symbol: 'circle',
        showSymbol: true,
        lineStyle: { width: elderOn() ? 3 : 2, color: p.primary },
        areaStyle: { color: new global.echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: p.area }, { offset: 1, color: 'rgba(0,0,0,0)' }]) },
        z: 5,
        markArea: {
          silent: true,
          data: buildBands(zones, p)
        },
        markLine: (cfg.target !== null && cfg.target !== undefined) ? {
          silent: true, symbol: 'none',
          lineStyle: { color: p.target, type: 'dashed', width: 1.5 },
          label: { formatter: '目标 ' + global.MT.formatNum(cfg.key, cfg.target, unit), color: p.target, fontSize: fs(10), position: 'insideStartTop' },
          data: [{ yAxis: cfg.target }]
        } : undefined
      }]
    };
    chart.setOption(option, true);
    fit(chart);
    return reg(chart);
  }

  function _lvl(o) {
    return o._label === '正常' || o._label === '合适' || o._label === '低风险' ? 'normal' :
      (o.itemStyle && o.itemStyle.color ? (o.itemStyle.color === _p().abnormal ? 'abnormal' : 'warn') : 'normal');
  }
  function _p() { return pal(currentTheme()); }
  function currentTheme() {
    return (global.MT && global.MT.ui && global.MT.ui.theme) ? global.MT.ui.theme() : 'light';
  }

  /* ---------------- 对比视图（双指标，双 Y 轴） ---------------- */
  function compare(el, cfg) {
    var p = pal(cfg.theme || 'light');
    var chart = global.echarts.getInstanceByDom(el) || global.echarts.init(el, null, { renderer: 'canvas' });
    var m1 = global.MT.metric(cfg.keyA), m2 = global.MT.metric(cfg.keyB);
    var u1 = global.MT.store.unitFor(cfg.keyA), u2 = global.MT.store.unitFor(cfg.keyB);
    var d1 = (cfg.pointsA || []).map(function (o) { return [o.date, global.MT.fromBase(cfg.keyA, o.value, u1)]; });
    var d2 = (cfg.pointsB || []).map(function (o) { return [o.date, global.MT.fromBase(cfg.keyB, o.value, u2)]; });
    chart.setOption({
      animation: false,
      backgroundColor: 'transparent',
      grid: { left: 8, right: 8, top: 34, bottom: 8, containLabel: true },
      tooltip: {
        trigger: 'axis',
        backgroundColor: isDark(cfg.theme) ? '#1e293b' : '#ffffff',
        borderColor: isDark(cfg.theme) ? '#334155' : '#e2e8f0',
        textStyle: { color: p.text, fontSize: fs(12) }
      },
      legend: { top: 0, textStyle: { color: p.sub, fontSize: fs(11) }, itemWidth: 12, itemHeight: 8 },
      xAxis: {
        type: 'time',
        axisLine: { lineStyle: { color: p.line } },
        axisLabel: {
          color: p.sub, fontSize: fs(11), hideOverlap: true,
          formatter: function (v) { return fmtDate(localIso(v)); }
        },
        splitLine: { show: false }
      },
      yAxis: [
        { type: 'value', name: (m1 ? m1.name : '') + (u1 ? '(' + u1 + ')' : ''), nameTextStyle: { color: p.sub, fontSize: fs(10) }, scale: true, axisLabel: { color: p.sub, fontSize: fs(11) }, splitLine: { lineStyle: { color: p.split } } },
        { type: 'value', name: (m2 ? m2.name : '') + (u2 ? '(' + u2 + ')' : ''), nameTextStyle: { color: p.sub, fontSize: fs(10) }, scale: true, axisLabel: { color: p.sub, fontSize: fs(11) }, splitLine: { show: false } }
      ],
      series: [
        {
          name: m1 ? m1.name : cfg.keyA, type: 'line', yAxisIndex: 0, data: d1, smooth: 0.25,
          symbolSize: sym(6), lineStyle: { width: elderOn() ? 3 : 2, color: p.primary }, itemStyle: { color: p.primary }
        },
        {
          name: m2 ? m2.name : cfg.keyB, type: 'line', yAxisIndex: 1, data: d2, smooth: 0.25,
          symbolSize: sym(6), lineStyle: { width: elderOn() ? 3 : 2, color: '#f97316' }, itemStyle: { color: '#f97316' }
        }
      ]
    }, true);
    fit(chart);
    return reg(chart);
  }

  /* ---------------- 迷你柱状图（健康趋势卡片用） ---------------- */
  function miniBar(el, cfg) {
    var p = pal(cfg.theme || 'light');
    var chart = global.echarts.getInstanceByDom(el) || global.echarts.init(el, null, { renderer: 'canvas' });
    var colors = cfg.colors || [];
    var data = (cfg.values || []).map(function (v, i) {
      return { value: v, itemStyle: { color: colors[i] || cfg.color || p.primary, borderRadius: [4, 4, 0, 0] } };
    });
    chart.setOption({
      animation: false,
      backgroundColor: 'transparent',
      grid: { left: 6, right: 10, top: 12, bottom: 4, containLabel: true },
      tooltip: {
        trigger: 'axis',
        backgroundColor: isDark(cfg.theme) ? '#1e293b' : '#ffffff',
        borderColor: p.line, textStyle: { color: p.text, fontSize: fs(12) },
        formatter: function (ps) { var i = ps[0].dataIndex; return (cfg.labels[i] || '') + '　' + (cfg.unit ? fmtNumShort(ps[0].value) + ' ' + cfg.unit : ps[0].value); }
      },
      xAxis: { type: 'category', data: cfg.labels || [], axisLine: { lineStyle: { color: p.line } }, axisTick: { show: false, alignWithLabel: true }, axisLabel: { color: p.sub, fontSize: fs(10), hideOverlap: true, interval: elderOn() ? 'auto' : undefined } },
      yAxis: { type: 'value', axisLabel: { color: p.sub, fontSize: fs(10) }, splitLine: { lineStyle: { color: p.split } } },
      series: [{ type: 'bar', data: data, barMaxWidth: elderOn() ? 28 : 20 }]
    }, true);
    fit(chart);
    return reg(chart);
  }
  function fmtNumShort(v) { return (Math.round(v * 10) / 10).toString(); }

  /* 图表渲染失败时不得拖垮整个页面：就地显示提示，其余 UI 继续渲染 */
  function guard(fn) {
    return function (el, cfg) {
      try {
        return fn(el, cfg);
      } catch (e) {
        try {
          el.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;' +
            'height:100%;color:#94a3b8;font-size:12px;text-align:center;padding:10px">' +
            '图表渲染失败：' + ((e && e.message) ? e.message : e) + '</div>';
        } catch (e2) { }
        return null;
      }
    };
  }

  global.MT = global.MT || {};
  global.MT.charts = {
    palette: pal,
    sparkline: guard(sparkline), trend: guard(trend), compare: guard(compare), miniBar: guard(miniBar),
    resizeAll: resizeAll, fmtDate: fmtDate,
    levelColor: function (theme, lv) { return levelColor(pal(theme), lv); }
  };
})(window);
