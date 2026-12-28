/* =========================================================================
 * 体鉴 Metamarker - 未病风险评估（v1.5.0）
 *
 * 基于用户已经录入的身体指标，按内置规则给出「需要留意的健康方向」与
 * 生活层面的一般注意事项。
 *
 * 强约束：本功能不是医疗诊断，不输出任何疾病诊断结论、用药或治疗建议。
 * 规则只是把"超出参考范围的指标 / 连续上升的趋势 / 长期未复查"
 * 这些客观事实整理出来，提示用户留意并在必要时就医咨询。
 * ========================================================================= */
(function (global) {
  'use strict';
  var S = global.MT.store;

  var DISCLAIMER = '本软件不具备医疗诊断功能，不提供任何诊疗建议，所有内容仅供参考，身体不适请及时就医';

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function $(s) { return document.querySelector(s); }
  function toast(m, k) { if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(m, k); }

  /* ------------------------------------------------------------------
   * 规则表：把指标归到"健康方向"，并给出该方向的一般注意事项
   * level: warn（超出参考范围）/ watch（接近边界或趋势上行）
   * ------------------------------------------------------------------ */
  var RULES = [
    {
      id: 'glyco', title: '糖代谢', icon: '🍬',
      keys: ['fbg', 'hba1c', 'fins', 'ogtt2h'],
      about: '空腹血糖、糖化血红蛋白反映一段时间内血糖的平均水平与波动情况。',
      tips: ['把每次检测结果连同检测日期一起记录，复诊时便于医生了解变化趋势。',
        '留意主食份量与进餐顺序，保持规律的运动习惯。']
    },
    {
      id: 'lipid', title: '血脂', icon: '🫀',
      keys: ['tc', 'tg', 'hdl', 'ldl', 'nonhdl'],
      about: '血脂各项反映血液中脂类水平，常与饮食结构、体重和运动量相关。',
      tips: ['减少油炸与精制碳水，增加蔬菜与全谷物的比例。',
        '同一项指标尽量在同一家机构复查，结果更可比。']
    },
    {
      id: 'bp', title: '血压', icon: '🩺',
      keys: ['sbp', 'dbp'],
      about: '血压受测量时间、情绪与活动影响较大，单次读数不等于日常水平。',
      tips: ['固定时间、静息 5 分钟后测量并记录，比单次读数更有参考价值。',
        '注意食盐摄入与作息规律，避免长期熬夜。']
    },
    {
      id: 'weight', title: '体重与体脂', icon: '⚖️',
      keys: ['weight', 'bmi', 'whr'],
      about: '体重与体质指数是代谢负担最直观的观察窗口。',
      tips: ['以周为单位观察体重变化，比每天波动更能反映真实趋势。',
        '保持蛋白质摄入与力量练习，避免快速减重。']
    },
    {
      id: 'liver', title: '肝脏', icon: '🫁',
      keys: ['alt', 'ast', 'ggt', 'alp', 'tbil', 'dbil'],
      about: '转氨酶与胆红素等指标反映肝细胞与胆汁代谢状况，受饮酒、药物、作息影响明显。',
      tips: ['记录饮酒与熬夜情况，复查前保持几天规律作息。',
        '避免自行服用成分不明的保健品或偏方。']
    },
    {
      id: 'kidney', title: '肾脏', icon: '🫘',
      keys: ['crea', 'bun', 'egfr', 'ua', 'u_alb'],
      about: '肌酐、尿素氮与估算滤过率反映肾脏滤过功能；尿酸与饮食结构关系密切。',
      tips: ['保证每日饮水，避免长期高嘌呤饮食与含糖饮料。',
        '复查时把近几次结果一并带齐，便于对比。']
    },
    {
      id: 'blood', title: '血液与造血', icon: '🩸',
      keys: ['hb', 'rbc', 'wbc', 'plt', 'hct', 'mcv', 'mch', 'ferritin', 'folate', 'b12'],
      about: '血常规各项反映红细胞、白细胞与血小板状况，是贫血与感染常用的观察指标。',
      tips: ['注意膳食中铁、叶酸与维生素 B12 的摄入。',
        '女性生理期前后检测结果会有波动，记录时注明。']
    },
    {
      id: 'thyroid', title: '甲状腺', icon: '🦋',
      keys: ['tsh', 'ft3', 'ft4', 't3', 't4'],
      about: '促甲状腺激素与甲状腺激素反映甲状腺功能状态。',
      tips: ['甲状腺相关指标建议在同一家机构、相近时间段复查。',
        '碘的摄入保持适度，避免极端忌口或大量补充。']
    },
    {
      id: 'heart', title: '心血管', icon: '❤️',
      keys: ['hr', 'ck', 'ckmb', 'ldh', 'troponin', 'bnp'],
      about: '心率与心肌相关指标用于观察心脏负荷与节律。',
      tips: ['记录静息心率与活动后心率，观察恢复速度。',
        '出现胸闷、气促等不适时及时就医，不要依据本页结论自行判断。']
    },
    {
      id: 'inflam', title: '炎症与免疫', icon: '🛡️',
      keys: ['crp', 'hs-crp', 'esr', 'il6', 'rf', 'aso'],
      about: '炎症指标升高常见于感染、劳累或慢性炎症状态，需要结合症状看。',
      tips: ['在身体不适期间检测的数值不代表平时水平，康复后可复查。']
    }
  ];

  function metricName(k) {
    var m = global.MT.metric(k);
    return m ? m.name : k;
  }

  /* 收集每个方向下"有数据"的指标及其状态 */
  function collect() {
    var out = [];
    RULES.forEach(function (r) {
      var items = [], worst = 'normal';
      r.keys.forEach(function (k) {
        if (!S.hasData(k)) return;
        var s = S.series(k);
        var last = s[s.length - 1];
        if (!last) return;
        var val = global.MT.formatNum ? global.MT.formatNum(k, last.value, S.unitFor(k)) : last.value;
        var trend = S.trendAlert(k);
        items.push({
          key: k, name: metricName(k), value: val,
          unit: S.unitFor(k) || '', level: last.level, label: last.label,
          day: last.day, rising: !!trend
        });
        if (last.level === 'abnormal') worst = 'abnormal';
        else if (last.level === 'warn' && worst !== 'abnormal') worst = 'warn';
        if (trend && worst === 'normal') worst = 'watch';
      });
      if (!items.length) return;
      /* 有趋势上行但指标本身在参考范围内 → 标记为"留意" */
      var hasRising = items.some(function (i) { return i.rising; });
      out.push({
        rule: r, items: items, level: worst,
        rising: hasRising,
        bad: items.filter(function (i) { return i.level !== 'normal'; })
      });
    });
    out.sort(function (a, b) {
      var rank = { abnormal: 0, warn: 1, watch: 2, normal: 3 };
      return rank[a.level] - rank[b.level];
    });
    return out;
  }

  /* 长期未录入任何指标的提醒 */
  function staleness() {
    var recs = S.sorted();
    if (!recs.length) return null;
    var last = recs[recs.length - 1];
    var day = String(last.date).slice(0, 10);
    var days = Math.floor((Date.now() - new Date(day + 'T00:00:00').getTime()) / 86400000);
    if (days < 90) return null;
    return { day: day, days: days };
  }

  function levelText(lv) {
    return lv === 'abnormal' ? '超出参考范围' : (lv === 'warn' ? '接近边界' : (lv === 'watch' ? '趋势需留意' : '在参考范围内'));
  }

  function renderHtml() {
    var groups = collect();
    var stale = staleness();
    var concerns = groups.filter(function (g) { return g.level !== 'normal'; });
    var normals = groups.filter(function (g) { return g.level === 'normal'; });

    var h = '';
    h += '<div class="risk-dc">⚕️ ' + esc(DISCLAIMER) + '</div>';

    if (!groups.length) {
      h += '<p class="muted">目前还没有任何指标数据。先在「录入」里添加几次检测结果，' +
        '这里会基于你的数据整理出需要留意的健康方向。</p>';
      return h;
    }

    h += '<div class="risk-sum">' +
      '<div class="risk-sum-n"><b>' + concerns.length + '</b><span>需要留意的方向</span></div>' +
      '<div class="risk-sum-n"><b>' + normals.length + '</b><span>在参考范围内的方向</span></div>' +
      '<div class="risk-sum-n"><b>' + groups.reduce(function (n, g) { return n + g.items.length; }, 0) + '</b><span>纳入观察的指标</span></div>' +
      '</div>';

    if (stale) {
      h += '<div class="risk-note">最近一次录入是 ' + esc(stale.day) + '（' + stale.days + ' 天前），' +
        '时间较久远，评估结果可能已不能反映当前状况。</div>';
    }

    if (!concerns.length) {
      h += '<div class="risk-good">✅ 当前已录入的指标都在参考范围内，暂无需要特别留意的方向。' +
        '建议保持规律的记录节奏，便于长期观察。</div>';
    }

    h += concerns.map(function (g) {
      return '<div class="risk-card risk-' + g.level + '">' +
        '<div class="risk-head"><span class="risk-ico">' + g.rule.icon + '</span>' +
        '<b>' + esc(g.rule.title) + '</b>' +
        '<span class="risk-tag">' + levelText(g.level) + '</span></div>' +
        '<p class="muted small">' + esc(g.rule.about) + '</p>' +
        '<div class="risk-metrics">' + g.bad.concat(g.items.filter(function (i) { return i.level === 'normal' && i.rising; }))
          .map(function (i) {
            return '<div class="risk-m"><span>' + esc(i.name) + '</span><b>' + esc(i.value) + ' ' + esc(i.unit) + '</b>' +
              '<span class="risk-m-lv lv-' + i.level + '">' + esc(i.label) + '</span>' +
              (i.rising ? '<span class="risk-m-up">连续上升 ↗</span>' : '') +
              '<span class="muted small">' + esc(i.day) + '</span></div>';
          }).join('') + '</div>' +
        '<div class="risk-tips"><b>日常可留意</b><ul>' +
        g.rule.tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>' +
        '</div>';
    }).join('');

    if (normals.length) {
      h += '<details class="risk-ok"><summary>在参考范围内的方向（' + normals.length + '）</summary>' +
        normals.map(function (g) {
          return '<div class="risk-m-inline"><b>' + g.rule.icon + ' ' + esc(g.rule.title) + '</b>' +
            '<span class="muted small">' + g.items.map(function (i) { return esc(i.name) + ' ' + esc(i.value); }).join('、') + '</span></div>';
        }).join('') + '</details>';
    }

    h += '<p class="muted small" style="margin-top:10px">评估依据：最近一次检测值是否超出内置参考区间、' +
      '以及同指标是否连续三次上升。参考区间为通用范围，不同机构标准可能不同；' +
      '本结果仅为数据整理提示，' + esc(DISCLAIMER) + '</p>';
    return h;
  }

  function open() {
    /* v1.6.0：首次使用需确认免责声明 */
    var ack = (S.prefs().disclaimerAck) || {};
    if (!ack.risk) {
      var box = $('#modal-box');
      box.innerHTML =
        '<h3>未病风险评估 · 重要声明</h3>' +
        '<p class="muted" style="line-height:1.9">本软件<b>不具备医疗诊断功能，不提供任何诊疗建议</b>。' +
        '风险评估仅基于你已录入的指标数据做规则整理，输出"超出参考范围 / 接近边界 / 连续上升"等提示，' +
        '不构成任何医学判断；所有分析结果仅供参考，身体不适请及时就医。</p>' +
        '<div class="row end" style="margin-top:16px">' +
        '<button class="btn ghost" id="fd-exit">暂不使用</button>' +
        '<button class="btn primary" id="fd-ok">我已阅读并同意</button></div>';
      $('#modal').hidden = false;
      $('#fd-exit').onclick = function () { $('#modal').hidden = true; };
      $('#fd-ok').onclick = function () {
        $('#modal').hidden = true;
        var a2 = S.prefs().disclaimerAck || {};
        a2.risk = new Date().toISOString();
        S.setPref('disclaimerAck', a2);
        open();
      };
      return;
    }
    var html = '<h3>未病风险评估</h3>' + renderHtml() +
      '<div class="row end" style="margin-top:14px">' +
      '<button class="btn ghost" id="risk-copy">复制评估摘要</button>' +
      '<button class="btn" id="risk-close">关闭</button></div>';
    if (global.MT.ui && global.MT.ui.modal) global.MT.ui.modal(html);
    else { $('#modal-box').innerHTML = html; $('#modal').hidden = false; }
    var c = $('#risk-close');
    if (c) c.onclick = function () { $('#modal').hidden = true; };
    var cp = $('#risk-copy');
    if (cp) cp.onclick = function () {
      var txt = plainText();
      try {
        if (global.navigator && navigator.clipboard) navigator.clipboard.writeText(txt);
        else throw new Error('no clipboard');
        toast('已复制评估摘要', 'ok');
      } catch (e) {
        toast('复制失败，可手动选择文本', 'error');
      }
    };
  }

  /* 供报告与复制使用的纯文本摘要 */
  function plainText() {
    var groups = collect();
    var lines = ['未病风险评估（仅供参考）', DISCLAIMER, ''];
    groups.filter(function (g) { return g.level !== 'normal'; }).forEach(function (g) {
      lines.push('【' + g.rule.title + '】' + levelText(g.level));
      g.bad.forEach(function (i) {
        lines.push('  · ' + i.name + '：' + i.value + ' ' + i.unit + '（' + i.label + '，' + i.day + '）' + (i.rising ? ' 连续上升' : ''));
      });
      g.rule.tips.forEach(function (t) { lines.push('  - ' + t); });
    });
    if (!groups.filter(function (g) { return g.level !== 'normal'; }).length) {
      lines.push('当前已录入指标均在参考范围内。');
    }
    return lines.join('\n');
  }

  global.MT = global.MT || {};
  global.MT.Risk = {
    open: open, renderHtml: renderHtml, plainText: plainText,
    collect: collect, DISCLAIMER: DISCLAIMER
  };
})(window);
