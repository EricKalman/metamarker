/* =========================================================================
 * 体鉴 Metamarker - 身体档案库（上传原件归档）
 * 把用户上传过的检测报告「原件」（图片 / PDF）集中展示：按人体系统分类、
 * 可搜索、可打开预览、可下载原件、可重新识别、可删除。
 * ========================================================================= */
(function (global) {
  'use strict';
  var S = global.MT.store;
  var F = global.MT.Files;
  var filterSys = '';
  var filterTag = '';
  var search = '';

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function fmtSize(b) { if (!b) return '—'; if (b < 1024) return b + ' B'; if (b < 1048576) return (b / 1024).toFixed(0) + ' KB'; return (b / 1048576).toFixed(1) + ' MB'; }
  function toast(m, k) { if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(m, k); }
  function isImg(t, name) { return /^image\//.test(t || '') || /\.(png|jpe?g|webp|bmp|gif|heic)$/i.test(name || ''); }

  function systemOfArchive(a) {
    if (a.systemId) return a.systemId;
    var rec = a.recordId ? S.all().filter(function (r) { return r.id === a.recordId; })[0] : null;
    var sys = global.MT.systemsForRecord(rec);
    return sys && sys.length ? sys[0] : 'other';
  }

  function render(container) {
    var usage = { count: 0, bytes: 0 };
    container.innerHTML =
      '<div class="panel lib-panel">' +
      '  <div class="panel-title">档案库 <span class="muted small" id="lib-stat"></span></div>' +
      '  <p class="muted small">你上传的检测报告<b>原件</b>（图片 / PDF）都保存在本机，可随时打开、下载或重新识别。</p>' +
      '  <div class="row end wrap"><button class="btn primary" id="lib-upload">＋ 上传报告 / 图片</button></div>' +
      '  <div class="entry-tools" style="margin-top:12px">' +
      '    <input id="lib-search" class="metric-search" type="text" placeholder="🔍 搜索文件名…" />' +
      '  </div>' +
      '  <div class="metric-tabs" id="lib-sys"></div>' +
      '  <div class="tag-filter" id="lib-tags"></div>' +
      '</div>' +
      '<div id="lib-list"></div>';

    $('#lib-upload').onclick = function () { if (global.MT.OCR) global.MT.OCR.openPicker(); };
    var se = $('#lib-search');
    if (se) se.addEventListener('input', function () { search = this.value; paint(); });

    F.usage().then(function (u) {
      usage = u;
      var el = $('#lib-stat');
      if (el) el.textContent = u.count ? ('共 ' + u.count + ' 份 · 占用 ' + fmtSize(u.bytes)) : '';
    });

    /* 系统筛选标签 */
    var sysHost = $('#lib-sys');
    var sys = [{ id: '', name: '全部' }].concat((global.MT.SYSTEMS || []).map(function (s) { return { id: s.id, name: s.icon + ' ' + s.name }; }));
    sysHost.innerHTML = sys.map(function (s) {
      return '<button class="tab-pill' + (s.id === filterSys ? ' active' : '') + '" data-libsys="' + s.id + '">' + esc(s.name) + '</button>';
    }).join('');
    sysHost.addEventListener('click', function (e) {
      var b = e.target.closest('[data-libsys]'); if (!b) return;
      filterSys = b.dataset.libsys;
      $$('[data-libsys]', sysHost).forEach(function (x) { x.classList.toggle('active', x.dataset.libsys === filterSys); });
      paint();
    });

    /* 标签筛选行：全部 + 各 tag（含出现次数） */
    var tagHost = $('#lib-tags');
    if (tagHost) {
      var tagList = S.allTags();
      if (tagList.length) {
        var tChips = [{ t: '', n: '全部' }].concat(tagList.map(function (x) { return { t: x.tag, n: x.tag + ' ' + x.count }; }));
        tagHost.innerHTML = tChips.map(function (c) {
          return '<button class="tag-chip' + (c.t === filterTag ? ' on' : '') + '" data-libtag="' + esc(c.t) + '">' + esc(c.n) + '</button>';
        }).join('');
        tagHost.addEventListener('click', function (e) {
          var b = e.target.closest('[data-libtag]'); if (!b) return;
          var t = b.dataset.libtag;
          filterTag = (t === filterTag) ? '' : t;
          $$('[data-libtag]', tagHost).forEach(function (x) { x.classList.toggle('on', x.dataset.libtag === filterTag); });
          paint();
        });
      } else {
        tagHost.innerHTML = '';
      }
    }

    paint();
  }

  function paint() {
    var host = $('#lib-list'); if (!host) return;
    var list = S.archives().slice().sort(function (a, b) { return String(b.reportDate || '').localeCompare(String(a.reportDate || '')); });
    if (search) { var q = search.toLowerCase(); list = list.filter(function (a) { return String(a.fileName || '').toLowerCase().indexOf(q) >= 0; }); }
    if (filterSys) list = list.filter(function (a) { return systemOfArchive(a) === filterSys; });
    if (filterTag) list = list.filter(function (a) { return (a.tags || []).indexOf(filterTag) >= 0; });

    if (!list.length) {
      host.innerHTML = '<div class="panel"><p class="muted small">' +
        (S.archives().length ? '当前筛选条件下没有档案。' : '还没有任何档案。点上方「上传报告 / 图片」把你做过的检查单存进来吧。') +
        '</p></div>';
      return;
    }
    host.innerHTML = '<div class="lib-grid">' + list.map(function (a) {
      var sysId = systemOfArchive(a);
      var syso = global.MT.system(sysId);
      var img = a.thumb || (isImg(a.type, a.fileName) ? '' : '');
      var thumb = a.thumb
        ? '<img class="lib-thumb" src="' + a.thumb + '" alt="" />'
        : '<div class="lib-thumb lib-thumb-doc">' + (/pdf/i.test(a.type) || /\.pdf$/i.test(a.fileName) ? '📄' : '🖼️') + '</div>';
      /* 标签：空 tags 时不输出任何多余节点 */
      var tagsHtml = (a.tags && a.tags.length)
        ? '<div class="lib-tags">' + a.tags.map(function (t) { return '<span class="tag-chip">' + esc(t) + '</span>'; }).join('') + '</div>'
        : '';
      return '<div class="lib-card" data-lib="' + a.id + '">' +
        thumb +
        '<div class="lib-meta">' +
        '<div class="lib-name" title="' + esc(a.fileName) + '">' + esc(a.fileName || '未命名') + '</div>' +
        '<div class="lib-sub">' + (syso ? syso.icon + ' ' + esc(syso.name) : '') + (a.reportDate ? ' · ' + esc(a.reportDate) : '') + '</div>' +
        tagsHtml +
        '</div>' +
        '<div class="lib-acts">' +
        '<button class="btn sm" data-libopen="' + a.id + '">打开</button>' +
        '<button class="btn sm ghost" data-libedit="' + a.id + '">编辑</button>' +
        '<button class="btn sm ghost" data-libdl="' + a.id + '">下载</button>' +
        '<button class="btn sm ghost" data-libreocr="' + a.id + '">重新识别</button>' +
        '<button class="btn sm ghost danger" data-libdel="' + a.id + '">删除</button>' +
        '</div></div>';
    }).join('') + '</div>';

    host.querySelectorAll('[data-libopen]').forEach(function (b) { b.onclick = function () { openFile(b.dataset.libopen); }; });
    host.querySelectorAll('[data-libedit]').forEach(function (b) { b.onclick = function () { editArchive(b.dataset.libedit); }; });
    host.querySelectorAll('[data-libdl]').forEach(function (b) { b.onclick = function () { downloadFile(b.dataset.libdl); }; });
    host.querySelectorAll('[data-libdel]').forEach(function (b) { b.onclick = function () { delFile(b.dataset.libdel); }; });
    host.querySelectorAll('[data-libreocr]').forEach(function (b) { b.onclick = function () { reOcr(b.dataset.libreocr); }; });
  }

  function archiveById(id) { return S.archives().filter(function (a) { return a.id === id; })[0]; }

  function openFile(id) {
    var a = archiveById(id); if (!a) return;
    F.get(id).then(function (rec) {
      if (!rec || !rec.blob) { toast('这件档案没有保存原件（早期版本上传的）', 'error'); return; }
      var url = URL.createObjectURL(rec.blob);
      var isImage = isImg(rec.blob.type, a.fileName);
      var box = $('#modal-box');
      box.innerHTML = '<h3>' + esc(a.fileName || '档案原件') + '</h3>' +
        (isImage
          ? '<img class="lib-preview" src="' + url + '" alt="" />'
          : '<p class="muted small">PDF / 其他格式无法在应用内直接预览，请点「下载」后用系统阅读器打开。</p><p class="muted small">类型：' + esc(rec.blob.type || '未知') + ' · 大小：' + fmtSize(rec.blob.size) + '</p>') +
        '<div class="row end wrap"><button class="btn ghost" id="lib-prev-close">关闭</button>' +
        '<button class="btn" id="lib-prev-dl">下载原件</button></div>';
      $('#modal').hidden = false;
      $('#lib-prev-close').onclick = function () { URL.revokeObjectURL(url); $('#modal').hidden = true; };
      $('#lib-prev-dl').onclick = function () { downloadFile(id); };
    });
  }

  /* WebView 里 blob 下载默认不会保存，优先走原生桥写入本机 */
  function blobToBase64(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { var r = String(fr.result || ''); var i = r.indexOf(','); res(i >= 0 ? r.slice(i + 1) : r); };
      fr.onerror = function () { rej(new Error('读取失败')); };
      fr.readAsDataURL(blob);
    });
  }
  function nativeSaver() {
    try {
      if (global.MTAndroid && typeof global.MTAndroid.saveFile === 'function') {
        return function (n, b) { global.MTAndroid.saveFile(n, b); };
      }
    } catch (e) { }
    try {
      var host = global.chrome && global.chrome.webview && global.chrome.webview.hostObjects &&
        global.chrome.webview.hostObjects.app;
      if (host && typeof host.SaveFile === 'function') return function (n, b) { host.SaveFile(n, b); };
    } catch (e) { }
    return null;
  }

  function downloadFile(id) {
    var a = archiveById(id);
    F.get(id).then(function (rec) {
      if (!rec || !rec.blob) { toast('未保存原件', 'error'); return; }
      var name = (a && a.fileName) || 'report';
      var saver = nativeSaver();
      if (saver) {
        toast('正在写入本机…', 'ok');
        blobToBase64(rec.blob).then(function (b64) { saver(name, b64); toast('已保存原件', 'ok'); })
          .catch(function (e) { toast('保存失败：' + (e && e.message) || '', 'error'); });
        return;
      }
      try {
        var url = URL.createObjectURL(rec.blob);
        var el = document.createElement('a');
        el.href = url; el.download = name;
        document.body.appendChild(el); el.click();
        setTimeout(function () { URL.revokeObjectURL(url); el.remove(); }, 2000);
        toast('已开始下载原件', 'ok');
      } catch (e) { toast('下载失败：' + e.message, 'error'); }
    });
  }

  function delFile(id) {
    var a = archiveById(id);
    $('#modal-box').innerHTML = '<h3>删除这份档案？</h3>' +
      '<p class="small">' + esc((a && a.fileName) || '') + '</p>' +
      '<p class="muted small">将同时删除本机保存的原件与识别文字，且不可恢复。已录入的指标记录不会被删除。</p>' +
      '<div class="row end"><button class="btn ghost" id="lib-del-no">取消</button>' +
      '<button class="btn danger" id="lib-del-yes">确认删除</button></div>';
    $('#modal').hidden = false;
    $('#lib-del-no').onclick = function () { $('#modal').hidden = true; };
    $('#lib-del-yes').onclick = function () {
      S.deleteArchive(id);
      F.del(id);
      $('#modal').hidden = true;
      toast('已删除档案', 'ok');
      paint();
      var st = $('#lib-stat'); if (st) F.usage().then(function (u) { st.textContent = u.count ? ('共 ' + u.count + ' 份 · 占用 ' + fmtSize(u.bytes)) : ''; });
    };
  }

  function reOcr(id) {
    var a = archiveById(id); if (!a) return;
    if (!global.MT.OCR || !global.MT.OCR.processFile) { toast('当前版本不支持重新识别', 'error'); return; }
    F.get(id).then(function (rec) {
      if (!rec || !rec.blob) { toast('未保存原件，无法重新识别', 'error'); return; }
      var blob = rec.blob;
      var f = new File([blob], a.fileName || 'report', { type: blob.type || 'application/octet-stream' });
      global.MT.OCR.processFile(f);
    });
  }

  /* 全数据标签体系（v1.6.0）：编辑档案的标签。
   * 标签输入为逗号分隔（同时支持中文逗号 ，），保存时拆分 /[,，]/ → trim → 去空 → 去重，存为字符串数组。 */
  function editArchive(id) {
    var a = archiveById(id); if (!a) return;
    var box = $('#modal-box');
    box.innerHTML = '<h3>编辑档案标签</h3>' +
      '<p class="small">' + esc(a.fileName || '未命名') + '</p>' +
      '<label class="field-label">标签（逗号分隔，可用中文逗号，）</label>' +
      '<input id="lib-tags-edit" class="metric-search" type="text" placeholder="如：年度体检，血脂异常，父亲同款" value="' + esc((a.tags || []).join(', ')) + '" />' +
      '<p class="muted small">标签用于跨档案快速筛选，也可在上方「全部 / 标签」筛选行一键过滤。</p>' +
      '<div class="row end"><button class="btn ghost" id="lib-edit-no">取消</button>' +
      '<button class="btn primary" id="lib-edit-yes">保存</button></div>';
    $('#modal').hidden = false;
    var inp = $('#lib-tags-edit');
    if (inp) { try { inp.focus(); } catch (e) { } }

    $('#lib-edit-no').onclick = function () { $('#modal').hidden = true; };
    $('#lib-edit-yes').onclick = function () {
      var raw = inp ? inp.value : '';
      var seen = {}, arr = [];
      String(raw).split(/[,，]/).forEach(function (s) {
        var t = s.trim();
        if (!t) return;
        if (seen[t]) return;
        seen[t] = 1; arr.push(t);
      });
      S.updateArchive(id, { tags: arr });
      $('#modal').hidden = true;
      toast(arr.length ? ('已保存 ' + arr.length + ' 个标签') : '已清空标签', 'ok');
      paint();
    };
  }

  global.MT = global.MT || {};
  global.MT.Library = { render: render, refresh: paint, editArchive: editArchive };
})(window);
