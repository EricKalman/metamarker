/* =========================================================================
 * 体鉴 Metamarker - 批量 OCR（v1.8.0）
 * 一次选择多份报告图片/PDF，逐份识别并汇总核对：
 *   · 每份文件独立识别（复用 ocr.js 的 ocrImage / pdfToText / parseMetrics 管线）
 *   · 全部识别完成后统一展示核对清单，可逐项勾选、改数值、改日期
 *   · 一次确认后批量写入记录，原件自动归档
 * 全本地识别，无网络请求。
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
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function fmtSize(b) { if (!b) return '—'; if (b < 1048576) return (b / 1024).toFixed(0) + ' KB'; return (b / 1048576).toFixed(1) + ' MB'; }

  var queue = [];       /* { file, status: 'wait'|'run'|'done'|'fail', text, parsed } */
  var running = false;

  var input = null;
  function ensureInput() {
    if (input) return input;
    input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,image/*';
    input.multiple = true;
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', function () {
      var fs = Array.prototype.slice.call(input.files || []);
      input.value = '';
      if (fs.length) addFiles(fs);
    });
    return input;
  }

  function addFiles(files) {
    var OCR = global.MT.OCR;
    if (!OCR || !OCR.ocrImage || !OCR.pdfToText) { toast('OCR 组件未加载', 'error'); return; }
    files.forEach(function (f) {
      queue.push({ file: f, status: 'wait', text: '', parsed: [] });
    });
    paint();
    runNext();
  }

  /* 逐份串行识别（避免并发把 WASM/内存打爆） */
  function runNext() {
    if (running) return;
    var item = null;
    for (var i = 0; i < queue.length; i++) {
      if (queue[i].status === 'wait') { item = queue[i]; break; }
    }
    if (!item) {
      /* 全部完成 → 展示汇总核对 */
      if (queue.length && queue.every(function (q) { return q.status === 'done' || q.status === 'fail'; })) {
        showReview();
      }
      return;
    }
    running = true;
    item.status = 'run';
    paint();

    var OCR = global.MT.OCR;
    var isPdf = /\.pdf$/i.test(item.file.name) || item.file.type === 'application/pdf';
    var onProgress = function (status, prog) {
      var el = $('[data-bocrprog="' + queue.indexOf(item) + '"]');
      if (el) el.textContent = (status || '') + (prog ? ' ' + Math.round(prog * 100) + '%' : '');
    };
    var step = isPdf ? OCR.pdfToText(item.file, onProgress) : OCR.ocrImage(item.file, onProgress);

    step.then(function (res) {
      item.text = (res && res.text) || '';
      item.parsed = item.text.trim().length >= 4 ? (OCR.parseMetrics(item.text) || []) : [];
      item.status = 'done';
    }).catch(function (e) {
      item.err = (e && e.message) || String(e);
      item.status = 'fail';
    }).then(function () {
      running = false;
      runNext();
    });
  }

  /* =====================================================================
   * UI
   * ===================================================================== */
  function render(container) {
    queue = [];
    running = false;
    container.innerHTML =
      '<div class="panel">' +
      '  <div class="panel-title">批量 OCR</div>' +
      '  <p class="muted small">一次选多份报告（图片 / PDF），逐份识别后统一核对、一次保存。识别在本机完成，不上传。</p>' +
      '  <div class="row wrap" style="margin-top:12px">' +
      '    <button class="btn primary" id="bocr-pick">＋ 选择多份报告</button>' +
      '    <button class="btn ghost" id="bocr-clear" hidden>清空队列</button>' +
      '  </div>' +
      '</div>' +
      '<div id="bocr-queue"></div>' +
      '<div id="bocr-review"></div>';

    var pick = $('#bocr-pick');
    if (pick) pick.onclick = function () { ensureInput().click(); };
    var clear = $('#bocr-clear');
    if (clear) clear.onclick = function () {
      queue = [];
      paint();
      $('#bocr-review').innerHTML = '';
      clear.hidden = true;
    };
    paint();
  }

  function paint() {
    var host = $('#bocr-queue'); if (!host) return;
    var clear = $('#bocr-clear');
    if (clear) clear.hidden = !queue.length;
    if (!queue.length) {
      host.innerHTML = '';
      return;
    }
    var h = '<div class="panel"><div class="panel-title">识别队列 <span class="muted small">' +
      queue.filter(function (q) { return q.status === 'done'; }).length + '/' + queue.length + ' 完成</span></div>';
    queue.forEach(function (q, i) {
      var st = { wait: '⏳ 等待', run: '🔄 识别中', done: '✅ ' + q.parsed.length + ' 项', fail: '❌ 失败' }[q.status];
      h += '<div class="bocr-item">' +
        '<span class="bocr-name" title="' + esc(q.file.name) + '">' + esc(q.file.name) + '</span>' +
        '<span class="muted small">' + fmtSize(q.file.size) + '</span>' +
        '<span class="bocr-st">' + st + '</span>' +
        (q.status === 'run' ? '<span class="muted small" data-bocrprog="' + i + '"></span>' : '') +
        (q.status === 'fail' && q.err ? '<span class="muted small" style="color:var(--abnormal)">' + esc(q.err.slice(0, 60)) + '</span>' : '') +
        (q.status === 'wait' ? '<button class="btn sm ghost" data-bocrdel="' + i + '">移除</button>' : '') +
        '</div>';
    });
    h += '</div>';
    host.innerHTML = h;

    host.querySelectorAll('[data-bocrdel]').forEach(function (b) {
      b.onclick = function () {
        var i = parseInt(b.dataset.bocrdel, 10);
        queue.splice(i, 1);
        paint();
      };
    });
  }

  /* ---------------- 汇总核对（全部完成后） ---------------- */
  function showReview() {
    var host = $('#bocr-review'); if (!host) return;
    var okItems = queue.filter(function (q) { return q.status === 'done'; });
    var totalParsed = 0;
    okItems.forEach(function (q) { totalParsed += q.parsed.length; });

    if (!okItems.length) {
      host.innerHTML = '<div class="panel"><p class="muted small">全部文件识别失败。可尝试更清晰的照片，或改用「录入」页单份上传。</p></div>';
      return;
    }

    var h = '<div class="panel">' +
      '<div class="panel-title">核对识别结果</div>' +
      '<p class="muted small">共 ' + okItems.length + ' 份文件、识别出 <b>' + totalParsed + ' 项</b>指标。请逐份确认数值与日期后保存。</p>';

    okItems.forEach(function (q, qi) {
      h += '<div class="bocr-review-file">' +
        '<div class="bocr-review-head"><b>' + esc(q.file.name) + '</b>' +
        '<span class="muted small">' + q.parsed.length + ' 项</span></div>';
      if (!q.parsed.length) {
        h += '<p class="muted small">未识别出指标（可能是扫描件或非报告图片）。</p>';
      } else {
        h += '<div class="form-row"><label>报告日期</label>' +
          '<input type="date" data-bocrdate="' + qi + '" value="' + todayStr() + '" /></div>';
        h += '<div class="bocr-rows">';
        q.parsed.forEach(function (p, pi) {
          var m = global.MT.metric(p.key);
          if (!m) return;
          var units = m.units.map(function (u) { return u.u; });
          var uopts = units.map(function (u) {
            return '<option value="' + esc(u) + '"' + (u === p.unit ? ' selected' : '') + '>' + esc(u || '—') + '</option>';
          }).join('');
          h += '<div class="ocr-row">' +
            '<input type="checkbox" checked data-bocri="' + qi + '" data-bocrj="' + pi + '" />' +
            '<span class="ocr-name">' + (m.icon || '') + ' ' + esc(m.name) + '</span>' +
            '<input type="number" step="0.01" value="' + p.value + '" data-bocrv="' + qi + '" data-bocrj2="' + pi + '" />' +
            '<select data-bocru="' + qi + '" data-bocrj3="' + pi + '">' + uopts + '</select>' +
            '<span class="muted small ocr-line">' + esc(p.line || '') + '</span>' +
            '</div>';
        });
        h += '</div>';
      }
      /* v1.8.2：未匹配内置词典的行 → 「添加为自定义指标」手动确认 */
      var unk = (q.parsed && q.parsed.unknown) || [];
      if (unk.length) {
        h += '<div class="bocr-unk">' +
          '<div class="bocr-unk-t">未识别的参数（' + unk.length + ' 条）— 可手动确认后录入</div>';
        unk.forEach(function (u, ui) {
          h += '<div class="bocr-unk-row">' +
            '<span class="bocr-unk-name" title="' + esc(u.line) + '">' + esc(u.name) + '</span>' +
            '<span class="muted small">' + esc(u.value + (u.unit ? ' ' + u.unit : '')) + '</span>' +
            '<button class="btn sm" data-bocrunk="' + qi + '|' + ui + '">＋ 手动确认</button>' +
            '</div>';
        });
        h += '<p class="muted small">以上参数不在内置指标库中。点「手动确认」核对名称、缩写、结果、单位与参考范围后保存为自定义指标。</p></div>';
      }
      h += '</div>';
    });

    h += '<div class="row end" style="margin-top:14px">' +
      '<button class="btn ghost" id="bocr-cancel">全部取消</button>' +
      '<button class="btn primary" id="bocr-save">保存全部（' + totalParsed + ' 项）</button></div>';
    h += '</div>';
    host.innerHTML = h;

    $('#bocr-cancel').onclick = function () { host.innerHTML = ''; };
    $('#bocr-save').onclick = function () { saveAll(okItems, host); };

    /* v1.8.2：手动确认弹窗（预填识别内容，可改名称/缩写/结果/单位/参考范围） */
    host.querySelectorAll('[data-bocrunk]').forEach(function (b) {
      b.onclick = function () {
        var p = b.dataset.bocrunk.split('|');
        var qi = Number(p[0]), ui = Number(p[1]);
        var u = okItems[qi].parsed.unknown[ui];
        if (!u) return;
        var abbr = (u.name.match(/[A-Za-z][A-Za-z0-9\-]{0,9}/) || [''])[0];
        var key = 'u_' + String(u.name).replace(/[^\u4e00-\u9fa5A-Za-z0-9]+/g, '').slice(0, 14).toLowerCase();
        global.MT.ui.modal(
          '<h3>确认自定义指标</h3>' +
          '<p class="muted small">该参数不在内置指标库，核对以下预填内容后保存。参考范围可留空（仅记录趋势）。</p>' +
          '<div class="form-row"><label>项目名称</label>' +
          '<input type="text" id="uk-name" maxlength="16" value="' + esc(u.name) + '" /></div>' +
          '<div class="form-row two">' +
          '<div><label>缩写（可选）</label><input type="text" id="uk-abbr" maxlength="10" value="' + esc(abbr) + '" /></div>' +
          '<div><label>结果数值</label><input type="number" step="0.01" id="uk-val" value="' + esc(u.value) + '" /></div>' +
          '</div>' +
          '<div class="form-row two">' +
          '<div><label>单位</label><input type="text" id="uk-unit" maxlength="12" value="' + esc(u.unit || '') + '" placeholder="如 mmol/L" /></div>' +
          '<div><label>参考范围（低 - 高，可留空）</label>' +
          '<div class="row" style="gap:6px"><input type="number" step="0.01" id="uk-lo" style="flex:1" value="' + esc(u.refLo || '') + '" placeholder="低" />' +
          '<span style="align-self:center">—</span>' +
          '<input type="number" step="0.01" id="uk-hi" style="flex:1" value="' + esc(u.refHi || '') + '" placeholder="高" /></div></div>' +
          '</div>' +
          '<p class="muted small">原文行：' + esc(u.line) + '</p>' +
          '<div class="row end" style="margin-top:12px">' +
          '<button class="btn ghost" id="uk-no">取消</button>' +
          '<button class="btn primary" id="uk-ok">保存并加入本次核对</button></div>');
        $('#uk-no').onclick = global.MT.ui.closeModal;
        $('#uk-ok').onclick = function () {
          var name = $('#uk-name').value.trim();
          var val = parseFloat($('#uk-val').value);
          if (!name || isNaN(val)) { toast('请填写项目名称与结果数值', 'error'); return; }
          var unit = $('#uk-unit').value.trim();
          var m = global.MT.registerUserMetric({
            key: key, name: name, abbr: $('#uk-abbr').value.trim(),
            unit: unit, refLo: $('#uk-lo').value, refHi: $('#uk-hi').value
          });
          if (!m) { toast('保存自定义指标失败', 'error'); return; }
          /* 加入该文件的核对清单（勾选态），随「保存全部」一起写入 */
          okItems[qi].parsed.push({ key: m.key, value: val, unit: unit, line: u.line });
          global.MT.ui.closeModal();
          toast('已添加自定义指标「' + name + '」，已加入本次核对清单', 'ok');
          showReview();   /* 重绘核对界面（新指标出现在列表里） */
        };
      };
    });
  }

  function saveAll(okItems, host) {
    var n = 0, recN = 0;
    okItems.forEach(function (q, qi) {
      var dateEl = $('[data-bocrdate="' + qi + '"]');
      var date = (dateEl && dateEl.value) || todayStr();
      var metrics = {};
      q.parsed.forEach(function (p, pi) {
        var inc = $('[data-bocri="' + qi + '"][data-bocrj="' + pi + '"]');
        if (!inc || !inc.checked) return;
        var vEl = $('[data-bocrv="' + qi + '"][data-bocrj2="' + pi + '"]');
        var uEl = $('[data-bocru="' + qi + '"][data-bocrj3="' + pi + '"]');
        var v = parseFloat(vEl ? vEl.value : p.value);
        var u = uEl ? uEl.value : p.unit;
        if (isNaN(v)) return;
        var m = global.MT.metric(p.key);
        var base = global.MT.toBase(p.key, v, u || (m ? m.base : ''));
        metrics[p.key] = { value: base, unit: m ? m.base : u };
        n++;
      });
      if (Object.keys(metrics).length) {
        var rec = S.addRecord({
          date: date + 'T08:00',
          metrics: metrics,
          source: '批量识别：' + q.file.name,
          note: '',
          tags: ['批量OCR']
        });
        recN++;
        /* 原件归档（复用 OCR 的 archiveOnly 管线） */
        try {
          if (global.MT.OCR && global.MT.OCR.archiveOnly) global.MT.OCR.archiveOnly(q.file, '');
        } catch (e) { }
      }
    });
    host.innerHTML = '';
    queue = [];
    paint();
    toast('已保存 ' + recN + ' 条记录（' + n + ' 项指标），原件已归档', 'ok');
    if (global.MT.app && global.MT.app.go) global.MT.app.go('dashboard');
  }

  global.MT = global.MT || {};
  global.MT.BatchOCR = { render: render, addFiles: addFiles };
})(window);
