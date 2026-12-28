/* =========================================================================
 * 体鉴 Metamarker - 本地 OCR 引擎（PP-OCRv3 / onnxruntime-web，RapidOCR 同源）
 * 纯本地推理：det(文本检测) → 裁切 → cls(方向) → rec(识别) → CTC 解码。
 * 中文 / 英文 / 数字混合识别，不联网。
 *
 * 模型：js/vendor/rapidocr/*.onnx（来自 RapidAI RapidOCR 的 PP-OCRv3 推理模型）
 * 字典：js/vendor/rapidocr/ppocr_keys_v1.txt（6623 字）
 * ========================================================================= */
(function (global) {
  'use strict';
  var ort = null;
  var detSess = null, recSess = null, clsSess = null;
  var chars = null;              /* ['blank', ...字表, ' '] */
  var initing = null;
  var workCanvas = null;

  var DET = { limitSideLen: 736, thresh: 0.3, boxThresh: 0.5, unclipRatio: 1.6, maxCandidates: 1000, maxSide: 1600 };
  var REC = { H: 48, W: 320 };
  var CLS = { H: 48, W: 192, thresh: 0.9 };
  var TEXT_SCORE = 0.5;

  function vendor() {
    try { return new URL('js/vendor/rapidocr/', (document.baseURI || document.location.href)).href; }
    catch (e) { return 'js/vendor/rapidocr/'; }
  }

  function loadDict(url) {
    /* RapidOCR 的字符表存在 ONNX 元数据里（顺序与 ppocr_keys_v1.txt 不同），
       必须用它，否则 CTC 解码全是乱码。 */
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('dict http ' + r.status);
      return r.text();
    }).then(function (t) {
      var arr = t.split('\n').map(function (s) { return s.replace(/\r/g, ''); });
      if (arr.length && arr[arr.length - 1] === '') arr.pop();
      arr.push(' ');                       /* 空格字符（与 Python 端一致） */
      return ['blank'].concat(arr);        /* index 0 = CTC blank */
    });
  }

  function init(force) {
    if (initing) return initing;
    if (detSess && recSess && chars) return Promise.resolve(true);
    initing = (async function () {
      if (!global.ort) throw new Error('onnxruntime-web 未加载');
      ort = global.ort;
      var dir = vendor();
      try { ort.env.wasm.wasmPaths = dir; } catch (e) { }
      try { ort.env.wasm.numThreads = 1; } catch (e) { }   /* 无 COOP/COEP 时避免多线程 */
      var ep = ['wasm'];
      detSess = await ort.InferenceSession.create(dir + 'ch_PP-OCRv3_det_infer.onnx', { executionProviders: ep });
      recSess = await ort.InferenceSession.create(dir + 'ch_PP-OCRv3_rec_infer.onnx', { executionProviders: ep });
      try {
        clsSess = await ort.InferenceSession.create(dir + 'ch_ppocr_mobile_v2.0_cls_infer.onnx', { executionProviders: ep });
      } catch (e) { clsSess = null; }
      chars = await loadDict(dir + 'ppocr_dict_embedded.txt');
      return true;
    })();
    initing = initing.catch(function (e) { initing = null; throw e; });
    return initing;
  }

  function ready() { return init(true); }

  /* ---------------- 工具 ---------------- */
  function newCanvas(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; }

  function nchwFromCtx(ctx, W, H, mean, std, bgr) {
    var d = ctx.getImageData(0, 0, W, H).data;
    var n = W * H;
    var out = new Float32Array(3 * n);
    var rC = 0 * n, gC = 1 * n, bC = 2 * n;
    /* PaddleOCR 训练时用 cv2.imread（BGR 顺序），因此输入通道要按 B,G,R 写入 */
    for (var i = 0, p = 0; i < d.length; i += 4, p++) {
      var r = d[i], g = d[i + 1], b = d[i + 2];
      if (bgr) { var t = r; r = b; b = t; }
      out[rC + p] = ((r / 255) - mean[0]) / std[0];
      out[gC + p] = ((g / 255) - mean[1]) / std[1];
      out[bC + p] = ((b / 255) - mean[2]) / std[2];
    }
    return out;
  }

  /* ---------------- 文本检测 ---------------- */
  function detSizes(w0, h0) {
    var ratio = 1, mn = Math.min(w0, h0), mx = Math.max(w0, h0);
    if (mn < DET.limitSideLen) ratio = DET.limitSideLen / mn;
    if (mx * ratio > DET.maxSide) ratio = DET.maxSide / mx;
    var W = Math.max(32, Math.round(w0 * ratio / 32) * 32);
    var H = Math.max(32, Math.round(h0 * ratio / 32) * 32);
    return { W: W, H: H };
  }

  function runDet(srcCanvas, onErr) {
    var w0 = srcCanvas.width, h0 = srcCanvas.height;
    var sizes = [];
    var s = detSizes(w0, h0); sizes.push(s);
    sizes.push({ W: 960, H: 960 });              /* 兜底：模型若是固定输入 */
    var idx = 0;
    function attempt() {
      if (idx >= sizes.length) return Promise.reject(onErr || new Error('det failed'));
      var sz = sizes[idx++];
      var cv = newCanvas(sz.W, sz.H);
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, sz.W, sz.H);
      ctx.drawImage(srcCanvas, 0, 0, w0, h0, 0, 0, sz.W, sz.H);
      var data = nchwFromCtx(ctx, sz.W, sz.H, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225], true);
      var t = new ort.Tensor('float32', data, [1, 3, sz.H, sz.W]);
      var name = detSess.inputNames[0];
      var feed = {}; feed[name] = t;
      return detSess.run(feed).then(function (out) {
        var ot = detSess.outputNames[0];
        var res = out[ot] || out[Object.keys(out)[0]];
        try {
          global.__detInfo = { dims: res.dims, len: res.data.length, inW: sz.W, inH: sz.H, inputNames: detSess.inputNames, outputNames: detSess.outputNames };
        } catch (e) { }
        return { data: res.data, dims: res.dims, W: sz.W, H: sz.H };
      }).catch(function (e) { return attempt(); });
    }
    return attempt();
  }

  /* 概率图 → 连通域 → 外接框（近似 DB unclip），坐标映射回原图 */
  function detBoxes(prob, W, H, imgW, imgH) {
    var n = W * H;
    var mask = new Uint8Array(n);
    for (var i = 0; i < n; i++) mask[i] = prob[i] > DET.thresh ? 1 : 0;
    var label = new Int32Array(n);
    var stack = new Int32Array(n);
    var boxes = [], cur = 0;
    for (var p = 0; p < n; p++) {
      if (!mask[p] || label[p]) continue;
      cur++;
      var sp = 0; stack[sp++] = p; label[p] = cur;
      var minX = W, minY = H, maxX = -1, maxY = -1, area = 0, sum = 0;
      while (sp > 0) {
        var idx = stack[--sp];
        var x = idx % W, y = (idx / W) | 0;
        area++; sum += prob[idx];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (x > 0 && mask[idx - 1] && !label[idx - 1]) { label[idx - 1] = cur; stack[sp++] = idx - 1; }
        if (x < W - 1 && mask[idx + 1] && !label[idx + 1]) { label[idx + 1] = cur; stack[sp++] = idx + 1; }
        if (y > 0 && mask[idx - W] && !label[idx - W]) { label[idx - W] = cur; stack[sp++] = idx - W; }
        if (y < H - 1 && mask[idx + W] && !label[idx + W]) { label[idx + W] = cur; stack[sp++] = idx + W; }
      }
      var bw = maxX - minX + 1, bh = maxY - minY + 1;
      if (bw < 2 || bh < 2) continue;
      var score = sum / Math.max(1, area);
      if (score < DET.boxThresh) continue;
      /* 近似 unclip：d = area*ratio/perimeter */
      var per = 2 * (bw + bh);
      var d = area * DET.unclipRatio / Math.max(1, per);
      var x0 = Math.max(0, minX - d), y0 = Math.max(0, minY - d);
      var x1 = Math.min(W - 1, maxX + d), y1 = Math.min(H - 1, maxY + d);
      boxes.push({ x0: x0 / W * imgW, y0: y0 / H * imgH, x1: x1 / W * imgW, y1: y1 / H * imgH, score: score });
      if (boxes.length >= DET.maxCandidates) break;
    }
    /* 阅读顺序：先按 y 分行，行内按 x */
    boxes.sort(function (a, b) { var ay = (a.y0 + a.y1) / 2, by = (b.y0 + b.y1) / 2; if (Math.abs(ay - by) > 12) return ay - by; return a.x0 - b.x0; });
    return boxes;
  }

  /* ---------------- 方向分类（180° 矫正） ---------------- */
  function needsRotate(cropCanvas) {
    if (!clsSess) return Promise.resolve(false);
    var cv = newCanvas(CLS.W, CLS.H);
    var ctx = cv.getContext('2d');
    ctx.drawImage(cropCanvas, 0, 0, CLS.W, CLS.H);
    var data = nchwFromCtx(ctx, CLS.W, CLS.H, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225], true);
    var t = new ort.Tensor('float32', data, [1, 3, CLS.H, CLS.W]);
    var feed = {}; feed[clsSess.inputNames[0]] = t;
    return clsSess.run(feed).then(function (out) {
      var r = out[clsSess.outputNames[0]];
      var d = r.data, dims = r.dims;
      var row = dims.length === 2 ? 0 : 0;
      var s0 = d[0], s1 = d[1];
      return (s1 > s0 && s1 > CLS.thresh);
    }).catch(function () { return false; });
  }

  /* ---------------- 文本识别 ---------------- */
  function recOne(srcCanvas, box) {
    var x = Math.max(0, Math.floor(box.x0)), y = Math.max(0, Math.floor(box.y0));
    var w = Math.max(1, Math.min(srcCanvas.width - x, Math.ceil(box.x1 - box.x0)));
    var h = Math.max(1, Math.min(srcCanvas.height - y, Math.ceil(box.y1 - box.y0)));
    var crop = newCanvas(w, h);
    var cctx = crop.getContext('2d');
    cctx.fillStyle = '#fff'; cctx.fillRect(0, 0, w, h);
    cctx.drawImage(srcCanvas, x, y, w, h, 0, 0, w, h);

    return needsRotate(crop).then(function (rot) {
      var cv = crop;
      if (rot) {
        cv = newCanvas(w, h);
        var c2 = cv.getContext('2d');
        c2.translate(w, h); c2.rotate(Math.PI);
        c2.drawImage(crop, 0, 0);
      }
      var ctx = cv.getContext('2d');
      var rh = REC.H, rw = REC.W;
      var tmp = newCanvas(rw, rh);
      var tctx = tmp.getContext('2d');
      tctx.fillStyle = '#fff'; tctx.fillRect(0, 0, rw, rh);
      tctx.drawImage(cv, 0, 0, rw, rh);
      var data = nchwFromCtx(tctx, rw, rh, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5], true);
      var t = new ort.Tensor('float32', data, [1, 3, rh, rw]);
      var feed = {}; feed[recSess.inputNames[0]] = t;
      return recSess.run(feed).then(function (out) {
        var res = out[recSess.outputNames[0]];
        try {
          var mean = 0;
          for (var z = 0; z < data.length; z += 977) mean += data[z];
          global.__recInfo = { dims: res.dims, inMean: mean / Math.ceil(data.length / 977), inSample: Array.prototype.slice.call(data.slice(0, 6)), outSample: Array.prototype.slice.call(res.data.slice(0, 6)) };
        } catch (e) { }
        return ctcDecode(res.data, res.dims);
      });
    });
  }

  function ctcDecode(data, dims) {
    var T = dims.length >= 2 ? dims[dims.length - 2] : 0;
    var C = dims[dims.length - 1];
    var out = '', confs = [], last = 0;
    for (var t = 0; t < T; t++) {
      var off = t * C, best = 0, bv = -1;
      for (var c = 0; c < C; c++) { var v = data[off + c]; if (v > bv) { bv = v; best = c; } }
      if (best === 0) { last = best; continue; }          /* index 0 = CTC blank */
      if (best === last) { last = best; continue; }        /* 去重 */
      last = best;
      var ch = chars[best];                                 /* 注意：chars[best]，不是 best-1 */
      if (ch == null) continue;
      out += ch; confs.push(bv);
    }
    var conf = confs.length ? confs.reduce(function (a, b) { return a + b; }, 0) / confs.length : 0;
    return { text: out, score: conf };
  }

  /* ---------------- 对外主流程 ---------------- */
  function recognize(imgEl, onProgress) {
    return init().then(function () {
      var W = imgEl.naturalWidth || imgEl.width, H = imgEl.naturalHeight || imgEl.height;
      if (!workCanvas || workCanvas.width !== W || workCanvas.height !== H) workCanvas = newCanvas(W, H);
      var wc = workCanvas.getContext('2d');
      wc.fillStyle = '#fff'; wc.fillRect(0, 0, W, H);
      wc.drawImage(imgEl, 0, 0, W, H);

      if (onProgress) onProgress('检测文字区域…', 0.1);
      return runDet(workCanvas).then(function (det) {
        if (onProgress) onProgress('切分文本行…', 0.35);
        var boxes = detBoxes(det.data, det.W, det.H, W, H);
        if (!boxes.length) return { text: '', lines: [] };
        var results = [];
        var i = 0;
        function next() {
          if (i >= boxes.length) return Promise.resolve();
          var b = boxes[i++];
          if (onProgress) onProgress('识别文字 ' + i + '/' + boxes.length + '…', 0.35 + 0.6 * i / boxes.length);
          return recOne(workCanvas, b).then(function (r) {
            if (r && r.text && r.score >= TEXT_SCORE) {
              results.push({ text: r.text, score: r.score, box: [b.x0, b.y0, b.x1, b.y1] });
            }
            return next();
          });
        }
        return next().then(function () {
          results.sort(function (a, b) { var ay = (a.box[1] + a.box[3]) / 2, by = (b.box[1] + b.box[3]) / 2; if (Math.abs(ay - by) > 12) return ay - by; return a.box[0] - b.box[0]; });
          var text = results.map(function (r) { return r.text; }).join('\n');
          if (onProgress) onProgress('完成', 1);
          return { text: text, lines: results };
        });
      });
    });
  }

  /* 便捷：直接识别一个 Blob/File（内部转 Image） */
  function recognizeBlob(blob, onProgress) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () { res(img); };
      img.onerror = function (e) { try { URL.revokeObjectURL(url); } catch (x) { } rej(e); };
      img.src = url;
    }).then(function (img) { return recognize(img, onProgress); });
  }

  /* 调试：用指定预处理变体跑一次 rec（用于定位输入格式） */
  function recVariant(cropCanvas, variant) {
    var rw = REC.W, rh = REC.H;
    var tmp = newCanvas(rw, rh);
    var tctx = tmp.getContext('2d');
    tctx.fillStyle = '#fff'; tctx.fillRect(0, 0, rw, rh);
    tctx.drawImage(cropCanvas, 0, 0, rw, rh);
    var d = tctx.getImageData(0, 0, rw, rh).data;
    var n = rw * rh;
    var out = new Float32Array(3 * n);
    var isImgNet = (variant === 'rgbimagenet' || variant === 'bgrimagenet');
    var mean = isImgNet ? [0.485, 0.456, 0.406] : [0.5, 0.5, 0.5];
    var std = isImgNet ? [0.229, 0.224, 0.225] : [0.5, 0.5, 0.5];
    var swap = (variant === 'bgr05' || variant === 'bgrimagenet');
    for (var i = 0, p = 0; i < d.length; i += 4, p++) {
      var r = d[i], g = d[i + 1], b = d[i + 2];
      if (swap) { var t = r; r = b; b = t; }
      out[p] = variant === 'raw255' ? r : ((r / 255) - mean[0]) / std[0];
      out[n + p] = variant === 'raw255' ? g : ((g / 255) - mean[1]) / std[1];
      out[2 * n + p] = variant === 'raw255' ? b : ((b / 255) - mean[2]) / std[2];
    }
    var t2 = new ort.Tensor('float32', out, [1, 3, rh, rw]);
    var feed = {}; feed[recSess.inputNames[0]] = t2;
    return recSess.run(feed).then(function (o) {
      var r = o[recSess.outputNames[0]];
      var dec = ctcDecode(r.data, r.dims);
      return { text: dec.text, score: dec.score, data: r.data, dims: r.dims };
    });
  }

  global.MT = global.MT || {};
  global.MT.RapidOCR = {
    init: init, ready: ready, recognize: recognize, recognizeBlob: recognizeBlob,
    isReady: function () { return !!(detSess && recSess && chars); },
    _dbg: function () { return { charsLen: chars ? chars.length : 0, head: chars ? chars.slice(0, 8) : null, hasDet: !!detSess, hasRec: !!recSess, hasCls: !!clsSess }; },
    _recVariant: recVariant,
    _dict: function () { return chars; }
  };
})(window);
