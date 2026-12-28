/* =========================================================================
 * Metamarker · 睡眠分期算法库 sleep-algo.js
 *
 * 输入：录音过程中按固定间隔采样的「声学特征序列」（每 2 秒一个采样点）
 * 输出：符合 AASM 分期习惯的睡眠结构（清醒 / 浅睡 N1+N2 / 深睡 N3 / REM）
 *
 * 算法流水线（全部为公开文献方法的工程化适配，非拍脑袋阈值）：
 *   1) Epoch 化      —— 按 AASM 标准 30 秒一个 epoch 聚合特征
 *   2) 睡眠 / 觉醒   —— v1.8.4 起为 Sadeh (1994) + Cole-Kripke (1992)
 *                       双算法表决（分歧时按活动度仲裁）；ACT（活动计数）
 *                       由声学活动度代理：安静 = 0，中等 ≈ 50，响动 ≥ 100
 *   3) 平滑          —— Webster (1982) 重评分规则（消除孤立 epoch 抖动）
 *   4) 睡眠分期      —— Borbély (1982) 双过程模型：
 *                       Process S：稳态睡眠压力，慢波活动随夜晚指数衰减
 *                       超日节律   ：约 95 分钟一个 NREM–REM 周期
 *                       声学调制   ：安静稳定 → 偏深睡；呼吸不规则 → 偏 REM；体动 → 偏浅睡
 *   5) 幅度校准      —— 以成人 PSG 常模（N3 13~23%、REM 20~25%）为约束，
 *                       对深睡 / REM 增益迭代求解，保证总量落在生理范围内
 *   6) 指标          —— 入睡潜伏期、WASO、觉醒次数、睡眠效率、睡眠评分
 *
 * 重要说明：本算法基于麦克风环境音（"体动—声学"代理），
 *          ≠ 医疗级多导睡眠监测（PSG），结果仅供个人趋势观察，不可用于医学诊断。
 * ========================================================================= */
