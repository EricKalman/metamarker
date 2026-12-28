/* =========================================================================
 * 体鉴 Metamarker - 疾病档案库（v1.5.0）
 *
 * 用户已确诊疾病的电子档案：疾病名称 / 确诊日期 / 确诊机构 / 病情描述 /
 * 诊断证明与病例附件（图片、PDF），支持新增、编辑、删除。
 * 内置常见病库（disease-lib.js）支持搜索选择，选中后填充基础信息，
 * 并展示该病种预置的「病友参考分享」（本地静态内容，非诊疗建议）。
 *
 * 所有内容仅供记录与参考：不具备医疗诊断功能，不提供任何诊疗建议。
 * ========================================================================= */
(function (global) {
  'use strict';
  var S = global.MT.store;

  var DISCLAIMER = '本软件不具备医疗诊断功能，不提供任何诊疗建议，所有内容仅供参考，身体不适请及时就医';

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function toast(m, k) { if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(m, k); }
  function uid() { return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function lib() { return global.MT.DISEASE_LIB || { categories: [], items: [] }; }
  function libByKey(k) {
    var items = lib().items || [];
    for (var i = 0; i < items.length; i++) if (items[i].key === k) return items[i];
    return null;
  }
  function catName(id) {
    var cs = lib().categories || [];
    for (var i = 0; i < cs.length; i++) if (cs[i].id === id) return cs[i].name;
    return '其他';
  }
  function catIcon(id) {
    var cs = lib().categories || [];
    for (var i = 0; i < cs.length; i++) if (cs[i].id === id) return cs[i].icon || '🗂️';
    return '🗂️';
  }

  /* =====================================================================
   * 附件：图片压缩 / PDF 首页缩略图 + 文本抽取
   * ===================================================================== */

  /* 图片统一压缩到长边 900px、JPEG 0.62，避免撑爆 localStorage */
  function imageThumb(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var max = 900;
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          var scale = Math.min(1, max / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * scale));
          var ch = Math.max(1, Math.round(h * scale));
          var cv = document.createElement('canvas');
          cv.width = cw; cv.height = ch;
          var ctx = cv.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          var data = cv.toDataURL('image/jpeg', 0.62);
          URL.revokeObjectURL(url);
          resolve({ thumb: data, w: cw, h: ch });
        } catch (e) {
          try { URL.revokeObjectURL(url); } catch (x) { }
          reject(e);
        }
      };
      img.onerror = function (e) {
        try { URL.revokeObjectURL(url); } catch (x) { }
        reject(e || new Error('图片读取失败'));
      };
      img.src = url;
    });
  }

  /* PDF：渲染首页为缩略图，并抽取前 2 页文本（便于后续检索与报告展示） */
  function pdfThumb(file) {
    var p = global.pdfjsLib;
    if (!p) return Promise.resolve({ thumb: '', text: '' });
    try {
      try { p.GlobalWorkerOptions.workerSrc = new URL('js/vendor/pdf/pdf.worker.min.js', document.baseURI).href; }
      catch (e) { }
    } catch (e) { }
    return file.arrayBuffer().then(function (buf) {
      return p.getDocument({ data: buf }).promise;
    }).then(function (doc) {
      var pages = Math.min(2, doc.numPages);
      var textParts = [];
      var chain = Promise.resolve();
      for (var i = 1; i <= pages; i++) {
        (function (n) {
          chain = chain.then(function () {
            return doc.getPage(n).then(function (page) {
              return page.getTextContent().then(function (tc) {
                var s = '';
                (tc.items || []).forEach(function (it) { s += (it.str || '') + ' '; });
                textParts.push(s.trim());
              });
            });
          });
        })(i);
      }
      return chain.then(function () { return doc.getPage(1); }).then(function (page) {
        var vp = page.getViewport({ scale: 1 });
        var scale = Math.min(1, 900 / (vp.width || 900));
        var vp2 = page.getViewport({ scale: scale });
        var cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(vp2.width));
        cv.height = Math.max(1, Math.round(vp2.height));
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        return page.render({ canvasContext: ctx, viewport: vp2 }).promise.then(function () {
          return { thumb: cv.toDataURL('image/jpeg', 0.62), text: textParts.join('\n').slice(0, 4000), pages: doc.numPages };
        });
      });
    }).catch(function () { return { thumb: '', text: '' }; });
  }

  /** 读取用户选择的附件（图片 / PDF）→ 转成可存储的对象 */
  function readAttachment(file) {
    var isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
    var name = file.name || '附件';
    if (isPdf) {
      return pdfThumb(file).then(function (r) {
        return { id: uid(), kind: 'pdf', name: name, thumb: r.thumb, text: r.text || '', pages: r.pages || 0 };
      });
    }
    return imageThumb(file).then(function (r) {
      return { id: uid(), kind: 'image', name: name, thumb: r.thumb, text: '', w: r.w, h: r.h };
    });
  }

  function pickFiles(cb) {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*,application/pdf';
    inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = function () {
      var files = [];
      for (var i = 0; i < inp.files.length; i++) files.push(inp.files[i]);
      inp.remove();
      cb(files);
    };
    inp.click();
  }

  /* =====================================================================
   * 渲染：档案列表
   * ===================================================================== */
  function render(container) {
    /* v1.6.0：首次进入需确认免责声明（每模块一次，存 prefs.disclaimerAck） */
    var ack = (S.prefs().disclaimerAck) || {};
    if (!ack.disease) {
      firstDisclaimer('disease', container);
      return;
    }
    var list = S.diseases();

    var h = '';
    h += '<div class="panel dz-disclaimer">' +
      '<div class="dz-dc-icon">⚕️</div>' +
      '<div class="muted small">' + esc(DISCLAIMER) + '</div>' +
      '</div>';

    h += '<div class="row wrap" style="margin-bottom:14px">' +
      '<button class="btn primary" id="dz-add">＋ 新增确诊疾病</button>' +
      '<button class="btn" id="dz-risk">🔍 未病风险评估</button>' +
      '<span class="muted small" style="align-self:center">已收录 ' + list.length + ' 条 · 内置病种库 ' +
      ((lib().items || []).length) + ' 种</span>' +
      '</div>';

    if (!list.length) {
      h += '<div class="panel"><p class="muted">还没有确诊疾病档案。点「新增确诊疾病」，' +
        '可直接从内置常见病库里搜索选择，也可以手动填写。</p></div>';
    } else {
      h += '<div class="sec-label">我的疾病档案 <span class="sec-sub">' + list.length + ' 条</span></div>';
      h += '<div class="dz-list">' + list.map(function (d) {
        var it = d.libKey ? libByKey(d.libKey) : null;
        var attCount = (d.attachments || []).length;
        var visits = (d.visits || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
        var bound = boundArchives(d);
        return '<div class="dz-card" data-dz="' + esc(d.id) + '">' +
          '<div class="dz-head">' +
          '<div class="dz-icon">' + catIcon(d.cat) + '</div>' +
          '<div class="dz-title">' +
          '<b>' + esc(d.name) + '</b>' +
          '<div class="muted small">' + esc(catName(d.cat)) +
          (d.diagnoseDate ? ' · 确诊于 ' + esc(d.diagnoseDate) : '') + '</div>' +
          '</div>' +
          '<div class="dz-actions">' +
          '<button class="btn sm ghost" data-dzvisit="' + esc(d.id) + '">＋ 复诊记录</button>' +
          '<button class="btn sm ghost" data-dzedit="' + esc(d.id) + '">编辑</button>' +
          '<button class="btn sm ghost danger" data-dzdel="' + esc(d.id) + '">删除</button>' +
          '</div></div>' +
          (d.hospital ? '<div class="dz-line">🏥 确诊机构：' + esc(d.hospital) + '</div>' : '') +
          (d.desc ? '<div class="dz-desc">' + esc(d.desc) + '</div>' : '') +
          (attCount ? '<div class="dz-att">' + (d.attachments || []).map(function (a) {
            return '<button class="dz-att-item" data-dzatt="' + esc(d.id) + '|' + esc(a.id) + '" title="点击查看">' +
              (a.thumb ? '<img src="' + a.thumb + '" alt="" />' : '<div class="dz-att-ph">📄</div>') +
              '<span>' + (a.kind === 'pdf' ? '📕 ' : '🖼️ ') + esc(a.name) + '</span></button>';
          }).join('') + '</div>' : '<div class="muted small" style="margin-top:6px">暂无诊断证明附件</div>') +

          /* v1.6.0：就诊时间线（确诊 + 复诊记录 + 绑定的检查报告，按日期排） */
          (visits.length || bound.length ?
            '<details class="dz-timeline" open><summary>就诊时间线（' + (visits.length + bound.length) + ' 条）</summary>' +
            '<div class="dz-tl-list">' + timelineHtml(d, visits, bound) + '</div></details>'
            : '<div class="muted small" style="margin-top:8px">还没有复诊记录；点「＋ 复诊记录」或绑定已有检查报告，形成完整病程时间线。</div>') +

          (it ? '<details class="dz-share"><summary>病友参考分享（' + ((it.shares || []).length) + ' 条）</summary>' +
            '<div class="dz-share-body">' +
            (it.shares || []).map(function (s) { return '<p class="dz-share-item">“' + esc(s) + '”</p>'; }).join('') +
            '<p class="muted small">以上为通用经验记录示例，不代表任何个体情况，' + esc(DISCLAIMER) + '</p>' +
            '</div></details>' : '') +
          '</div>';
      }).join('') + '</div>';
    }

    container.innerHTML = h;

    $('#dz-add').onclick = function () { openEditor(null); };
    $('#dz-risk').onclick = function () {
      if (global.MT.Risk) global.MT.Risk.open();
    };
    (container.querySelectorAll('[data-dzedit]') || []).forEach(function (b) {
      b.onclick = function () { openEditor(b.getAttribute('data-dzedit')); };
    });
    (container.querySelectorAll('[data-dzvisit]') || []).forEach(function (b) {
      b.onclick = function () { openVisitEditor(b.getAttribute('data-dzvisit')); };
    });
    (container.querySelectorAll('[data-dzvdel]') || []).forEach(function (b) {
      b.onclick = function () {
        var p = b.getAttribute('data-dzvdel').split('|');
        var dz = S.findDisease(p[0]);
        if (!dz) return;
        var nm = '';
        (dz.visits || []).forEach(function (v) { if (v.id === p[1]) nm = v.date; });
        if (global.MT.ui && global.MT.ui.confirm) {
          global.MT.ui.confirm('删除复诊记录', '确认删除 ' + (nm || '该') + ' 的复诊记录？', function () {
            S.updateDisease(p[0], {
              visits: (dz.visits || []).filter(function (v) { return v.id !== p[1]; })
            });
            render($('#disease-root'));
            toast('已删除该复诊记录', 'ok');
          });
        }
      };
    });
    (container.querySelectorAll('[data-dzbind]') || []).forEach(function (b) {
      b.onclick = function () { openBindPicker(b.getAttribute('data-dzbind')); };
    });
    (container.querySelectorAll('[data-dzunbind]') || []).forEach(function (b) {
      b.onclick = function () {
        var p = b.getAttribute('data-dzunbind').split('|');
        var a = null;
        S.archives().forEach(function (x) { if (x.id === p[1]) a = x; });
        if (a) {
          S.updateArchive(a.id, { diseaseId: '' });
          render($('#disease-root'));
          toast('已解除该报告与此疾病的绑定', 'ok');
        }
      };
    });
    (container.querySelectorAll('[data-dzdel]') || []).forEach(function (b) {
      b.onclick = function () { confirmDelete(b.getAttribute('data-dzdel')); };
    });
    (container.querySelectorAll('[data-dzatt]') || []).forEach(function (b) {
      b.onclick = function () {
        var p = b.getAttribute('data-dzatt').split('|');
        showAttachment(p[0], p[1]);
      };
    });
    (container.querySelectorAll('[data-dzvatt]') || []).forEach(function (b) {
      b.onclick = function () {
        var p = b.getAttribute('data-dzvatt').split('|');
        var dz = S.findDisease(p[0]);
        if (!dz) return;
        var v = null;
        (dz.visits || []).forEach(function (x) { if (x.id === p[1]) v = x; });
        var a = null;
        if (v) (v.attachments || []).forEach(function (x) { if (x.id === p[2]) a = x; });
        if (!a) return;
        var box = $('#modal-box');
        box.innerHTML = '<h3>' + esc(a.name) + '</h3>' +
          (a.thumb ? '<div class="dz-att-view"><img src="' + a.thumb + '" alt="附件预览" /></div>'
            : '<p class="muted">该附件没有可预览的缩略图。</p>') +
          '<div class="row end"><button class="btn" id="dz-vatt-close">关闭</button></div>';
        $('#modal').hidden = false;
        $('#dz-vatt-close').onclick = function () {
          $('#modal').hidden = true;
          render($('#disease-root'));
        };
      };
    });
  }

  /* =====================================================================
   * 首次进入免责声明（v1.6.0）
   * ===================================================================== */
  function firstDisclaimer(mod, container) {
    var titles = {
      disease: '疾病档案库 · 重要声明',
      risk: '未病风险评估 · 重要声明',
      meds: '用药提醒 · 重要声明'
    };
    var extra = {
      disease: '疾病档案由你本人填写，内置病种库与病友分享内容为公开医学常识整理，仅供记录参考。',
      risk: '风险评估仅基于你已录入的指标数据做规则整理，不构成任何医学判断。',
      meds: '用药提醒仅为本地时间提醒工具，剂量与服药安排请严格按处方执行。'
    };
    var box = $('#modal-box');
    box.innerHTML =
      '<h3>' + esc(titles[mod] || '重要声明') + '</h3>' +
      '<p class="muted" style="line-height:1.9">本软件<b>不具备医疗诊断功能，不提供任何诊疗建议</b>，' +
      '所有内容仅供参考，身体不适请及时就医。' + esc(extra[mod] || '') + '</p>' +
      '<p class="muted small">本模块所有数据仅保存在你的设备本地，不上传、不联网。</p>' +
      '<div class="row end" style="margin-top:16px">' +
      '<button class="btn ghost" id="fd-exit">暂不使用</button>' +
      '<button class="btn primary" id="fd-ok">我已阅读并同意</button></div>';
    $('#modal').hidden = false;
    $('#fd-exit').onclick = function () {
      $('#modal').hidden = true;
      global.MT.app.go('dashboard');
    };
    $('#fd-ok').onclick = function () {
      $('#modal').hidden = true;
      var ack = S.prefs().disclaimerAck || {};
      ack[mod] = new Date().toISOString();
      S.setPref('disclaimerAck', ack);
      render(container);
    };
  }

  /* =====================================================================
   * 就诊时间线（v1.6.0）：确诊 + 复诊记录 + 绑定的检查报告，按日期排序
   * ===================================================================== */
  function boundArchives(d) {
    return S.archives().filter(function (a) { return a.diseaseId === d.id; })
      .sort(function (a, b) { return (a.reportDate || '') < (b.reportDate || '') ? -1 : 1; });
  }

  function timelineHtml(d, visits, bound) {
    var evs = [];
    if (d.diagnoseDate) evs.push({
      kind: 'dx', date: d.diagnoseDate, title: '确诊',
      text: (d.hospital ? d.hospital : '') + (d.desc ? ' · ' + d.desc : ''), id: ''
    });
    (visits || []).forEach(function (v) {
      evs.push({
        kind: 'visit', date: v.date, title: '复诊',
        text: (v.hospital || '') + (v.note ? ' · ' + v.note : ''),
        id: v.id, atts: v.attachments || []
      });
    });
    (bound || []).forEach(function (a) {
      evs.push({
        kind: 'report', date: a.reportDate || '', title: '检查报告',
        text: a.fileName || '报告', id: a.id
      });
    });
    evs.sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
    var ICONS = { dx: '🩺', visit: '🏥', report: '📄' };
    return evs.map(function (e) {
      return '<div class="dz-tl-item">' +
        '<div class="dz-tl-dot ' + e.kind + '">' + (ICONS[e.kind] || '•') + '</div>' +
        '<div class="dz-tl-body">' +
        '<div class="dz-tl-head"><b>' + esc(e.date || '日期未填') + '</b>' +
        '<span class="dz-tl-kind">' + esc(e.title) + '</span>' +
        (e.kind === 'visit' ? '<span class="dz-tl-act"><button class="btn sm ghost danger" data-dzvdel="' + esc(d.id) + '|' + esc(e.id) + '">删除</button></span>' : '') +
        (e.kind === 'report' ? '<span class="dz-tl-act"><button class="btn sm ghost" data-dzunbind="' + esc(d.id) + '|' + esc(e.id) + '">解除绑定</button></span>' : '') +
        '</div>' +
        (e.text ? '<div class="dz-tl-text">' + esc(e.text) + '</div>' : '') +
        (e.atts && e.atts.length ? '<div class="dz-tl-atts">' + e.atts.map(function (a) {
          return '<button class="dz-att-item" data-dzvatt="' + esc(d.id) + '|' + esc(e.id) + '|' + esc(a.id) + '">' +
            (a.thumb ? '<img src="' + a.thumb + '" alt="" />' : '<div class="dz-att-ph">📄</div>') +
            '<span>' + esc(a.name) + '</span></button>';
        }).join('') + '</div>' : '') +
        '</div></div>';
    }).join('');
  }

  /* 复诊记录编辑器：就诊日期 / 机构 / 医嘱摘要 / 附件 */
  function openVisitEditor(dzId) {
    var dz = S.findDisease(dzId);
    if (!dz) return;
    var vAtts = [];
    var box = $('#modal-box');
    box.innerHTML =
      '<h3>添加复诊记录 · ' + esc(dz.name) + '</h3>' +
      '<p class="muted small">' + esc(DISCLAIMER) + '医嘱摘要仅作个人记录，不构成任何诊疗建议。</p>' +
      '<div class="form-row two">' +
      '<div><label>就诊日期</label><input type="date" id="dv-date" value="' + todayStr() + '" /></div>' +
      '<div><label>就诊机构</label><input type="text" id="dv-hosp" placeholder="如：XX 市第一医院" value="' + esc(dz.hospital || '') + '" /></div>' +
      '</div>' +
      '<div class="form-row"><label>医嘱摘要（个人记录）</label>' +
      '<textarea id="dv-note" rows="3" placeholder="记录医生交代的注意事项、下次复诊安排等"></textarea></div>' +
      '<div class="form-row"><label>附件（图片 / PDF）</label>' +
      '<button class="btn ghost" id="dv-att">＋ 添加附件</button></div>' +
      '<div id="dv-att-list" class="dz-att"></div>' +
      '<div class="row end" style="margin-top:14px">' +
      '<button class="btn ghost" id="dv-cancel">取消</button>' +
      '<button class="btn primary" id="dv-save">保存复诊记录</button></div>';
    $('#modal').hidden = false;
    function renderVAtts() {
      var el = $('#dv-att-list');
      if (!vAtts.length) { el.innerHTML = '<p class="muted small">还没有附件。</p>'; return; }
      el.innerHTML = vAtts.map(function (a) {
        return '<div class="dz-att-wrap"><button class="dz-att-item">' +
          (a.thumb ? '<img src="' + a.thumb + '" alt="" />' : '<div class="dz-att-ph">📄</div>') +
          '<span>' + (a.kind === 'pdf' ? '📕 ' : '🖼️ ') + esc(a.name) + '</span></button>' +
          '<button class="btn sm ghost danger" data-vdel="' + esc(a.id) + '">移除</button></div>';
      }).join('');
      (el.querySelectorAll('[data-vdel]') || []).forEach(function (b) {
        b.onclick = function () {
          vAtts = vAtts.filter(function (x) { return x.id !== b.getAttribute('data-vdel'); });
          renderVAtts();
        };
      });
    }
    renderVAtts();
    $('#dv-att').onclick = function () {
      pickFiles(function (files) {
        if (!files.length) return;
        var chain = Promise.resolve();
        files.forEach(function (f) {
          chain = chain.then(function () {
            return readAttachment(f).then(function (a) { vAtts.push(a); renderVAtts(); });
          });
        });
        chain.then(function () { toast('附件已添加', 'ok'); })
          .catch(function (e) { toast('附件处理失败', 'error'); });
      });
    };
    $('#dv-cancel').onclick = function () { $('#modal').hidden = true; };
    $('#dv-save').onclick = function () {
      var date = $('#dv-date').value;
      if (!date) { toast('请填写就诊日期', 'error'); return; }
      var v = {
        id: uid(),
        date: date,
        hospital: ($('#dv-hosp').value || '').trim(),
        note: ($('#dv-note').value || '').trim(),
        attachments: vAtts
      };
      var visits = (dz.visits || []).concat([v]);
      try { S.updateDisease(dzId, { visits: visits }); }
      catch (e) { toast('保存失败：存储空间可能不足', 'error'); return; }
      $('#modal').hidden = true;
      render($('#disease-root'));
      toast('已添加复诊记录', 'ok');
    };
  }

  /* 绑定已有检查报告到此疾病 */
  function openBindPicker(dzId) {
    var dz = S.findDisease(dzId);
    if (!dz) return;
    var free = S.archives().filter(function (a) { return !a.diseaseId || a.diseaseId === dzId; });
    var box = $('#modal-box');
    if (!free.length) {
      box.innerHTML = '<h3>绑定检查报告</h3>' +
        '<p class="muted">还没有可绑定的检查报告档案。先在「报告识别」里上传并归档化验单，再回到这里绑定。</p>' +
        '<div class="row end"><button class="btn" id="dz-bind-close">关闭</button></div>';
      $('#modal').hidden = false;
      $('#dz-bind-close').onclick = function () { $('#modal').hidden = true; };
      return;
    }
    box.innerHTML = '<h3>绑定检查报告 · ' + esc(dz.name) + '</h3>' +
      '<div class="dz-lib-list" style="max-height:320px;overflow:auto">' +
      free.map(function (a) {
        var boundHere = a.diseaseId === dzId;
        return '<button class="dz-lib-item" data-bind="' + esc(a.id) + '"' + (boundHere ? ' style="opacity:.55"' : '') + '>' +
          '<b>' + esc(a.fileName || '报告') + '</b>' +
          '<span class="muted small">' + esc(a.reportDate || '日期未填') + (boundHere ? ' · 已绑定' : '') + '</span></button>';
      }).join('') + '</div>' +
      '<div class="row end" style="margin-top:12px"><button class="btn" id="dz-bind-close">关闭</button></div>';
    $('#modal').hidden = false;
    $('#dz-bind-close').onclick = function () { $('#modal').hidden = true; };
    (box.querySelectorAll('[data-bind]') || []).forEach(function (b) {
      b.onclick = function () {
        S.updateArchive(b.getAttribute('data-bind'), { diseaseId: dzId });
        $('#modal').hidden = true;
        render($('#disease-root'));
        toast('已绑定到该疾病档案', 'ok');
      };
    });
  }

  function confirmDelete(id) {
    var d = S.findDisease(id);
    if (!d) return;
    if (global.MT.ui && global.MT.ui.confirm) {
      global.MT.ui.confirm('删除疾病档案', '确认删除「' + d.name + '」及其全部附件？此操作不可撤销。', function () {
        S.deleteDisease(id); render($('#disease-root'));
        toast('已删除该疾病档案', 'ok');
      });
    } else {
      if (global.confirm('确认删除「' + d.name + '」？')) { S.deleteDisease(id); render($('#disease-root')); }
    }
  }

  function showAttachment(dzId, attId) {
    var d = S.findDisease(dzId);
    if (!d) return;
    var a = null;
    (d.attachments || []).forEach(function (x) { if (x.id === attId) a = x; });
    if (!a) return;
    var box = $('#modal-box');
    box.innerHTML = '<h3>' + esc(a.name) + '</h3>' +
      (a.thumb ? '<div class="dz-att-view"><img src="' + a.thumb + '" alt="附件预览" /></div>'
        : '<p class="muted">该附件没有可预览的缩略图。</p>') +
      (a.text ? '<details><summary>识别文本</summary><pre class="dz-att-text">' + esc(a.text) + '</pre></details>' : '') +
      '<div class="row end"><button class="btn" id="dz-att-close">关闭</button></div>';
    $('#modal').hidden = false;
    $('#dz-att-close').onclick = function () { $('#modal').hidden = true; };
  }

  /* =====================================================================
   * 新增 / 编辑弹窗
   * ===================================================================== */
  var editing = null;       /* 正在编辑的档案 id（null=新增） */
  var draftAtts = [];       /* 编辑中的附件草稿 */
  var resume = null;        /* 预览附件后返回编辑器时，保留已填内容与草稿附件 */

  function openEditor(id) {
    editing = id;
    var d = id ? S.findDisease(id) : null;
    if (resume && resume.id === id) {
      draftAtts = resume.atts;
    } else {
      draftAtts = d ? (d.attachments || []).slice() : [];
    }

    var box = $('#modal-box');
    box.innerHTML =
      '<h3>' + (d ? '编辑疾病档案' : '新增确诊疾病') + '</h3>' +
      '<p class="muted small">' + esc(DISCLAIMER) + '</p>' +

      '<div class="form-row"><label>疾病名称</label>' +
      '<input type="text" id="dz-name" placeholder="如：2型糖尿病" value="' + esc((resume && resume.vals.name) || (d ? d.name : '')) + '" />' +
      '<button class="btn ghost" id="dz-pick" style="white-space:nowrap">从病种库选择</button></div>' +

      '<div id="dz-lib-box" hidden></div>' +

      '<div class="form-row two">' +
      '<div><label>确诊日期</label><input type="date" id="dz-date" value="' + esc((resume && resume.vals.date) || (d ? (d.diagnoseDate || '') : todayStr())) + '" /></div>' +
      '<div><label>确诊机构</label><input type="text" id="dz-hosp" placeholder="如：XX 市第一医院" value="' + esc((resume && resume.vals.hosp) || (d ? (d.hospital || '') : '')) + '" /></div>' +
      '</div>' +

      '<div class="form-row"><label>病情描述</label>' +
      '<textarea id="dz-desc" rows="3" placeholder="填写诊断结论、分期、主要症状等（可留空）">' + esc((resume && resume.vals.desc) || (d ? (d.desc || '') : '')) + '</textarea></div>' +

      '<div class="form-row"><label>诊断证明 / 病例附件</label>' +
      '<div><button class="btn ghost" id="dz-att-add">＋ 添加图片或 PDF</button>' +
      '<span class="muted small"> 图片会自动压缩后保存在本机</span></div></div>' +
      '<div id="dz-att-list" class="dz-att"></div>' +

      '<div class="row end" style="margin-top:14px">' +
      '<button class="btn ghost" id="dz-cancel">取消</button>' +
      '<button class="btn primary" id="dz-save">保存档案</button></div>';

    $('#modal').hidden = false;

    renderDraftAtts();

    if (resume && resume.vals.libKey) $('#dz-name').setAttribute('data-libkey', resume.vals.libKey);
    resume = null;

    $('#dz-pick').onclick = function () { toggleLibPicker(); };
    $('#dz-att-add').onclick = function () {
      pickFiles(function (files) {
        if (!files.length) return;
        toast('正在处理 ' + files.length + ' 个附件…');
        var chain = Promise.resolve();
        files.forEach(function (f) {
          chain = chain.then(function () {
            return readAttachment(f).then(function (a) { draftAtts.push(a); renderDraftAtts(); });
          });
        });
        chain.then(function () { toast('附件已添加', 'ok'); })
          .catch(function (e) { toast('附件处理失败：' + (e && e.message ? e.message : e), 'error'); });
      });
    };
    $('#dz-cancel').onclick = function () { $('#modal').hidden = true; };
    $('#dz-save').onclick = saveEditor;
  }

  function renderDraftAtts() {
    var el = $('#dz-att-list');
    if (!el) return;
    if (!draftAtts.length) { el.innerHTML = '<p class="muted small">还没有附件。</p>'; return; }
    el.innerHTML = draftAtts.map(function (a) {
      return '<div class="dz-att-wrap">' +
        '<button class="dz-att-item" data-draftatt="' + esc(a.id) + '">' +
        (a.thumb ? '<img src="' + a.thumb + '" alt="" />' : '<div class="dz-att-ph">📄</div>') +
        '<span>' + (a.kind === 'pdf' ? '📕 ' : '🖼️ ') + esc(a.name) + '</span></button>' +
        '<button class="btn sm ghost danger" data-draftdel="' + esc(a.id) + '">移除</button></div>';
    }).join('');
    (el.querySelectorAll('[data-draftdel]') || []).forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-draftdel');
        draftAtts = draftAtts.filter(function (a) { return a.id !== id; });
        renderDraftAtts();
      };
    });
    (el.querySelectorAll('[data-draftatt]') || []).forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-draftatt');
        var a = null;
        draftAtts.forEach(function (x) { if (x.id === id) a = x; });
        if (!a) return;
        /* WebView 里 window.open 常被拦截 → 用弹窗预览 */
        var box = $('#modal-box');
        box.innerHTML = '<h3>' + esc(a.name) + '</h3>' +
          (a.thumb ? '<div class="dz-att-view"><img src="' + a.thumb + '" alt="附件预览" /></div>'
            : '<p class="muted">该附件没有可预览的缩略图。</p>') +
          '<div class="row end" style="margin-top:12px"><button class="btn" id="dz-prev-close">关闭</button></div>';
        $('#modal').hidden = false;
        $('#dz-prev-close').onclick = function () {
          /* 保留当前填写内容与草稿附件，回到编辑弹窗 */
          resume = {
            id: editing,
            atts: draftAtts,
            vals: {
              name: ($('#dz-name') && $('#dz-name').value) || '',
              date: ($('#dz-date') && $('#dz-date').value) || '',
              hosp: ($('#dz-hosp') && $('#dz-hosp').value) || '',
              desc: ($('#dz-desc') && $('#dz-desc').value) || '',
              libKey: ($('#dz-name') && $('#dz-name').getAttribute('data-libkey')) || ''
            }
          };
          $('#modal').hidden = true;
          openEditor(editing);
        };
      };
    });
  }

  /* --------- 内置病种库选择器 --------- */
  function toggleLibPicker() {
    var box = $('#dz-lib-box');
    if (!box) return;
    if (!box.hidden) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML =
      '<div class="dz-lib">' +
      '<div class="dz-lib-search"><input type="text" id="dz-lib-q" placeholder="搜索疾病名称或俗称，如：血糖高 / 高血压" /></div>' +
      '<div class="dz-lib-cats" id="dz-lib-cats"></div>' +
      '<div class="dz-lib-list" id="dz-lib-list"></div>' +
      '<p class="muted small">共 ' + ((lib().items || []).length) + ' 种常见疾病；选择后会自动填充简介，并可在档案里查看该病种的病友参考分享。</p>' +
      '</div>';
    var activeCat = '';
    function renderCats() {
      var cs = (lib().categories || []);
      $('#dz-lib-cats').innerHTML = '<button class="dz-cat' + (activeCat === '' ? ' on' : '') + '" data-cat="">全部</button>' +
        cs.map(function (c) {
          return '<button class="dz-cat' + (activeCat === c.id ? ' on' : '') + '" data-cat="' + esc(c.id) + '">' +
            esc(c.icon || '') + ' ' + esc(c.name) + '</button>';
        }).join('');
      ($('#dz-lib-cats').querySelectorAll('[data-cat]') || []).forEach(function (b) {
        b.onclick = function () { activeCat = b.getAttribute('data-cat'); renderCats(); renderList(); };
      });
    }
    function renderList() {
      var q = ($('#dz-lib-q').value || '').trim().toLowerCase();
      var items = (lib().items || []).filter(function (it) {
        if (activeCat && it.cat !== activeCat) return false;
        if (!q) return true;
        if (String(it.name).toLowerCase().indexOf(q) >= 0) return true;
        var al = it.alias || [];
        for (var i = 0; i < al.length; i++) if (String(al[i]).toLowerCase().indexOf(q) >= 0) return true;
        return false;
      });
      if (!items.length) { $('#dz-lib-list').innerHTML = '<p class="muted small">没有匹配的病种，可直接手动填写疾病名称。</p>'; return; }
      $('#dz-lib-list').innerHTML = items.slice(0, 120).map(function (it) {
        return '<button class="dz-lib-item" data-key="' + esc(it.key) + '">' +
          '<b>' + esc(it.name) + '</b><span class="muted small">' + esc(catName(it.cat)) + '</span>' +
          '<span class="muted small dz-lib-desc">' + esc(it.desc || '') + '</span></button>';
      }).join('') + (items.length > 120 ? '<p class="muted small">仅显示前 120 条，请继续输入关键词缩小范围。</p>' : '');
      ($('#dz-lib-list').querySelectorAll('[data-key]') || []).forEach(function (b) {
        b.onclick = function () { chooseLibItem(b.getAttribute('data-key')); };
      });
    }
    renderCats(); renderList();
    $('#dz-lib-q').oninput = function () { renderList(); };
  }

  function chooseLibItem(key) {
    var it = libByKey(key);
    if (!it) return;
    $('#dz-name').value = it.name;
    if (!$('#dz-desc').value && it.desc) $('#dz-desc').value = it.desc;
    $('#dz-name').setAttribute('data-libkey', key);
    $('#dz-lib-box').hidden = true;
    toast('已选择「' + it.name + '」，请补全确诊日期与机构', 'ok');
  }

  function saveEditor() {
    var name = ($('#dz-name').value || '').trim();
    if (!name) { toast('请填写疾病名称', 'error'); return; }
    var data = {
      name: name,
      libKey: $('#dz-name').getAttribute('data-libkey') || '',
      cat: '',
      diagnoseDate: $('#dz-date').value || '',
      hospital: ($('#dz-hosp').value || '').trim(),
      desc: ($('#dz-desc').value || '').trim(),
      attachments: draftAtts
    };
    var lk = data.libKey ? libByKey(data.libKey) : null;
    if (lk) data.cat = lk.cat;
    if (!data.cat) data.cat = guessCat(name);

    try {
      if (editing) { S.updateDisease(editing, data); toast('已更新疾病档案', 'ok'); }
      else { S.addDisease(data); toast('已新增疾病档案', 'ok'); }
    } catch (e) {
      toast('保存失败：本机存储空间可能不足，建议减少附件后重试', 'error');
      return;
    }
    $('#modal').hidden = true;
    render($('#disease-root'));
    syncMedsPlanIfNeeded();
  }

  /* 手动填写时按关键词猜一个分类（仅用于图标与归类，不影响数据） */
  function guessCat(name) {
    var n = String(name || '');
    var map = [
      [/糖|甲状腺|尿酸|痛风|血脂|肥胖|代谢/, 'endo'],
      [/血压|冠心|心梗|心衰|房颤|心律|心绞痛|动脉/, 'cardio'],
      [/脑|偏头痛|癫痫|帕金森|神经|眩晕|失眠/, 'neuro'],
      [/肺|哮喘|咳嗽|鼻炎|咽炎|气管|呼吸/, 'resp'],
      [/胃|肠|肝|胆|胰|消化|结肠|食管|痔/, 'digest'],
      [/肾|尿|膀胱|前列腺/, 'urine'],
      [/贫血|血小板|白细胞|风湿|狼疮|免疫/, 'blood'],
      [/骨|椎|关节|腰|肩|膝|肌肉/, 'bone'],
      [/湿疹|荨麻疹|银屑病|痤疮|疱疹|皮炎|皮肤|脱发/, 'skin'],
      [/眼|耳|鼻|喉|视力|白内障|青光眼/, 'ent'],
      [/牙|口腔|牙龈|牙周/, 'oral'],
      [/子宫|卵巢|乳腺|月经|阴道|宫颈|盆腔|孕/, 'gyn'],
      [/前列|勃起|早泄|不育|精索/, 'andro'],
      [/抑郁|焦虑|精神|心理|障碍/, 'mental'],
      [/癌|瘤|结节|淋巴|白血病/, 'tumor'],
      [/炎|感染|病毒|结核|感冒/, 'infect']
    ];
    for (var i = 0; i < map.length; i++) if (map[i][0].test(n)) return map[i][1];
    return 'other';
  }

  function syncMedsPlanIfNeeded() { /* 预留：后续与用药模块联动 */ }

  /* =====================================================================
   * 对外
   * ===================================================================== */
  global.MT = global.MT || {};
  global.MT.Disease = {
    render: render, openEditor: openEditor, DISCLAIMER: DISCLAIMER,
    libByKey: libByKey, catName: catName, guessCat: guessCat,
    readAttachment: readAttachment
  };
})(window);
