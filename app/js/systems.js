/* =========================================================================
 * MetaboTrack - 人体系统 / 身体档案模型
 * 把指标映射到人体系统，支撑"人体结构图 + 各系统档案"功能。
 * 仅做本地记录与展示，不提供任何医学诊断。
 * ========================================================================= */
(function (global) {
  'use strict';

  /* 10 大系统（顺序即图中从上到下的排列） */
  var SYSTEMS = [
    { id: 'nervous',    name: '神经系统',     en: 'Nervous',       icon: '🧠', color: '#7c6fd6',
      desc: '脑、脊髓与周围神经。可记录头痛、睡眠、情绪等主观备注。' },
    { id: 'sensory',    name: '感觉系统',     en: 'Sensory',       icon: '👁', color: '#9b7bd6',
      desc: '视觉、听觉等。可记录视疲劳、听力等主观备注。' },
    { id: 'endocrine',  name: '内分泌系统',   en: 'Endocrine',     icon: '🩸', color: '#e0719b',
      desc: '胰腺、甲状腺等。空腹血糖、胰岛素、糖化血红蛋白、HOMA-IR 归入此类。' },
    { id: 'immune',     name: '免疫系统',     en: 'Immune',        icon: '🛡️', color: '#56b3c9',
      desc: '炎症与免疫。超敏 C 反应蛋白（hs-CRP）归入此类。' },
    { id: 'respiratory',name: '呼吸系统',     en: 'Respiratory',   icon: '🫁', color: '#5bb6a0',
      desc: '肺与气道。可记录血氧、呼吸频率等备注。' },
    { id: 'circulatory',name: '循环系统',     en: 'Circulatory',   icon: '❤️', color: '#e0655f',
      desc: '心脏与血管。总胆固醇、甘油三酯、高密度/低密度脂蛋白、非 HDL 归入此类。' },
    { id: 'digestive',  name: '消化系统',     en: 'Digestive',     icon: '🫃', color: '#d99a2b',
      desc: '肝、胆、胃肠。ALT、AST、GGT、总胆红素归入此类。' },
    { id: 'motor',      name: '运动与骨骼',   en: 'Motor & Skeletal', icon: '🦴', color: '#6c9e54',
      desc: '骨骼、肌肉与体重构成。体重、BMI 归入此类。' },
    { id: 'urogenital', name: '泌尿与生殖',   en: 'Urinary & Reproductive', icon: '💧', color: '#4f9ec0',
      desc: '肾、膀胱与生殖。血尿酸归入此类。' },
    { id: 'other',      name: '其他',         en: 'Other',         icon: '📊', color: '#8a9aa6',
      desc: '尚无法归类到上述系统的指标。' }
  ];

  /* 指标 → 系统 映射。
   * 首选指标自带的 m.sys（在 metrics.js 中逐项声明，保证"每一项都能绑定到某个系统"）；
   * 下表为兜底映射，供未声明 sys 的指标使用。 */
  var KEY_TO_SYSTEM = {
    /* 内分泌 */
    fbg: 'endocrine', pg2h: 'endocrine', hba1c: 'endocrine', fins: 'endocrine',
    cpep: 'endocrine', homa_ir: 'endocrine', tsh: 'endocrine', ft3: 'endocrine',
    ft4: 'endocrine', tt3: 'endocrine', tt4: 'endocrine',
    /* 循环 */
    hgb: 'circulatory', rbc: 'circulatory', hct: 'circulatory', mcv: 'circulatory',
    mch: 'circulatory', mchc: 'circulatory', plt: 'circulatory',
    tc: 'circulatory', tg: 'circulatory', hdl: 'circulatory', ldl: 'circulatory',
    nonhdl: 'circulatory', apoa1: 'circulatory', apob: 'circulatory', lpa: 'circulatory',
    sbp: 'circulatory', dbp: 'circulatory', ldh: 'circulatory', ckmb: 'circulatory',
    hcy: 'circulatory', ferritin: 'circulatory', iron: 'circulatory', folate: 'circulatory',
    /* 免疫 */
    wbc: 'immune', neut_p: 'immune', lymph_p: 'immune', mono_p: 'immune',
    eo_p: 'immune', baso_p: 'immune', neut_a: 'immune', lymph_a: 'immune',
    esr: 'immune', crp: 'immune', ige: 'immune',
    /* 消化 */
    alt: 'digestive', ast: 'digestive', ggt: 'digestive', alp: 'digestive',
    tbili: 'digestive', dbili: 'digestive', tp: 'digestive', alb: 'digestive',
    glb: 'digestive', ag: 'digestive', afp: 'digestive', cea: 'digestive', ca199: 'digestive',
    /* 泌尿与生殖 */
    cr: 'urogenital', bun: 'urogenital', egfr: 'urogenital', cysc: 'urogenital',
    ua: 'urogenital', uacr: 'urogenital', u_ph: 'urogenital', u_sg: 'urogenital',
    ca125: 'urogenital', psa: 'urogenital',
    /* 运动与骨骼 */
    weight: 'motor', bmi: 'motor', waist: 'motor', bodyfat: 'motor',
    ca: 'motor', phos: 'motor', ck: 'motor', vitd: 'motor',
    /* 神经 */
    vitb12: 'nervous'
  };

  var SYS_BY_ID = {};
  SYSTEMS.forEach(function (s) { SYS_BY_ID[s.id] = s; });

  /* 一条记录涉及哪些系统 */
  function systemsForRecord(rec) {
    var set = {};
    if (rec && rec.metrics) {
      for (var k in rec.metrics) {
        var sid = systemOf(k);
        set[sid] = true;
      }
    }
    if (rec && rec.systemId) set[rec.systemId] = true;
    return Object.keys(set);
  }
  /**
   * 一条记录"最主要"归属的系统：取涉及指标最多的那个系统。
   * 用于报告归档 —— 一份体检报告往往横跨多个系统，但归档时必须只落到一处，
   * 否则同一份报告会在每个相关系统里各出现一次。
   */
  function primarySystemOfRecord(rec) {
    var cnt = {}, best = null, bestN = 0, k;
    if (rec && rec.metrics) {
      for (k in rec.metrics) {
        var sid = systemOf(k);
        cnt[sid] = (cnt[sid] || 0) + 1;
        if (cnt[sid] > bestN) { bestN = cnt[sid]; best = sid; }
      }
    }
    if (rec && rec.systemId) {
      if (!best || !cnt[rec.systemId]) return rec.systemId;
    }
    return best || 'other';
  }

  function systemOf(key) {
    var m = (global.MT.metric ? global.MT.metric(key) : null);
    if (m && m.sys) return m.sys;
    return KEY_TO_SYSTEM[key] || 'other';
  }
  function system(id) { return SYS_BY_ID[id] || null; }
  function metricsOfSystem(id) {
    var out = [];
    (global.MT.METRICS || []).forEach(function (m) { if (systemOf(m.key) === id) out.push(m); });
    return out;
  }

  global.MT = global.MT || {};
  global.MT.SYSTEMS = SYSTEMS;
  global.MT.system = system;
  global.MT.systemOf = systemOf;
  global.MT.systemsForRecord = systemsForRecord;
  global.MT.primarySystemOfRecord = primarySystemOfRecord;
  global.MT.metricsOfSystem = metricsOfSystem;
})(window);