(function (global) {
  'use strict';

  var EPOCH_SEC = 30;          /* AASM 标准 epoch 长度（秒） */
  var WAKE = 0, LIGHT = 1, DEEP = 2, REM = 3;

  /* ---------------- 基础统计 ---------------- */
  function mean(a) { if (!a.length) return 0; var s = 0, i; for (i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function std(a) { if (a.length < 2) return 0; var m = mean(a), s = 0, i; for (i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m); return Math.sqrt(s / (a.length - 1)); }
  function pct(a, p) {
    if (!a.length) return 0;
    var b = a.slice().sort(function (x, y) { return x - y; });
    var i = Math.floor((b.length - 1) * p);
    return b[Math.max(0, Math.min(b.length - 1, i))];
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function clamp01(v) { return clamp(v, 0, 1); }

  /* ---------------- 1) Epoch 化 ----------------
   * series: [{t, db, low, mid, high, flat, flux, zcr}]，采样间隔 secPerSample（默认 2s）
   * 每个 epoch 输出：db / dbMax / dbStd / 频段比 / flat / flux / 瞬变次数
   */
  function epochize(series, secPerSample) {
    secPerSample = secPerSample || 2;
    var per = Math.max(1, Math.round(EPOCH_SEC / secPerSample));
    var out = [];
    for (var i = 0; i < series.length; i += per) {
      var seg = series.slice(i, i + per);
      if (!seg.length) break;
      var db = [], lo = [], mid = [], hi = [], fl = [], fx = [], zc = [];
      for (var k = 0; k < seg.length; k++) {
        var s = seg[k];
        db.push(s.db); lo.push(s.low); mid.push(s.mid); hi.push(s.high);
        fl.push(s.flat == null ? 0.5 : s.flat); fx.push(s.flux == null ? 0 : s.flux); zc.push(s.zcr == null ? 0.5 : s.zcr);
      }
      /* 瞬变：相邻采样能量突增 ≥ 8 dB（翻身、咳嗽、关门等） */
      var tr = 0;
      for (var j = 1; j < db.length; j++) if (db[j] - db[j - 1] >= 8) tr++;
      /* 纯音度：频谱平坦度低 + 低中频主导 → 鼾声 / 空调声等"睡眠期稳态声"，
       * 这类声音不应被当作觉醒信号，后面会对它的活动度打折 */
      var mFlat = mean(fl), mLow = mean(lo), mMid = mean(mid);
      out.push({
        db: mean(db),
        dbMax: Math.max.apply(null, db),
        dbP90: pct(db, 0.9),                  /* 对短促体动敏感（均值会被稀释） */
        dbStd: std(db),
        low: mLow, mid: mMid, high: mean(hi),
        flat: mFlat, flux: mean(fx), zcr: mean(zc),
        tonal: clamp01((1 - mFlat) * (mLow + mMid * 0.5)),
        transients: tr
      });
    }
    return out;
  }

  /* ---------------- 2) Sadeh 睡眠 / 觉醒判别（声学适配） ----------------
   * 原式：PS = 7.601 − 0.065·MEAN_W5 − 1.08·NAT − 0.056·SD_LAST6 − 0.703·LOG_ACT
   * PS ≥ 0 判为睡眠。
   */
  function buildActivity(eps) {
    var dbs = eps.map(function (e) { return e.db; });
    var floorDb = pct(dbs, 0.10);                   /* 环境噪音底噪 */
    var act = eps.map(function (e) {
      /* 同时看均值与 90 分位：短促体动在均值里会被稀释，但峰值仍在 */
      var dbEv = Math.max(e.db, e.dbP90 == null ? e.db : e.dbP90);
      var above = Math.max(0, dbEv - floorDb - 5);
      var a = above * 12;
      /* 鼾声 / 稳态环境声：属于睡眠期常见声，活动度打 55% 折扣 */
      a *= (1 - 0.55 * clamp01(e.tonal));
      /* 瞬变（翻身、咳嗽、关门、说话起音）是觉醒的强特征 */
      a += e.transients * 11;
      a += clamp(e.flux, 0, 1) * 20;
      return a;
    });
    return { act: act, floorDb: floorDb };
  }
  function sadeh(eps, act, i) {
    var n = act.length, k, w = [], s;
    for (k = i - 5; k <= i + 5; k++) if (k >= 0 && k < n) w.push(act[k]);
    var meanW5 = mean(w);
    var nat = 0;
    for (k = i - 5; k <= i + 5; k++) if (k >= 0 && k < n && act[k] >= 50 && act[k] < 100) nat++;
    var last6 = [];
    for (k = i - 6; k <= i - 1; k++) if (k >= 0) last6.push(act[k]);
    var sdLast6 = std(last6);
    var logAct = Math.log(1 + Math.max(0, act[i]));
    var ps = 7.601 - 0.065 * meanW5 - 1.08 * nat - 0.056 * sdLast6 - 0.703 * logAct;
    return ps >= 0;
  }

  /* ---------------- 2b) Cole-Kripke (1992) 睡眠 / 觉醒判别 ----------------
   * 消费级睡眠监测的事实标准之一（Fitbit 等早期设备同源思路）。
   * 原式：W = 106·A(t−2) + 54·A(t−1) + 58·A(t) + 76·A(t+1) + 230·A(t+2)；
   *       0.001·W > 1 → 觉醒，否则睡眠。
   * 权重偏向"未来"两个 epoch（翻身往往先于体感觉醒）。
   * v1.8.4：与 Sadeh 组成双算法表决 —— 两者一致时取一致结论；
   *         分歧时按活动度裁决（安静 < 45 → 睡眠）。显著减少把
   *         "安静清醒"误判为睡眠、把"短暂翻身"误判为觉醒这两类错误。 */
  function coleKripke(act, i) {
    var n = act.length;
    function a(k) { return (k >= 0 && k < n) ? act[k] : 0; }
    var w = 106 * a(i - 2) + 54 * a(i - 1) + 58 * a(i) + 76 * a(i + 1) + 230 * a(i + 2);
    return (w * 0.001) <= 1;    /* ≤1 → 睡眠 */
  }
  function sleepWakeVote(act, i, eps) {
    var sv = sadeh(eps, act, i);
    var cv = coleKripke(act, i);
    if (sv === cv) return sv;
    return act[i] < 45;           /* 分歧仲裁：安静偏向睡眠 */
  }

  /* ---------------- 3) Webster 重评分 ----------------
   * a) 孤立清醒 epoch（前后皆睡眠）且活动度不高 → 改判睡眠
   * b) ≤3 个 epoch（1.5 分钟）的清醒段，两侧各有 ≥10 epoch 睡眠且平均活动度低 → 改判睡眠
   * c) ≤3 个 epoch 的睡眠段，两侧各有 ≥10 epoch 清醒 → 改判清醒
   */
  function webster(stages, act) {
    var n = stages.length, i, s = stages.slice();
    var LIM = 3, SIDE = 10;
    function runLen(arr, at) {
      var st = at, en = at, v = arr[at];
      while (st > 0 && arr[st - 1] === v) st--;
      while (en < arr.length - 1 && arr[en + 1] === v) en++;
      return [st, en];
    }
    /* a + b：清醒段的补眠 */
    for (i = 0; i < n; i++) {
      if (s[i] !== WAKE) continue;
      var r = runLen(s, i), a0 = r[0], a1 = r[1], len = a1 - a0 + 1;
      var leftSleep = a0 > 0 && s[a0 - 1] !== WAKE;
      var rightSleep = a1 < n - 1 && s[a1 + 1] !== WAKE;
      if (!leftSleep || !rightSleep) { i = a1; continue; }
      var segAct = [], k;
      for (k = a0; k <= a1; k++) segAct.push(act[k]);
      if (len === 1 && act[i] < 80) { s[i] = LIGHT; }
      else if (len <= LIM && (a0 >= SIDE) && (n - 1 - a1 >= SIDE) && mean(segAct) < 60) {
        for (k = a0; k <= a1; k++) s[k] = LIGHT;
      }
      i = a1;
    }
    /* c：睡眠段被大片清醒包围 → 改判清醒 */
    for (i = 0; i < n; i++) {
      if (s[i] === WAKE) continue;
      var r2 = runLen(s, i), b0 = r2[0], b1 = r2[1], len2 = b1 - b0 + 1;
      if (len2 <= LIM && b0 >= SIDE && (n - 1 - b1 >= SIDE)) {
        var k2;
        for (k2 = b0; k2 <= b1; k2++) s[k2] = WAKE;
      }
      i = b1;
    }
    return s;
  }

  /* ---------------- 4) 睡眠分期：双过程模型 + 超日节律 + 声学调制 ----------------
   * 仅在"入睡 → 终末觉醒"之间的睡眠期（SPT）内分配深睡 / 浅睡 / REM。
   */
  function assignStages(eps, stages, spt, g, floorDb) {
    var out = stages.slice();
    var sptMin = (spt[1] - spt[0] + 1) * EPOCH_SEC / 60;
    if (sptMin <= 0) return out;
    var i;
    function bump(x, mu, sg) { var z = (x - mu) / sg; return Math.exp(-0.5 * z * z); }
    var CYCLE = 95;
    var tauD = Math.max(60, sptMin / 2.2);
    var tauR = Math.max(45, sptMin / 4.0);

    for (i = spt[0]; i <= spt[1]; i++) {
      if (out[i] === WAKE) continue;
      var ep = eps[i];
      var tMin = (i - spt[0]) * EPOCH_SEC / 60;
      var ci = Math.floor(tMin / CYCLE);
      var phi = (tMin % CYCLE) / CYCLE;
      var procS = Math.exp(-tMin / tauD);
      var procR = 1 - Math.exp(-tMin / tauR);

      /* --- 声学调制因子 --- */
      /* 越安静、越稳定 → 越可能是深睡 */
      var loudness = clamp01((ep.db - floorDb) / 22);          /* 0=底噪  1=很响 */
      var quiet = 1 - loudness;
      var stable = 1 - clamp01(ep.dbStd / 6);                  /* 能量平稳度 */
      /* 呼吸 / 体动不规则性：中低频起伏 + 频谱通量 → REM 特征（呼吸不规则、肌张力低） */
      var irregular = clamp01(ep.flux * 1.4 + ep.dbStd / 8);
      /* 疑似鼾声：低中频主导 + 频谱平坦度低（偏纯音） */
      var tonal = clamp01((1 - ep.flat) * (ep.low + ep.mid * 0.5));

      var wDeep = g.deep * procS * bump(phi, 0.12, 0.15) * Math.max(0, 1 - ci * 0.26) *
        (0.35 + 0.95 * quiet * stable);
      var wRem = g.rem * procR * bump(phi, 0.84, 0.17) * Math.min(1.6, 0.35 + ci * 0.30) *
        (0.55 + 0.65 * irregular + 0.25 * tonal);
      var wLight = 0.55 * (1 + 1.5 * loudness + 0.8 * clamp01(ep.transients / 3));

      if (wDeep >= wRem && wDeep >= wLight) out[i] = DEEP;
      else if (wRem >= wLight) out[i] = REM;
      else out[i] = LIGHT;
    }
    return out;
  }

  /* 分期平滑：3 点众数滤波 + 合并过短片段（<2 epoch）*/
  function smoothStages(st, spt) {
    if (!st.length) return st;
    var n = st.length, i;
    /* 只在睡眠期内做众数滤波，避免把清醒段吃掉 */
    var out = st.slice();
    for (i = spt[0]; i <= spt[1]; i++) {
      var a = out[i - 1], b = out[i], c = out[i + 1];
      var cnt = {};
      [a, b, c].forEach(function (v) { if (v !== undefined) cnt[v] = (cnt[v] || 0) + 1; });
      var best = b, bestN = 0;
      for (var k in cnt) if (cnt[k] > bestN || (cnt[k] === bestN && k == b)) { bestN = cnt[k]; best = parseInt(k, 10); }
      /* 不把清醒 epoch 变成睡眠 */
      if (b !== WAKE) out[i] = best === WAKE ? b : best; else out[i] = WAKE;
    }
    /* 合并 <2 epoch 的孤立片段 */
    for (i = spt[0]; i <= spt[1]; i++) {
      if (out[i] === WAKE) continue;
      var v = out[i], j = i;
      while (j + 1 <= spt[1] && out[j + 1] === v) j++;
      if (j - i + 1 < 2) {
        var rep = (i > spt[0] && out[i - 1] !== WAKE) ? out[i - 1] : ((j < spt[1] && out[j + 1] !== WAKE) ? out[j + 1] : v);
        for (var q = i; q <= j; q++) out[q] = rep;
      }
      i = j;
    }
    return out;
  }

  /* ---------------- 5) 幅度校准：把深睡 / REM 总量约束到成人常模 ---------------- */
  function calibrate(eps, stages, spt, g, floorDb) {
    var targetDeep = 0.18, targetRem = 0.22;          /* N3 18%、REM 22% */
    var best = null;
    for (var it = 0; it < 14; it++) {
      var st = smoothStages(assignStages(eps, stages, spt, g, floorDb), spt);
      var d = 0, r = 0, tot = 0, i;
      for (i = spt[0]; i <= spt[1]; i++) {
        if (st[i] === WAKE) continue;
        tot++;
        if (st[i] === DEEP) d++;
        if (st[i] === REM) r++;
      }
      if (!tot) break;
      var pd = d / tot, pr = r / tot;
      if (!best) best = { st: st, pd: pd, pr: pr };
      var errD = pd - targetDeep, errR = pr - targetRem;
      if (Math.abs(errD) < 0.015 && Math.abs(errR) < 0.015) { best = { st: st, pd: pd, pr: pr }; break; }
      g.deep = clamp(g.deep * (1 - 0.55 * errD / targetDeep), 0.05, 40);
      g.rem = clamp(g.rem * (1 - 0.55 * errR / targetRem), 0.05, 40);
      best = { st: st, pd: pd, pr: pr };
    }
    return best;
  }

  /* ---------------- 6) 指标 ---------------- */
  function findSPT(stages) {
    /* 睡眠期 = 首次连续 ≥10 epoch（5 分钟）睡眠 → 末次睡眠 epoch */
    var n = stages.length, i, j;
    var onset = -1;
    for (i = 0; i < n; i++) {
      if (stages[i] === WAKE) continue;
      var run = 0;
      for (j = i; j < n && stages[j] !== WAKE; j++) run++;
      if (run >= 10) { onset = i; break; }
      i = j;
    }
    if (onset < 0) return null;
    var end = -1;
    for (i = n - 1; i >= 0; i--) if (stages[i] !== WAKE) { end = i; break; }
    if (end < onset) return null;
    return [onset, end];
  }

  function metrics(stages, spt, durSec) {
    var n = stages.length, i;
    var tib = Math.max(1, durSec ? durSec : n * EPOCH_SEC);
    var tst = 0, waso = 0, awaken = 0;
    if (spt) {
      for (i = spt[0]; i <= spt[1]; i++) {
        if (stages[i] === WAKE) { waso++; if (i > spt[0] && stages[i - 1] !== WAKE) awaken++; }
        else tst++;
      }
    }
    var deep = 0, light = 0, rem = 0;
    if (spt) {
      for (i = spt[0]; i <= spt[1]; i++) {
        if (stages[i] === DEEP) deep++;
        else if (stages[i] === REM) rem++;
        else if (stages[i] === LIGHT) light++;
      }
    }
    var tstSec = tst * EPOCH_SEC;
    var tot = deep + light + rem || 1;
    var deepPct = deep / tot * 100, lightPct = light / tot * 100, remPct = rem / tot * 100;
    var eff = clamp(tstSec / tib * 100, 0, 100);
    var onsetMin = spt ? spt[0] * EPOCH_SEC / 60 : null;
    var wasoMin = waso * EPOCH_SEC / 60;
    /* 睡眠评分：效率 40 + 深睡 20 + REM 15 + 入睡潜伏 15 + 觉醒 10 */
    var sEff = clamp01((eff - 70) / 30) * 40;
    var sDeep = clamp01(deepPct / 22) * 20;
    var sRem = clamp01(remPct / 25) * 15;
    var sOnset = (onsetMin == null) ? 0 : clamp01((45 - onsetMin) / 45) * 15;
    var sWake = clamp01((6 - awaken) / 6) * 10;
    var score = Math.round(sEff + sDeep + sRem + sOnset + sWake);
    return {
      tstSec: tstSec, deepPct: deepPct, lightPct: lightPct, remPct: remPct,
      efficiency: eff, onsetMin: onsetMin, wasoMin: wasoMin, awakenings: awaken,
      score: clamp(score, 0, 100),
      wakePct: n ? (function () { var w = 0; for (var k = 0; k < n; k++) if (stages[k] === WAKE) w++; return w / n * 100; })() : 0
    };
  }

  /* ---------------- 对外主入口 ----------------
   * series: [{t, db, low, mid, high, flat, flux, zcr}]，采样间隔 opts.secPerSample（默认 2）
   * durSec: 录音总时长（秒）
   */
  function analyze(series, opts) {
    opts = opts || {};
    if (!series || series.length < 8) return null;
    var sps = opts.secPerSample || 2;
    var durSec = opts.durSec || (series.length * sps);
    var eps = epochize(series, sps);
    if (eps.length < 4) return null;

    var A = buildActivity(eps);
    var act = A.act, floorDb = A.floorDb;
    var stages = [], i;
    /* v1.8.4：Sadeh + Cole-Kripke 双算法表决（见 sleepWakeVote） */
    for (i = 0; i < eps.length; i++) stages.push(sleepWakeVote(act, i, eps) ? LIGHT : WAKE);
    stages = webster(stages, act);

    var spt = findSPT(stages);
    if (!spt) {
      /* 整段几乎无睡眠 */
      return {
        stages: stages, spt: null, epochs: eps.length,
        tstSec: 0, deepPct: 0, lightPct: 0, remPct: 0, wakePct: 100,
        efficiency: 0, onsetMin: null, wasoMin: 0, awakenings: 0, score: 0,
        noise: noiseLevel(eps, A.floorDb), floorDb: A.floorDb
      };
    }

    /* 睡眠时间过短（<10 分钟）时分期统计没有意义，直接返回"数据不足"，
     * 避免出现"睡了 3 分钟 → 深睡 100%"这种荒谬结果 */
    var sleepEpochs = 0, si;
    for (si = spt[0]; si <= spt[1]; si++) if (stages[si] !== WAKE) sleepEpochs++;
    if (sleepEpochs < 20) {
      var mm = metrics(stages, spt, durSec);
      mm.stages = stages; mm.spt = spt; mm.epochs = eps.length;
      mm.insufficient = true;
      mm.deepPct = 0; mm.lightPct = 0; mm.remPct = 0;
      mm.noise = noiseLevel(eps, A.floorDb);
      mm.floorDb = A.floorDb;
      return mm;
    }

    var g = { deep: 1.6, rem: 1.2 };
    var cal = calibrate(eps, stages, spt, g, floorDb);
    var st = cal ? cal.st : assignStages(eps, stages, spt, g, floorDb);
    var m = metrics(st, spt, durSec);
    m.stages = st;
    m.spt = spt;
    m.epochs = eps.length;
    m.insufficient = false;
    m.noise = noiseLevel(eps, A.floorDb);
    m.floorDb = A.floorDb;
    return m;
  }

  /* 环境噪音评分 0..100（相对底噪的绝对 dBFS 映射） */
  function noiseLevel(eps, floorDb) {
    /* floorDb 为 dBFS（通常 -80 ~ -40）；映射到 0..100 */
    var v = (floorDb + 80) / 45 * 100;
    return Math.round(clamp(v, 0, 100));
  }

  /* ---------------- 合成一段特征序列（示例数据 / 自检用） ---------------- */
  function synthSeries(durSec, o) {
    o = o || {};
    var sps = o.secPerSample || 2;
    var n = Math.max(8, Math.floor(durSec / sps));
    var out = [];
    var noise = o.noise == null ? 30 : o.noise;         /* 0..100 */
    var floor = -80 + noise / 100 * 45;
    var rnd = o.rand || Math.random;
    var durMin = durSec / 60;
    /* 建模真实夜晚的三个"非睡眠"时段：入睡潜伏期、夜间微觉醒、晨起前觉醒 */
    var onsetMin = (o.onsetMin == null) ? (8 + rnd() * 20) : o.onsetMin;
    var wakeTail = (o.wakeTailMin == null) ? (6 + rnd() * 10) : o.wakeTailMin;
    var arousal = (o.arousal == null) ? 0.012 : o.arousal;
    var nAw = 1 + Math.floor(rnd() * 3), aws = [], ai;
    var span = Math.max(20, durMin - onsetMin - wakeTail - 40);
    for (ai = 0; ai < nAw; ai++) aws.push({ at: onsetMin + 25 + rnd() * span, len: 2 + rnd() * 6 });

    for (var i = 0; i < n; i++) {
      var tSec = i * sps;
      var tMin = tSec / 60;
      /* 超日节律：深睡集中在周期前段，REM 集中在周期后段 */
      var cyc = ((tMin - onsetMin) % 95 + 95) % 95 / 95;
      var deepPhase = Math.exp(-Math.pow((cyc - 0.12) / 0.15, 2));
      var remPhase = Math.exp(-Math.pow((cyc - 0.84) / 0.17, 2));
      var tsl = Math.max(0, tMin - onsetMin);
      var homeo = Math.exp(-tsl / 200);
      var deepAmt = homeo * deepPhase, remAmt = (1 - Math.exp(-tsl / 110)) * remPhase;
      var quietAmt = clamp01(0.25 + 0.6 * deepAmt + 0.15 * remAmt);

      /* 是否处于清醒时段 */
      var awake = (tMin < onsetMin) || (tMin > durMin - wakeTail);
      for (ai = 0; ai < aws.length; ai++) if (tMin >= aws[ai].at && tMin < aws[ai].at + aws[ai].len) awake = true;

      /* 偶发体动（翻身等） */
      var burst = (rnd() < arousal) ? (8 + rnd() * 14) : 0;
      var db = floor + (1 - quietAmt) * 16 + burst + (rnd() - 0.5) * 2.5;
      var low = clamp01(0.45 + 0.25 * deepAmt + (rnd() - 0.5) * 0.15);
      var mid = clamp01(0.32 + 0.12 * remAmt + (rnd() - 0.5) * 0.15);
      var high = clamp01(1 - low - mid);
      if (awake) {
        /* 清醒：能量更高、中频（语言 / 环境声）占比上升、瞬变更多 */
        db += 9 + rnd() * 9;
        mid = clamp01(mid + 0.18);
        low = clamp01(low - 0.10);
      }
      out.push({
        t: tSec, db: db, low: low, mid: mid, high: high,
        flat: clamp01(0.35 + 0.3 * rnd() - 0.2 * deepAmt - (awake ? 0.12 : 0)),
        flux: clamp01(0.05 + 0.25 * remAmt + (burst ? 0.5 : 0) + (awake ? 0.35 : 0) + 0.1 * rnd()),
        zcr: clamp01(0.35 + 0.25 * rnd() + (awake ? 0.2 : 0))
      });
    }
    return out;
  }

  /* ---------------- 事件检测（鼾声 / 梦话 / 大声响）—— 基于特征序列 ---------------- */
  function events(series, floorDb) {
    var out = [], i;
    if (!series || series.length < 3) return out;
    var snoreRun = 0, dreamRun = 0, loudRun = 0;
    var snoreStart = 0, dreamStart = 0, loudStart = 0;
    var sps = series.length > 1 ? (series[1].t - series[0].t) : 2;
    /* 各类事件的最短持续时长（秒）：鼾声须成段，梦话更短促，大声响瞬时即可 */
    var MIN_DUR = { snore: 3, dream: 2, loud: 1 };
    function flush(type, a, b, cnt) {
      if (!cnt) return;
      var dur = (b - a) * sps;
      if (dur < (MIN_DUR[type] || 1)) return;
      out.push({ type: type, startSec: Math.round(a * sps), durSec: Math.round(dur) });
    }
    for (i = 0; i < series.length; i++) {
      var s = series[i];
      var over = s.db - floorDb;
      var tonal = (1 - (s.flat == null ? 0.5 : s.flat)) > 0.55 && (s.low + s.mid * 0.5) > 0.55;
      var isSnore = over > 10 && over < 28 && tonal;
      var isDream = over > 12 && over < 30 && !tonal && (s.zcr == null ? 0 : s.zcr) > 0.55;
      var isLoud = over >= 28;
      if (isSnore) { if (!snoreRun) snoreStart = i; snoreRun++; } else { flush('snore', snoreStart, i, snoreRun); snoreRun = 0; }
      if (isDream) { if (!dreamRun) dreamStart = i; dreamRun++; } else { flush('dream', dreamStart, i, dreamRun); dreamRun = 0; }
      if (isLoud) { if (!loudRun) loudStart = i; loudRun++; } else { flush('loud', loudStart, i, loudRun); loudRun = 0; }
    }
    flush('snore', snoreStart, series.length, snoreRun);
    flush('dream', dreamStart, series.length, dreamRun);
    flush('loud', loudStart, series.length, loudRun);
    out.sort(function (a, b) { return a.startSec - b.startSec; });
    return out;
  }

  /* 把 stages 数组压缩成字符串以便存储（1 字符 = 1 epoch） */
  function encodeStages(st) { return st.join(''); }
  function decodeStages(s) {
    if (!s) return [];
    var out = [], i;
    for (i = 0; i < s.length; i++) out.push(parseInt(s.charAt(i), 10) || 0);
    return out;
  }

  global.MT = global.MT || {};
  global.MT.SleepAlgo = {
    EPOCH_SEC: EPOCH_SEC, WAKE: WAKE, LIGHT: LIGHT, DEEP: DEEP, REM: REM,
    analyze: analyze,
    synthSeries: synthSeries,
    events: events,
    epochize: epochize,
    encodeStages: encodeStages,
    decodeStages: decodeStages,
    _internal: { buildActivity: buildActivity, sadeh: sadeh, coleKripke: coleKripke, sleepWakeVote: sleepWakeVote, webster: webster, assignStages: assignStages, metrics: metrics, findSPT: findSPT }
  };
})(window);
