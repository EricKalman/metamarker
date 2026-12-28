/* =========================================================================
 * 体鉴 Metamarker - 报告生成与导出
 * 报告为一张完整的长图（PNG）或分页 PDF，附带生成时间戳与内容哈希。
 * ========================================================================= */
(function (global) {
  'use strict';

  var APP_NAME = '体鉴 Metamarker';
  var APP_VERSION = '1.9.0';
  var DISCLAIMER = '本报告由 ' + APP_NAME + ' v' + APP_VERSION +
    ' 生成，数据来源为用户自行录入。参考范围基于内置临床参考值与用户自定义设置，' +
    '不同医院检测方法可能存在差异。本报告不构成医学诊断，仅供就诊参考。';

  /* ---------------- SHA-256（纯前端实现） ---------------- */
  var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
           0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
           0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
           0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
           0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
           0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
           0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
           0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function rr(v, n) { return (v >>> n) | (v << (32 - n)); }
  function sha256(str) {
    var bytes = new TextEncoder().encode(str);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var l = bytes.length;
    var blocks = Math.ceil((l + 9) / 64);
    var total = blocks * 64;
    var pad = new Uint8Array(total);
    pad.set(bytes); pad[l] = 0x80;
    var bitHi = Math.floor(l / 536870912);
    var bitLo = (l * 8) >>> 0;
    pad[total - 8] = (bitHi >>> 24) & 255; pad[total - 7] = (bitHi >>> 16) & 255;
    pad[total - 6] = (bitHi >>> 8) & 255; pad[total - 5] = bitHi & 255;
    pad[total - 4] = (bitLo >>> 24) & 255; pad[total - 3] = (bitLo >>> 16) & 255;
    pad[total - 2] = (bitLo >>> 8) & 255; pad[total - 1] = bitLo & 255;

    var w = new Array(64);
    for (var b = 0; b < blocks; b++) {
      var off = b * 64, i;
      for (i = 0; i < 16; i++) {
        w[i] = ((pad[off + i * 4] << 24) | (pad[off + i * 4 + 1] << 16) |
                (pad[off + i * 4 + 2] << 8) | pad[off + i * 4 + 3]) >>> 0;
      }
      for (i = 16; i < 64; i++) {
        var x = w[i - 15], y = w[i - 2];
        var s0 = (rr(x, 7) ^ rr(x, 18) ^ (x >>> 3)) >>> 0;
        var s1 = (rr(y, 17) ^ rr(y, 19) ^ (y >>> 10)) >>> 0;
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) >>> 0;
        var ch = ((e & f) ^ (~e & g)) >>> 0;
        var t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        var S0 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) >>> 0;
        var maj = ((a & bb) ^ (a & c) ^ (bb & c)) >>> 0;
        var t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + bb) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map(function (v) { return ('00000000' + (v >>> 0).toString(16)).slice(-8); }).join('');
  }

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function stamp(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function fileStamp(d) {
    d = d || new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '_' +
      pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
  }
  function daysAgo(n) {
    var t = new Date(Date.now() - n * 86400000);
    return t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
  }
  function inRange(iso, from) { return String(iso).slice(0, 10) >= from; }

  var LV_TEXT = { normal: '正常', warn: '预警', abnormal: '异常' };
  var LV_COLOR = { normal: '#15803d', warn: '#b45309', abnormal: '#b91c1c' };
  var LV_BG = { normal: '#dcfce7', warn: '#fef3c7', abnormal: '#fee2e2' };

  /* ---------------- 报告数据 ---------------- */
  function buildData(opts) {
    opts = opts || {};
    var st = global.MT.store;
    var prof = st.profile();
    var from = opts.from || null;
    var now = new Date();
    var rows = [];
    global.MT.METRICS.forEach(function (m) {
      var pts = st.series(m.key).filter(function (p) { return !from || inRange(p.date, from); });
      if (!pts.length) return;
      var cur = pts[pts.length - 1];
      var prev = pts.length > 1 ? pts[pts.length - 2] : null;
      var unit = st.unitFor(m.key);
      var status = global.MT.evaluate(m.key, cur.value, prof);
      if (m.key === 'weight') {
        var b = global.MT.computeDerived('bmi', { weight: cur.value }, prof);
        if (b !== null) status = global.MT.evaluate('bmi', b, prof);
      }
      rows.push({
        key: m.key, metric: m, pts: pts, cur: cur, prev: prev, unit: unit, status: status,
        first: pts.length > 1 && pts.slice(0, -1).every(function (p) { return p.level === 'normal'; }) && cur.level !== 'normal'
      });
    });
    var rank = { abnormal: 0, warn: 1, normal: 2 };
    rows.sort(function (a, b) { return rank[a.status.level] - rank[b.status.level]; });

    var allDates = st.sorted().map(function (r) { return String(r.date).slice(0, 10); }).filter(function (d) { return !from || d >= from; });
    return {
      profile: prof, age: st.age(), rows: rows, from: from,
      rangeText: (allDates.length ? (allDates[0] + ' 至 ' + allDates[allDates.length - 1]) : '无数据'),
      recordCount: st.sorted().filter(function (r) { return !from || String(r.date).slice(0, 10) >= from; }).length,
      generatedAt: now
    };
  }

  /* ---------------- 渲染 HTML ---------------- */
  var lastHash = '';
  function renderHTML(D, hash) {
    var prof = D.profile;
    var bmiNow = null;
    var wRow = D.rows.filter(function (r) { return r.key === 'weight'; })[0];
    if (wRow) bmiNow = global.MT.computeDerived('bmi', { weight: wRow.cur.value }, prof);
    var sexText = prof.sex === 'male' ? '男' : (prof.sex === 'female' ? '女' : '未设置');

    var h = '';
    h += '<div class="rp">';
    h += '<div class="rp-head">';
    h += '  <div class="rp-title">个人代谢健康趋势报告</div>';
    h += '  <div class="rp-sub">体鉴 Metamarker · 本地生成的个人健康数据摘要</div>';
    h += '  <div class="rp-meta">';
    h += '    <span>姓名：' + esc(prof.name || '（未填写）') + '</span>';
    h += '    <span>生成时间：' + stamp(D.generatedAt) + '</span>';
    h += '  </div>';
    h += '</div>';

    h += '<div class="rp-sec-title">一、基本信息</div>';
    h += '<table class="rp-table rp-basic">';
    h += '<tr><td>年龄</td><td>' + (D.age !== null ? D.age + ' 岁' : '—') + '</td>' +
         '<td>性别</td><td>' + sexText + '</td>' +
         '<td>身高</td><td>' + (prof.height ? prof.height + ' cm' : '—') + '</td></tr>';
    h += '<tr><td>当前体重</td><td>' + (wRow ? global.MT.format('weight', wRow.cur.value, wRow.unit) : '—') + '</td>' +
         '<td>当前 BMI</td><td>' + (bmiNow !== null ? bmiNow.toFixed(1) + ' kg/m²' : '—') + '</td>' +
         '<td>记录条数</td><td>' + D.recordCount + ' 条</td></tr>';
    h += '<tr><td>覆盖时间范围</td><td colspan="5">' + esc(D.rangeText) + '</td></tr>';
    h += '</table>';

    h += '<div class="rp-sec-title">二、核心指标概览</div>';
    h += '<table class="rp-table rp-main"><thead><tr>' +
         '<th style="width:24%">指标</th><th style="width:16%">最新值</th><th style="width:14%">变化</th>' +
         '<th style="width:16%">参考范围</th><th style="width:12%">状态</th><th style="width:18%">检测日期</th>' +
         '</tr></thead><tbody>';
    if (!D.rows.length) {
      h += '<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:20px">暂无数据</td></tr>';
    }
    D.rows.forEach(function (r) {
      var diff = '';
      if (r.prev) {
        var dv = r.cur.value - r.prev.value;
        var sign = dv > 0 ? '+' : '';
        diff = sign + global.MT.formatNum(r.key, Math.abs(dv), r.unit) * (dv < 0 ? -1 : 1);
        diff = (dv > 0 ? '↑ ' : (dv < 0 ? '↓ ' : '')) + sign + global.MT.formatNum(r.key, Math.abs(dv), r.unit);
      } else diff = '—';
      h += '<tr>' +
        '<td>' + esc(r.metric.name) + (r.metric.derived ? ' <span class="rp-tag">计算值</span>' : '') + '</td>' +
        '<td><b>' + global.MT.format(r.key, r.cur.value, r.unit) + '</b></td>' +
        '<td>' + esc(diff) + '</td>' +
        '<td>' + esc(global.MT.refText(r.key, prof)) + (r.unit && r.unit !== r.metric.base ? ' ' + esc(r.unit) : '') + '</td>' +
        '<td><span class="rp-badge" style="background:' + LV_BG[r.status.level] + ';color:' + LV_COLOR[r.status.level] + '">' +
          LV_TEXT[r.status.level] + '</span></td>' +
        '<td>' + esc(String(r.cur.date).slice(0, 10)) + '</td>' +
        '</tr>';
    });
    h += '</tbody></table>';

    h += '<div class="rp-sec-title">三、趋势图</div>';
    if (!D.rows.length) {
      h += '<div class="rp-empty">暂无可绘制的数据</div>';
    }
    D.rows.forEach(function (r) {
      h += '<div class="rp-chart-box">';
      h += '<div class="rp-chart-name">' + esc(r.metric.name) +
           ' <span class="rp-chart-unit">' + esc(r.unit || r.metric.base) + '</span>' +
           '<span class="rp-badge" style="background:' + LV_BG[r.status.level] + ';color:' + LV_COLOR[r.status.level] + ';margin-left:8px">' +
           LV_TEXT[r.status.level] + '</span></div>';
      h += '<div class="rp-chart" id="rp-chart-' + r.key + '" data-key="' + r.key + '"></div>';
      h += '</div>';
    });

    var abn = D.rows.filter(function (r) { return r.status.level !== 'normal'; });
    h += '<div class="rp-sec-title">四、异常与需关注指标汇总</div>';
    if (!abn.length) {
      h += '<div class="rp-empty">所选时间范围内，所有指标均在参考范围内。</div>';
    } else {
      h += '<table class="rp-table"><thead><tr><th style="width:22%">指标</th><th style="width:16%">最新值</th>' +
           '<th style="width:12%">状态</th><th>说明</th></tr></thead><tbody>';
      abn.forEach(function (r) {
        var note = r.status.label || '';
        var extra = [];
        if (r.metric.stealth) extra.push('该指标属于"隐形风险"指标，常在血糖异常之前出现变化，建议结合腰围、血脂一起评估。');
        if (r.first) extra.push(global.MT.reviewText(r.key));
        var alert = global.MT.store.trendAlert(r.key);
        if (alert) extra.push('该指标近期连续 3 次上升且已进入' + LV_TEXT[r.status.level] + '区间，建议关注饮食与运动，并考虑就医咨询。');
        if (r.metric.desc && !r.metric.stealth) extra.push(r.metric.desc);
        h += '<tr><td>' + esc(r.metric.name) + '</td><td><b>' + global.MT.format(r.key, r.cur.value, r.unit) + '</b></td>' +
             '<td><span class="rp-badge" style="background:' + LV_BG[r.status.level] + ';color:' + LV_COLOR[r.status.level] + '">' +
             esc(note || LV_TEXT[r.status.level]) + '</span></td>' +
             '<td style="font-size:11px;line-height:1.6;color:#475569">' + esc(extra.join(' ')) + '</td></tr>';
      });
      h += '</tbody></table>';
    }

    /* v1.5.0：五、已确诊疾病档案 */
    h += '<div class="rp-sec-title">五、已确诊疾病档案</div>';
    h += diseaseSection();

    /* v1.5.0：六、用药与服药记录 */
    h += '<div class="rp-sec-title">六、用药与服药记录</div>';
    h += medSection();

    h += '<div class="rp-sign">';
    h += '<div class="rp-sign-row"><span class="rp-sign-k">报告生成时间</span><span class="rp-sign-v">' + stamp(D.generatedAt) + '</span></div>';
    h += '<div class="rp-sign-row"><span class="rp-sign-k">生成应用</span><span class="rp-sign-v">' + APP_NAME + ' v' + APP_VERSION + '</span></div>';
    h += '<div class="rp-sign-row"><span class="rp-sign-k">内容校验值 (SHA-256)</span><span class="rp-sign-v rp-hash">' + (hash || '') + '</span></div>';
    h += '<div class="rp-disclaimer">' + DISCLAIMER + '</div>';
    h += '</div>';
    h += '</div>';
    return h;
  }

  /* ---------------- v1.5.0：疾病档案 / 用药记录 ---------------- */

  var MED_DC = '本软件不具备医疗诊断功能，不提供任何诊疗建议，所有内容仅供参考，身体不适请及时就医';

  function diseaseSection() {
    var st = global.MT.store;
    var list = [];
    try { list = st.diseases() || []; } catch (e) { list = []; }
    if (!list.length) {
      return '<div class="rp-empty">暂无已确诊疾病档案。</div>';
    }
    var h = '<table class="rp-table"><thead><tr>' +
      '<th style="width:20%">疾病名称</th><th style="width:12%">分类</th><th style="width:12%">确诊日期</th>' +
      '<th style="width:20%">确诊机构</th><th style="width:10%">附件</th><th>病情描述</th>' +
      '</tr></thead><tbody>';
    list.forEach(function (d) {
      var cat = '';
      try { cat = (global.MT.Disease && global.MT.Disease.catName) ? global.MT.Disease.catName(d.cat) : (d.cat || ''); }
      catch (e) { cat = d.cat || ''; }
      var att = (d.attachments || []).length;
      h += '<tr><td><b>' + esc(d.name) + '</b></td>' +
        '<td>' + esc(cat) + '</td>' +
        '<td>' + esc(d.diagnoseDate || '—') + '</td>' +
        '<td>' + esc(d.hospital || '—') + '</td>' +
        '<td>' + (att ? att + ' 份' : '—') + '</td>' +
        '<td style="font-size:11px;line-height:1.6">' + esc(d.desc || '—') + '</td></tr>';
    });
    h += '</tbody></table>';
    h += '<div class="rp-note">以上为用户自行记录的确诊信息，' + esc(MED_DC) + '</div>';
    return h;
  }

  function medSection() {
    var st = global.MT.store;
    var meds = [];
    try { meds = st.meds() || []; } catch (e) { meds = []; }
    if (!meds.length) return '<div class="rp-empty">暂未设置用药提醒。</div>';

    var h = '<table class="rp-table"><thead><tr>' +
      '<th style="width:20%">药品名称</th><th style="width:14%">剂量</th><th style="width:12%">周期</th>' +
      '<th style="width:18%">服药时间点</th><th style="width:14%">开始日期</th><th>备注</th>' +
      '</tr></thead><tbody>';
    meds.forEach(function (m) {
      var c = Number(m.cycle) || 1;
      var ct = c === 1 ? '每天' : (c === 2 ? '隔天' : '每 ' + c + ' 天');
      h += '<tr><td><b>' + esc(m.name) + '</b>' + (m.enabled === false ? ' <span class="rp-tag">已暂停</span>' : '') + '</td>' +
        '<td>' + esc(m.dose || '—') + '</td>' +
        '<td>' + esc(ct) + '</td>' +
        '<td>' + esc((m.times || []).join('、') || '—') + '</td>' +
        '<td>' + esc(m.startDate || '—') + '</td>' +
        '<td style="font-size:11px">' + esc(m.note || '—') + '</td></tr>';
    });
    h += '</tbody></table>';

    /* 近期服药记录：最近 14 天 */
    var logs = {};
    try { logs = st.medLogs() || {}; } catch (e) { logs = {}; }
    var days = Object.keys(logs).sort().slice(-14);
    var sum = { total: 0, taken: 0};
    var lines = [];
    days.forEach(function (day) {
      var keys = Object.keys(logs[day] || {});
      if (!keys.length) return;
      sum.total += keys.length; sum.taken += keys.length;
      lines.push(day + '：已确认 ' + keys.length + ' 次（' +
        keys.map(function (k) { return String(k).split('|')[1]; }).sort().join('、') + '）');
    });
    if (lines.length) {
      h += '<div class="rp-sub-block"><b>近期服药确认记录（最近 ' + lines.length + ' 天）</b>' +
        '<div style="font-size:11px;line-height:1.7;margin-top:4px">' + esc(lines.join('；')) + '</div></div>';
    } else {
      h += '<div class="rp-sub-block muted small">暂无服药确认记录。</div>';
    }
    h += '<div class="rp-note">用药信息由用户自行录入，请以医生处方与药品说明书为准；' + esc(MED_DC) + '</div>';
    return h;
  }

  /* 生成用于哈希的规范化内容（不含哈希本身） */
  function canonical(D) {
    var s = [];
    s.push('Metamarker|' + APP_VERSION);
    s.push('generatedAt=' + stamp(D.generatedAt));
    s.push('range=' + (D.from || 'all') + '|' + D.rangeText + '|records=' + D.recordCount);
    s.push('profile=' + JSON.stringify({ n: D.profile.name, h: D.profile.height, b: D.profile.birthDate, s: D.profile.sex }));
    D.rows.forEach(function (r) {
      s.push(r.key + '=' + r.cur.date + '|' + r.cur.value.toFixed(4) + '|' + r.status.level);
    });
    /* v1.5.0：疾病档案与用药计划纳入校验 */
    try {
      (global.MT.store.diseases() || []).forEach(function (d) {
        s.push('dz=' + d.id + '|' + d.name + '|' + (d.diagnoseDate || '') + '|' + ((d.attachments || []).length));
      });
      (global.MT.store.meds() || []).forEach(function (m) {
        s.push('md=' + m.id + '|' + m.name + '|' + (m.dose || '') + '|' + (m.cycle || 1) + '|' + (m.times || []).join(','));
      });
    } catch (e) { }
    return s.join('\n');
  }

  /* ---------------- 渲染到 DOM ---------------- */
  var current = null;
  function render(host, opts) {
    var D = buildData(opts);
    var hash = sha256(canonical(D));
    lastHash = hash;
    host.innerHTML = renderHTML(D, hash);
    D.rows.forEach(function (r) {
      var el = host.querySelector('#rp-chart-' + r.key);
      if (!el) return;
      el.style.width = '100%'; el.style.height = '190px';
      try {
        global.MT.charts.trend(el, {
          key: r.key, points: r.pts, unit: r.unit, theme: 'light',
          target: (D.profile.targets || {})[r.key]
        });
      } catch (e) { }
    });
    current = D;
    return D;
  }

  /* ---------------- 导出 ---------------- */
  function paperNode() { return document.getElementById('report-paper'); }

  function capture(scale) {
    var paper = paperNode();
    if (!paper) return Promise.reject(new Error('报告尚未生成'));
    var host = paper.parentNode;
    var stage = document.getElementById('report-stage');
    var moved = false;
    if (stage && host !== stage) { stage.appendChild(paper); moved = true; }
    return global.html2canvas(paper, {
      scale: scale || 2, backgroundColor: '#ffffff', useCORS: true,
      logging: false, windowWidth: 820, scrollX: 0, scrollY: 0
    }).then(function (canvas) {
      if (moved && host) host.appendChild(paper);
      return canvas;
    }).catch(function (e) {
      if (moved && host) host.appendChild(paper);
      throw e;
    });
  }

  function exportPNG() {
    return capture(2).then(function (canvas) {
      var url = canvas.toDataURL('image/png');
      var b64 = url.split(',')[1];
      var name = '代谢健康报告_' + fileStamp() + '.png';
      return saveBinary(name, 'image/png', b64).then(function () { return name; });
    });
  }

  function saveBinary(name, mime, b64) {
    /* WebView2（v1.8.2 修复：宿主方法缺失/调用异常时回退浏览器下载，不再静默失败） */
    try {
      var hostObj = global.chrome && global.chrome.webview && global.chrome.webview.hostObjects &&
        global.chrome.webview.hostObjects.app;
      if (hostObj && typeof hostObj.SaveFileBase64 === 'function') {
        hostObj.SaveFileBase64(name, mime, b64); return Promise.resolve(true);
      }
      if (hostObj && typeof hostObj.SaveFile === 'function') {
        hostObj.SaveFile(name, mime, b64); return Promise.resolve(true);
      }
    } catch (e) { /* 落到下面的回退 */ }
    try {
      if (global.MTAndroid && global.MTAndroid.saveFile) {
        global.MTAndroid.saveFile(name, b64); return Promise.resolve(true);
      }
    } catch (e) { /* 落到下面的回退 */ }
    /* 浏览器回退 */
    var bin = global.atob(b64);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    var blob = new Blob([arr], { type: mime });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    return Promise.resolve(true);
  }

  function exportPDF() {
    return capture(2).then(function (canvas) {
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
      var name = '代谢健康报告_' + fileStamp() + '.pdf';
      /* jsPDF 输出 base64 */
      var out = pdf.output('datauristring');
      var b64 = out.split(',')[1];
      return saveBinary(name, 'application/pdf', b64).then(function () { return name; });
    });
  }

  function exportCSV() {
    return global.MT.store.nativeSave('代谢数据_' + fileStamp() + '.csv', 'text/csv', global.MT.store.exportCSV());
  }
  function exportJSON() {
    return global.MT.store.nativeSave('代谢数据备份_' + fileStamp() + '.json', 'application/json', global.MT.store.exportJSON());
  }

  /* ---------------- 两报告对比 ---------------- */
  var CMP_RANK = { normal: 0, warn: 1, abnormal: 2 };
  var CMP_ORDER = { worse: 0, new: 1, better: 2, other: 3 };

  /* 取截止日 23:59:59 之前最后一个数据点（升序序列，命中即覆盖，超出即中断） */
  function pointAt(series, cutoff) {
    var hit = null;
    for (var i = 0; i < series.length; i++) {
      if (series[i].date <= cutoff) hit = series[i]; else break;
    }
    return hit;
  }

  function classifyCompare(row) {
    if (row.aStatus && row.bStatus) {
      var ra = CMP_RANK[row.aStatus.level], rb = CMP_RANK[row.bStatus.level];
      if (rb > ra) return 'worse';
      if (rb < ra) return 'better';
      return 'other';
    }
    if (!row.aStatus && row.bStatus) return 'new';
    return 'other';
  }

  /* buildCompare(dateA, dateB)：以 YYYY-MM-DD 比较两个时间点的指标快照 */
  function buildCompare(dateA, dateB) {
    var st = global.MT.store;
    var prof = st.profile();
    if (dateA > dateB) { var t = dateA; dateA = dateB; dateB = t; }
    var cutoffA = dateA + 'T23:59:59';
    var cutoffB = dateB + 'T23:59:59';
    var rows = [];
    global.MT.METRICS.forEach(function (m) {
      var pts = st.series(m.key);
      var pa = pointAt(pts, cutoffA);
      var pb = pointAt(pts, cutoffB);
      if (!pa && !pb) return; /* 两个时间点均无数据则跳过 */
      var row = {
        key: m.key, name: m.name, unit: st.unitFor(m.key),
        a: pa, b: pb,
        aValue: pa ? pa.value : null,
        bValue: pb ? pb.value : null,
        aStatus: pa ? global.MT.evaluate(m.key, pa.value, prof) : null,
        bStatus: pb ? global.MT.evaluate(m.key, pb.value, prof) : null,
        aDate: pa ? String(pa.date).slice(0, 10) : '',
        bDate: pb ? String(pb.date).slice(0, 10) : ''
      };
      row.delta = (pa && pb) ? (pb.value - pa.value) : null;
      row.group = classifyCompare(row);
      rows.push(row);
    });
    rows.forEach(function (r, i) { r._i = i; });
    rows.sort(function (x, y) {
      return CMP_ORDER[x.group] - CMP_ORDER[y.group] || x._i - y._i;
    });
    return { rows: rows, dateA: dateA, dateB: dateB, profile: prof };
  }

  /* 单个时间点的单元格：数值 + 单位 + 状态徽标 + 检测日期 */
  function cmpCell(r, side) {
    var pt = r[side], stt = r[side + 'Status'], dt = r[side + 'Date'];
    if (!pt) return '<span class="cmp-miss">—</span>';
    var num = global.MT.formatNum(r.key, pt.value, r.unit);
    var badge = '<span class="cmp-badge" style="background:' + LV_BG[stt.level] + ';color:' + LV_COLOR[stt.level] + '">' +
      esc(LV_TEXT[stt.level]) + '</span>';
    return '<b>' + esc(num) + '</b> <span class="cmp-unit">' + esc(r.unit || '') + '</span>' +
      '<br>' + badge + ' <span class="cmp-date">' + esc(dt) + '</span>';
  }

  /* 变化列：任一为空显示 —，否则 ↑/↓ + 绝对值 + 单位，按分组上色 */
  function cmpDelta(r) {
    var cls = { worse: 'worse', new: 'new', better: 'better', other: 'flat' }[r.group];
    if (!r.a || !r.b) return '<span class="cmp-delta ' + cls + '">—</span>';
    var dv = r.b.value - r.a.value;
    var num = global.MT.formatNum(r.key, Math.abs(dv), r.unit);
    var arrow = dv > 0 ? '↑' : (dv < 0 ? '↓' : '');
    return '<span class="cmp-delta ' + cls + '">' + arrow + ' ' + esc(num) + ' ' + esc(r.unit || '') + '</span>';
  }

  /* compareHTML(C)：生成对比表格 HTML 字符串 */
  function compareHTML(C) {
    var rows = C.rows || [];
    var h = '';
    h += '<div class="cmp">';
    h += '<div class="cmp-head">';
    h += '<div class="cmp-title">两报告对比</div>';
    h += '<div class="cmp-sub">报告A：' + esc(C.dateA) + '　报告B：' + esc(C.dateB) + '</div>';
    h += '</div>';
    h += '<table class="cmp-table"><thead><tr>' +
      '<th>指标</th><th>报告A</th><th>报告B</th><th>变化</th></tr></thead><tbody>';
    if (!rows.length) {
      h += '<tr><td colspan="4" class="cmp-empty">所选日期均无可对比的数据</td></tr>';
    }
    rows.forEach(function (r) {
      h += '<tr>';
      h += '<td class="cmp-name">' + esc(r.name) + '</td>';
      h += '<td class="cmp-val">' + cmpCell(r, 'a') + '</td>';
      h += '<td class="cmp-val">' + cmpCell(r, 'b') + '</td>';
      h += '<td class="cmp-delta-cell">' + cmpDelta(r) + '</td>';
      h += '</tr>';
    });
    h += '</tbody></table>';
    h += '<div class="cmp-note">本对比仅用于个人记录参考，不构成医疗建议。</div>';
    h += '</div>';
    return h;
  }

  /* sharePNG()：复用 capture 截图为 PNG，原生分享优先，否则回退浏览器保存 */
  function sharePNG() {
    return capture(2).then(function (canvas) {
      var url = canvas.toDataURL('image/png');
      var b64 = url.split(',')[1];
      var name = '代谢健康报告_' + fileStamp() + '.png';
      if (global.MTAndroid && typeof global.MTAndroid.shareFile === 'function') {
        global.MTAndroid.shareFile(name, 'image/png', b64);
        return name;
      }
      return exportPNG();
    });
  }

  global.MT = global.MT || {};
  global.MT.report = {
    APP_NAME: APP_NAME, APP_VERSION: APP_VERSION, DISCLAIMER: DISCLAIMER,
    sha256: sha256, render: render, buildData: buildData,
    exportPNG: exportPNG, exportPDF: exportPDF, exportCSV: exportCSV, exportJSON: exportJSON,
    saveBinary: saveBinary, fileStamp: fileStamp,
    buildCompare: buildCompare, compareHTML: compareHTML, sharePNG: sharePNG,
    getHash: function () { return lastHash; }
  };
})(window);
