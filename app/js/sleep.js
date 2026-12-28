/* =========================================================================
 * Metamarker - 睡眠模块（纯本地 · 麦克风录音 + 离线分期分析）
 * 交互：点按开始 → 麦克风记录睡眠环境音 → 长按结束 → 自动分期。
 *
 * 关键设计（v1.4 重写）：
 *   睡觉录音长达 6~9 小时，若把整段音频解码成 PCM（8h@44.1k ≈ 5GB Float32）
 *   必然内存溢出，旧版正是因此"分析失败 / 结果失真"。
 *   新版改为：录音过程中用 ScriptProcessorNode 每 2 秒抽取一次声学特征
 *   （能量、过零率、三频段占比、频谱平坦度、谱通量），只保留这条很小的特征序列；
 *   结束时交给 js/sleep-algo.js 做 AASM 30 秒 epoch 分期。
 *   音频以原始 PCM 环形缓冲形式保留最近 ~75 秒；检测到鼾声 / 梦话 / 环境噪声事件时，
 *   截取前后窗口用自研 floatToWav 离线编码成可回放 WAV 片段（不依赖 MediaRecorder），
 *   最多保留 10 条，标记时间点与近似时长，供用户回放试听。
 *
 * 分析为"估算"，基于麦克风环境音的声学代理，非医疗级多导睡眠监测（PSG）。
 * ========================================================================= */
