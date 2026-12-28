/* =========================================================================
 * Metamarker · 日期输入增强 datepicker.js（v1.8.5）
 *
 * v1.8.4 曾做成三列滚轮选择器，但滚轮在安卓各机型上难以对齐、观感割裂
 * （用户反馈"对都对不齐"）。v1.8.5 改为**填写式**：
 *  · 安卓壳内把 input[type=date] 换成普通文本框（与其他表单项完全同款，
 *    左对齐、同样的输入框样式，彻底没有对齐问题）；
 *  · 支持随手写法自动归一：1990-05-20 / 1990/5/20 / 1990.5.20 /
 *    19900520 / 1990 年 5 月 20 日 → 统一为 1990-05-20；
 *  · 支持留空；格式无法识别时提示并保留原值，不静默改错；
 *  · 桌面 / 鸿蒙保留平台原生日期控件（体验可接受）。
 * ========================================================================= */
(function (global) {
  'use strict';

  function isAndroid() { return !!(global.MTAndroid); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toast(m, k) { if (global.MT && global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(m, k); }

  /** 把各种随手写法归一为 yyyy-MM-dd；无法识别返回 null */
  function normalize(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return '';
    /* 中文写法：1990年5月20日 */
    s = s.replace(/\s+/g, '')
         .replace(/年/g, '-').replace(/月/g, '-').replace(/日/g, '')
         .replace(/[／]/g, '/').replace(/[．。]/g, '.');
    var y, m, d;
    var m1 = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (m1) { y = +m1[1]; m = +m1[2]; d = +m1[3]; }
    else {
      var m2 = s.match(/^(\d{4})(\d{2})(\d{2})$/);
      if (m2) { y = +m2[1]; m = +m2[2]; d = +m2[3]; }
      else {
        var m3 = s.match(/^(\d{4})[-/](\d{1,2})$/);      /* 只填年月 → 补 1 号 */
        if (m3) { y = +m3[1]; m = +m3[2]; d = 1; }
        else return null;
      }
    }
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    var dim = new Date(y, m, 0).getDate();
    if (d > dim) d = dim;
    return y + '-' + pad(m) + '-' + pad(d);
  }

  function convert(inp) {
    if (inp.getAttribute('data-dp') === '1') return;
    inp.setAttribute('data-dp', '1');
    try { inp.type = 'text'; } catch (e) { }
    try {
      /* v1.8.5：出生日期支持中文写法（如 2003年1月30日），必须允许中文 IME。
         原先设 inputmode='numeric' 会强制数字键盘，用户在安卓上输入中文"年/月/日"
         时软键盘反复切换导致卡顿；改回 'text' 后中英数字同键盘、无切换卡顿。 */
      inp.setAttribute('inputmode', 'text');
      inp.setAttribute('autocomplete', 'off');
      if (inp.id === 's-birth') inp.placeholder = '如 1990-05-20';
      else if (!inp.placeholder) inp.placeholder = '年-月-日，如 2026-09-19';
      inp.maxLength = 12;
    } catch (e) { }

    function apply() {
      var raw = String(inp.value || '').trim();
      if (!raw) return;                       /* 允许留空 */
      var v = normalize(raw);
      if (v == null) {
        toast('日期格式无法识别，请用 年-月-日（如 1990-05-20）', 'error');
        inp.classList.add('dp-bad');
        return;
      }
      inp.classList.remove('dp-bad');
      if (v !== inp.value) inp.value = v;
      try {
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (e) { }
    }
    inp.addEventListener('change', apply);
    inp.addEventListener('blur', apply);
  }

  function scan(root) {
    var list = (root || document).querySelectorAll('input[type="date"]');
    for (var i = 0; i < list.length; i++) convert(list[i]);
    /* 已改过 type 的（再扫描时是 text）靠 data-dp 标记跳过 */
  }

  function watchDynamic() {
    if (!global.MutationObserver) return;
    var mo = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var k = 0; k < added.length; k++) {
          var n = added[k];
          if (!n || n.nodeType !== 1) continue;
          if (n.matches && n.matches('input[type="date"]')) convert(n);
          else if (n.querySelectorAll) scan(n);
        }
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }

  function init() {
    if (!isAndroid()) return;      /* 桌面 / 鸿蒙保留原生控件 */
    scan(document);
    watchDynamic();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  global.MT = global.MT || {};
  global.MT.DatePick = { normalize: normalize };
})(window);
