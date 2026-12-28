/* =========================================================================
 * 体鉴 Metamarker - 运动健康（v1.4.3：手动录入版）
 * 按用户要求移除「绑定运动健康数据源」模块（持续不可用）。
 * 保留：手动录入步数/活动、BMR 自定义（Mifflin-St Jeor）、MET 运动记录、
 *       实时消耗计算与近 7 天历史。全部本地计算，无任何桥接依赖。
 * ========================================================================= */
(function (global) {
  'use strict';
  var S = global.MT.store;
  var timer = null;

  /* 常见运动方式与 MET（代谢当量），消耗 = MET × 体重(kg) × 时长(h) */
  var EXERCISES = [
    { key: 'walk',      name: '健走',        met: 3.5 },
    { key: 'run',       name: '跑步',        met: 9.8 },
    { key: 'jog',       name: '慢跑',        met: 7.0 },
    { key: 'cycle',     name: '骑行',        met: 7.5 },
    { key: 'swim',      name: '游泳',        met: 8.0 },
    { key: 'rope',      name: '跳绳',        met: 12.3 },
    { key: 'gym',       name: '健身/力量',   met: 6.0 },
    { key: 'badminton', name: '羽毛球',      met: 5.5 },
    { key: 'basketball',name: '篮球',        met: 6.5 },
    { key: 'football',  name: '足球',        met: 7.0 },
    { key: 'yoga',      name: '瑜伽',        met: 3.0 },
    { key: 'dance',     name: '舞蹈',        met: 5.0 },
    { key: 'hike',      name: '爬山',        met: 6.5 },
    { key: 'other',     name: '其他',        met: 4.0 }
  ];
  function exByKey(k) { for (var i = 0; i < EXERCISES.length; i++) if (EXERCISES[i].key === k) return EXERCISES[i]; return EXERCISES[EXERCISES.length - 1]; }

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function nowHMS() { var d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); }
  function toast(m, k) { if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(m, k); }

  /* ---------------- 消耗算法（Mifflin-St Jeor，可被用户自定义覆盖） ---------------- */
  function autoBmr(weightKg, heightCm, age, sex) {
    if (!weightKg || !heightCm || !age) return null;
    var b = 10 * weightKg + 6.25 * heightCm - 5 * age;
    return Math.round(sex === 'female' ? b - 161 : b + 5);
  }
  function bmrOverride() { var v = S.prefs().bmrOverride; return (typeof v === 'number' && v > 0) ? Math.round(v) : null; }
  function effectiveBmr(weightKg, heightCm, age, sex) {
    var ov = bmrOverride();
    return ov !== null ? ov : autoBmr(weightKg, heightCm, age, sex);
  }
  function latestWeight() { var s = S.latest('weight'); return s ? s.value : null; }
  function exerciseKcal(typeKey, minutes, weightKg) {
    var ex = exByKey(typeKey);
    return Math.round(ex.met * (weightKg || 65) * (Math.max(0, minutes) / 60));
  }
  function expenditure(opts) {
    opts = opts || {};
    var prof = S.profile();
    var w = opts.weight || latestWeight() || 65;
    var h = prof.height || 170;
    var age = S.age() || 35;
    var sex = prof.sex || 'male';
    var base = effectiveBmr(w, h, age, sex);
    if (!base) return null;
    var now = new Date();
    var mins = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    var bmrSoFar = base * (mins / 1440);
    var steps = opts.steps || 0;
    var stepKcal = steps * 0.04 * (w / 65);
    var activeKcal = (opts.activeMin || 0) * 3.5;
    var exKcal = 0;
    (opts.exercises || []).forEach(function (e) { exKcal += (e.kcal || 0); });
    var total = bmrSoFar + stepKcal + activeKcal + exKcal;
    return {
      bmr: base, custom: bmrOverride() !== null,
      bmrSoFar: Math.round(bmrSoFar), stepKcal: Math.round(stepKcal),
      activeKcal: Math.round(activeKcal), exerciseKcal: Math.round(exKcal),
      total: Math.round(total), weight: w
    };
  }

  /* ---------------- 渲染 ---------------- */
  var _view = 'dashboard';
  function bindView(v) { _view = v; }

  /* v1.4.3：按用户要求移除「绑定运动健康数据源」整个模块（持续不可用）。
   * 保留：手动录入步数/活动、BMR 自定义、MET 运动记录、消耗计算与历史。
   * v1.5.0：原生 Health Connect 桥与依赖已从安卓壳层完全移除，应用不再读取任何
   * 系统健康数据源；运动数据全部由用户手动录入。 */
  function render(container) {
    var health = S.prefs().health || {};
    var cur = S.activity(todayStr()) || { steps: 0, activeMin: 0, exercises: [] };
    var auto = autoBmr(latestWeight() || 65, S.profile().height || 170, S.age() || 35, S.profile().sex || 'male');

    var exOpts = EXERCISES.map(function (e) {
      return '<option value="' + e.key + '">' + esc(e.name) + '（MET ' + e.met + '）</option>';
    }).join('');

    container.innerHTML =
      '<div class="panel">' +
      '  <div class="panel-title">基础代谢 BMR（可自定义）</div>' +
      '  <p class="muted small">按 Mifflin-St Jeor 公式自动估算，你也可以直接填写体脂秤或医院测得的值，实时消耗将按此计算。</p>' +
      '  <div class="form-row"><label>BMR (kcal/天)</label>' +
      '    <input type="number" id="h-bmr" step="1" placeholder="' + (auto || '') + '" value="' + (bmrOverride() || '') + '" />' +
      '    <span class="muted small" style="width:150px">自动估算：' + (auto || '—') + ' kcal</span></div>' +
      '  <div class="row end wrap"><button class="btn" id="h-bmr-auto">用自动估算</button>' +
      '    <button class="btn primary" id="h-bmr-save">保存自定义</button></div>' +
      '</div>' +

      '<div class="panel health-live">' +
      '  <div class="panel-title">今日实时消耗</div>' +
      '  <div class="expend-ring" id="h-ring"><div class="expend-num" id="h-total">—</div><div class="expend-lbl">kcal 今日预计总消耗</div></div>' +
      '  <div class="expend-split" id="h-split"></div>' +
      '  <div class="form-row" style="margin-top:14px"><label>今日步数</label><input type="number" id="h-steps" placeholder="如 8000" /></div>' +
      '  <div class="form-row"><label>其他活动分钟</label><input type="number" id="h-active" placeholder="如 30" /></div>' +
      '  <div class="row end"><button class="btn primary" id="h-save">计算并保存今日</button></div>' +
      '</div>' +

      '<div class="panel">' +
      '  <div class="panel-title">记录一次运动</div>' +
      '  <p class="muted small">选择运动方式与时长，不同运动消耗不同（按 MET 计算）。</p>' +
      '  <div class="form-row two">' +
      '    <div><label>运动方式</label><select id="h-ex">' + exOpts + '</select></div>' +
      '    <div><label>时长（分钟）</label><input type="number" id="h-exmin" placeholder="如 30" /></div>' +
      '  </div>' +
      '  <div class="row end"><button class="btn" id="h-exadd">＋ 添加</button></div>' +
      '  <div id="h-exlist" class="ex-list"></div>' +
      '</div>' +

      '<div class="sec-label">近期运动 <span class="sec-sub" id="h-hist-count"></span></div>' +
      '<div id="h-history"></div>';

    function todayObj() { return S.activity(todayStr()) || { steps: 0, activeMin: 0, exercises: [] }; }
    function saveToday(patch) {
      var o = Object.assign({}, todayObj(), patch);
      o.exercises = o.exercises || [];
      var ex = expenditure({ steps: o.steps || 0, activeMin: o.activeMin || 0, exercises: o.exercises });
      if (ex) o.calories = ex.total;
      o.source = o.source || '手动录入';
      o.at = nowHMS();
      S.setActivity(todayStr(), o);
      return o;
    }
    function refreshLive() {
      var o = todayObj();
      renderLive(expenditure({ steps: o.steps || 0, activeMin: o.activeMin || 0, exercises: o.exercises || [] }));
    }

    /* BMR */
    $('#h-bmr-save').onclick = function () {
      var v = parseFloat($('#h-bmr').value);
      if (!v || v < 500 || v > 5000) { toast('请输入合理的 BMR（500–5000 kcal）', 'error'); return; }
      S.setPref('bmrOverride', Math.round(v)); refreshLive(); toast('已保存自定义 BMR', 'ok');
    };
    $('#h-bmr-auto').onclick = function () {
      S.setPref('bmrOverride', null); $('#h-bmr').value = ''; refreshLive(); toast('已改回自动估算', 'ok');
    };

    /* 步数/活动保存 */
    $('#h-save').onclick = function () {
      var steps = parseInt($('#h-steps').value, 10) || 0;
      var active = parseInt($('#h-active').value, 10) || 0;
      var ex = expenditure({ steps: steps, activeMin: active, exercises: todayObj().exercises || [] });
      if (!ex) { toast('消耗计算需要身高/体重/年龄，请先在设置中完善。', 'error'); return; }
      saveToday({ steps: steps, activeMin: active });
      refreshLive(); renderHistory(); toast('已保存今日运动', 'ok');
    };

    /* 运动记录 */
    $('#h-exadd').onclick = function () {
      var minutes = parseInt($('#h-exmin').value, 10);
      if (!minutes || minutes <= 0 || minutes > 1440) { toast('请输入有效的运动时长（分钟）', 'error'); return; }
      var key = $('#h-ex').value;
      var w = latestWeight() || 65;
      var kcal = exerciseKcal(key, minutes, w);
      var o = todayObj();
      o.exercises = (o.exercises || []).slice();
      o.exercises.push({ key: key, name: exByKey(key).name, minutes: minutes, met: exByKey(key).met, kcal: kcal });
      saveToday(o);
      $('#h-exmin').value = '';
      refreshLive(); renderExList(); renderHistory();
      toast('已记录 ' + exByKey(key).name + ' ' + minutes + ' 分钟 · 约 ' + kcal + ' kcal', 'ok');
    };
    function renderExList() {
      var list = (todayObj().exercises) || [];
      var el = $('#h-exlist');
      if (!list.length) { el.innerHTML = '<p class="muted small">今天还没有记录运动。</p>'; return; }
      el.innerHTML = list.map(function (e, i) {
        return '<div class="ex-row"><span>🏅 <b>' + esc(e.name) + '</b> · ' + e.minutes + ' 分钟 · 约 ' + e.kcal + ' kcal</span>' +
          '<button class="btn sm ghost" data-exdel="' + i + '">删除</button></div>';
      }).join('');
      el.querySelectorAll('[data-exdel]').forEach(function (b) {
        b.onclick = function () {
          var o = todayObj(); o.exercises = (o.exercises || []).slice();
          o.exercises.splice(parseInt(b.dataset.exdel, 10), 1);
          saveToday(o); refreshLive(); renderExList(); renderHistory();
        };
      });
    }

    $('#h-steps').value = cur.steps || '';
    $('#h-active').value = cur.activeMin || '';
    refreshLive(); renderExList(); renderHistory();
    if (timer) clearInterval(timer);
    timer = setInterval(function () { if (_view === 'health') refreshLive(); }, 30000);
  }

  function renderLive(ex) {
    if (!ex) { $('#h-total').textContent = '—'; $('#h-split').innerHTML = '<p class="muted small">完善身高/体重/年龄后显示实时消耗。</p>'; return; }
    $('#h-total').textContent = ex.total.toLocaleString();
    $('#h-split').innerHTML =
      '<div class="expend-item"><span>基础代谢（已过时间）' + (ex.custom ? ' · 自定义' : '') + '</span><b>' + ex.bmrSoFar + ' kcal</b></div>' +
      '<div class="expend-item"><span>步数消耗</span><b>' + ex.stepKcal + ' kcal</b></div>' +
      '<div class="expend-item"><span>运动消耗</span><b>' + ex.exerciseKcal + ' kcal</b></div>' +
      '<div class="expend-item"><span>其他活动</span><b>' + ex.activeKcal + ' kcal</b></div>';
  }
  function renderHistory() {
    var all = S.activities();
    var list = all.slice(-7).reverse();
    $('#h-hist-count').textContent = all.length ? all.length + ' 天' : '';
    if (!all.length) { $('#h-history').innerHTML = '<p class="muted small">还没有运动记录。</p>'; return; }
    $('#h-history').innerHTML =
      /* v1.6.0：周 / 月统计 */
      statsHtml(all) +
      /* v1.6.0：近 30 天运动时长与消耗趋势（ECharts，与指标趋势并列展示，不做因果结论） */
      '<div class="panel" style="margin:12px 0"><div class="panel-title">近 30 天运动趋势 <span class="muted small">（时长与消耗，仅供参考）</span></div>' +
      '<div id="h-trend" style="height:220px"></div>' +
      '<p class="muted small">可与「趋势」页的身体指标并列对照查看；本图不表达运动与指标的因果关系。</p></div>' +
      /* 运动历史列表（全部） */
      '<div class="sec-label" style="margin-top:4px">运动历史档案 <span class="sec-sub">' + all.length + ' 天</span></div>' +
      list.map(function (a) {
        var d = a.data; if (!d) return '';
        var exs = (d.exercises || []).map(function (e) { return e.name + e.minutes + '分'; }).join('、');
        return '<div class="rec"><div class="rec-l"><div><b>' + a.day + '</b> · ' + (d.steps || 0) + ' 步 · ' + (d.activeMin || 0) + ' 分钟活动' +
          (exs ? ' · ' + esc(exs) : '') + '</div>' +
          '<div class="rec-d">消耗 ' + (d.calories || '—') + ' kcal · ' + esc(d.source || '') + (d.at ? ' · ' + d.at : '') + '</div></div>' +
          '<button class="btn sm ghost" data-dela="' + a.day + '">删除</button></div>';
      }).join('');
    $('#h-history').querySelectorAll('[data-dela]').forEach(function (b) {
      b.onclick = function () { S.setActivity(b.dataset.dela, null); renderHistory(); };
    });
    drawTrend(all);
  }

  /* v1.6.0：周 / 月运动统计 */
  function statsHtml(all) {
    function agg(days) {
      var cut = new Date(Date.now() - days * 86400000);
      var mins = 0, kcal = 0, exMin = 0, n = 0;
      all.forEach(function (a) {
        if (new Date(a.day) < cut) return;
        var d = a.data; if (!d) return;
        n++;
        kcal += d.calories || 0;
        (d.exercises || []).forEach(function (e) { exMin += e.minutes || 0; });
        mins += d.activeMin || 0;
      });
      return { n: n, kcal: Math.round(kcal), exMin: exMin, activeMin: mins };
    }
    var wk = agg(7), mo = agg(30);
    return '<div class="md-adh" style="margin:10px 0 12px">' +
      '<div class="md-adh-item"><b>' + (wk.exMin ? Math.round(wk.exMin / 60 * 10) / 10 + ' h' : '—') + '</b><span>近 7 天运动时长</span>' +
      '<div class="muted small">记录 ' + wk.n + ' 天 · 消耗 ' + wk.kcal + ' kcal</div></div>' +
      '<div class="md-adh-item"><b>' + (mo.exMin ? Math.round(mo.exMin / 60 * 10) / 10 + ' h' : '—') + '</b><span>近 30 天运动时长</span>' +
      '<div class="muted small">记录 ' + mo.n + ' 天 · 消耗 ' + mo.kcal + ' kcal</div></div>' +
      '</div>';
  }

  /* v1.6.0：近 30 天趋势图（复用 ECharts；主题色跟随当前主题） */
  function drawTrend(all) {
    var el = $('#h-trend');
    if (!el || !global.echarts) return;
    var days = [], exMin = [], kcal = [];
    for (var i = 29; i >= 0; i--) {
      var t = new Date(Date.now() - i * 86400000);
      var key = t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
      days.push(key.slice(5));
      var d = S.activity(key);
      var m = 0, k = 0;
      if (d) {
        k = d.calories || 0;
        (d.exercises || []).forEach(function (e) { m += e.minutes || 0; });
      }
      exMin.push(m);
      kcal.push(k);
    }
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    var axis = dark ? '#9aa5b1' : '#68758a';
    var chart = global.echarts.getInstanceByDom(el) || global.echarts.init(el);
    chart.setOption({
      animationDuration: 600,
      grid: { left: 44, right: 44, top: 30, bottom: 26 },
      tooltip: { trigger: 'axis' },
      legend: { data: ['运动时长（分）', '消耗（kcal）'], textStyle: { color: axis, fontSize: 11 }, top: 0 },
      xAxis: { type: 'category', data: days, axisLine: { lineStyle: { color: axis } }, axisLabel: { color: axis, fontSize: 10, interval: 5 } },
      yAxis: [
        { type: 'value', name: '分钟', nameTextStyle: { color: axis }, axisLabel: { color: axis, fontSize: 10 }, splitLine: { lineStyle: { color: dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)' } } },
        { type: 'value', name: 'kcal', nameTextStyle: { color: axis }, axisLabel: { color: axis, fontSize: 10 }, splitLine: { show: false } }
      ],
      series: [
        { name: '运动时长（分）', type: 'bar', data: exMin, barMaxWidth: 14, itemStyle: { color: '#5bb6a0', borderRadius: [3, 3, 0, 0] } },
        { name: '消耗（kcal）', type: 'line', yAxisIndex: 1, data: kcal, smooth: true, symbol: 'none', lineStyle: { width: 2, color: '#e6a24a' } }
      ]
    });
  }

  global.MT = global.MT || {};
  global.MT.Health = {
    render: render, renderLive: renderLive, expenditure: expenditure, bindView: bindView,
    EXERCISES: EXERCISES, exerciseKcal: exerciseKcal, drawTrend: drawTrend
  };
})(window);