(function (global) {
  'use strict';
  var S = global.MT.store;
  var A = global.MT.SleepAlgo;
  var MIN_MS = 10 * 60 * 1000;        /* 不足 10 分钟无法生成报告 */
  var SAMPLE_SEC = 2;                 /* 特征采样间隔 */
  var CLIP_SEC = 20;                  /* 单段截取窗口（秒）：够听清一段鼾声/梦话，又不占太多空间 */
  var MAX_CLIPS = 10;                 /* 最多保留片段数（用户要求 ≤10） */
  var PCM_KEEP = 75;                  /* 原始 PCM 环形缓冲保留秒数 */

  function ns() { return (global.MT && global.MT.nativeSleep && global.MT.nativeSleep.available) ? global.MT.nativeSleep : null; }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  /* v1.8.2 修复：编辑睡眠标签处直接调 toast() 但本文件从未定义过该局部函数，
   * 导致 "Uncaught TypeError: toast is not a function"（sleep.js:645）。 */
  function toast(m, k) { if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(m, k); }

  /* -------- 片段存储（IndexedDB） -------- */
  var clipsCache = {};
  var IDB_NAME = 'metamarker.audio', IDB_STORE = 'clips';
  function idb() {
    return new Promise(function (res, rej) {
      if (!global.indexedDB) { rej(new Error('no idb')); return; }
      var r = global.indexedDB.open(IDB_NAME, 1);
      r.onupgradeneeded = function () { try { r.result.createObjectStore(IDB_STORE); } catch (e) { } };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function txRun(mode, fn) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(IDB_STORE, mode);
        var out = fn(tx.objectStore(IDB_STORE));
        tx.oncomplete = function () { res(out && out.result !== undefined ? out.result : true); };
        tx.onerror = function () { rej(tx.error); };
      });
    }).catch(function () { return null; });
  }
  function clipSave(id, clips) { return txRun('readwrite', function (st) { return st.put(clips, id); }); }
  function clipLoad(id) {
    return idb().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var rq = tx.objectStore(IDB_STORE).get(id);
        rq.onsuccess = function () { res(rq.result || null); };
        rq.onerror = function () { res(null); };
      });
    }).catch(function () { return null; });
  }
  function clipDelete(id) { return txRun('readwrite', function (st) { return st.delete(id); }); }

  function downloadBlob(blob, name) {
    try {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    } catch (e) { }
  }

  /* -------- 小型 FFT（radix-2，仅用于每 2 秒一次的频谱特征） -------- */
  function fft(re, im) {
    var n = re.length, i, j, k;
    for (i = 1, j = 0; i < n; i++) {
      var bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (var len = 2; len <= n; len <<= 1) {
      var ang = -2 * Math.PI / len, wRe = Math.cos(ang), wIm = Math.sin(ang);
      for (i = 0; i < n; i += len) {
        var cRe = 1, cIm = 0;
        for (k = 0; k < len / 2; k++) {
          var uRe = re[i + k], uIm = im[i + k];
          var vRe = re[i + k + len / 2] * cRe - im[i + k + len / 2] * cIm;
          var vIm = re[i + k + len / 2] * cIm + im[i + k + len / 2] * cRe;
          re[i + k] = uRe + vRe; im[i + k] = uIm + vIm;
          re[i + k + len / 2] = uRe - vRe; im[i + k + len / 2] = uIm - vIm;
          var nRe = cRe * wRe - cIm * wIm; cIm = cRe * wIm + cIm * wRe; cRe = nRe;
        }
      }
    }
  }

  /* ================= 录音状态 ================= */
  var state = {
    recording: false, stream: null, audioCtx: null, analyser: null, proc: null, gain: null,
    startTs: 0, timer: null, raf: null, live: [],
    series: [],                 /* 声学特征序列（分析用的唯一数据源） */
    acc: { n: 0, sum: 0, zcr: 0, prev: 0, startedAt: 0 },
    prevSpec: null,
    clips: [], recentPcm: [], recorder: null, recMime: '',
    clipSeq: 0
  };

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function fmtDur(sec) {
    sec = Math.max(0, Math.round(sec));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    if (h) return h + ' 小时 ' + m + ' 分';
    return m + ' 分 ' + (sec % 60) + ' 秒';
  }
  function pct(n) { return Math.round(n) + '%'; }
  function fmtClock(sec) {
    sec = Math.floor(sec); var m = Math.floor(sec / 60), ss = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
  }

  /* ================= 渲染 ================= */
  function render(container) {
    container.innerHTML =
      '<div class="sleep-wrap">' +
      '  <div class="sleep-card" id="sleep-card">' +
      '    <div class="sleep-moon">🌙</div>' +
      '    <h2 id="sleep-title">今晚睡个好觉</h2>' +
      '    <p class="muted small" id="sleep-sub">点击开始，手机会调用麦克风记录睡眠环境音，全程仅保存在本机。</p>' +
      '    <div class="sleep-timer" id="sleep-timer" hidden>00:00</div>' +
      '    <canvas class="sleep-wave" id="sleep-wave" width="300" height="64" hidden></canvas>' +
      '    <div class="sleep-actions">' +
      '      <button class="sleep-btn" id="sleep-start">开始睡眠</button>' +
      '      <button class="sleep-btn end" id="sleep-end" hidden>长按结束</button>' +
      '    </div>' +
      '    <p class="muted small" id="sleep-note"></p>' +
      '  </div>' +
      '  <div class="row end wrap" style="margin-top:10px"><button class="btn ghost" id="sleep-demo">✨ 生成一份示例睡眠数据</button></div>' +
      '  <div class="sec-label">睡眠档案 <span class="sec-sub" id="sleep-count"></span></div>' +
      '  <div id="sleep-list"></div>' +
      '</div>';
    $('#sleep-start').onclick = start;
    $('#sleep-demo').onclick = demo;
    var end = $('#sleep-end'), lp = null;
    end.addEventListener('pointerdown', function () {
      lp = setTimeout(function () { if (ns()) finishNative(); else finish(); }, 600);
      end.classList.add('pressing');
    });
    var cancel = function () { if (lp) { clearTimeout(lp); lp = null; } end.classList.remove('pressing'); };
    end.addEventListener('pointerup', cancel);
    end.addEventListener('pointerleave', cancel);
    end.addEventListener('pointercancel', cancel);
    renderList();
  }

  /* ================= 录音：Web 路径 ================= */
  function start() {
    if (ns()) { startNative(); return; }
    if (!global.navigator || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      $('#sleep-note').textContent = '当前环境不支持麦克风（需在 https / 应用内运行）。可改在 Windows 版或鸿蒙版中使用。';
      return;
    }
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    }).then(function (stream) {
      state.stream = stream;
      state.audioCtx = new (global.AudioContext || global.webkitAudioContext)();
      var ctx = state.audioCtx;
      var src = ctx.createMediaStreamSource(stream);

      /* 实时波形（仅 UI） */
      state.analyser = ctx.createAnalyser();
      state.analyser.fftSize = 1024;
      src.connect(state.analyser);

      /* 特征提取：ScriptProcessor 在页面转入后台时仍随音频持续回调，
       * 而 setInterval 会被浏览器节流到分钟级，长时录音必须用前者 */
      state.proc = ctx.createScriptProcessor(4096, 1, 1);
      state.acc = { n: 0, sum: 0, zcr: 0, prev: 0, startedAt: 0 };
      state.prevSpec = null;
      state.proc.onaudioprocess = onAudio;
      state.gain = ctx.createGain();
      state.gain.gain.value = 0;
      src.connect(state.proc);
      state.proc.connect(state.gain);
      state.gain.connect(ctx.destination);

      state.series = [];
      state.live = [];
      state.clips = [];
      state.recentPcm = [];
      state.recording = true;
      state.startTs = Date.now();

      $('#sleep-start').hidden = true;
      $('#sleep-end').hidden = false;
      $('#sleep-timer').hidden = false;
      $('#sleep-wave').hidden = false;
      $('#sleep-title').textContent = '正在记录睡眠…';
      $('#sleep-sub').textContent = '麦克风工作中。轻触无用，需"长按"下方按钮结束本次记录。';
      $('#sleep-note').textContent = '';
      tick(); loopMeter();
    }).catch(function (e) {
      $('#sleep-note').textContent = '无法访问麦克风：' + (e && e.message ? e.message : e) + '。请检查系统权限。';
    });
  }

  /* 每 4096 个样点回调一次：累计能量与过零率，满 2 秒产出一条特征 */
  function onAudio(ev) {
    if (!state.recording) return;
    var d = ev.inputBuffer.getChannelData(0);
    var a = state.acc;
    for (var i = 0; i < d.length; i++) {
      var v = d[i];
      a.sum += v * v;
      if (i > 0 && ((a.prev < 0 && v >= 0) || (a.prev >= 0 && v < 0))) a.zcr++;
      a.prev = v;
    }
    a.n += d.length;
    var sr = ev.inputBuffer.sampleRate;
    if (a.n >= sr * SAMPLE_SEC) {
      var rms = Math.sqrt(a.sum / a.n);
      var db = 10 * Math.log10(a.sum / a.n + 1e-20);
      var zcrFrac = a.zcr / a.n;
      pushSample(db, Math.min(1, zcrFrac / 0.25), d, sr, rms);
      a.n = 0; a.sum = 0; a.zcr = 0;
    }
    /* 原始 PCM 环形缓冲：供片段回放（独立于特征序列，彻底不依赖 MediaRecorder） */
    try {
      if (state.recording && d && d.length) {
        state.recentPcm.push({ at: (Date.now() - state.startTs) / 1000, s: d.slice(0) });
        var _cut = (Date.now() - state.startTs) / 1000 - PCM_KEEP;
        while (state.recentPcm.length > 2 && state.recentPcm[0].at < _cut) state.recentPcm.shift();
      }
    } catch (e) { }
  }

  function pushSample(db, zcr, frame, sr, rms) {
    /* 频谱特征：对当前帧末尾的 1024 样点做一次 FFT */
    var N = 1024, re, im, i, k;
    var startIdx = Math.max(0, frame.length - N);
    var spec = new Float32Array(N / 2);
    if (frame.length >= 256) {
      var M = Math.min(N, frame.length - startIdx);
      re = new Float64Array(N); im = new Float64Array(N);
      for (i = 0; i < M; i++) {
        var w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (M - 1 || 1));  /* Hann */
        re[i] = frame[startIdx + i] * w;
      }
      fft(re, im);
      for (k = 0; k < N / 2; k++) spec[k] = re[k] * re[k] + im[k] * im[k];
    }
    var binHz = sr / N;
    var lowP = 0, midP = 0, highP = 0, logSum = 0, sumP = 0, cnt = 0;
    for (k = 1; k < N / 2; k++) {
      var f = k * binHz, p = spec[k];
      if (f < 500) lowP += p; else if (f < 2000) midP += p; else highP += p;
      sumP += p; logSum += Math.log(p + 1e-20); cnt++;
    }
    var tot = lowP + midP + highP || 1e-20;
    var flat = cnt ? Math.exp(logSum / cnt) / (sumP / cnt + 1e-20) : 0.5;
    /* 谱通量：与上一帧的正向功率差（归一化），用于捕捉瞬变 */
    var flux = 0, denom = 0;
    if (state.prevSpec) {
      for (k = 1; k < N / 2; k++) { var dd = spec[k] - state.prevSpec[k]; if (dd > 0) flux += dd; denom += spec[k]; }
      flux = denom > 0 ? Math.min(1, flux / denom) : 0;
    }
    state.prevSpec = spec;

    var t = state.series.length * SAMPLE_SEC;
    state.series.push({
      t: t,
      db: db,
      low: lowP / tot, mid: midP / tot, high: highP / tot,
      flat: Math.max(0, Math.min(1, flat)),
      flux: flux,
      zcr: zcr
    });
    state.live.push(rms);
    if (state.live.length > 120) state.live.shift();
    detectLiveEvent(t);
  }

  /* 录音中的即时事件检测：发现鼾声 / 梦话 / 大声响时保留当前音频片段 */
  var pendingEv = null;
  function detectLiveEvent(t) {
    var s = state.series;
    if (s.length < 3) return;
    var cur = s[s.length - 1];
    var floorDb = cur.db;
    for (var i = 0; i < s.length; i++) if (s[i].db < floorDb) floorDb = s[i].db;
    var over = cur.db - floorDb;
    var tonal = (1 - cur.flat) > 0.55 && (cur.low + cur.mid * 0.5) > 0.55;
    var type = null;
    if (over >= 26) type = 'loud';
    else if (over > 10 && over < 28 && tonal) type = 'snore';
    else if (over > 12 && over < 30 && !tonal && cur.zcr > 0.55) type = 'dream';
    if (!type) { pendingEv = null; return; }
    if (!pendingEv || pendingEv.type !== type) pendingEv = { type: type, from: t };
    /* 事件持续 ≥3 秒后固定，等当前片段录完就保存 */
    if (t - pendingEv.from >= 3 && !pendingEv.saved) {
      pendingEv.saved = true;
      setTimeout(function () { saveClip(type, t); }, CLIP_SEC * 1000 * 0.35);
    }
  }

  /* -------- 片段音频：直接从 ScriptProcessor 已抽取的 PCM 截取事件窗口，离线编码成可回放 WAV --------
   * v1.8.5 重写：不再依赖 MediaRecorder（部分 Android WebView / 鸿蒙环境对 MediaRecorder 支持不稳定，
   * 会静默失败导致 recent 为空、一条片段都存不下来）。改为从原始 PCM 环形缓冲里取事件前后窗口，
   * 用自研 floatToWav 编码为 WAV（无外部依赖），保证每个平台都能真正回放听到。 */
  var CLIP_TYPES = {
    snore: { label: '疑似鼾声', icon: '😴' },
    dream: { label: '疑似梦话', icon: '💬' },
    loud:  { label: '环境噪声', icon: '🌫️' }
  };
  function floatToWav(samples, sr) {
    var n = samples.length, buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
    function ws(o, s) { for (var i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); }
    ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    ws(36, 'data'); dv.setUint32(40, n * 2, true);
    var o = 44;
    for (var i = 0; i < n; i++) { var v = samples[i]; if (v > 1) v = 1; else if (v < -1) v = -1; dv.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7FFF, true); o += 2; }
    return new Blob([buf], { type: 'audio/wav' });
  }
  function saveClip(type, atSec) {
    if (!state.recentPcm.length || state.clips.length >= MAX_CLIPS) return;
    var meta = CLIP_TYPES[type] || { label: '录音片段', icon: '🔊' };
    var lo = atSec - CLIP_SEC * 0.6, hi = atSec + CLIP_SEC * 0.4, picked = [];
    for (var i = 0; i < state.recentPcm.length; i++) {
      var f = state.recentPcm[i];
      if (f.at >= lo && f.at <= hi) picked.push(f.s);
    }
    if (!picked.length) return;
    var sr = (state.audioCtx && state.audioCtx.sampleRate) || 44100, total = 0, k;
    for (k = 0; k < picked.length; k++) total += picked[k].length;
    var merged = new Float32Array(total), off = 0;
    for (k = 0; k < picked.length; k++) { merged.set(picked[k], off); off += picked[k].length; }
    var dur = Math.round(total / sr);
    state.clips.push({
      type: type, label: meta.label,
      startSec: Math.max(0, Math.round(atSec - Math.round(CLIP_SEC * 0.6))),
      durationSec: dur,
      blob: floatToWav(merged, sr)
    });
  }

  function tick() {
    state.timer = setInterval(function () {
      $('#sleep-timer').textContent = fmtClock((Date.now() - state.startTs) / 1000);
    }, 1000);
  }
  function loopMeter() {
    var cv = $('#sleep-wave'); if (!cv) return;
    var ctx = cv.getContext('2d');
    (function frame() {
      if (!state.recording) return;
      drawWave(ctx, cv, state.live);
      state.raf = requestAnimationFrame(frame);
    })();
  }
  function drawWave(ctx, cv, data) {
    var w = cv.width, h = cv.height; ctx.clearRect(0, 0, w, h);
    var grad = ctx.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, '#6f7bd6'); grad.addColorStop(1, '#9b6fd6');
    ctx.strokeStyle = grad; ctx.lineWidth = 2; ctx.beginPath();
    for (var i = 0; i < data.length; i++) {
      var x = data.length > 1 ? i / (data.length - 1) * w : 0, y = h / 2 - data[i] * h * 0.9;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function finish() {
    if (!state.recording) return;
    var durMs = Date.now() - state.startTs;
    state.recording = false;
    clearInterval(state.timer); cancelAnimationFrame(state.raf);
    try { if (state.recorder && state.recorder.state !== 'inactive') state.recorder.stop(); } catch (e) { }
    try { if (state.proc) state.proc.disconnect(); } catch (e) { }
    try { if (state.gain) state.gain.disconnect(); } catch (e) { }
    try { if (state.stream) state.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
    /* v1.9.0：关闭 AudioContext。旧版只停轨道不关上下文，多次睡眠记录后
     * 浏览器/WebView 的音频会话句柄累积（部分 ROM 上限约 32 个后录音失败）。 */
    try { if (state.audioCtx && state.audioCtx.state !== 'closed') state.audioCtx.close(); } catch (e) { }
    state.audioCtx = null; state.proc = null; state.gain = null; state.analyser = null;
    $('#sleep-end').hidden = true; $('#sleep-wave').hidden = true; $('#sleep-timer').hidden = true;
    $('#sleep-title').textContent = '分析睡眠录音中…';
    $('#sleep-sub').textContent = '正在离线分期（Sadeh + 双过程模型），请稍候。';
    setTimeout(function () { complete(durMs, state.series.slice(), state.clips.slice()); }, 60);
  }

  /* -------- 生成报告并入库 -------- */
  function complete(durMs, series, clips) {
    if (durMs < MIN_MS) { showTooShort(durMs); return; }
    var r = A.analyze(series, { durSec: Math.round(durMs / 1000), secPerSample: SAMPLE_SEC });
    if (!r) { $('#sleep-note').textContent = '分析失败：有效录音数据不足。'; resetUI(); return; }
    var report = buildReport(durMs, r, series);
    if (clips && clips.length) {
      clipsCache[report.id] = clips;
      clipSave(report.id, clips);
      report.clipCount = clips.length;
      var ms = { snore: { c: 0, s: 0 }, dream: { c: 0, s: 0 }, noise: { c: 0, s: 0 } };
      clips.forEach(function (c) {
        var d = c.durationSec || CLIP_SEC;
        var k = (c.type === 'snore') ? 'snore' : (c.type === 'dream') ? 'dream' : 'noise';
        ms[k].c++; ms[k].s += d;
      });
      report.snoreCount = ms.snore.c; report.snoreSec = ms.snore.s;
      report.dreamCount = ms.dream.c; report.dreamSec = ms.dream.s;
      report.noiseCount = ms.noise.c; report.noiseSec = ms.noise.s;
    }
    S.addSleep(report);
    resetUI();
    renderList();
    if (report.insufficient) {
      if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast('本次有效睡眠不足 10 分钟，未给出分期结果', 'warn');
    }
  }

  function buildReport(durMs, r, series) {
    var durSec = Math.round(durMs / 1000);
    var evs = A.events(series, r.floorDb);
    var snore = 0, dream = 0;
    evs.forEach(function (e) { if (e.type === 'snore') snore++; else if (e.type === 'dream') dream++; });
    /* 波形缩略：把特征序列的响度降采样成 100 点用于卡片展示 */
    var wave = [];
    if (series && series.length) {
      var dbs = series.map(function (s) { return s.db; });
      var mn = Math.min.apply(null, dbs), mx = Math.max.apply(null, dbs), rg = (mx - mn) || 1;
      for (var i = 0; i < 100; i++) {
        var v = dbs[Math.floor(i / 100 * dbs.length)] || mn;
        wave.push(Math.round((v - mn) / rg * 100) / 100);
      }
    }
    var rep = {
      id: S.uid(),
      start: new Date(Date.now() - durMs).toISOString(),
      end: new Date().toISOString(),
      durationSec: durSec,
      deepPct: Math.round(r.deepPct),
      lightPct: Math.round(r.lightPct),
      remPct: Math.round(r.remPct),
      wakePct: Math.round(r.wakePct),
      efficiency: Math.round(r.efficiency),
      score: r.score,
      noise: r.noise,
      snoreEpisodes: snore,
      dreamEpisodes: dream,
      onsetMin: r.onsetMin == null ? null : Math.round(r.onsetMin),
      wasoMin: Math.round(r.wasoMin),
      awakenings: r.awakenings,
      stages: A.encodeStages(r.stages),
      algo: 'sadeh-webster-borbely',
      insufficient: !!r.insufficient,
      wave: wave,
      summary: buildSummary({
        durSec: durSec, deepPct: r.deepPct, remPct: r.remPct, noise: r.noise,
        snore: snore, dream: dream, onset: r.onsetMin, eff: r.efficiency, score: r.score,
        insufficient: r.insufficient
      })
    };
    return rep;
  }

  function buildSummary(o) {
    if (o.insufficient) {
      return '本次记录到 ' + fmtDur(o.durSec) + '，但有效睡眠不足 10 分钟，无法给出可靠的深睡 / REM 分期。' +
        '请让录音覆盖完整睡眠时段后重试。';
    }
    var s = '本次睡眠约 ' + fmtDur(o.durSec) + '，睡眠效率 ' + pct(o.eff) + '。';
    if (o.deepPct >= 20) s += '深睡充足（' + pct(o.deepPct) + '），身体修复较充分。';
    else if (o.deepPct >= 13) s += '深睡比例正常（' + pct(o.deepPct) + '）。';
    else s += '深睡偏少（' + pct(o.deepPct) + '），建议规律作息、睡前减少屏幕使用。';
    if (o.remPct >= 20) s += 'REM（梦境期）比例正常（' + pct(o.remPct) + '）。';
    else s += 'REM 比例偏低（' + pct(o.remPct) + '），可能与饮酒、熬夜或睡眠不足有关。';
    if (o.onset != null && o.onset > 30) s += '入睡约 ' + Math.round(o.onset) + ' 分钟，偏长，注意睡前放松。';
    if (o.snore > 0) s += '检测到 ' + o.snore + ' 段疑似鼾声，长期打鼾建议关注睡眠呼吸情况。';
    if (o.dream > 0) s += '记录到 ' + o.dream + ' 段类似梦话的语音片段。';
    if (o.noise > 60) s += '环境噪音偏高（' + o.noise + '/100），安静环境更利于深睡。';
    else s += '睡眠环境较安静（噪音 ' + o.noise + '/100）。';
    return s;
  }

  function showTooShort(durMs) {
    $('#sleep-title').textContent = '录音时间太短';
    $('#sleep-sub').textContent = '本次仅 ' + fmtDur(durMs / 1000) + '，不足 10 分钟，无法生成睡眠报告。';
    $('#sleep-note').textContent = '请下次让录音持续至少 10 分钟后再长按结束。';
    resetUI();
  }
  function resetUI() {
    state.startTs = 0; state.series = []; state.live = []; state.clips = []; state.recentPcm = [];
    var b = $('#sleep-start'); if (b) b.hidden = false;
    var t = $('#sleep-title'); if (t) t.textContent = '今晚睡个好觉';
    var s = $('#sleep-sub'); if (s) s.textContent = '点击开始，手机会调用麦克风记录睡眠环境音，全程仅保存在本机。';
    var n = $('#sleep-note'); if (n) n.textContent = '';
  }

  /* ================= 示例数据 ================= */
  function demo() {
    var durMin = 380 + Math.round(Math.random() * 160);
    var durSec = durMin * 60;
    var series = A.synthSeries(durSec, { noise: 20 + Math.round(Math.random() * 30), secPerSample: SAMPLE_SEC });
    var r = A.analyze(series, { durSec: durSec, secPerSample: SAMPLE_SEC });
    if (!r) return;
    /* 手工构造报告（避免复用 buildReport 里的 Date.now 时间基准） */
    var end = new Date(); end.setHours(7, 10 + Math.round(Math.random() * 40), 0, 0);
    var start = new Date(end.getTime() - durSec * 1000);
    var wave = [];
    var dbs = series.map(function (s) { return s.db; });
    var mn = Math.min.apply(null, dbs), mx = Math.max.apply(null, dbs), rg = (mx - mn) || 1;
    for (var i = 0; i < 100; i++) wave.push(Math.round(((dbs[Math.floor(i / 100 * dbs.length)] || mn) - mn) / rg * 100) / 100);
    var rep = buildReport(durSec * 1000, r, series);
    rep.start = start.toISOString(); rep.end = end.toISOString();
    rep.wave = wave;
    /* 演示片段：构造若干带时间标记的示例片段（示例数据无真实音频，仅展示标记 / 回放入口） */
    var demTypes = ['snore', 'dream', 'noise'];
    var demClips = [];
    for (var ci = 0; ci < 7; ci++) {
      var ty = demTypes[ci % 3];
      demClips.push({
        type: ty, label: (CLIP_TYPES[ty] || { label: '录音片段' }).label,
        startSec: Math.floor(Math.random() * Math.max(1, durSec - 120)),
        durationSec: 18, blob: null
      });
    }
    rep.clipCount = demClips.length;
    rep.snoreCount = demClips.filter(function (c) { return c.type === 'snore'; }).length; rep.snoreSec = rep.snoreCount * 18;
    rep.dreamCount = demClips.filter(function (c) { return c.type === 'dream'; }).length; rep.dreamSec = rep.dreamCount * 18;
    rep.noiseCount = demClips.filter(function (c) { return c.type === 'noise'; }).length; rep.noiseSec = rep.noiseCount * 18;
    clipsCache[rep.id] = demClips;
    clipSave(rep.id, demClips);
    rep.demo = true;
    rep.summary = '（示例数据·用于演示）' + rep.summary;
    S.addSleep(rep);
    renderList();
    if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast('已生成一份示例睡眠数据（可删除）', 'ok');
  }

  /* ================= 列表 ================= */
  function renderList() {
    var list = S.sleeps();
    var cnt = $('#sleep-count');
    if (cnt) cnt.textContent = list.length ? list.length + ' 条' : '';
    var host = $('#sleep-list');
    if (!host) return;
    if (!list.length) { host.innerHTML = '<p class="muted small">还没有睡眠记录。点上方按钮，睡前开始一次记录试试。</p>'; return; }
    var h = '';
    /* v1.6.0：近 7 天作息规律度（客观描述，仅供参考） */
    var reg = regularity();
    if (reg) {
      h += '<div class="panel" style="margin-bottom:12px">' +
        '<div class="panel-title">近 7 天作息规律度 <span class="muted small">（仅供参考）</span></div>' +
        '<p class="muted small" style="line-height:1.8">' + esc(reg.text) + '</p></div>';
    }
    list.forEach(function (s) {
      var hasStages = !!s.stages;
      h += '<div class="sleep-report">' +
        '<div class="sr-head"><b>' + esc(new Date(s.start).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })) + '</b>' +
        (s.score != null ? '<span class="sr-score">睡眠评分 <b>' + s.score + '</b></span>' : '') +
        '<button class="btn sm ghost" data-sleeptag="' + s.id + '">🏷 标签</button>' +
        '<button class="btn sm ghost" data-delsleep="' + s.id + '">删除</button></div>' +
        ((s.tags && s.tags.length) ? '<div class="sr-tags">' + s.tags.map(function (t) {
          return '<span class="sr-tag">' + esc(t) + '</span>';
        }).join('') + '</div>' : '') +
        '<div class="sr-stats">' +
        stat('睡眠时长', fmtDur(s.durationSec), '#6f7bd6') +
        stat('深睡 N3', pct(s.deepPct), '#2f5f9e') +
        stat('浅睡 N1+N2', pct(s.lightPct), '#6fa8dc') +
        stat('REM', pct(s.remPct || 0), '#b45f9e') +
        stat('睡眠效率', pct(s.efficiency || 0), '#2f8470') +
        stat('环境噪音', (s.noise || 0) + '/100', '#56b3c9') +
        stat('疑似鼾声', (s.snoreCount != null ? s.snoreCount : (s.snoreEpisodes || 0)) + ' 段 · ' + fmtDur(s.snoreSec || 0), '#e0655f') +
        stat('疑似梦话', (s.dreamCount != null ? s.dreamCount : (s.dreamEpisodes || 0)) + ' 段 · ' + fmtDur(s.dreamSec || 0), '#d99a2b') +
        (s.noiseCount ? stat('环境噪声', s.noiseCount + ' 段 · ' + fmtDur(s.noiseSec || 0), '#56b3c9') : '') +
        '</div>' +
        (hasStages ? '<div class="hypno-wrap"><div class="hypno-legend">' +
          '<span><i style="background:#c9ced6"></i>清醒</span>' +
          '<span><i style="background:#b45f9e"></i>REM</span>' +
          '<span><i style="background:#6fa8dc"></i>浅睡</span>' +
          '<span><i style="background:#2f5f9e"></i>深睡</span>' +
          '</div><canvas class="sr-hypno" id="hyp-' + s.id + '" width="600" height="90"></canvas></div>'
          : '') +
        '<canvas class="sr-wave" id="srw-' + s.id + '" width="300" height="40"></canvas>' +
        '<div class="clips" id="clips-' + s.id + '"></div>' +
        '<p class="muted small sr-sum">' + esc(s.summary) + '</p></div>';
    });
    host.innerHTML = h;
    list.forEach(function (s) {
      try {
        var el = $('#srw-' + s.id);
        if (el && typeof el.getContext === 'function' && s.wave) drawStaticWave(el, s.wave);
      } catch (e) { }
      try {
        var hp = $('#hyp-' + s.id);
        if (hp && typeof hp.getContext === 'function' && s.stages) drawHypnogram(hp, A.decodeStages(s.stages));
      } catch (e) { }
      loadClips(s.id);
    });
    host.querySelectorAll('[data-sleeptag]').forEach(function (b) {
      b.onclick = function () { openTagEditor(b.dataset.sleeptag); };
    });
    host.querySelectorAll('[data-delsleep]').forEach(function (b) {
      b.onclick = function () {
        if (global.confirm('删除这条睡眠记录？')) {
          var id = b.dataset.delsleep;
          S.deleteSleep(id);
          try { delete clipsCache[id]; } catch (e) { }
          clipDelete(id);
          renderList();
        }
      };
    });
  }
  function stat(label, val, color) {
    return '<div class="sr-stat"><b style="color:' + color + '">' + val + '</b><span>' + label + '</span></div>';
  }

  /* =====================================================================
   * v1.6.0：睡眠标签 + 近 7 天作息规律度
   * ===================================================================== */
  var TAG_PRESETS = ['喝咖啡了', '喝茶了', '熬夜', '出差', '运动了', '喝酒了', '午睡过长', '压力大', '换了新环境', '生病服药中'];

  function openTagEditor(id) {
    var s = null;
    S.sleeps().forEach(function (x) { if (x.id === id) s = x; });
    if (!s) return;
    var tags = (s.tags || []).slice();
    var box = $('#modal-box');
    function renderTags() {
      var custom = tags.filter(function (t) { return TAG_PRESETS.indexOf(t) < 0; });
      $('#st-list').innerHTML =
        TAG_PRESETS.map(function (t) {
          var on = tags.indexOf(t) >= 0;
          return '<button class="dz-cat' + (on ? ' on' : '') + '" data-preset="' + esc(t) + '">' + esc(t) + '</button>';
        }).join('') +
        custom.map(function (t) {
          return '<span class="dz-cat on" data-custom="' + esc(t) + '">' + esc(t) +
            ' <b data-cdel="' + esc(t) + '" style="cursor:pointer;margin-left:4px">×</b></span>';
        }).join('');
      ($('#st-list').querySelectorAll('[data-preset]') || []).forEach(function (b) {
        b.onclick = function () {
          var t = b.getAttribute('data-preset');
          if (tags.indexOf(t) >= 0) tags = tags.filter(function (x) { return x !== t; });
          else tags.push(t);
          renderTags();
        };
      });
      ($('#st-list').querySelectorAll('[data-cdel]') || []).forEach(function (b) {
        b.onclick = function (ev) {
          ev.stopPropagation();
          tags = tags.filter(function (x) { return x !== b.getAttribute('data-cdel'); });
          renderTags();
        };
      });
    }
    box.innerHTML =
      '<h3>编辑睡眠标签</h3>' +
      '<p class="muted small">标记当晚的特殊情况（如喝咖啡、熬夜、出差），方便回看睡眠质量时对照。</p>' +
      '<div class="dz-lib-cats" id="st-list"></div>' +
      '<div class="form-row"><label>自定义标签</label>' +
      '<input type="text" id="st-new" placeholder="输入后回车添加" maxlength="12" /></div>' +
      '<div class="row end" style="margin-top:14px">' +
      '<button class="btn ghost" id="st-cancel">取消</button>' +
      '<button class="btn primary" id="st-save">保存</button></div>';
    $('#modal').hidden = false;
    renderTags();
    $('#st-new').onkeydown = function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        var v = ($('#st-new').value || '').trim();
        if (v && tags.indexOf(v) < 0) { tags.push(v); renderTags(); }
        $('#st-new').value = '';
      }
    };
    $('#st-cancel').onclick = function () { $('#modal').hidden = true; };
    $('#st-save').onclick = function () {
      /* 直接改记录对象（store 未提供 updateSleep，走通用路径） */
      var st = S.state();
      for (var i = 0; i < st.sleeps.length; i++) {
        if (st.sleeps[i].id === id) { st.sleeps[i].tags = tags; break; }
      }
      S.save(true);
      $('#modal').hidden = true;
      renderList();
      toast('标签已保存', 'ok');
    };
  }

  /** 近 7 天入睡/起床时间的规律度（客观描述，仅供参考） */
  function regularity() {
    var list = S.sleeps().slice(0, 30);
    if (list.length < 3) return null;
    /* 用最近 7 条有起止时间的记录 */
    var pts = [];
    for (var i = 0; i < list.length && pts.length < 7; i++) {
      var s = list[i];
      if (!s.start || !s.end) continue;
      var st = new Date(s.start), en = new Date(s.end);
      if (isNaN(st) || isNaN(en) || en <= st) continue;
      var bedMin = st.getHours() * 60 + st.getMinutes();
      var wakeMin = en.getHours() * 60 + en.getMinutes();
      /* 跨午夜起床时间（如 1:00 → 7:00） */
      if (wakeMin < bedMin) wakeMin += 1440;
      var mid = (bedMin + wakeMin) / 2;
      if (mid >= 1440) mid -= 1440;
      pts.push({ bed: bedMin, mid: mid, dur: (en - st) / 60000 });
    }
    if (pts.length < 3) return null;
    function sd(arr) {
      var m = arr.reduce(function (a, b) { return a + b; }, 0) / arr.length;
      var v = arr.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / arr.length;
      return { mean: m, sd: Math.sqrt(v) };
    }
    var bed = sd(pts.map(function (p) { return p.bed; }));
    /* 睡眠中点比上床时间更能代表作息相位 */
    var mid = sd(pts.map(function (p) { return p.mid; }));
    var dur = sd(pts.map(function (p) { return p.dur; }));
    function hm(mins) {
      var m = ((Math.round(mins) % 1440) + 1440) % 1440;
      return Math.floor(m / 60) + ':' + pad2(m % 60);
    }
    var parts = [];
    parts.push('近 ' + pts.length + ' 晚平均上床约 ' + hm(bed.mean) +
      '，睡眠中点约 ' + hm(mid.mean) + '，平均时长约 ' + Math.round(dur.mean / 60) + ' 小时。');
    if (mid.sd <= 30) parts.push('入睡时间点比较稳定（波动约 ' + Math.round(mid.sd) + ' 分钟），作息较规律。');
    else if (mid.sd <= 60) parts.push('入睡时间点有一定波动（约 ' + Math.round(mid.sd) + ' 分钟），作息大体规律。');
    else parts.push('入睡时间点波动较大（约 ' + Math.round(mid.sd) + ' 分钟），作息不太规律。');
    if (dur.sd > 60) parts.push('各晚睡眠时长差异明显（波动约 ' + Math.round(dur.sd / 60) + ' 小时）。');
    return { text: parts.join('') + '（数据仅供参考，不构成健康建议。）', midSd: mid.sd, durMean: dur.mean };
  }

  /* -------- 睡眠分期图（hypnogram） -------- */
  /* 按容器实际 CSS 尺寸 × 设备像素比设位图，避免固定 600x90 被 CSS 拉伸变形 / 高 DPI 模糊 */
  function fitCanvas(el) {
    var dpr = Math.max(1, Math.min(3, (global.devicePixelRatio || 1)));
    var w = Math.max(240, Math.round((el.clientWidth || el.parentNode && el.parentNode.clientWidth) || 600));
    var h = Math.max(80, Math.round(el.clientHeight || 90));
    el.width = Math.round(w * dpr);
    el.height = Math.round(h * dpr);
    el.style.width = w + 'px';
    el.style.height = h + 'px';
    var ctx = el.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: w, h: h, ctx: ctx };
  }
  function drawHypnogram(el, stages) {
    if (!stages || !stages.length) return;
    var box = fitCanvas(el), ctx = box.ctx, W = box.w, H = box.h, pad = 4;
    ctx.clearRect(0, 0, W, H);
    var colors = ['#c9ced6', '#6fa8dc', '#2f5f9e', '#b45f9e'];   /* 清醒 / 浅睡 / 深睡 / REM */
    var order = [0, 3, 1, 2];                                     /* 自上而下：清醒 / REM / 浅睡 / 深睡 */
    var rowH = (H - pad * 2) / 4;
    var bw = W / stages.length;
    /* 背景网格 */
    ctx.strokeStyle = 'rgba(128,128,128,0.18)'; ctx.lineWidth = 1;
    for (var g = 0; g <= 4; g++) {
      var y = pad + g * rowH;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    /* 逐 epoch 画阶梯 */
    for (var i = 0; i < stages.length; i++) {
      var lv = order.indexOf(stages[i]);
      if (lv < 0) lv = 0;
      var x = i * bw, y2 = pad + lv * rowH;
      ctx.fillStyle = colors[stages[i]] || '#ccc';
      ctx.fillRect(x, y2, Math.max(0.6, bw), rowH);
    }
  }

  function drawStaticWave(el, wave) {
    var box = fitCanvas(el), ctx = box.ctx, w = box.w, h = box.h;
    ctx.clearRect(0, 0, w, h);
    var grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#6f7bd6'); grad.addColorStop(1, '#9b6fd6');
    ctx.strokeStyle = grad; ctx.lineWidth = 1.5; ctx.beginPath();
    for (var i = 0; i < wave.length; i++) { var x = i / (wave.length - 1) * w, y = h - wave[i] * h * 0.9 - 2; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
  }

  /* -------- 片段回放 -------- */
  var clipIcons = { snore: '😴', dream: '💬', loud: '🌫️', noise: '🌫️' };
  function loadClips(id) {
    var host = $('#clips-' + id);
    if (!host) return;
    var cached = clipsCache[id];
    if (cached && cached.length) { drawClips(host, cached); return; }
    clipLoad(id).then(function (c) {
      if (!c || !c.length) return;
      clipsCache[id] = c;
      var h = $('#clips-' + id);
      if (h) drawClips(h, c);
    });
  }
  function drawClips(host, clips) {
    host.innerHTML = '<div class="clip-head">🎧 录音片段（可回放 / 下载）</div>' +
      clips.map(function (c, i) {
        var url;
        try { url = URL.createObjectURL(c.blob); } catch (e) { url = ''; }
        return '<div class="clip-row">' +
          '<span class="clip-lab">' + (clipIcons[c.type] || '🔊') + ' ' + esc(c.label) + '</span>' +
          '<span class="clip-time">' + fmtClock(c.startSec) + (c.durationSec ? ' <i style="opacity:.6">约' + fmtDur(c.durationSec) + '</i>' : '') + '</span>' +
          (url ? '<audio controls preload="none" src="' + url + '"></audio>' : '<span class="muted small">无法回放</span>') +
          '<button class="btn sm ghost" data-clipdl="' + i + '">下载</button>' +
          '</div>';
      }).join('');
    host.querySelectorAll('[data-clipdl]').forEach(function (b) {
      b.onclick = function () {
        var c = clips[parseInt(b.dataset.clipdl, 10)];
        if (c) downloadBlob(c.blob, '睡眠片段_' + (c.label || '') + '_' + c.startSec + 's.webm');
      };
    });
  }

  /* ================= 原生壳层（鸿蒙 / Android） ================= */
  function startNative() {
    state.startTs = Date.now();
    state.recording = true;
    state.series = []; state.live = [];
    $('#sleep-start').hidden = true;
    $('#sleep-end').hidden = false;
    $('#sleep-timer').hidden = false;
    $('#sleep-wave').hidden = false;
    $('#sleep-title').textContent = '正在记录睡眠…';
    $('#sleep-sub').textContent = '麦克风工作中（原生录音）。轻触无用，需"长按"下方按钮结束本次记录。';
    $('#sleep-note').textContent = '';
    tick();
    ns().start();
  }
  function finishNative() {
    if (!state.recording) return;
    state.recording = false;
    clearInterval(state.timer);
    $('#sleep-end').hidden = true; $('#sleep-wave').hidden = true; $('#sleep-timer').hidden = true;
    $('#sleep-title').textContent = '分析睡眠录音中…';
    $('#sleep-sub').textContent = '正在离线分期，请稍候。';
    ns().stop();
  }
  /* 原生侧按固定频率回传电平：构造特征序列（仅有能量信息时其余特征取中性值） */
  function onNativeLevel(rms, meta) {
    if (!state.recording) return;
    state.live.push(rms); if (state.live.length > 120) state.live.shift();
    var db = 10 * Math.log10(Math.max(1e-10, rms * rms));
    state.series.push({
      t: state.series.length * SAMPLE_SEC,
      db: db,
      low: (meta && meta.low) || 0.45,
      mid: (meta && meta.mid) || 0.32,
      high: (meta && meta.high) || 0.23,
      flat: (meta && meta.flat) || 0.5,
      flux: (meta && meta.flux) || 0,
      zcr: (meta && meta.zcr) || 0.4
    });
    var cv = $('#sleep-wave'); if (!cv) return;
    drawWave(cv.getContext('2d'), cv, state.live);
  }
  function onNativeStopped(durationMs) {
    var dur = durationMs || (Date.now() - state.startTs);
    complete(dur, state.series.slice(), []);
  }
  function onNativeError(msg) {
    state.recording = false; clearInterval(state.timer);
    $('#sleep-end').hidden = true; $('#sleep-wave').hidden = true; $('#sleep-timer').hidden = true;
    $('#sleep-note').textContent = '原生录音失败：' + (msg || '未知错误');
    resetUI();
  }
  /* 原生侧若已完成分期，可直接回传报告 JSON */
  function onNativeReport(jsonStr) {
    var report = null;
    try { report = (typeof jsonStr === 'string') ? JSON.parse(jsonStr) : jsonStr; } catch (e) { report = null; }
    if (!report) { $('#sleep-note').textContent = '分析结果解析失败'; resetUI(); return; }
    if ((report.durationSec || 0) * 1000 < MIN_MS) { showTooShort((report.durationSec || 0) * 1000); return; }
    if (!report.id) report.id = S.uid();
    S.addSleep(report); resetUI(); renderList();
  }

  global.MT = global.MT || {};
  global.MT.Sleep = {
    render: render, renderList: renderList, regularity: regularity,
    _onLevel: onNativeLevel, _onStopped: onNativeStopped,
    _onReport: onNativeReport, _onError: onNativeError,
    _algo: A
  };
})(window);
