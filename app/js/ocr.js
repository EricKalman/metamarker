/* =========================================================================
 * MetaboTrack - 报告上传 / 轻量 OCR / 指标解析
 * 纯本地运行：PDF 文本用 pdfjs-dist 提取；图片用 Tesseract.js 识别。
 * 解析出指标后交由用户复核确认，再写入本地数据。不联网、不上传。
 * ========================================================================= */
(function (global) {
  'use strict';
  var S = global.MT.store;

  var PDFJS_READY = false, TESS_READY = false;

  /* 指标同义词词典：名称(中/英) -> 指标 key + 默认单位 + 可识别单位。
   * 顺序敏感：更具体的规则放在前面，避免被泛化规则抢先匹配。 */
  var SYN = [
    /* ---- 体格与血压 ---- */
    { re: /体重|weight|body\s*weight/i, key: 'weight', unit: 'kg', units: ['kg', 'lbs', 'lb'] },
    { re: /身高|height/i, key: '__height', unit: 'cm', units: ['cm', 'm'] },
    { re: /\bbmi\b|体质指数|body\s*mass/i, key: 'bmi', unit: 'kg/m²', units: ['kg/m²', 'kg/m2'] },
    { re: /腰围|waist/i, key: 'waist', unit: 'cm', units: ['cm', 'inch'] },
    { re: /体脂|body\s*fat/i, key: 'bodyfat', unit: '%', units: ['%'] },
    { re: /收缩压|高压|sbp|systolic/i, key: 'sbp', unit: 'mmHg', units: ['mmHg', 'kPa'] },
    { re: /舒张压|低压|dbp|diastolic/i, key: 'dbp', unit: 'mmHg', units: ['mmHg', 'kPa'] },
    /* ---- 血常规 ---- */
    { re: /白细胞|wbc|white\s*blood/i, key: 'wbc', unit: '10⁹/L', units: ['10⁹/L', '10^9/L', '×10⁹/L'] },
    { re: /红细胞|rbc|red\s*blood/i, key: 'rbc', unit: '10¹²/L', units: ['10¹²/L', '10^12/L'] },
    { re: /血红蛋白|hgb|hemoglobin/i, key: 'hgb', unit: 'g/L', units: ['g/L', 'g/dL'] },
    { re: /红细胞压积|hct|hematocrit|压积/i, key: 'hct', unit: '%', units: ['%'] },
    { re: /平均红细胞体积|\bmcv\b/i, key: 'mcv', unit: 'fL', units: ['fL'] },
    { re: /平均血红蛋白浓度|\bmchc\b/i, key: 'mchc', unit: 'g/L', units: ['g/L'] },
    { re: /平均血红蛋白量|\bmch\b/i, key: 'mch', unit: 'pg', units: ['pg'] },
    { re: /血小板|plt|platelet/i, key: 'plt', unit: '10⁹/L', units: ['10⁹/L', '10^9/L'] },
    { re: /中性粒细胞绝对|neut\s*#/i, key: 'neut_a', unit: '10⁹/L', units: ['10⁹/L'] },
    { re: /淋巴细胞绝对|lymph\s*#/i, key: 'lymph_a', unit: '10⁹/L', units: ['10⁹/L'] },
    { re: /中性粒细胞|neutrophil|neut\s*%/i, key: 'neut_p', unit: '%', units: ['%'] },
    { re: /淋巴细胞|lymph/i, key: 'lymph_p', unit: '%', units: ['%'] },
    { re: /单核细胞|mono/i, key: 'mono_p', unit: '%', units: ['%'] },
    { re: /嗜酸性|eosinophil/i, key: 'eo_p', unit: '%', units: ['%'] },
    { re: /嗜碱性|basophil|baso/i, key: 'baso_p', unit: '%', units: ['%'] },
    { re: /血沉|erythrocyte\s*sedimentation|\besr\b/i, key: 'esr', unit: 'mm/h', units: ['mm/h'] },
    /* ---- 血糖与胰岛 ---- */
    { re: /空腹.*血糖|空腹血糖|葡萄糖|\bglu\b|fbg|fbs|glucose/i, key: 'fbg', unit: 'mmol/L', units: ['mmol/L', 'mg/dL'] },
    { re: /餐后|postprandial|pg2h/i, key: 'pg2h', unit: 'mmol/L', units: ['mmol/L', 'mg/dL'] },
    { re: /糖化|hba1c|glycated/i, key: 'hba1c', unit: '%', units: ['%'] },
    { re: /胰岛素|insulin|\bins0?\b/i, key: 'fins', unit: 'μU/mL', units: ['μU/mL', 'mIU/L', 'pmol/L'] },
    { re: /c\s*-?\s*肽|c-peptide/i, key: 'cpep', unit: 'ng/mL', units: ['ng/mL', 'nmol/L'] },
    /* ---- 血脂 ---- */
    { re: /甘油三酯|triglyceride|\btg\b/i, key: 'tg', unit: 'mmol/L', units: ['mmol/L', 'mg/dL'] },
    { re: /高密度|hdl/i, key: 'hdl', unit: 'mmol/L', units: ['mmol/L', 'mg/dL'] },
    { re: /低密度|ldl/i, key: 'ldl', unit: 'mmol/L', units: ['mmol/L', 'mg/dL'] },
    { re: /非\s*hdl|non.?hdl/i, key: 'nonhdl', unit: 'mmol/L', units: ['mmol/L', 'mg/dL'] },
    { re: /载脂蛋白\s*a|apoa/i, key: 'apoa1', unit: 'g/L', units: ['g/L'] },
    { re: /载脂蛋白\s*b|apob/i, key: 'apob', unit: 'g/L', units: ['g/L'] },
    { re: /脂蛋白\s*\(?a|lp\s*\(?a/i, key: 'lpa', unit: 'mg/L', units: ['mg/L'] },
    { re: /总胆固醇|胆固醇|\btc\b|\bchol\b|cholesterol/i, key: 'tc', unit: 'mmol/L', units: ['mmol/L', 'mg/dL'] },
    /* ---- 肝功能 ---- */
    { re: /谷丙|glutamic.?pyruvic|\balt\b|\bgpt\b/i, key: 'alt', unit: 'U/L', units: ['U/L', 'IU/L'] },
    { re: /谷草|\bast\b|\bgot\b/i, key: 'ast', unit: 'U/L', units: ['U/L', 'IU/L'] },
    { re: /ggt|γ-?gt|谷氨酰/i, key: 'ggt', unit: 'U/L', units: ['U/L', 'IU/L'] },
    { re: /碱性磷酸酶|\balp\b/i, key: 'alp', unit: 'U/L', units: ['U/L', 'IU/L'] },
    { re: /总胆红素|tbili/i, key: 'tbili', unit: 'μmol/L', units: ['μmol/L', 'mg/dL'] },
    { re: /间接胆红素|\bi\s*-?\s*bil\b|ibili/i, key: 'ibili', unit: 'μmol/L', units: ['μmol/L', 'mg/dL'] },
    { re: /直接胆红素|\bd\s*-?\s*bil\b|dbili/i, key: 'dbili', unit: 'μmol/L', units: ['μmol/L', 'mg/dL'] },
    { re: /总蛋白|total\s*protein|\btp\b/i, key: 'tp', unit: 'g/L', units: ['g/L'] },
    { re: /白蛋白|albumin|\balb\b/i, key: 'alb', unit: 'g/L', units: ['g/L'] },
    { re: /球蛋白|globulin|\bglb\b/i, key: 'glb', unit: 'g/L', units: ['g/L'] },
    /* ---- 肾功能 ---- */
    { re: /肌酐|creatinine|\bscr\b|\bcr\b|\bcrea\b/i, key: 'cr', unit: 'μmol/L', units: ['μmol/L', 'mg/dL'] },
    { re: /尿素|urea|\bbun\b/i, key: 'bun', unit: 'mmol/L', units: ['mmol/L', 'mg/dL'] },
    { re: /胱抑素|cystatin|cysc/i, key: 'cysc', unit: 'mg/L', units: ['mg/L'] },
    { re: /尿酸|uric|\bua\b/i, key: 'ua', unit: 'μmol/L', units: ['μmol/L', 'mg/dL'] },
    { re: /微量白蛋白.*肌酐|白蛋白.*肌酐|\bacr\b/i, key: 'uacr', unit: 'mg/g', units: ['mg/g'] },
    /* ---- 电解质 ---- */
    { re: /血钾|^钾|\bk\+|potassium/i, key: 'k', unit: 'mmol/L', units: ['mmol/L'] },
    { re: /血钠|^钠|\bna\+|sodium/i, key: 'na', unit: 'mmol/L', units: ['mmol/L'] },
    { re: /血氯|^氯|chloride/i, key: 'cl', unit: 'mmol/L', units: ['mmol/L'] },
    { re: /血钙|^钙|calcium/i, key: 'ca', unit: 'mmol/L', units: ['mmol/L', 'mg/dL'] },
    { re: /血磷|^磷|phosph/i, key: 'phos', unit: 'mmol/L', units: ['mmol/L', 'mg/dL'] },
    { re: /血镁|^镁|magnesium/i, key: 'mg', unit: 'mmol/L', units: ['mmol/L'] },
    /* ---- 甲状腺 ---- */
    { re: /促甲状腺|\btsh\b/i, key: 'tsh', unit: 'μIU/mL', units: ['μIU/mL', 'mIU/L'] },
    { re: /游离\s*t3|\bft3\b/i, key: 'ft3', unit: 'pmol/L', units: ['pmol/L', 'pg/mL'] },
    { re: /游离\s*t4|\bft4\b/i, key: 'ft4', unit: 'pmol/L', units: ['pmol/L', 'ng/dL'] },
    { re: /总\s*t3|\btt3\b/i, key: 'tt3', unit: 'nmol/L', units: ['nmol/L'] },
    { re: /总\s*t4|\btt4\b/i, key: 'tt4', unit: 'nmol/L', units: ['nmol/L'] },
    /* ---- 心脏与炎症 ---- */
    { re: /乳酸脱氢酶|\bldh\b/i, key: 'ldh', unit: 'U/L', units: ['U/L', 'IU/L'] },
    { re: /肌酸激酶同工酶|ck\s*-?\s*mb/i, key: 'ckmb', unit: 'U/L', units: ['U/L'] },
    { re: /肌酸激酶|\bck\b/i, key: 'ck', unit: 'U/L', units: ['U/L'] },
    { re: /同型半胱氨酸|homocysteine|\bhcy\b/i, key: 'hcy', unit: 'μmol/L', units: ['μmol/L'] },
    { re: /c.?反应蛋白|\bcrp\b|hs.?crp/i, key: 'crp', unit: 'mg/L', units: ['mg/L', 'mg/dL'] },
    { re: /免疫球蛋白\s*e|\bige\b/i, key: 'ige', unit: 'IU/mL', units: ['IU/mL'] },
    /* ---- 营养与造血 ---- */
    { re: /铁蛋白|ferritin/i, key: 'ferritin', unit: 'ng/mL', units: ['ng/mL', 'μg/L'] },
    { re: /血清铁|^铁\b|\biron\b/i, key: 'iron', unit: 'μmol/L', units: ['μmol/L', 'μg/dL'] },
    { re: /维生素\s*d|25-?羟|vitamin\s*d|vitd/i, key: 'vitd', unit: 'ng/mL', units: ['ng/mL', 'nmol/L'] },
    { re: /维生素\s*b12|\bb12\b/i, key: 'vitb12', unit: 'pg/mL', units: ['pg/mL', 'pmol/L'] },
    { re: /叶酸|folate|folic/i, key: 'folate', unit: 'ng/mL', units: ['ng/mL', 'nmol/L'] },
    /* ---- 肿瘤标志物 ---- */
    { re: /甲胎蛋白|\bafp\b/i, key: 'afp', unit: 'ng/mL', units: ['ng/mL'] },
    { re: /癌胚抗原|\bcea\b/i, key: 'cea', unit: 'ng/mL', units: ['ng/mL'] },
    { re: /ca\s*-?\s*125/i, key: 'ca125', unit: 'U/mL', units: ['U/mL'] },
    { re: /ca\s*-?\s*19\s*-?\s*9/i, key: 'ca199', unit: 'U/mL', units: ['U/mL'] },
    { re: /前列腺特异|\bpsa\b/i, key: 'psa', unit: 'ng/mL', units: ['ng/mL'] },
    /* ---- 尿液 ---- */
    { re: /尿.*\bph\b|尿液\s*ph/i, key: 'u_ph', unit: '', units: [''] },
    { re: /尿比重|比重/i, key: 'u_sg', unit: '', units: [''] }
  ];

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function $(s, r) { return (r || document).querySelector(s); }
  /* 把相对路径转成绝对 URL：Tesseract 的 worker / core / lang 必须是绝对地址，
     否则在 blob worker 或 importScripts 里无法解析（会导致 wasm 核心为 null）。 */
  function abs(rel) {
    try { return new URL(rel, (document.baseURI || document.location.href)).href; }
    catch (e) { return rel; }
  }

  /* ---------------- 图像预处理（Tesseract 对手机照片/截图必须预处理） ----------------
     Tesseract 期望约 300DPI 的干净文字；手机截图/照片分辨率与对比度都远不够，
     所以先：放大 → 灰度 → 1%/99% 对比度拉伸；第二遍再做 Otsu 二值化。 */
  function loadImageEl(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { res(img); };
      img.onerror = function (e) { try { URL.revokeObjectURL(url); } catch (x) { } rej(e); };
      img.src = url;
    });
  }
  /* 找出画面里"有内容"的范围（去掉大片空白边距，Tesseract 会准很多） */
  function contentBox(img, w0, h0) {
    var sw = Math.min(w0, 900), sh = Math.max(1, Math.round(h0 * sw / w0));
    var cv = document.createElement('canvas'); cv.width = sw; cv.height = sh;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(img, 0, 0, sw, sh);
    var d = ctx.getImageData(0, 0, sw, sh).data, n = sw * sh;
    var hist = new Uint32Array(256);
    for (var i = 0, p = 0; i < d.length; i += 4, p++) {
      hist[((d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0)]++;
    }
    var acc = 0, bg = 255;
    for (var v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.35) { bg = v; break; } }
    var thr = Math.max(60, bg - 55);
    var minX = sw, minY = sh, maxX = -1, maxY = -1, ink = 0;
    for (var y = 0; y < sh; y++) {
      for (var x = 0; x < sw; x++) {
        var g = (d[(y * sw + x) * 4] * 0.299 + d[(y * sw + x) * 4 + 1] * 0.587 + d[(y * sw + x) * 4 + 2] * 0.114) | 0;
        if (g < thr) { ink++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      }
    }
    if (maxX < 0 || ink < n * 0.002) return null;
    var pad = Math.max(2, Math.round(sw * 0.012));
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
    maxX = Math.min(sw - 1, maxX + pad); maxY = Math.min(sh - 1, maxY + pad);
    var k = w0 / sw;
    return { x: Math.round(minX * k), y: Math.round(minY * k), w: Math.round((maxX - minX + 1) * k), h: Math.round((maxY - minY + 1) * k) };
  }

  function preprocess(img, mode) {
    var w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) return Promise.resolve(null);
    var sx = 0, sy = 0, cw = w0, ch = h0;
    try {
      var box = contentBox(img, w0, h0);
      if (box && box.w > 40 && box.h > 20 && (box.w * box.h) < (w0 * h0) * 0.96) { sx = box.x; sy = box.y; cw = box.w; ch = box.h; }
    } catch (e) { }
    var target = 1800;
    var scale = cw < target ? (target / cw) : (cw > 2600 ? 2600 / cw : 1);
    scale = Math.max(0.3, Math.min(scale, 4));
    var w = Math.round(cw * scale), h = Math.round(ch * scale);
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, sx, sy, cw, ch, 0, 0, w, h);
    var id = ctx.getImageData(0, 0, w, h), d = id.data, n = w * h;
    var gray = new Uint8ClampedArray(n), hist = new Uint32Array(256);
    for (var i = 0, p = 0; i < d.length; i += 4, p++) {
      var g = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0;
      gray[p] = g; hist[g]++;
    }
    /* 1% / 99% 分位线性拉伸，提升对比度 */
    var lo = 0, hi = 255, acc = 0, cut = n * 0.01, v;
    for (v = 0; v < 256; v++) { acc += hist[v]; if (acc >= cut) { lo = v; break; } }
    acc = 0; cut = n * 0.99;
    for (v = 0; v < 256; v++) { acc += hist[v]; if (acc >= cut) { hi = v; break; } }
    if (hi <= lo) { lo = 0; hi = 255; }
    var k = 255 / (hi - lo);
    for (var q = 0; q < n; q++) { var t = (gray[q] - lo) * k; gray[q] = t < 0 ? 0 : (t > 255 ? 255 : t); }
    if (mode === 'binary') {
      /* Otsu 阈值二值化 */
      var h2 = new Uint32Array(256);
      for (var z = 0; z < n; z++) h2[gray[z] | 0]++;
      var sum = 0, s;
      for (s = 0; s < 256; s++) sum += s * h2[s];
      var sumB = 0, wB = 0, best = 0, thr = 128;
      for (var t2 = 0; t2 < 256; t2++) {
        wB += h2[t2]; if (!wB) continue;
        var wF = n - wB; if (!wF) break;
        sumB += t2 * h2[t2];
        var mB = sumB / wB, mF = (sum - sumB) / wF;
        var bt = wB * wF * (mB - mF) * (mB - mF);
        if (bt > best) { best = bt; thr = t2; }
      }
      for (var b = 0; b < n; b++) gray[b] = gray[b] > thr ? 255 : 0;
    }
    for (var o = 0, p2 = 0; o < d.length; o += 4, p2++) { d[o] = d[o + 1] = d[o + 2] = gray[p2]; d[o + 3] = 255; }
    ctx.putImageData(id, 0, 0);
    return new Promise(function (res) { cv.toBlob(function (bb) { res(bb); }, 'image/png'); });
  }

  /* 单轮识别（一次性 API，实测可用） */
  function ocrPass(blob, psm, onProgress) {
    var dir = abs('js/vendor/tesseract/');
    var opts = {
      workerPath: dir + 'worker.min.js',
      corePath: dir + 'tesseract-core-simd.wasm.js',
      langPath: dir + 'tessdata',
      workerBlobURL: false,
      tessedit_pageseg_mode: String(psm),   /* 6=整块文字 4=单列 更贴合化验单 */
      preserve_interword_spaces: '1',
      logger: function (m) { if (onProgress && m && m.status) onProgress(m.status, m.progress); }
    };
    return global.Tesseract.recognize(blob, 'chi_sim+eng', opts).then(function (r) {
      return (r && r.data && r.data.text) ? r.data.text : '';
    });
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

  /* ---------------- 初始化第三方库 ---------------- */
  function ensurePdf() {
    if (PDFJS_READY) return Promise.resolve(true);
    var lib = global.pdfjsLib;
    if (!lib) return Promise.resolve(false);
    try { lib.GlobalWorkerOptions.workerSrc = abs('js/vendor/pdf/pdf.worker.min.js'); } catch (e) { }
    PDFJS_READY = true;
    return Promise.resolve(true);
  }
  function ensureTess() {
    if (TESS_READY) return Promise.resolve(!!global.Tesseract);
    TESS_READY = true;
    return Promise.resolve(!!global.Tesseract);
  }

  /* ---------------- 提取文本 ---------------- */
  function extractPdfText(file) {
    return ensurePdf().then(function (ok) {
      if (!ok) return { text: '', err: 'PDF 解析库未加载' };
      var lib = global.pdfjsLib;
      return file.arrayBuffer().then(function (buf) {
        return lib.getDocument({ data: buf }).promise;
      }).then(function (pdf) {
        var pages = [];
        var chain = Promise.resolve();
        for (var i = 1; i <= pdf.numPages; i++) {
          (function (n) {
            chain = chain.then(function () {
              return pdf.getPage(n).then(function (page) {
                return page.getTextContent().then(function (tc) {
                  var line = '', lines = [];
                  tc.items.forEach(function (it) {
                    if (it.str === '' || it.hasEOL) { if (line) lines.push(line); line = it.str || ''; }
                    else line += (line ? ' ' : '') + it.str;
                  });
                  if (line) lines.push(line);
                  pages.push(lines.join('\n'));
                });
              });
            });
          })(i);
        }
        return chain.then(function () { return { text: pages.join('\n\n') }; });
      }).catch(function (e) { return { text: '', err: 'PDF 解析失败：' + (e.message || e) }; });
    });
  }

  /* 把 PP-OCR 的检测框按 y 坐标重组成"表格行"，再交给解析器 */
  function groupRows(lines) {
    var items = [];
    (lines || []).forEach(function (L) {
      if (!L || !L.box) return;
      items.push({ text: String(L.text || ''), x: L.box[0], y: (L.box[1] + L.box[3]) / 2, h: Math.max(1, L.box[3] - L.box[1]) });
    });
    if (!items.length) return [];
    var hs = items.map(function (i) { return i.h; }).sort(function (a, b) { return a - b; });
    var medH = hs[Math.floor(hs.length / 2)] || 20;
    var tol = Math.max(6, medH * 0.6);
    items.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
    var rows = [], cur = [], anchor = null;
    items.forEach(function (it) {
      if (anchor === null || Math.abs(it.y - anchor) <= tol) {
        if (anchor === null) anchor = it.y;
        cur.push(it);
      } else { rows.push(cur); cur = [it]; anchor = it.y; }
    });
    if (cur.length) rows.push(cur);
    return rows.map(function (r) {
      r.sort(function (a, b) { return a.x - b.x; });
      return r.map(function (i) { return i.text; }).join(' ').replace(/\s+/g, ' ').trim();
    }).filter(function (s) { return s; });
  }

  /* 利用行内的参考范围做"小数点丢失"校正：数值超出范围但 /10 后落在范围内 → 修正 */
  function fixDecimalByRange(row) {
    var fixed = ocrFix(row);
    for (var i = 0; i < SYN.length; i++) {
      var m = SYN[i].re.exec(row) || SYN[i].re.exec(fixed);
      if (!m) continue;
      if (SYN[i].key === '__height') continue;
      var num = parseNumber(row.slice(m.index + m[0].length));
      if (isNaN(num) || num <= 0) return row;
      var lo = null, hi = null, rm, last1 = null, last2 = null;
      var re1 = /(\d+(?:\.\d+)?)\s*[-–~]\s*(\d+(?:\.\d+)?)/g;
      while ((rm = re1.exec(row))) last1 = rm;
      var re2 = /[<>≤≥]\s*(\d+(?:\.\d+)?)/g;
      while ((rm = re2.exec(row))) last2 = rm;
      if (last1) { lo = parseFloat(last1[1]); hi = parseFloat(last1[2]); }
      else if (last2) { var v2 = parseFloat(last2[1]); if (last2[0].charAt(0) === '<' || last2[0].charAt(0) === '≤') { hi = v2; } else { lo = v2; } }
      if (lo === null && hi === null) return row;
      var inRange = function (x) { return (lo !== null && hi !== null) ? (x >= lo && x <= hi) : (hi !== null ? x <= hi : x >= lo); };
      if (inRange(num)) return row;
      var div = 10;
      while (div <= 1000) {
        var nv = num / div;
        if (inRange(nv)) {
          var head = row.slice(0, m.index + m[0].length);
          var rest = row.slice(m.index + m[0].length);
          var ns = String(num), pos = rest.indexOf(ns);
          /* v1.9.0：修正后保留原值备注，不再静默改数（用户核对时能看到改了什么） */
          if (pos >= 0) return head + rest.slice(0, pos) + String(nv) + '(原' + ns + ')' + rest.slice(pos + ns.length);
          break;
        }
        div *= 10;
      }
      return row;
    }
    return row;
  }

  /* 主入口：优先 PP-OCRv3（中/英/数字识别强），失败时回退 Tesseract */
  function ocrImage(file, onProgress) {
    if (global.MT.RapidOCR) {
      return global.MT.RapidOCR.ready().then(function () {
        if (onProgress) onProgress('PP-OCR 引擎已就绪', 0.05);
        return loadImageEl(file);
      }).then(function (img) {
        return global.MT.RapidOCR.recognize(img, onProgress);
      }).then(function (res) {
        var lines = (res && res.lines) || [];
        var rows = groupRows(lines).map(fixDecimalByRange);
        return { text: rows.join('\n'), lines: lines };
      }).catch(function (e) {
        if (onProgress) onProgress('PP-OCR 失败，改用备用引擎…', 0);
        return tesseractImage(file, onProgress);
      });
    }
    return tesseractImage(file, onProgress);
  }

  /* 备用引擎：Tesseract（需预处理；中文较弱） */
  function tesseractImage(file, onProgress) {
    return ensureTess().then(function (ok) {
      if (!ok) return { text: '', err: '图片识别库（Tesseract.js）未加载，可改为手动录入。' };
      return loadImageEl(file).then(function (img) {
        if (onProgress) onProgress('预处理图像（放大 / 灰度 / 增强对比）…', 0);
        return preprocess(img, 'gray').then(function (gBlob) {
          var pass1 = gBlob ? ocrPass(gBlob, 6, onProgress) : Promise.resolve('');
          return pass1.then(function (t1) {
            /* 第一轮就认出足够多的指标就不用再来一轮，省时间 */
            if (parseMetrics(t1).length >= 3) return { text: t1 };
            if (onProgress) onProgress('二次识别（二值化 / 单列模式）…', 0);
            return preprocess(img, 'binary').then(function (bBlob) {
              if (!bBlob) return { text: t1 };
              return ocrPass(bBlob, 4, onProgress).then(function (t2) {
                return { text: t1 + '\n' + t2 };
              });
            });
          });
        });
      }).catch(function (e) {
        return { text: '', err: '图片识别失败：' + (e && e.message ? e.message : e) };
      });
    });
  }

  /* 扫描版 PDF（无文本层）：把页面渲染成图片再 OCR */
  function renderPdfPages(file, maxPages) {
    return ensurePdf().then(function (ok) {
      if (!ok) return [];
      var lib = global.pdfjsLib;
      return file.arrayBuffer().then(function (buf) { return lib.getDocument({ data: buf }).promise; })
        .then(function (pdf) {
          var n = Math.min(pdf.numPages, maxPages || 2);
          var out = [], chain = Promise.resolve();
          for (var i = 1; i <= n; i++) {
            (function (pageNo) {
              chain = chain.then(function () {
                return pdf.getPage(pageNo).then(function (page) {
                  var vp = page.getViewport({ scale: 2.2 });
                  var cv = document.createElement('canvas');
                  cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
                  var ctx = cv.getContext('2d');
                  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
                  return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
                    return new Promise(function (r) { cv.toBlob(function (b) { r(b); }, 'image/png'); });
                  });
                }).then(function (blob) { if (blob) out.push(blob); }).catch(function () { });
              });
            })(i);
          }
          return chain.then(function () { return out; });
        }).catch(function () { return []; });
    });
  }
  function pdfToText(file, onProgress) {
    return extractPdfText(file).then(function (res) {
      if (res.err) return res;
      var compact = String(res.text || '').replace(/\s/g, '');
      if (compact.length >= 60) return res;              /* 有文本层，直接用 */
      if (onProgress) onProgress('未检测到文本层，按扫描件渲染识别…', 0);
      return renderPdfPages(file, 2).then(function (blobs) {
        if (!blobs.length) return res;
        var chain = Promise.resolve('');
        blobs.forEach(function (b, i) {
          chain = chain.then(function (acc) {
            if (onProgress) onProgress('识别第 ' + (i + 1) + '/' + blobs.length + ' 页…', 0);
            return ocrPass(b, 6, onProgress).then(function (t) { return acc + '\n' + t; });
          });
        });
        return chain.then(function (all) { return { text: (res.text || '') + '\n' + all }; });
      });
    });
  }

  /* ---------------- 解析指标 ---------------- */
  function parseNumber(s) {
    var t = String(s)
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/(\d)[，。](\d)/g, '$1.$2')
      .replace(/,/g, '');
    var m = t.match(/-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : NaN;
  }
  function detectUnit(text, units) {
    for (var i = 0; i < units.length; i++) {
      if (units[i] && new RegExp(units[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('/', '\\/'), 'i').test(text)) return units[i];
    }
    return null;
  }
  /* OCR 常见字母混淆：做 1:1 替换（长度不变，便于用原串定位数值） */
  function ocrFix(s) {
    return String(s)
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[\]|]/g, 'l');   /* CHO] / CHO| → CHOL */
  }
  function parseMetrics(text) {
    var lines = String(text).split(/\r?\n/);
    var found = {};
    var unknown = [];   /* v1.8.2：含数值但未匹配词典的行，供批量识别弹「手动确认」 */
    lines.forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      var fixed = ocrFix(line);
      /* v1.9.0：血压斜杠双值（"血压120/80" / "BP 130/85mmHg"）。
       * 旧版只取到收缩压（第一个数字），舒张压静默丢失。
       * 先于 SYN 匹配处理，命中后 sbp/dbp 一次补齐。 */
      var bp = line.match(/血压|血压值|\bbp\b/i) ? line.match(/(\d{2,3})\s*[/／]\s*(\d{2,3})/) : null;
      if (bp) {
        var sbpV = parseInt(bp[1], 10), dbpV = parseInt(bp[2], 10);
        /* 合理性：收缩 60-260，舒张 30-160，且收缩 > 舒张 */
        if (sbpV >= 60 && sbpV <= 260 && dbpV >= 30 && dbpV <= 160 && sbpV > dbpV) {
          if (!found.sbp) found.sbp = { key: 'sbp', value: sbpV, unit: 'mmHg', line: line.slice(0, 70) };
          if (!found.dbp) found.dbp = { key: 'dbp', value: dbpV, unit: 'mmHg', line: line.slice(0, 70) };
          return;   /* 本行已完整消费 */
        }
      }
      var matched = false;
      for (var i = 0; i < SYN.length; i++) {
        var syn = SYN[i];
        var m = syn.re.exec(line) || syn.re.exec(fixed);
        if (!m) continue;
        /* 名称之后的第一段数字即为该指标数值 */
        var num = parseNumber(line.slice(m.index + m[0].length));
        if (isNaN(num)) continue;
        var unit = detectUnit(fixed, syn.units) || detectUnit(line, syn.units) || syn.unit;
        var key = syn.key;
        if (key === '__height') { matched = true; continue; }   /* 身高仅用于信息，不写入代谢指标 */
        if (found[key]) { matched = true; continue; }           /* 取第一个出现的，避免重复覆盖 */
        found[key] = { key: key, value: num, unit: unit, line: line.slice(0, 70) };
        matched = true;
      }
      /* v1.8.2：未匹配词典但行内含「中文名称 + 数值」的行 → 收集为 unknown，
         批量识别核对时弹「添加为自定义指标」让用户手动确认（名称/缩写/数值/单位/参考范围） */
      if (!matched && unknown.length < 12) {
        var seg = line.replace(/\s+/g, ' ');
        /* 名称：行首到第一个数字/符号前的中文/字母段 */
        var nm = seg.match(/^[\u4e00-\u9fa5A-Za-z][\u4e00-\u9fa5A-Za-z（）()、\-\s]{0,18}/);
        var vm = seg.match(/-?\d+(?:\.\d+)?/);
        if (nm && vm && nm[0].replace(/[\s（）()、-]/g, '').length >= 2) {
          var after = seg.slice(vm.index + vm[0].length);
          var um = after.match(/^[^\u4e00-\u9fa5A-Za-z0-9]*([A-Za-zμ%/°^LmolIUdLgngpgmfk]+(?:\s*[/^]\s*[A-Za-zμ%Lmol2-9]+)*)/);
          var unitGuess = um ? um[1].trim() : '';
          /* 参考范围：行内 (数字-数字) 或 ↑数字 / ↓数字 */
          var ref = seg.match(/(\d+(?:\.\d+)?)\s*[-—~至]\s*(\d+(?:\.\d+)?)/);
          unknown.push({
            name: nm[0].trim(), value: parseFloat(vm[0]), unit: unitGuess,
            refLo: ref ? ref[1] : '', refHi: ref ? ref[2] : '',
            line: line.slice(0, 70)
          });
        }
      }
    });
    var out = Object.keys(found).map(function (k) { return found[k]; });
    out.unknown = unknown;   /* 挂在数组上，不破坏既有调用（数组本身仍是指标列表） */
    return out;
  }

  /* ---------------- 上传 + 复核 UI ---------------- */
  var fileInput = null;
  function ensureInput() {
    if (fileInput) return fileInput;
    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.pdf,image/*';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (f) processFile(f, fileInput.__sysId || '');
    });
    return fileInput;
  }

  /** sysId 可选：从某个身体系统页发起上传时，报告直接归入该系统 */
  function openPicker(sysId) {
    var inp = ensureInput();
    inp.__sysId = sysId || '';
    inp.click();
  }

  /* 仅归档：不解析，直接把原件存进档案库（识别失败也不丢文件）
   * sysId 可选：从某个身体系统页上传时，原件直接归入该系统 */
  function archiveOnly(file, sysId) {
    return thumbOf(file).then(function (thumb) {
      var arch = S.addArchive({
        fileName: file.name, type: /\.pdf$/i.test(file.name) ? 'pdf' : 'image',
        reportDate: todayStr(), note: '仅归档（未解析）', recordId: null, systemId: sysId || '',
        thumb: thumb, text: ''
      });
      try {
        if (global.MT.Files && arch && file && typeof file.slice === 'function' && file.size) {
          global.MT.Files.put(arch.id, file, { name: file.name, type: file.type || '', size: file.size });
        }
      } catch (e) { }
      if (global.MT.Library && global.MT.Library.refresh) global.MT.Library.refresh();
      if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast('原件已归档', 'ok');
      return arch;
    });
  }

  var archInput = null;
  function pickArchive() {
    if (!archInput) {
      archInput = document.createElement('input');
      archInput.type = 'file';
      archInput.accept = '.pdf,image/*';
      archInput.style.display = 'none';
      document.body.appendChild(archInput);
      archInput.addEventListener('change', function () {
        var f = archInput.files && archInput.files[0];
        archInput.value = '';
        if (f) archiveOnly(f);
      });
    }
    archInput.click();
  }

  function processFile(file, sysId) {
    var isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
    var modalBox = $('#modal-box');
    modalBox.innerHTML = '<h3>解析检测报告</h3>' +
      '<p class="muted small">正在读取 <b>' + esc(file.name) + '</b> …</p>' +
      '<div class="ocr-progress"><div class="ocr-bar" id="ocr-bar"></div></div>' +
      '<p class="muted small" id="ocr-msg">初始化…</p>';
    $('#modal').hidden = false;

    var onProgress = function (status, prog) {
      var msg = { 'loading tesseract core': '加载识别引擎…', 'initializing tesseract': '初始化…', 'loading language traineddata': '加载识别模型…', 'recognizing text': '识别文字中…' }[status] || status;
      var p = (prog || 0) * 100;
      $('#ocr-msg').textContent = msg + (p ? ' ' + p.toFixed(0) + '%' : '');
      var bar = $('#ocr-bar'); if (bar) bar.style.width = p + '%';
    };
    var step = isPdf ? pdfToText(file, onProgress) : ocrImage(file, onProgress);

    step.then(function (res) {
      if (res.err) { showNoText(file, res.err); return; }
      var text = res.text || '';
      if (text.trim().length < 4) { showNoText(file, '未能从文件中识别出文字（可能是扫描版/图片版报告）。请改用"手动录入"。', '', sysId); return; }
      var parsed = parseMetrics(text);
      if (!parsed.length) { showNoText(file, '已读取文字，但未匹配到已知指标。可手动录入，或下方直接查看原文。', text, sysId); return; }
      showReview(file, text, parsed, sysId);
    });
  }

  function thumbOf(file) {
    return new Promise(function (resolve) {
      if (!/^image\//.test(file.type)) return resolve(null);
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var w = 160, h = Math.round(img.height * w / img.width);
          var c = document.createElement('canvas'); c.width = w; c.height = h;
          var ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, w, h);
          try { resolve(c.toDataURL('image/jpeg', 0.6)); } catch (e) { resolve(null); }
        };
        img.onerror = function () { resolve(null); };
        img.src = fr.result;
      };
      fr.onerror = function () { resolve(null); };
      fr.readAsDataURL(file);
    });
  }

  function showNoText(file, msg, text, sysId) {
    $('#modal-box').innerHTML = '<h3>未识别到可解析指标</h3>' +
      '<p class="small">' + esc(msg) + '</p>' +
      (text ? '<details class="ocr-raw"><summary>查看识别原文</summary><pre>' + esc(text.slice(0, 1500)) + '</pre></details>' : '') +
      '<div class="row end"><button class="btn ghost" id="oc-no-close">关闭</button>' +
      '<button class="btn" id="oc-no-arch">仅归档原件</button>' +
      '<button class="btn primary" id="oc-no-manual">改用手动录入</button></div>';
    $('#oc-no-close').onclick = function () { $('#modal').hidden = true; };
    $('#oc-no-arch').onclick = function () { $('#modal').hidden = true; archiveOnly(file, sysId); };
    $('#oc-no-manual').onclick = function () { $('#modal').hidden = true; global.MT.app && global.MT.app.go && global.MT.app.go('entry'); };
  }

  function showReview(file, text, parsed, sysId) {
    var rows = parsed.map(function (p, i) {
      var m = global.MT.metric(p.key);
      var units = m.units.map(function (u) { return u.u; });
      var uopts = units.map(function (u) { return '<option value="' + esc(u) + '"' + (u === p.unit ? ' selected' : '') + '>' + esc(u || '—') + '</option>'; }).join('');
      return '<div class="ocr-row" data-i="' + i + '">' +
        '<input type="checkbox" data-inc="' + i + '" checked />' +
        '<span class="ocr-name">' + (m.icon || '') + ' ' + esc(m.name) + '</span>' +
        '<input type="number" step="0.01" data-val="' + i + '" value="' + p.value + '" />' +
        '<select data-unit="' + i + '">' + uopts + '</select>' +
        '<span class="muted small ocr-line">' + esc(p.line) + '</span></div>';
    }).join('');
    /* 自动归类：取"涉及指标最多"的系统作为默认值，用户可自行改到别的系统。
       一份报告只归档到一个系统，不会在每个相关系统里各出现一份。 */
    var fake = { metrics: {} };
    parsed.forEach(function (p) { fake.metrics[p.key] = { value: p.value }; });
    var autoSys = (global.MT.primarySystemOfRecord && global.MT.primarySystemOfRecord(fake)) || 'other';
    var chosen = sysId || autoSys;
    var sysOpts = global.MT.SYSTEMS.map(function (s) {
      return '<option value="' + s.id + '"' + (s.id === chosen ? ' selected' : '') + '>' +
        s.icon + ' ' + esc(s.name) + (s.id === autoSys ? '（自动）' : '') + '</option>';
    }).join('');
    $('#modal-box').innerHTML = '<h3>核对识别结果</h3>' +
      '<p class="muted small">文件：<b>' + esc(file.name) + '</b> · 共匹配 ' + parsed.length + ' 项，请确认数值与单位后保存。</p>' +
      '<div class="form-row"><label>报告日期</label><input type="date" id="oc-date" value="' + todayStr() + '" /></div>' +
      '<div class="form-row"><label>归档到</label><select id="oc-sys">' + sysOpts + '</select>' +
      '<span class="muted small">一份报告只归档到一个系统，不会在其他系统重复出现</span></div>' +
      '<div class="ocr-table">' + rows + '</div>' +
      '<details class="ocr-raw" style="margin-top:10px"><summary>查看识别原文</summary><pre>' + esc(text.slice(0, 2000)) + '</pre></details>' +
      '<div class="row end"><button class="btn ghost" id="oc-cancel">取消</button>' +
      '<button class="btn primary" id="oc-save">保存为一条记录</button></div>';
    $('#oc-cancel').onclick = function () { $('#modal').hidden = true; };
    $('#oc-save').onclick = function () {
      var date = $('#oc-date').value || todayStr();
      var chosenSys = $('#oc-sys').value || autoSys;
      var metrics = {};
      parsed.forEach(function (p, i) {
        var inc = $('[data-inc="' + i + '"]').checked;
        if (!inc) return;
        var v = parseFloat($('[data-val="' + i + '"]').value);
        var u = $('[data-unit="' + i + '"]').value;
        if (isNaN(v)) return;
        var m = global.MT.metric(p.key);
        var base = global.MT.toBase(p.key, v, u);
        if (m.plausible && (base < m.plausible[0] || base > m.plausible[1])) {
          if (!global.confirm(m.name + ' = ' + v + ' ' + u + ' 超出常见范围，仍要保存？')) return;
        }
        metrics[p.key] = { value: base, unit: m.base };
      });
      if (!Object.keys(metrics).length) { if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast('未选择任何指标', 'error'); return; }
      var rec = S.addRecord({ date: date + 'T08:00', metrics: metrics, source: '报告·' + file.name, note: '' });
      thumbOf(file).then(function (thumb) {
        var arch = S.addArchive({
          fileName: file.name, type: /\.pdf$/i.test(file.name) ? 'pdf' : 'image',
          reportDate: date, note: '', recordId: rec.id, systemId: chosenSys,
          thumb: thumb, text: text.slice(0, 4000)
        });
        /* 把「原件」（图片 / PDF）保存到本机 IndexedDB，供档案库随时打开 / 下载 / 重新识别 */
        try {
          if (global.MT.Files && arch && file && typeof file.slice === 'function' && file.size) {
            global.MT.Files.put(arch.id, file, { name: file.name, type: file.type || '', size: file.size });
          }
        } catch (e) { }
        $('#modal').hidden = true;
        if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast('已保存 ' + Object.keys(metrics).length + ' 项指标，原件已归档', 'ok');
        if (global.MT.Library && global.MT.Library.refresh) global.MT.Library.refresh();
        global.MT.app && global.MT.app.go && global.MT.app.go('body');
      });
    };
  }

  function modalInfo(title, msg) {
    $('#modal-box').innerHTML = '<h3>' + esc(title) + '</h3>' +
      '<p class="muted small">' + esc(msg) + '</p>' +
      '<div class="row end"><button class="btn primary" id="oc-info-ok">知道了</button></div>';
    $('#modal').hidden = false;
    $('#oc-info-ok').onclick = function () { $('#modal').hidden = true; };
  }

  /* ---------------- 语音朗读录入（Web Speech API） ---------------- */
  /* 把中文数字口语转成阿拉伯数字；仅对含"点/十/百/千"的强信号片段转换，避免误伤"一切"等词 */
  var CN_D = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  var CN_U = { '十': 10, '百': 100, '千': 1000 };
  /* v1.8.2：阿拉伯数字直接透传（"5点6"的小数部分是阿拉伯数字"6"，旧版被丢掉变成"5."） */
  function cnSeq(s) { var out = ''; for (var i = 0; i < s.length; i++) { if (CN_D[s[i]] != null) out += CN_D[s[i]]; else if (s[i] >= '0' && s[i] <= '9') out += s[i]; } return out; }
  function cnInt(s) {
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    var total = 0, section = 0, num = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (CN_D[c] != null) num = CN_D[c];
      else if (CN_U[c] != null) { if (num === 0 && CN_U[c] === 10) num = 1; section += num * CN_U[c]; num = 0; }
    }
    return total + section + num;
  }
  function normalizeVoice(text) {
    var t = String(text);
    /* v1.8.4：全角数字（０-９）/ 全角句点（．）→ 半角，个别引擎会输出全角 */
    t = t.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 65248); });
    t = t.replace(/[．]/g, '.');
    /* 常见语音识别混淆词（模糊纠错） */
    t = t.replace(/空服|空肚|空复/g, '空腹')
         .replace(/胆固淳|胆固纯|胆固存/g, '胆固醇')
         .replace(/甘油三脂|甘油三指/g, '甘油三酯')
         .replace(/转安酶|转氨霉/g, '转氨酶')
         .replace(/血塘|血唐/g, '血糖')
         .replace(/红细泡/g, '红细胞')
         .replace(/白细泡/g, '白细胞')
         .replace(/血小版/g, '血小板')
         .replace(/肌杆|肌甘/g, '肌酐')
         .replace(/尿素蛋/g, '尿素氮')
         .replace(/甲壮腺/g, '甲状腺');

    var INT = '零〇一二两三四五六七八九十百千';
    var DIG = '零〇一二两三四五六七八九';
    var NUMC = '[零〇一二两三四五六七八九十百千\\d]';

    /* 1) 先剥离口语模糊修饰：六左右 → 六，五点多 → 五（数值取近似） */
    t = t.replace(new RegExp('(' + NUMC + ')(左右|上下|大概|差不多|的样子)', 'g'), '$1');
    t = t.replace(new RegExp('(' + NUMC + ')多点', 'g'), '$1');
    t = t.replace(new RegExp('(' + NUMC + ')点多', 'g'), '$1');

    /* 2) 小数：整数部分必须允许"十/百/千"。
       旧写法只认 [零一二…九]+点[…]+，遇到"十五点六"只匹配到"五点六"，
       结果变成"十5.6"——既没转干净又丢整数位。
       v1.8.2 修复：Vosk 识别结果常是阿拉伯与中文混合（"5点6"），
       整数/小数部分各自允许中文数字或阿拉伯数字，"5点6"→"5.6"。 */
    /* v1.8.5：允许"点"两侧有空格 / 全角空格（Vosk 常输出"75 点 3""五 点 六"），
       旧正则无 \s* 保护，空格导致整数/小数部分匹配失败、小数整段丢失（"5 点 6"→只留 5）。
       改用捕获组分别取整数/小数部分，避免 split('点') 把空格带进数字。 */
    t = t.replace(new RegExp('([' + INT + '\\d]+)\\s*点\\s*([' + DIG + '\\d]+)', 'g'), function (m, a, b) {
      return cnInt(a) + '.' + cnSeq(b);
    });

    /* 3) 整数（含十/百/千进位）：十五 → 15，一百二十五 → 125，两百 → 200 */
    t = t.replace(new RegExp('[' + INT + ']+[十百千][' + INT + ']*', 'g'), function (m) {
      return String(cnInt(m));
    });

    /* 3b) "十"开头的两位数：十三 → 13，十五 → 15（上一条要求十前面有数字，覆盖不到） */
    t = t.replace(new RegExp('十([' + DIG + '])', 'g'), function (m, d) {
      return String(10 + CN_D[d]);
    });

    /* 4) 单独成值的"十"（"白细胞十"）：前非数字、后非数字时转 10 */
    t = t.replace(new RegExp('([^' + INT + '\\d])十(?![零〇一二两三四五六七八九百千\\d])', 'g'), '$110');

    /* 5) 单个中文数字（"血糖 五" / 句末的"六"）：后面不再接汉字才转，
          避免误伤"一切""唯一"这类词（"一"后面是"切"就不会被转） */
    t = t.replace(new RegExp('(^|[^' + INT + '\\d])([' + DIG + '])(?![\\u4e00-\\u9fa5\\d])', 'g'),
      function (m, pre, d) {
        return pre + (CN_D[d] != null ? CN_D[d] : d);
      });

    t = t.replace(/[：:]/g, ' ');
    t = t.replace(/[，,、；;。！!？?]/g, '\n');
    return t;
  }
  /* 语音模糊解析：先按分隔符严格解析，再在整段文本中做"名称 → 就近数字"的模糊扫描，
     允许用户口语化（如"那个空腹血糖大概是五点六左右"）。 */
  function parseVoice(text) {
    var t = normalizeVoice(text);
    var found = {};
    parseMetrics(t).forEach(function (p) { found[p.key] = p; });
    var flat = t.replace(/\s+/g, ' ');
    for (var i = 0; i < SYN.length; i++) {
      var syn = SYN[i];
      var re = new RegExp(syn.re.source, 'gi');
      var m;
      while ((m = re.exec(flat)) !== null) {
        if (!m[0].length) { re.lastIndex++; continue; }
        if (syn.key === '__height' || found[syn.key]) continue;
        var after = flat.slice(m.index + m[0].length, m.index + m[0].length + 16);
        var nm = after.match(/-?\d+(\.\d+)?/);
        if (!nm) continue;
        var v = parseFloat(nm[0]);
        if (isNaN(v)) continue;
        found[syn.key] = { key: syn.key, value: v, unit: detectUnit(after, syn.units) || syn.unit, line: (m[0] + ' ' + after).trim().slice(0, 60) };
      }
    }
    return Object.keys(found).map(function (k) { return found[k]; });
  }

  /* ------------------------------------------------------------------
   * v1.6.0：构建语音识别词表（Vosk grammar）
   * 让解码只在"指标名 + 俗称 + 中文数字 + 单位 + 常用连接词"范围内搜索，
   * 这是离线小模型上提升数值/指标名准确率最有效的手段。
   * ------------------------------------------------------------------ */
  function buildVoiceWords() {
    var set = {};
    function add(w) {
      if (!w) return;
      w = String(w).trim();
      if (!w || w.length > 10) return;
      set[w] = 1;
    }
    try {
      (global.MT.METRICS || []).forEach(function (m) { add(m.name); });
    } catch (e) { }
    /* 从同义词正则里抽取字面中文片段（指标俗称，如"血糖高"） */
    try {
      SYN.forEach(function (s) {
        var src = String((s.re && s.re.source) || '');
        src.split(/[|()[\]\\?^$*+.\/]/).forEach(function (p) {
          p = p.replace(/[^一-龥]/g, '');
          if (p.length >= 2 && p.length <= 8) add(p);
        });
      });
    } catch (e) { }
    ['零', '〇', '一', '二', '两', '三', '四', '五', '六', '七', '八', '九',
      '十', '百', '千', '点', '半'].forEach(add);
    ['毫摩尔', '毫克', '微摩尔', '纳克', '克', '升', '分升', '毫升', '单位',
      '百分比', '毫米汞柱', '公斤', '斤', '厘米', '米', '岁', '次', '天'].forEach(add);
    ['的', '是', '为', '大约', '大概', '左右', '今天', '昨天', '早上', '中午',
      '晚上', '和', '还有', '以及', '我', '测', '检查', '结果', '数值', '餐后',
      '空腹', '偏高', '偏低', '正常', '第一', '第二', '第三'].forEach(add);
    return Object.keys(set);
  }

  /* 安卓端动态申请麦克风权限（MTAndroid.requestMic），PC 端交给网页权限流程。
   * 权限结果实时回调：授权后立即放行；拒绝才提示。超时兜底改为"再查一次"，
   * 避免系统弹窗被遮挡/延迟时误报"权限被拒绝"。 */
  function askMicNative() {
    return new Promise(function (res) {
      var A = global.MTAndroid;
      if (!A || typeof A.requestMic !== 'function') { res(true); return; }
      var done = false;
      var cb = 'mic' + Date.now();
      global.__mtMic = function (name, granted) {
        if (name !== cb) return;
        if (done) return;
        done = true;
        try { delete global.__mtMic; } catch (e) { }
        res(!!granted);
      };
      try { A.requestMic(cb); } catch (e) { res(false); }
      /* 60s 无回调（系统弹窗没弹/被杀）：不直接判拒绝，交由后续 startVoice 再查 */
      setTimeout(function () {
        if (!done) { done = true; res(true); }
      }, 60000);
    });
  }

  /* v1.9.0：SYN 词典查询（供 importer.js 复用，CSV 指标名匹配与 OCR 同口径）。
   * '__height' 是身高特殊 key，导入场景返回 null（身高属档案字段非记录指标）。 */
  function synOf(name) {
    var n = String(name || '').trim();
    if (!n) return null;
    for (var i = 0; i < SYN.length; i++) {
      if (SYN[i].key === '__height') continue;
      if (SYN[i].re.test(n)) return SYN[i].key;
    }
    return null;
  }

  /* v1.9.0：模块级语音会话跟踪。closeModal（Esc/遮罩/任意关闭路径）
   * 通过 stopVoiceSession 兜底停麦，避免麦克风被遗忘占用。 */
  var voiceSession = null;   /* { stopEngine, clearNativeCb, useNative } */
  function stopVoiceSession() {
    if (!voiceSession) return;
    try { voiceSession.stopEngine(); } catch (e) { }
    try { if (voiceSession.useNative) voiceSession.clearNativeCb(); } catch (e) { }
    voiceSession = null;
  }

  function startVoice() {
    askMicNative().then(function (granted) {
      if (!granted) {
        modalInfo('需要麦克风权限',
          '语音录入需要使用麦克风。你可以在系统"设置 → 应用 → 权限"中手动开启后重试；也可以改用"上传检测报告"或"手动录入"，这些功能不受影响。');
        return;
      }
      startVoiceReal();
    });
  }

  function startVoiceReal() {
    /* 安卓版走内置 Vosk 离线识别（原生桥），桌面版依赖 Chromium 内核的在线识别 */
    var A = global.MTAndroid;
    var useNative = !!(A && typeof A.startVoice === 'function');
    var SR = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!useNative && !SR) {
      modalInfo('当前环境不支持语音识别',
        '安卓版使用内置离线识别引擎，无需联网、不调用系统语音服务；桌面版依赖 Chromium 内核。可改用"上传检测报告"或"手动录入"。');
      return;
    }
    if (global.MT && global.MT.ui && global.MT.ui.toast) global.MT.ui.toast('请对着话筒朗读报告上的项目与数值');
    $('#modal-box').innerHTML =
      '<h3>语音录入</h3>' +
      '<p class="muted small">请逐条朗读，例如：<b>空腹血糖 5.6，甘油三酯 1.8，总胆固醇 5.4</b>。识别完成后点"解析并核对"。</p>' +
      '<div class="voice-mic on" id="voice-mic">🎙️</div>' +
      '<div class="voice-hint" id="voice-hint">正在聆听，请逐条朗读项目与数值</div>' +
      '<div class="voice-text" id="voice-text">（等待开始…）</div>' +
      '<div class="row end"><button class="btn ghost" id="voice-cancel">取消</button>' +
      '<button class="btn" id="voice-stop">停止</button>' +
      '<button class="btn primary" id="voice-parse">解析并核对</button></div>';
    $('#modal').hidden = false;

    var finalText = '', rec = null, stopped = false, stopping = false;
    voiceSession = { stopEngine: function () { stopEngine(); }, clearNativeCb: function () { clearNativeCb(); }, useNative: useNative };
    function render(interim) {
      var el = $('#voice-text');
      if (!el || el.tagName === 'TEXTAREA') return;
      var txt = finalText + (interim ? interim : '');
      el.textContent = txt || '（正在聆听…）';
    }
    /* v1.6.0：停止后把已识别内容转成可编辑文本框，用户改完再提交，不再自动消失 */
    function toEditable() {
      if (stopped) return;
      stopped = true;
      if (useNative) clearNativeCb();
      var host = $('#voice-text');
      if (!host || host.tagName === 'TEXTAREA') return;
      var ta = document.createElement('textarea');
      ta.id = 'voice-edit';
      ta.className = 'voice-edit';
      ta.rows = 6;
      ta.placeholder = '识别结果会显示在这里，可手动修改后再解析';
      /* 展示前先做中文数字归一化，用户直接看到标准数值 */
      ta.value = normalizeVoice(finalText).replace(/\n{2,}/g, '\n').trim();
      host.parentNode.replaceChild(ta, host);
      var mic = $('#voice-mic');
      if (mic) { mic.textContent = '✍️'; mic.classList.remove('on'); }
      var hint = $('#voice-hint');
      if (hint) hint.textContent = '已停止录音，可修改下方内容后点「解析并核对」';
      var sbtn = $('#voice-stop');
      if (sbtn) sbtn.hidden = true;
    }
    function stopEngine() {
      if (useNative) { try { A.stopVoice(); } catch (e) { } }
      else if (rec) { try { rec.stop(); } catch (e) { } }
    }
    function clearNativeCb() {
      try { delete global.__mtVoiceResult; } catch (e) { }
      try { delete global.__mtVoicePartial; } catch (e) { }
      try { delete global.__mtVoiceError; } catch (e) { }
      try { delete global.__mtVoiceReady; } catch (e) { }
    }

    if (useNative) {
      /* ---- 原生识别（安卓：内置 Vosk 离线引擎，全程本地） ---- */
      global.__mtVoiceReady = function () { if (!stopped && !stopping) render('（请开始说话…）'); };
      global.__mtVoicePartial = function (t) { if (!stopped && !stopping) render(t); };
      /* 关键修复：即使正在停止也要接收最终文本。
         旧逻辑 stopped 时直接丢弃，导致"点停止 → 结果没了"。 */
      global.__mtVoiceResult = function (t) {
        if (!t) return;
        finalText += String(t).replace(/[ \t]+/g, ' ').trim() + '\n';
        if (!stopped) render('');
      };
      global.__mtVoiceError = function (code) {
        if (stopped) return;
        if (code === 'no-match' || code === 'timeout') { render('（没听清，请再说一次…）'); return; }
        if (code === 'model-loading') {
          render('（本地识别引擎首次启动需加载模型，约 10~30 秒，请稍候…）');
          return;
        }
        if (code === 'recognizer-error') {
          render('（识别异常，请点"停止"后重试；若持续失败请改用"手动录入"）');
          return;
        }
        stopped = true; clearNativeCb();
        var msg = code === 'mic-denied' ? '麦克风权限被拒绝。请检查：系统"设置 → 应用 → 体鉴 Metamarker → 权限"中麦克风是否为"仅在使用中允许"；若已是允许状态，请彻底关闭应用后重新打开再试。'
          : code === 'mic-fail' ? '麦克风启动失败（可能被其他应用占用）。请关闭其他录音类应用后重试，或改用"手动录入"。'
          : code === 'model-load-failed' ? '本地识别模型加载失败。请彻底关闭应用后重新打开再试（首次启动会自动准备模型）；若仍失败请改用"手动录入"。'
          : '语音识别出错（' + code + '），请重试或改用手动录入。';
        modalInfo('语音识别失败', msg);
      };
      try {
        /* v1.6.0：下发词表约束，把解码限制在"指标名 + 数字 + 单位"范围内 */
        if (typeof A.voiceSetWords === 'function') {
          try { A.voiceSetWords(JSON.stringify(buildVoiceWords())); } catch (e) { }
        }
        A.startVoice('zh-CN');
        render('（正在启动识别…）');
      } catch (e) {
        clearNativeCb();
        modalInfo('语音识别启动失败', String(e && e.message ? e.message : e));
        return;
      }
    } else {
      /* ---- 浏览器识别（桌面 / Chromium 内核） ---- */
      try {
        rec = new SR();
        rec.lang = 'zh-CN'; rec.continuous = true; rec.interimResults = true;
        rec.onresult = function (e) {
          for (var i = e.resultIndex; i < e.results.length; i++) {
            var r = e.results[i];
            if (r.isFinal) { finalText += r[0].transcript + '\n'; }
          }
          render();
        };
        rec.onerror = function (e) {
          if (e && e.error === 'not-allowed') modalInfo('麦克风权限被拒绝', '请在系统/浏览器中允许麦克风权限后重试。');
        };
        rec.onend = function () { if (!stopped) { try { rec.start(); } catch (e) { } } render(); };
        rec.start();
      } catch (e) {
        modalInfo('语音识别启动失败', String(e && e.message ? e.message : e));
        return;
      }
    }

    /* 提交：优先取用户编辑后的文本框内容 */
    function currentText() {
      var ta = $('#voice-edit');
      if (ta && ta.tagName === 'TEXTAREA') return ta.value;
      return finalText;
    }
    function done() {
      voiceSession = null;   /* 会话自然结束，注销兜停句柄 */
      stopping = true;
      stopEngine();
      var text = currentText();
      stopped = true;
      if (useNative) clearNativeCb();
      var parsed = parseVoice(text);
      if (!parsed.length) {
        modalInfo('没有解析出已知指标',
          '已识别："' + text.slice(0, 120) + '"。请按"项目名 + 数值"的方式朗读，或改用手动录入。');
        return;
      }
      showReview({ name: '语音录入', type: '' }, text, parsed);
    }
    /* 停止：优雅结束拾音 → 等原生补发最后一段 → 转成可编辑文本 */
    $('#voice-stop').onclick = function () {
      if (stopped) { toEditable(); return; }
      stopping = true;
      stopEngine();
      var timer = setTimeout(toEditable, 1800);
      /* 若期间收到 final，提前进入编辑态 */
      var prev = global.__mtVoiceResult;
      global.__mtVoiceResult = function (t) {
        if (prev) prev(t);
        clearTimeout(timer);
        setTimeout(toEditable, 350);
      };
    };
    $('#voice-parse').onclick = done;
    $('#voice-cancel').onclick = function () {
      stopped = true; stopEngine();
      if (useNative) clearNativeCb();
      voiceSession = null;
      $('#modal').hidden = true;
    };
  }

  global.MT = global.MT || {};
  global.MT.OCR = {
    openPicker: openPicker, extractPdfText: extractPdfText, ocrImage: ocrImage,
    parseMetrics: parseMetrics, parseVoice: parseVoice, startVoice: startVoice,
    stopVoiceSession: stopVoiceSession, synOf: synOf,
    processFile: processFile, archiveOnly: archiveOnly, pickArchive: pickArchive,
    /* 供测试与复用 */
    preprocess: preprocess, ocrPass: ocrPass, loadImageEl: loadImageEl, pdfToText: pdfToText,
    contentBox: contentBox, ensureTess: ensureTess
  };
})(window);
