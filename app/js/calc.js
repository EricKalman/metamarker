/* =========================================================================
 * 体鉴 Metamarker - 自定义公式计算器（v1.8.0）
 * 用户可自定义计算公式（如 BMI、HOMA-IR、腰高比等），引用内置指标
 * 或常量参与计算，结果可作为"计算值"查看历史趋势。
 *
 * 安全性：表达式求值使用手写递归下降解析器（非 eval / new Function），
 * 仅支持 + - * / % ( ) 数字与变量引用，无任何代码执行能力。
 * ========================================================================= */
(function (global) {
  'use strict';

  var S = global.MT.store;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$ (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toast(m, k) { if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(m, k); }
  function uid() { return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* =====================================================================
   * 安全表达式解析器（递归下降）
   * 语法：expr := term (('+'|'-') term)*
   *        term := factor (('*'|'/'|'%') factor)*
   *        factor := NUMBER | VAR | '(' expr ')' | '-' factor
   *  VAR 形如 {fbg} 或 {weight}，引用指标最新值（基准单位）
   * ===================================================================== */
  function tokenize(src) {
    var toks = [];
    var i = 0;
    while (i < src.length) {
      var c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '{') {
        var j = src.indexOf('}', i);
        if (j < 0) throw new Error('变量缺少右花括号 }');
        var name = src.slice(i + 1, j);
        if (!name) throw new Error('变量名为空');
        toks.push({ t: 'var', v: name });
        i = j + 1;
        continue;
      }
      if (/[0-9.]/.test(c)) {
        var num = '';
        while (i < src.length && /[0-9.]/.test(src[i])) { num += src[i]; i++; }
        if (isNaN(parseFloat(num))) throw new Error('非法数字：' + num);
        toks.push({ t: 'num', v: parseFloat(num) });
        continue;
      }
      if ('+-*/%^()'.indexOf(c) >= 0) { toks.push({ t: c }); i++; continue; }
      throw new Error('不允许的字符：' + c);
    }
    return toks;
  }

  function parseExpr(toks, pos, vars) {
    var left = parseTerm(toks, pos, vars);
    while (pos.i < toks.length && (toks[pos.i].t === '+' || toks[pos.i].t === '-')) {
      var op = toks[pos.i].t; pos.i++;
      var right = parseTerm(toks, pos, vars);
      left = { op: op, l: left, r: right };
    }
    return left;
  }
  function parseTerm(toks, pos, vars) {
    var left = parsePower(toks, pos, vars);
    while (pos.i < toks.length && (toks[pos.i].t === '*' || toks[pos.i].t === '/' || toks[pos.i].t === '%')) {
      var op = toks[pos.i].t; pos.i++;
      var right = parsePower(toks, pos, vars);
      left = { op: op, l: left, r: right };
    }
    return left;
  }
  /* v1.9.0：幂运算（右结合：2^3^2 = 2^(3^2) = 512，与数学惯例一致） */
  function parsePower(toks, pos, vars) {
    var base = parseFactor(toks, pos, vars);
    if (pos.i < toks.length && toks[pos.i].t === '^') {
      pos.i++;
      var exp = parsePower(toks, pos, vars);   /* 右结合递归 */
      return { op: '^', l: base, r: exp };
    }
    return base;
  }
  function parseFactor(toks, pos, vars) {
    if (pos.i >= toks.length) throw new Error('表达式不完整');
    var tk = toks[pos.i];
    if (tk.t === '-') { pos.i++; return { op: 'neg', l: parseFactor(toks, pos, vars) }; }
    if (tk.t === 'num') { pos.i++; return { num: tk.v }; }
    if (tk.t === 'var') {
      pos.i++;
      if (!(tk.v in vars)) throw new Error('未知变量：' + tk.v);
      return { varName: tk.v };
    }
    if (tk.t === '(') {
      pos.i++;
      var e = parseExpr(toks, pos, vars);
      if (pos.i >= toks.length || toks[pos.i].t !== ')') throw new Error('缺少右括号 )');
      pos.i++;
      return e;
    }
    throw new Error('意外的符号：' + tk.t);
  }

  /** 求值：vars 为 { name: number }；返回 number；出错抛 Error */
  function evaluate(src, vars) {
    var toks = tokenize(src);
    if (!toks.length) throw new Error('表达式为空');
    if (depthOf(src) > 32) throw new Error('表达式嵌套过深');
    var pos = { i: 0 };
    var ast = parseExpr(toks, pos, vars);
    if (pos.i < toks.length) throw new Error('表达式末尾有多余内容');
    return evalNode(ast, vars, 0);
  }

  function evalNode(n, vars, depth) {
    if (depth > 64) throw new Error('表达式嵌套过深');
    if (typeof n.num === 'number') return n.num;
    if (n.varName) return vars[n.varName];
    if (n.op === 'neg') return -evalNode(n.l, vars, depth + 1);
    var l = evalNode(n.l, vars, depth + 1);
    var r = evalNode(n.r, vars, depth + 1);
    switch (n.op) {
      case '+': return l + r;
      case '-': return l - r;
      case '*': return l * r;
      case '/': if (r === 0) throw new Error('除数为零'); return l / r;
      case '%': if (r === 0) throw new Error('除数为零'); return l % r;
      /* v1.9.0：幂运算。负底数非整数幂会产生 NaN（如 (-8)^0.5），
       * 明确报错而不是让结果悄悄变 NaN。 */
      case '^':
        if (l < 0 && !Number.isInteger(r)) throw new Error('负数不能开非整数次方');
        return Math.pow(l, r);
    }
    throw new Error('未知运算');
  }
  /* 求值前的深度预检：括号嵌套层数超过 32 直接拒绝（防栈溢出/资源耗尽） */
  function depthOf(src) {
    var d = 0, max = 0;
    for (var i = 0; i < src.length; i++) {
      if (src[i] === '(') { d++; if (d > max) max = d; }
      else if (src[i] === ')') d--;
    }
    return max;
  }

  /* =====================================================================
   * 公式存取（localStorage，独立于主数据键，不受锁定影响）
   * { id, name, expr, unit, note, createdAt }
   * ===================================================================== */
  var FORMULA_KEY = 'metamarker.formulas.v1';
  function loadFormulas() {
    try {
      var a = JSON.parse(global.localStorage.getItem(FORMULA_KEY) || '[]');
      if (Object.prototype.toString.call(a) === '[object Array]') return a;
    } catch (e) { }
    return [];
  }
  function saveFormulas(a) {
    try { global.localStorage.setItem(FORMULA_KEY, JSON.stringify(a)); }
    catch (e) { toast('公式保存失败（存储空间不足）', 'error'); }
  }

  /* 指标最新值（基准单位） */
  function latestOf(key) {
    var all = S.sorted();
    for (var i = all.length - 1; i >= 0; i--) {
      if (all[i].metrics && all[i].metrics[key] !== undefined) return all[i].metrics[key].value;
    }
    return null;
  }

  /* 提取表达式中的变量名 */
  function varsOf(expr) {
    var out = [];
    var re = /\{([^}]+)\}/g, m;
    while ((m = re.exec(expr))) if (out.indexOf(m[1]) < 0) out.push(m[1]);
    return out;
  }

  /* 计算一个公式的当前值：变量取指标最新值；身高体重等档案字段也可用 */
  function computeFormula(f) {
    var vars = {};
    var names = varsOf(f.expr);
    for (var i = 0; i < names.length; i++) {
      var n = names[i];
      if (n === 'height') {
        var p = S.profile();
        vars[n] = p.height || null;
      } else if (n === 'age') {
        var p2 = S.profile();
        if (p2.birthDate) {
          var b = new Date(p2.birthDate);
          if (!isNaN(b)) vars[n] = Math.floor((Date.now() - b.getTime()) / (365.25 * 86400000));
        }
        if (vars[n] === undefined) vars[n] = null;
      } else if (global.MT.metric(n)) {
        vars[n] = latestOf(n);
      } else {
        vars[n] = null;   /* 未知变量：先置 null，evaluate 时报"未知变量" */
      }
    }
    /* 变量缺数据（null）时给出友好错误 */
    for (var k in vars) {
      if (vars[k] === null || vars[k] === undefined || isNaN(vars[k])) {
        throw new Error('变量 {' + k + '} 暂无数据，请先录入相关指标');
      }
    }
    return evaluate(f.expr, vars);
  }

  /* =====================================================================
   * UI
   * ===================================================================== */
  function render(container) {
    container.innerHTML =
      '<div class="panel">' +
      '  <div class="panel-title">自定义公式计算器</div>' +
      '  <p class="muted small">用 <code>{指标key}</code> 引用你的最新指标值参与计算，例如 BMI：<code>{weight} / (({height}/100) * ({height}/100))</code>。支持 + - * / % 与括号。公式仅存本机。</p>' +
      '  <div class="form-row two">' +
      '    <div><label>公式名称</label><input type="text" id="calc-name" maxlength="16" placeholder="如：腰高比" /></div>' +
      '    <div><label>结果单位（选填）</label><input type="text" id="calc-unit" maxlength="10" placeholder="如：比值" /></div>' +
      '  </div>' +
      '  <div class="form-row">' +
      '    <label>表达式</label>' +
      '    <input type="text" id="calc-expr" placeholder="{waist} / {height}" />' +
      '  </div>' +
      '  <div class="row end">' +
      '    <button class="btn ghost" id="calc-test">试算</button>' +
      '    <button class="btn primary" id="calc-save">保存公式</button>' +
      '  </div>' +
      '  <p class="muted small" id="calc-result" style="min-height:20px"></p>' +
      '</div>' +
      '<div class="panel">' +
      '  <div class="panel-title">我的公式 <span class="muted small" id="calc-count"></span></div>' +
      '  <div id="calc-list"></div>' +
      '</div>' +
      '<div class="panel">' +
      '  <div class="panel-title">常用公式示例</div>' +
      '  <p class="muted small">点击可直接填入试算：</p>' +
      '  <div id="calc-presets"></div>' +
      '</div>';

    var testBtn = $('#calc-test');
    if (testBtn) testBtn.onclick = function () {
      var expr = $('#calc-expr').value.trim();
      var rEl = $('#calc-result');
      if (!expr) { rEl.textContent = '请输入表达式'; rEl.style.color = 'var(--abnormal)'; return; }
      try {
        var v = computeFormula({ expr: expr });
        rEl.innerHTML = '试算结果：<b style="color:var(--ok,#3aa876)">' + fmtVal(v) + '</b>' + (unitHtml());
        rEl.style.color = '';
      } catch (e) {
        rEl.textContent = '错误：' + e.message;
        rEl.style.color = 'var(--abnormal)';
      }
    };
    var saveBtn = $('#calc-save');
    if (saveBtn) saveBtn.onclick = function () {
      var name = $('#calc-name').value.trim();
      var expr = $('#calc-expr').value.trim();
      var unit = $('#calc-unit').value.trim();
      if (!name) { toast('请输入公式名称', 'error'); return; }
      if (!expr) { toast('请输入表达式', 'error'); return; }
      /* 保存前先验证语法（变量可暂无数据，但语法必须对） */
      try {
        var names = varsOf(expr);
        for (var i = 0; i < names.length; i++) {
          if (!global.MT.metric(names[i]) && names[i] !== 'height' && names[i] !== 'age') {
            toast('未知指标：{' + names[i] + '}（可在录入页查看可用指标 key）', 'error');
            return;
          }
        }
        evaluate(expr, buildFakeVars(expr));
      } catch (e) { toast('表达式有误：' + e.message, 'error'); return; }
      var a = loadFormulas();
      a.push({ id: uid(), name: name, expr: expr, unit: unit, note: '', createdAt: new Date().toISOString() });
      saveFormulas(a);
      $('#calc-name').value = ''; $('#calc-expr').value = ''; $('#calc-unit').value = '';
      toast('公式已保存', 'ok');
      paintList();
    };

    paintPresets();
    paintList();
  }

  function unitHtml() {
    var u = $('#calc-unit') ? $('#calc-unit').value.trim() : '';
    return u ? ' ' + esc(u) : '';
  }
  function fmtVal(v) {
    if (typeof v !== 'number' || isNaN(v)) return String(v);
    return Math.abs(v) >= 100 ? v.toFixed(1) : v.toFixed(2);
  }

  /* 语法验证用的假变量（全 1） */
  function buildFakeVars(expr) {
    var vars = {};
    varsOf(expr).forEach(function (n) { vars[n] = 1; });
    return vars;
  }

  function paintPresets() {
    var host = $('#calc-presets'); if (!host) return;
    var presets = [
      { name: 'BMI', expr: '{weight} / (({height}/100) * ({height}/100))', unit: 'kg/m²' },
      { name: 'HOMA-IR', expr: '{fbg} * {fins} / 22.5', unit: '指数' },
      { name: '腰高比', expr: '{waist} / {height}', unit: '比值' },
      { name: '脉压差', expr: '{sbp} - {dbp}', unit: 'mmHg' },
      { name: '非HDL胆固醇', expr: '{tc} - {hdl}', unit: 'mmol/L' },
      { name: 'LDL/HDL 比值', expr: '{ldl} / {hdl}', unit: '比值' },
      { name: '平均动脉压', expr: '{dbp} + ({sbp} - {dbp}) / 3', unit: 'mmHg' },
      /* v1.9.0：幂运算已支持，eGFR 公式恢复（CKD-EPI 简化式，肌酐 μmol/L） */
      { name: 'eGFR 简化估算', expr: '175 * ({cr} / 88.4) ^ -1.154', unit: 'mL/min' }
    ];
    host.innerHTML = presets.map(function (p, i) {
      return '<div class="calc-preset" data-calcpre="' + i + '">' +
        '<b>' + esc(p.name) + '</b><code>' + esc(p.expr) + '</code>' +
        '<span class="muted small">' + esc(p.unit || '') + '</span></div>';
    }).join('');
    host.querySelectorAll('[data-calcpre]').forEach(function (b) {
      b.onclick = function () {
        var p = presets[parseInt(b.dataset.calcpre, 10)];
        $('#calc-name').value = p.name;
        $('#calc-expr').value = p.expr;
        $('#calc-unit').value = p.unit;
        $('#calc-test').click();
      };
    });
  }

  function paintList() {
    var host = $('#calc-list'); if (!host) return;
    var a = loadFormulas();
    var cnt = $('#calc-count');
    if (cnt) cnt.textContent = a.length ? ('共 ' + a.length + ' 条') : '';
    if (!a.length) {
      host.innerHTML = '<p class="muted small">还没有保存的公式。在上方输入表达式并保存。</p>';
      return;
    }
    host.innerHTML = a.map(function (f) {
      var val = '', err = '';
      try { val = fmtVal(computeFormula(f)); }
      catch (e) { err = e.message; }
      return '<div class="calc-item">' +
        '<div class="calc-item-head"><b>' + esc(f.name) + '</b>' +
        (val ? '<span class="calc-val">' + val + (f.unit ? ' ' + esc(f.unit) : '') + '</span>' : '') +
        '</div>' +
        '<code class="calc-expr-show">' + esc(f.expr) + '</code>' +
        (err ? '<p class="muted small" style="color:var(--warn)">' + esc(err) + '</p>' : '') +
        '<div class="row end"><button class="btn sm ghost" data-calcdel="' + esc(f.id) + '">删除</button></div>' +
        '</div>';
    }).join('');
    host.querySelectorAll('[data-calcdel]').forEach(function (b) {
      b.onclick = function () {
        var id = b.dataset.calcdel;
        saveFormulas(loadFormulas().filter(function (f) { return f.id !== id; }));
        toast('已删除', 'ok');
        paintList();
      };
    });
  }

  global.MT = global.MT || {};
  global.MT.Calc = {
    render: render, evaluate: evaluate, tokenize: tokenize, varsOf: varsOf,
    computeFormula: computeFormula, loadFormulas: loadFormulas
  };
})(window);
