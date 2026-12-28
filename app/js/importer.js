/* =========================================================================
 * 体鉴 Metamarker - 跨格式导入（v1.8.0）
 * 支持导入：
 *   1. 本应用 JSON 备份（原有能力，合并/覆盖）
 *   2. CSV（本应用导出格式：日期,时间,指标名,数值,单位,状态,数据来源,备注）
 *   3. 通用 CSV（含"指标名/数值"两列即可，列名宽松匹配）
 * 全部本地解析，无网络请求。
 * ========================================================================= */
(function (global) {
  'use strict';

  var S = global.MT.store;

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toast(m, k) { if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(m, k); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

  /* =====================================================================
   * CSV 解析（支持引号转义、\r\n、BOM/UTF-16 BOM、中文逗号分隔的标签列）
   * ===================================================================== */
  function parseCSV(text) {
    text = String(text || '');
    /* BOM：UTF-8 (EF BB BF) / UTF-16LE (FF FE) / UTF-16BE (FE FF) */
    if (text.charCodeAt(0) === 0xFEFF || text.charCodeAt(0) === 0xFFFE) text = text.slice(1);
    /* v1.9.0：中文逗号分隔的 CSV（Excel/WPS 导出常见）。
     * 判定：首个换行前的分隔符只有中文逗号（，）且无英文逗号 → 整表按中文逗号切。 */
    var nl = text.indexOf('\n');
    var firstLine = text.slice(0, nl >= 0 ? nl : text.length);
    var sep = ',';
    if (firstLine.indexOf(',') < 0 && /，/.test(firstLine)) sep = '，';
    var rows = [];
    var row = [], field = '', inQ = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQ = false;
        } else field += c;
      } else {
        if (c === '"') inQ = true;
        else if (c === sep) { row.push(field); field = ''; }
        else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
        else if (c === '\r') { /* skip */ }
        else field += c;
      }
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) {
      return r.length > 0 && r.some(function (f) { return String(f).trim() !== ''; });
    });
  }

  /* 宽松列名匹配 */
  function findCol(header, names) {
    var i, j;
    for (i = 0; i < header.length; i++) {
      var h = String(header[i]).trim().toLowerCase();
      for (j = 0; j < names.length; j++) {
        if (h === names[j].toLowerCase()) return i;
      }
    }
    /* 包含匹配兜底（跳过已被精确命中的列，避免"数值"列被"指标数值"抢占） */
    var taken = {};
    for (j = 0; j < names.length; j++) {
      for (i = 0; i < header.length; i++) {
        if (taken[i]) continue;
        var h2 = String(header[i]).trim().toLowerCase();
        if (h2.indexOf(names[j].toLowerCase()) >= 0) { taken[i] = 1; return i; }
      }
    }
    return -1;
  }

  /* 指标名 → key（v1.9.0 重写：精确 → 去括号 → SYN 同义词典正则）
   * 旧版只做"全名精确匹配"，医院 CSV 常见的"白细胞(WBC)"、"空腹血糖(GLU)"
   * 等带缩写/别名的写法全部落进 unknown（实测 82% 匹配失败）。
   * 现在复用 OCR 的 SYN 词典（中/英文/缩写正则），与报告识别同一套口径。 */
  function metricKeyByName(name) {
    var n = String(name || '').trim();
    if (!n) return null;
    var ms = global.MT.METRICS;
    var i;
    for (i = 0; i < ms.length; i++) {
      if (ms[i].name === n) return ms[i].key;
    }
    /* 去括号后重试：'白细胞 WBC' → '白细胞'；'白细胞(WBC)' → '白细胞' */
    var bare = n.replace(/[（(].*?[)）]/g, '').trim();
    if (bare && bare !== n) {
      for (i = 0; i < ms.length; i++) {
        if (ms[i].name === bare) return ms[i].key;
      }
    }
    /* SYN 同义词典（与 OCR 识别同一套）：'WBC'/'白细胞计数'/'HGB' 等都能命中 */
    if (global.MT.OCR && global.MT.OCR.synOf) return global.MT.OCR.synOf(n);
    return null;
  }

  /* =====================================================================
   * CSV → 记录（返回 { records: [...], skipped: n, unknown: [...] }）
   * 支持两种格式：
   *   A. 本应用导出：日期,时间,指标名,数值,单位,状态,数据来源,备注（含"计算值"行自动跳过）
   *   B. 通用：任意含 指标名+数值 两列的 CSV，日期列可选
   * ===================================================================== */
  function csvToRecords(text) {
    var rows = parseCSV(text);
    if (!rows.length) throw new Error('CSV 为空');
    var header = rows[0].map(function (h) { return String(h).trim(); });

    var iDate = findCol(header, ['日期', 'date', '检测日期']);
    var iTime = findCol(header, ['时间', 'time']);
    var iName = findCol(header, ['指标名', '指标', '项目', '项目名称', '名称', 'name', 'item']);
    var iVal = findCol(header, ['数值', '结果', '值', 'value', 'result']);
    var iUnit = findCol(header, ['单位', 'unit']);
    var iSource = findCol(header, ['数据来源', '来源', 'source']);
    var iNote = findCol(header, ['备注', 'note']);

    if (iName < 0 || iVal < 0) {
      throw new Error('未找到"指标名/数值"列。表头需包含：指标名、数值（可选：日期、时间、单位、来源、备注）');
    }

    var records = {};   /* date → record（同日合并为一条记录多指标） */
    var skipped = 0;
    var unknown = {};

    for (var r = 1; r < rows.length; r++) {
      var row = rows[r];
      var name = String(row[iName] || '').trim();
      var valRaw = String(row[iVal] || '').trim();
      if (!name || !valRaw) { skipped++; continue; }
      /* 本应用导出的衍生指标行：跳过（导入后会重新计算） */
      if (/（计算值）/.test(name)) { continue; }
      /* v1.9.0：千分位逗号（'1,234'）与全角数字先归一化再 parseFloat */
      var val = parseFloat(valRaw.replace(/[<>↑↓]/g, '').replace(/,/g, '').replace(/[０-９]/g, function (d) {
        return String.fromCharCode(d.charCodeAt(0) - 0xFEE0);
      }));
      if (isNaN(val)) { skipped++; continue; }
      var key = metricKeyByName(name);
      if (!key) { unknown[name] = (unknown[name] || 0) + 1; skipped++; continue; }

      var d = iDate >= 0 ? String(row[iDate] || '').trim() : '';
      /* v1.9.0：中文日期归一化。旧版把"月"直接删掉，"2024年3月5日"→"2024-35"
       * 匹配失败后静默落到今天，数据日期全错。现在：年/月/日 → -，再补零。 */
      d = d.replace(/年/g, '-').replace(/月/g, '-').replace(/日/g, '')
        .replace(/[\/.]/g, '-').replace(/-+/g, '-').replace(/-$/, '');
      /* 归一化 YYYY-MM-DD */
      var m = d.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (!m) { d = todayStr(); }
      else d = m[1] + '-' + pad2(parseInt(m[2], 10)) + '-' + pad2(parseInt(m[3], 10));
      var t = iTime >= 0 ? String(row[iTime] || '').trim() : '';
      if (!/^\d{1,2}:\d{2}/.test(t)) t = '08:00';

      var recKey = d + 'T' + t;
      if (!records[recKey]) {
        records[recKey] = {
          date: recKey,
          metrics: {},
          source: (iSource >= 0 ? String(row[iSource] || '').trim() : '') || 'CSV 导入',
          note: iNote >= 0 ? String(row[iNote] || '').trim() : '',
          tags: ['导入']
        };
      }
      var unit = iUnit >= 0 ? String(row[iUnit] || '').trim() : '';
      var met = global.MT.metric(key);
      var base = val;
      /* 单位换算：CSV 单位与基准单位不同时尝试换算 */
      if (unit && met && met.units && met.units.length) {
        var f = null;
        for (var u = 0; u < met.units.length; u++) {
          if (met.units[u].u === unit) { f = met.units[u].f; break; }
        }
        if (f !== null && f !== 0) base = val / f;
      }
      records[recKey].metrics[key] = { value: base, unit: met ? met.base : unit };
    }

    var out = Object.keys(records).map(function (k) { return records[k]; });
    out.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    return {
      records: out,
      skipped: skipped,
      unknown: Object.keys(unknown)
    };
  }

  /* =====================================================================
   * UI
   * ===================================================================== */
  function render(container) {
    container.innerHTML =
      '<div class="panel">' +
      '  <div class="panel-title">跨格式导入</div>' +
      '  <p class="muted small">支持导入本应用 JSON 备份、本应用导出的 CSV，以及通用的"指标名 + 数值"格式 CSV（如其他健康 App 导出的表格）。全部在本机解析。</p>' +
      '  <div class="row wrap" style="margin-top:12px">' +
      '    <button class="btn primary" id="imp-json-btn">导入 JSON 备份</button>' +
      '    <button class="btn" id="imp-csv-btn">导入 CSV</button>' +
      '  </div>' +
      '  <p class="muted small" style="margin-top:10px">CSV 表头需包含「指标名」与「数值」两列（支持：日期、时间、单位、数据来源、备注等可选列）。同一天的数据会合并为一条记录。</p>' +
      '</div>' +
      '<div id="imp-result"></div>';

    var jb = $('#imp-json-btn');
    if (jb) jb.onclick = function () {
      S.nativeOpen('.json').then(function (f) {
        if (!f) return;
        global.MT.ui.modal(
          '<h3>导入 JSON 备份</h3>' +
          '<p class="muted small">文件：' + esc(f.name) + '</p>' +
          '<p class="small">请选择导入方式：<br/>· <b>合并</b>：把文件中的记录追加到现有数据<br/>· <b>覆盖</b>：清空现有数据后导入</p>' +
          '<div class="row end"><button class="btn ghost" id="impj-no">取消</button>' +
          '<button class="btn" id="impj-merge">合并</button><button class="btn primary" id="impj-replace">覆盖</button></div>');
        $('#impj-no').onclick = global.MT.ui.closeModal;
        $('#impj-merge').onclick = function () { doJSON(f, 'merge'); };
        $('#impj-replace').onclick = function () { doJSON(f, 'replace'); };
      });
    };

    var cb = $('#imp-csv-btn');
    if (cb) cb.onclick = function () {
      S.nativeOpen('.csv').then(function (f) {
        if (!f) return;
        try {
          var res = csvToRecords(f.content);
          showCSVReview(f.name, res);
        } catch (e) {
          toast('解析失败：' + e.message, 'error');
          if (global.MT.err && global.MT.err.report) global.MT.err.report('E5004', e);
        }
      });
    };
  }

  function doJSON(f, mode) {
    try {
      var n = S.importJSON(f.content, mode);
      global.MT.ui.closeModal();
      toast('导入成功，当前 ' + n + ' 条记录', 'ok');
      if (global.MT.app && global.MT.app.go) global.MT.app.go('dashboard');
    } catch (err) {
      toast('导入失败：' + err.message, 'error');
    }
  }

  /* CSV 预览 + 确认 */
  function showCSVReview(name, res) {
    var box = $('#imp-result');
    var unknownHtml = res.unknown.length
      ? '<p class="muted small" style="color:var(--warn)">未识别的指标（已跳过）：' + esc(res.unknown.join('、')) + '</p>'
      : '';
    box.innerHTML =
      '<div class="panel">' +
      '  <div class="panel-title">CSV 导入预览</div>' +
      '  <p class="muted small">文件：<b>' + esc(name) + '</b></p>' +
      '  <p class="small">解析出 <b style="color:var(--ok,#3aa876)">' + res.records.length + ' 条记录</b>' +
      (res.skipped ? '，跳过 ' + res.skipped + ' 行（无数值或未识别）' : '') + '。</p>' +
      unknownHtml +
      (res.records.length ? '<div class="imp-preview">' + res.records.slice(0, 5).map(function (r) {
        var names = Object.keys(r.metrics).map(function (k) {
          var m = global.MT.metric(k);
          return m ? m.name : k;
        }).join('、');
        return '<div class="imp-row"><span>' + esc(String(r.date).replace('T', ' ')) + '</span><span>' + esc(names) + '</span></div>';
      }).join('') + (res.records.length > 5 ? '<div class="muted small">… 共 ' + res.records.length + ' 条</div>' : '') + '</div>' : '') +
      '  <div class="row end" style="margin-top:12px">' +
      '    <button class="btn ghost" id="impc-no">取消</button>' +
      '    <button class="btn primary" id="impc-yes"' + (res.records.length ? '' : ' disabled') + '>导入 ' + res.records.length + ' 条</button>' +
      '  </div>' +
      '</div>';

    $('#impc-no').onclick = function () { box.innerHTML = ''; };
    var yes = $('#impc-yes');
    if (yes) yes.onclick = function () {
      var n = 0;
      res.records.forEach(function (r) { S.addRecord(r); n++; });
      box.innerHTML = '';
      toast('已导入 ' + n + ' 条记录', 'ok');
      if (global.MT.app && global.MT.app.go) global.MT.app.go('dashboard');
    };
  }

  global.MT = global.MT || {};
  global.MT.Importer = { render: render, csvToRecords: csvToRecords, parseCSV: parseCSV };
})(window);
