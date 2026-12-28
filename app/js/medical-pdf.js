/* =========================================================================
 * 体鉴 Metamarker - 标准病历摘要 PDF（v1.8.0）
 * 生成就诊用的结构化病历摘要：个人资料 + 现患疾病 + 在用药物 +
 * 关键指标趋势 + 近期异常项，导出为 A4 PDF（html2canvas → jsPDF）。
 * 中文 PDF 走截图路线（jsPDF 内置字体不含 CJK）。
 * 全本地生成，无网络请求。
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

  var rangeDays = 90;   /* 指标回顾窗口 */

  /* ---------------- 构建摘要数据 ---------------- */
  function buildData(opts) {
    opts = opts || {};
    var days = opts.days || rangeDays;
    var from = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    var prof = S.profile();

    /* 近窗口内指标：最新值 + 趋势（与窗口首值比较） */
    var recs = S.sorted().filter(function (r) { return String(r.date).slice(0, 10) >= from; });
    var byMetric = {};
    recs.forEach(function (r) {
      for (var k in r.metrics) {
        var m = global.MT.metric(k); if (!m) continue;
        if (!byMetric[k]) byMetric[k] = { key: k, count: 0, first: null, last: null, lastDate: '' };
        var it = r.metrics[k];
        byMetric[k].count++;
        if (byMetric[k].first === null) byMetric[k].first = it.value;
        byMetric[k].last = it.value;
        byMetric[k].lastDate = String(r.date).slice(0, 10);
      }
    });
    var metricList = Object.keys(byMetric).map(function (k) { return byMetric[k]; });

    /* 异常项（最新值状态非正常） */
    var abn = [];
    metricList.forEach(function (mi) {
      var st = global.MT.evaluate(mi.key, mi.last, prof);
      if (st.level !== 'normal') abn.push({ key: mi.key, value: mi.last, status: st });
    });

    /* 疾病档案（全部，标注状态） */
    var diseases = (S.diseases ? S.diseases() : []);

    /* 在用药物（enabled） */
    var meds = (S.meds ? S.meds() : []).filter(function (m) { return m.enabled !== false; });

    /* 年龄 */
    var age = '';
    if (prof.birthDate) {
      var b = new Date(prof.birthDate);
      if (!isNaN(b)) age = Math.floor((Date.now() - b.getTime()) / (365.25 * 86400000));
    }

    return {
      days: days,
      profile: prof,
      age: age,
      metrics: metricList,
      abn: abn,
      diseases: diseases,
      meds: meds,
      genDate: todayStr()
    };
  }

  /* ---------------- 渲染纸张 ---------------- */
  function paperHTML(D) {
    var prof = D.profile;
    var h = '<div class="mpdf-paper">';

    /* 页眉 */
    h += '<div class="mpdf-head">' +
      '<div class="mpdf-title">病历摘要</div>' +
      '<div class="mpdf-sub">就诊参考 · 由患者本人在 体鉴 Metamarker 整理 · ' + esc(D.genDate) + '</div>' +
      '</div>';

    /* 基本信息 */
    h += '<div class="mpdf-sec"><div class="mpdf-sec-t">一、基本信息</div>';
    h += '<div class="mpdf-kv">' +
      '<span><i>姓名</i>' + esc(prof.name || '未填写') + '</span>' +
      '<span><i>性别</i>' + (prof.sex === 'male' ? '男' : (prof.sex === 'female' ? '女' : '未设置')) + '</span>' +
      '<span><i>年龄</i>' + (D.age !== '' && D.age !== null && D.age !== undefined && !isNaN(D.age) ? D.age + ' 岁' : '未设置') + '</span>' +
      '<span><i>身高</i>' + (prof.height ? prof.height + ' cm' : '未设置') + '</span>' +
      '</div>';
    h += '</div>';

    /* 现患疾病 */
    h += '<div class="mpdf-sec"><div class="mpdf-sec-t">二、疾病档案</div>';
    if (D.diseases.length) {
      h += '<div class="mpdf-table">';
      h += '<div class="mpdf-tr mpdf-th"><span>疾病名称</span><span>确诊日期</span><span>机构</span><span>状态</span></div>';
      D.diseases.forEach(function (d) {
        h += '<div class="mpdf-tr"><span>' + esc(d.name) + '</span>' +
          '<span>' + esc(d.diagnoseDate ? String(d.diagnoseDate).slice(0, 10) : '—') + '</span>' +
          '<span>' + esc(d.hospital || '—') + '</span>' +
          '<span>' + esc(d.status || '在治') + '</span></div>';
      });
      h += '</div>';
    } else {
      h += '<p class="mpdf-empty">无记录</p>';
    }
    h += '</div>';

    /* 在用药物 */
    h += '<div class="mpdf-sec"><div class="mpdf-sec-t">三、在用药物</div>';
    if (D.meds.length) {
      h += '<div class="mpdf-table">';
      h += '<div class="mpdf-tr mpdf-th"><span>药品名称</span><span>剂量</span><span>频次</span><span>备注</span></div>';
      D.meds.forEach(function (m) {
        h += '<div class="mpdf-tr"><span>' + esc(m.name) + '</span>' +
          '<span>' + esc(m.dose || '—') + '</span>' +
          '<span>' + (m.times || []).join(' / ') + '</span>' +
          '<span>' + esc(m.note || '—') + '</span></div>';
      });
      h += '</div>';
    } else {
      h += '<p class="mpdf-empty">无在用药物</p>';
    }
    h += '</div>';

    /* 关键指标（近 N 天，按记录次数排序，最多 20 项） */
    h += '<div class="mpdf-sec"><div class="mpdf-sec-t">四、近期关键指标（近 ' + D.days + ' 天）</div>';
    if (D.metrics.length) {
      var list = D.metrics.slice().sort(function (a, b) { return b.count - a.count; }).slice(0, 20);
      h += '<div class="mpdf-table">';
      h += '<div class="mpdf-tr mpdf-th"><span>指标</span><span>最新值</span><span>检测日期</span><span>状态</span></div>';
      list.forEach(function (mi) {
        var st = global.MT.evaluate(mi.key, mi.last, D.profile);
        var unit = S.unitFor(mi.key);
        h += '<div class="mpdf-tr"><span>' + esc(global.MT.metric(mi.key).name) + '</span>' +
          '<span>' + global.MT.formatNum(mi.key, mi.last, unit) + ' ' + esc(unit) + '</span>' +
          '<span>' + esc(mi.lastDate) + '</span>' +
          '<span class="mpdf-st ' + st.level + '">' + esc(st.label) + '</span></div>';
      });
      h += '</div>';
      if (D.metrics.length > 20) {
        h += '<p class="mpdf-note">另有 ' + (D.metrics.length - 20) + ' 项指标未列出（记录次数较少）。</p>';
      }
    } else {
      h += '<p class="mpdf-empty">近 ' + D.days + ' 天暂无指标记录</p>';
    }
    h += '</div>';

    /* 需关注项 */
    h += '<div class="mpdf-sec"><div class="mpdf-sec-t">五、需关注项（超出参考范围）</div>';
    if (D.abn.length) {
      h += '<ul class="mpdf-abn">';
      D.abn.forEach(function (a) {
        var unit = S.unitFor(a.key);
        h += '<li><b>' + esc(global.MT.metric(a.key).name) + '</b>：' +
          global.MT.formatNum(a.key, a.value, unit) + ' ' + esc(unit) + '（' + esc(a.status.label) + '）</li>';
      });
      h += '</ul>';
      h += '<p class="mpdf-note">以上为患者自测/体检结果，超出参考范围，供医生参考；具体诊断请以临床评估为准。</p>';
    } else {
      h += '<p class="mpdf-empty">近期指标均在参考范围内</p>';
    }
    h += '</div>';

    h += '<div class="mpdf-foot">' +
      '本摘要由患者本人使用 体鉴 Metamarker（纯本地应用）自行整理，数据来源于个人自测与体检报告，' +
      '仅供就诊时参考，不构成医疗诊断依据。' +
      '</div>';

    h += '</div>';
    return h;
  }

  /* ---------------- 渲染到页面 ----------------
   * v1.8.1：病历摘要并入报告页。index.html 里已常驻 #mpdf-panel（窗口选择）
   * 与 #mpdf-paper（纸张容器），render() 不再重建面板，只刷新纸张。
   * 兼容旧独立页：若容器内无 #mpdf-paper 则生成完整结构。 */
  function render(container) {
    var paper = document.getElementById('mpdf-paper');
    if (!paper) {
      /* 独立页模式（兜底）：生成完整结构 */
      container.innerHTML =
        '<div class="panel">' +
        '  <div class="panel-title">病历摘要 PDF</div>' +
        '  <p class="muted small">生成就诊用的结构化病历摘要（基本信息 / 疾病档案 / 在用药物 / 近期指标 / 需关注项），导出 A4 PDF 直接给医生看。</p>' +
        '  <div class="form-row two">' +
        '    <div><label>指标回顾窗口</label>' +
        '      <select id="mpdf-range">' +
        '        <option value="30">近 1 个月</option>' +
        '        <option value="90" selected>近 3 个月</option>' +
        '        <option value="180">近 6 个月</option>' +
        '        <option value="365">近 1 年</option>' +
        '      </select></div>' +
        '    <div><label>&nbsp;</label><button class="btn primary" id="mpdf-export" style="width:100%">导出 PDF</button></div>' +
        '  </div>' +
        '</div>' +
        '<div class="paper-host"><div id="mpdf-paper"></div></div>';
      var sel = $('#mpdf-range');
      if (sel) sel.addEventListener('change', function () {
        rangeDays = parseInt(this.value, 10);
        paintPaper();
      });
      var ex = $('#mpdf-export');
      if (ex) ex.onclick = exportPDF;
    }
    paintPaper();
  }

  function setRange(days) { rangeDays = days; paintPaper(); }
  function paintPaper() {
    var paper = $('#mpdf-paper'); if (!paper) return;
    paper.innerHTML = paperHTML(buildData({ days: rangeDays }));
  }

  /* ---------------- 导出 PDF（html2canvas → jsPDF 截图路线） ---------------- */
  function exportPDF() {
    var paper = $('#mpdf-paper');
    if (!paper || !paper.innerHTML) { toast('请先生成摘要', 'error'); return; }
    toast('正在生成 PDF…');
    var stage = document.getElementById('report-stage');
    var host = paper.parentNode;
    var moved = false;
    if (stage && host !== stage) { stage.appendChild(paper); moved = true; }
    global.html2canvas(paper, {
      scale: 2, backgroundColor: '#ffffff', useCORS: true,
      logging: false, windowWidth: 794, scrollX: 0, scrollY: 0
    }).then(function (canvas) {
      if (moved && host) host.appendChild(paper);
      var jsPDFCtor = (global.jspdf && global.jspdf.jsPDF) || global.jsPDF;
      if (!jsPDFCtor) throw new Error('PDF 组件未加载');
      var pdf = new jsPDFCtor({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      var pageW = 210, pageH = 297;
      var srcPerPage = Math.floor(canvas.width * pageH / pageW);
      var n = Math.max(1, Math.ceil(canvas.height / srcPerPage));
      for (var i = 0; i < n; i++) {
        var pc = document.createElement('canvas');
        pc.width = canvas.width; pc.height = Math.min(srcPerPage, canvas.height - i * srcPerPage);
        var ctx = pc.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, pc.width, pc.height);
        ctx.drawImage(canvas, 0, i * srcPerPage, canvas.width, pc.height, 0, 0, pc.width, pc.height);
        if (i > 0) pdf.addPage();
        pdf.addImage(pc.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pageW, pageH);
      }
      var name = '病历摘要_' + todayStr() + '.pdf';
      var out = pdf.output('datauristring');
      var b64 = out.split(',')[1];
      var R = global.MT.report;
      if (R && R.saveBinary) {
        R.saveBinary(name, 'application/pdf', b64).then(function () { toast('已导出 ' + name, 'ok'); });
      } else {
        var bin = global.atob(b64);
        var arr = new Uint8Array(bin.length);
        for (var j = 0; j < bin.length; j++) arr[j] = bin.charCodeAt(j);
        var blob = new Blob([arr], { type: 'application/pdf' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
        toast('已导出 ' + name, 'ok');
      }
    }).catch(function (e) {
      if (moved && host) host.appendChild(paper);
      toast('导出失败：' + (e && e.message), 'error');
      if (global.MT.err && global.MT.err.report) global.MT.err.report('E3003', e);
    });
  }

  global.MT = global.MT || {};
  global.MT.MedPDF = { render: render, buildData: buildData, paperHTML: paperHTML, setRange: setRange, paintPaper: paintPaper, exportPDF: exportPDF };
})(window);
