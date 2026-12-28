/* =========================================================================
 * Metamarker(体鉴) - 指标库 / 单位换算 / 参考区间与分级判定
 * 所有内部计算一律使用"基准单位"（base unit），仅在显示层做换算。
 * 参考区间综合自《中国2型糖尿病防治指南》《中国成人血脂异常防治指南》
 * 《中国高血压防治指南》及常规临床检验参考值（成人），用户可在"设置"中自行调整。
 * 每个指标带 sys 字段，用于绑定到 10 大人体系统（身体档案）。
 * ========================================================================= */
(function (global) {
  'use strict';

  var LEVEL = { NORMAL: 'normal', WARN: 'warn', ABNORMAL: 'abnormal' };

  var GROUPS = [
    { key: 'body',     name: '体格与血压',   icon: '⚖️' },
    { key: 'blood',    name: '血常规',       icon: '🩸' },
    { key: 'glu',      name: '血糖与胰岛',   icon: '🍚' },
    { key: 'lipid',    name: '血脂',         icon: '🧪' },
    { key: 'liver',    name: '肝功能',       icon: '🫀' },
    { key: 'kidney',   name: '肾功能',       icon: '💧' },
    { key: 'electro',  name: '电解质',       icon: '⚡' },
    { key: 'thyroid',  name: '甲状腺',       icon: '🦋' },
    { key: 'cardiac',  name: '心脏与炎症',   icon: '❤️' },
    { key: 'nutri',    name: '营养与造血',   icon: '🥬' },
    { key: 'tumor',    name: '肿瘤标志物',   icon: '🎗️' },
    { key: 'urine',    name: '尿液',         icon: '🧫' }
  ];

  /* zone: { upTo: number|null, level, label }  从小到大排列，upTo 为该区间上界(含) */
  function z(upTo, level, label) { return { upTo: upTo, level: level, label: label }; }

  var METRICS = [
    /* ================= 体格与血压 ================= */
    {
      key: 'weight', name: '体重', group: 'body', icon: '⚖️', sys: 'motor',
      base: 'kg', units: [{ u: 'kg', f: 1 }, { u: 'lbs', f: 2.2046 }],
      decimals: 1, step: 0.1, plausible: [20, 400], zones: null, targetAble: true,
      desc: '建议固定在晨起排空、同一着装条件下测量。',
      review: '单次体重波动多为水分与进食所致，建议固定时间晨起空腹测量、观察 2–4 周趋势，而非纠结单次数值。'
    },
    {
      key: 'bmi', name: 'BMI 体质指数', group: 'body', icon: '📐', sys: 'motor', derived: true,
      base: 'kg/m²', units: [{ u: 'kg/m²', f: 1 }], decimals: 1, step: 0.1,
      needs: ['weight'], requireHeight: true,
      zones: [z(18.5, LEVEL.WARN, '偏瘦'), z(23.9, LEVEL.NORMAL, '正常'),
              z(27.9, LEVEL.WARN, '超重'), z(null, LEVEL.ABNORMAL, '肥胖')],
      desc: 'BMI = 体重(kg) ÷ 身高(m)²，采用中国成人分级标准。',
      review: 'BMI 基于身高体重计算，短时间内变化通常来自体重波动；建议结合腰围与体脂率综合判断。'
    },
    {
      key: 'waist', name: '腰围', group: 'body', icon: '📏', sys: 'motor',
      base: 'cm', units: [{ u: 'cm', f: 1 }, { u: 'inch', f: 0.3937 }],
      decimals: 1, step: 0.5, plausible: [40, 200],
      zones: function (p) {
        var hi = (p && p.sex === 'female') ? 85 : 90;
        return [z(hi, LEVEL.NORMAL, '正常'), z(null, LEVEL.ABNORMAL, '中心性肥胖')];
      },
      desc: '男性 ≥90 cm、女性 ≥85 cm 为中心性肥胖，与胰岛素抵抗、心血管风险密切相关。',
      review: '腰围测量需在呼气末、以肚脐水平为准；单次测量误差较大，建议同一位置复测确认。'
    },
    {
      key: 'bodyfat', name: '体脂率', group: 'body', icon: '🧍', sys: 'motor',
      base: '%', units: [{ u: '%', f: 1 }], decimals: 1, step: 0.1, plausible: [3, 60],
      zones: function (p) {
        return (p && p.sex === 'female')
          ? [z(18, LEVEL.WARN, '偏低'), z(28, LEVEL.NORMAL, '正常'), z(35, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '过高')]
          : [z(10, LEVEL.WARN, '偏低'), z(20, LEVEL.NORMAL, '正常'), z(25, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '过高')];
      },
      desc: '家用体脂秤为生物电阻抗估算，受饮水、运动影响较大。',
      review: '生物电阻抗受饮水与运动影响明显；建议固定晨起空腹、排尿后测量并看趋势。'
    },
    {
      key: 'sbp', name: '收缩压', group: 'body', icon: '🩺', sys: 'circulatory',
      base: 'mmHg', units: [{ u: 'mmHg', f: 1 }, { u: 'kPa', f: 0.1333 }],
      decimals: 0, step: 1, plausible: [50, 300],
      zones: [z(90, LEVEL.ABNORMAL, '偏低'), z(120, LEVEL.NORMAL, '理想'),
              z(139, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '高血压范围')],
      desc: '安静休息 5 分钟后测量，连续两次取平均。',
      review: '血压受情绪、运动、咖啡因、白大衣效应影响显著；建议不同日、同一时段重复测量 3 次并记录，再判断是否异常。'
    },
    {
      key: 'dbp', name: '舒张压', group: 'body', icon: '🩺', sys: 'circulatory',
      base: 'mmHg', units: [{ u: 'mmHg', f: 1 }, { u: 'kPa', f: 0.1333 }],
      decimals: 0, step: 1, plausible: [30, 200],
      zones: [z(60, LEVEL.ABNORMAL, '偏低'), z(80, LEVEL.NORMAL, '理想'),
              z(89, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '高血压范围')],
      desc: '与收缩压同时测量。',
      review: '舒张压受情绪与测量姿势影响；建议同一天不同时间复测，并配合家庭血压记录确认。'
    },

    /* ================= 血常规 ================= */
    {
      key: 'wbc', name: '白细胞 WBC', group: 'blood', icon: '⚪', sys: 'immune',
      base: '10⁹/L', units: [{ u: '10⁹/L', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 200],
      zones: [z(3.0, LEVEL.ABNORMAL, '明显偏低'), z(3.5, LEVEL.WARN, '偏低'),
              z(9.5, LEVEL.NORMAL, '正常'), z(12, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显偏高')],
      desc: '感染、炎症、应激及药物均可影响。',
      review: '白细胞受感染、炎症、应激、运动甚至采血时间影响；若无发热等症状，建议 1–2 周后复查并看中性粒细胞分类。'
    },
    {
      key: 'rbc', name: '红细胞 RBC', group: 'blood', icon: '🔴', sys: 'circulatory',
      base: '10¹²/L', units: [{ u: '10¹²/L', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 12],
      zones: function (p) {
        return (p && p.sex === 'female')
          ? [z(3.8, LEVEL.WARN, '偏低'), z(5.1, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')]
          : [z(4.3, LEVEL.WARN, '偏低'), z(5.8, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')];
      },
      desc: '与血红蛋白协同判断贫血或红细胞增多。',
      review: '红细胞计数受脱水、吸烟、高原居住影响；建议结合血红蛋白与红细胞压积一起判断，必要时复查。'
    },
    {
      key: 'hgb', name: '血红蛋白 HGB', group: 'blood', icon: '🩸', sys: 'circulatory',
      base: 'g/L', units: [{ u: 'g/L', f: 1 }, { u: 'g/dL', f: 0.1 }], decimals: 0, step: 1, plausible: [20, 250],
      zones: function (p) {
        return (p && p.sex === 'female')
          ? [z(110, LEVEL.ABNORMAL, '贫血'), z(115, LEVEL.WARN, '偏低'), z(150, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')]
          : [z(120, LEVEL.ABNORMAL, '贫血'), z(130, LEVEL.WARN, '偏低'), z(175, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')];
      },
      desc: '贫血诊断与分级的核心指标。',
      review: '血红蛋白偏低提示贫血，需结合 MCV/MCH 判断类型；建议择期复查并加查铁蛋白、维生素 B12 与叶酸。'
    },
    {
      key: 'hct', name: '红细胞压积 HCT', group: 'blood', icon: '🔴', sys: 'circulatory',
      base: '%', units: [{ u: '%', f: 1 }], decimals: 1, step: 0.1, plausible: [5, 80],
      zones: function (p) {
        return (p && p.sex === 'female')
          ? [z(35, LEVEL.WARN, '偏低'), z(45, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')]
          : [z(40, LEVEL.WARN, '偏低'), z(50, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')];
      },
      desc: '反映血液浓稠度，脱水时会升高。',
      review: 'HCT 受饮水与脱水影响较大；建议正常饮水状态下复查确认。'
    },
    {
      key: 'mcv', name: '平均红细胞体积 MCV', group: 'blood', icon: '⭕', sys: 'circulatory',
      base: 'fL', units: [{ u: 'fL', f: 1 }], decimals: 1, step: 0.1, plausible: [40, 160],
      zones: [z(82, LEVEL.WARN, '偏低'), z(100, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '用于区分小细胞性/大细胞性贫血。',
      review: 'MCV 用于贫血分型，单次异常建议与铁代谢、维生素 B12/叶酸同步复查。'
    },
    {
      key: 'mch', name: '平均血红蛋白量 MCH', group: 'blood', icon: '⭕', sys: 'circulatory',
      base: 'pg', units: [{ u: 'pg', f: 1 }], decimals: 1, step: 0.1, plausible: [10, 60],
      zones: [z(27, LEVEL.WARN, '偏低'), z(34, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '与 MCV 配合判断贫血类型。',
      review: 'MCH 偏低常见于缺铁；建议复查并结合铁蛋白判断。'
    },
    {
      key: 'mchc', name: '平均血红蛋白浓度 MCHC', group: 'blood', icon: '⭕', sys: 'circulatory',
      base: 'g/L', units: [{ u: 'g/L', f: 1 }], decimals: 0, step: 1, plausible: [200, 500],
      zones: [z(316, LEVEL.WARN, '偏低'), z(354, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: 'MCHC 异常建议结合血涂片与其他红细胞参数一起复查。'
    },
    {
      key: 'plt', name: '血小板 PLT', group: 'blood', icon: '🟣', sys: 'immune',
      base: '10⁹/L', units: [{ u: '10⁹/L', f: 1 }], decimals: 0, step: 1, plausible: [0, 1200],
      zones: [z(100, LEVEL.ABNORMAL, '偏低'), z(125, LEVEL.WARN, '偏低'), z(350, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '与凝血功能相关。',
      review: '血小板受感染、药物、剧烈运动影响；明显偏低或有瘀斑、出血倾向应及时就医复查。'
    },
    {
      key: 'neut_p', name: '中性粒细胞%', group: 'blood', icon: '⚪', sys: 'immune',
      base: '%', units: [{ u: '%', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 100],
      zones: [z(40, LEVEL.WARN, '偏低'), z(75, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '细菌感染时常升高。',
      review: '中性粒细胞比例随感染与应激波动；建议结合绝对值与临床症状判断，必要时复查。'
    },
    {
      key: 'lymph_p', name: '淋巴细胞%', group: 'blood', icon: '⚪', sys: 'immune',
      base: '%', units: [{ u: '%', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 100],
      zones: [z(20, LEVEL.WARN, '偏低'), z(50, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '病毒感染时常升高。',
      review: '淋巴细胞比例受病毒感染的近期影响；建议症状消退后复查。'
    },
    {
      key: 'mono_p', name: '单核细胞%', group: 'blood', icon: '⚪', sys: 'immune',
      base: '%', units: [{ u: '%', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 60],
      zones: [z(3, LEVEL.WARN, '偏低'), z(10, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: '单项轻度异常多无临床意义，建议复查血常规确认。'
    },
    {
      key: 'eo_p', name: '嗜酸性粒细胞%', group: 'blood', icon: '⚪', sys: 'immune',
      base: '%', units: [{ u: '%', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 60],
      zones: [z(0.4, LEVEL.NORMAL, '正常'), z(8, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显偏高')],
      desc: '升高常见于过敏、寄生虫感染。',
      review: '嗜酸性粒细胞升高常与过敏或寄生虫相关；建议结合过敏史复查。'
    },
    {
      key: 'baso_p', name: '嗜碱性粒细胞%', group: 'blood', icon: '⚪', sys: 'immune',
      base: '%', units: [{ u: '%', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 20],
      zones: [z(1, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: '轻度升高多无意义，建议复查确认。'
    },
    {
      key: 'neut_a', name: '中性粒细胞绝对值', group: 'blood', icon: '⚪', sys: 'immune',
      base: '10⁹/L', units: [{ u: '10⁹/L', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 60],
      zones: [z(1.8, LEVEL.WARN, '偏低'), z(6.3, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: '绝对值持续偏低需警惕药物或感染因素，建议复查并咨询医生。'
    },
    {
      key: 'lymph_a', name: '淋巴细胞绝对值', group: 'blood', icon: '⚪', sys: 'immune',
      base: '10⁹/L', units: [{ u: '10⁹/L', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 40],
      zones: [z(1.1, LEVEL.WARN, '偏低'), z(3.2, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: '轻度异常常为近期感染所致，建议 2–4 周后复查。'
    },
    {
      key: 'esr', name: '血沉 ESR', group: 'blood', icon: '⏳', sys: 'immune',
      base: 'mm/h', units: [{ u: 'mm/h', f: 1 }], decimals: 0, step: 1, plausible: [0, 150],
      zones: function (p) {
        var hi = (p && p.sex === 'female') ? 20 : 15;
        return [z(hi, LEVEL.NORMAL, '正常'), z(hi * 2, LEVEL.WARN, '轻度增快'), z(null, LEVEL.ABNORMAL, '明显增快')];
      },
      desc: '非特异性炎症指标，受年龄与性别影响。',
      review: '血沉为非特异性指标，可因感染、贫血、免疫病升高；建议结合 CRP 与症状复查。'
    },

    /* ================= 血糖与胰岛 ================= */
    {
      key: 'fbg', name: '空腹血糖', group: 'glu', icon: '🩸', sys: 'endocrine',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }, { u: 'mg/dL', f: 18.0182 }],
      decimals: 2, step: 0.1, plausible: [1.5, 40], targetAble: true,
      zones: [z(2.8, LEVEL.ABNORMAL, '低血糖风险'), z(3.9, LEVEL.WARN, '偏低'),
              z(6.1, LEVEL.NORMAL, '正常'), z(7.0, LEVEL.WARN, '空腹血糖受损'),
              z(null, LEVEL.ABNORMAL, '达糖尿病阈值')],
      desc: '需空腹 8–10 小时后测量。',
      review: '单次空腹血糖升高可受前一晚进食、熬夜、应激或感染影响；建议改天空腹 8–10 小时后复查，必要时加做糖化血红蛋白。'
    },
    {
      key: 'pg2h', name: '餐后 2h 血糖', group: 'glu', icon: '🍚', sys: 'endocrine',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }, { u: 'mg/dL', f: 18.0182 }],
      decimals: 2, step: 0.1, plausible: [1.5, 45],
      zones: [z(3.0, LEVEL.WARN, '偏低'), z(7.8, LEVEL.NORMAL, '正常'),
              z(11.1, LEVEL.WARN, '糖耐量减低'), z(null, LEVEL.ABNORMAL, '达糖尿病阈值')],
      desc: '从吃第一口饭开始计时 2 小时测量。',
      review: '餐后血糖与当餐饮食、进餐速度关系极大；建议按标准餐（约 75g 碳水）重测一次再判断。'
    },
    {
      key: 'hba1c', name: '糖化血红蛋白 HbA1c', group: 'glu', icon: '🧬', sys: 'endocrine',
      base: '%', units: [{ u: '%', f: 1 }], decimals: 1, step: 0.1, plausible: [3, 20], targetAble: true,
      zones: [z(5.7, LEVEL.NORMAL, '正常'), z(6.5, LEVEL.WARN, '糖尿病前期'),
              z(null, LEVEL.ABNORMAL, '达糖尿病阈值')],
      desc: '反映近 2–3 个月的平均血糖水平，不受单次饮食影响。',
      review: 'HbA1c 反映近 2–3 个月平均血糖，重复检测意义不大；若与血糖不符，需考虑贫血、血红蛋白变异体影响。'
    },
    {
      key: 'fins', name: '空腹胰岛素', group: 'glu', icon: '💉', sys: 'endocrine',
      base: 'μU/mL', units: [{ u: 'μU/mL', f: 1 }, { u: 'mIU/L', f: 1 }, { u: 'pmol/L', f: 6.945 }],
      decimals: 1, step: 0.5, plausible: [0.5, 300],
      zones: [z(2.6, LEVEL.WARN, '偏低'), z(24.9, LEVEL.NORMAL, '正常'),
              z(30, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '需与空腹血糖同日采集才能计算 HOMA-IR。',
      review: '胰岛素受进食与应激影响大，且不同实验室方法差异明显；建议与空腹血糖同次复查。'
    },
    {
      key: 'cpep', name: '空腹 C 肽', group: 'glu', icon: '💉', sys: 'endocrine',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }, { u: 'nmol/L', f: 0.331 }],
      decimals: 2, step: 0.01, plausible: [0, 40],
      zones: [z(1.1, LEVEL.WARN, '偏低'), z(4.4, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '反映自身胰岛素分泌能力。',
      review: 'C 肽需与血糖同步判读；单次异常建议复查并咨询内分泌科。'
    },
    {
      key: 'homa_ir', name: 'HOMA-IR 胰岛素抵抗指数', group: 'glu', icon: '🔁', sys: 'endocrine', derived: true,
      base: '', units: [{ u: '', f: 1 }], decimals: 2, step: 0.01,
      needs: ['fbg', 'fins'], stealth: true,
      zones: [z(2.69, LEVEL.NORMAL, '正常'), z(null, LEVEL.ABNORMAL, '提示胰岛素抵抗')],
      desc: 'HOMA-IR = 空腹血糖(mmol/L) × 空腹胰岛素(μU/mL) ÷ 22.5。属于"隐形风险"指标。',
      review: 'HOMA-IR 由血糖与胰岛素计算，双指标波动都会影响它；建议同日空腹复查后再评估。'
    },

    /* ================= 血脂 ================= */
    {
      key: 'tc', name: '总胆固醇 TC', group: 'lipid', icon: '🧪', sys: 'circulatory',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }, { u: 'mg/dL', f: 38.67 }],
      decimals: 2, step: 0.1, plausible: [1, 20],
      zones: [z(5.2, LEVEL.NORMAL, '合适'), z(6.2, LEVEL.WARN, '边缘升高'), z(null, LEVEL.ABNORMAL, '升高')],
      desc: '',
      review: '血脂受近期饮食、饮酒影响；建议空腹 12 小时、清淡饮食 3 天后复查。'
    },
    {
      key: 'tg', name: '甘油三酯 TG', group: 'lipid', icon: '🧪', sys: 'circulatory',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }, { u: 'mg/dL', f: 88.57 }],
      decimals: 2, step: 0.1, plausible: [0.2, 30],
      zones: [z(1.7, LEVEL.NORMAL, '合适'), z(2.3, LEVEL.WARN, '边缘升高'),
              z(5.6, LEVEL.ABNORMAL, '升高'), z(null, LEVEL.ABNORMAL, '极高（胰腺炎风险）')],
      desc: '需空腹 12–14 小时后采血，结果受近期饮食影响大。',
      review: '甘油三酯对前一晚饮食与饮酒极敏感；建议严格空腹 12–14 小时、前一晚忌酒后再复查。'
    },
    {
      key: 'hdl', name: '高密度脂蛋白 HDL-C', group: 'lipid', icon: '✅', sys: 'circulatory',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }, { u: 'mg/dL', f: 38.67 }],
      decimals: 2, step: 0.1, plausible: [0.2, 5],
      zones: [z(0.9, LEVEL.ABNORMAL, '偏低'), z(1.0, LEVEL.WARN, '边缘偏低'), z(null, LEVEL.NORMAL, '正常')],
      desc: '"好胆固醇"，数值越高越好。',
      review: 'HDL 偏低与缺乏运动、吸烟相关；建议规律有氧运动 8–12 周后复查。'
    },
    {
      key: 'ldl', name: '低密度脂蛋白 LDL-C', group: 'lipid', icon: '⚠️', sys: 'circulatory',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }, { u: 'mg/dL', f: 38.67 }],
      decimals: 2, step: 0.1, plausible: [0.2, 15],
      zones: [z(3.4, LEVEL.NORMAL, '合适'), z(4.1, LEVEL.WARN, '边缘升高'), z(null, LEVEL.ABNORMAL, '升高')],
      desc: '心血管风险的核心干预靶点，目标值因人而异。',
      review: 'LDL-C 受饮食与遗传影响，单次轻度升高建议控制饱和脂肪摄入 4–8 周后复查；已有心血管病者目标更严。'
    },
    {
      key: 'nonhdl', name: '非 HDL 胆固醇', group: 'lipid', icon: '🧮', sys: 'circulatory', derived: true,
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }, { u: 'mg/dL', f: 38.67 }],
      decimals: 2, step: 0.1, needs: ['tc', 'hdl'],
      zones: [z(3.4, LEVEL.NORMAL, '合适'), z(4.1, LEVEL.WARN, '边缘升高'), z(null, LEVEL.ABNORMAL, '升高')],
      desc: '非 HDL-C = 总胆固醇 − HDL-C。',
      review: '该值由 TC 与 HDL 计算得出，建议同日复查血脂后再评估。'
    },
    {
      key: 'apoa1', name: '载脂蛋白 A1', group: 'lipid', icon: '🧪', sys: 'circulatory',
      base: 'g/L', units: [{ u: 'g/L', f: 1 }], decimals: 2, step: 0.01, plausible: [0.3, 3],
      zones: [z(1.0, LEVEL.WARN, '偏低'), z(1.6, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: 'HDL 的主要载脂蛋白。',
      review: 'ApoA1 建议与血脂全套同时复查。'
    },
    {
      key: 'apob', name: '载脂蛋白 B', group: 'lipid', icon: '🧪', sys: 'circulatory',
      base: 'g/L', units: [{ u: 'g/L', f: 1 }], decimals: 2, step: 0.01, plausible: [0.1, 3],
      zones: [z(0.6, LEVEL.WARN, '偏低'), z(1.1, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '反映致动脉粥样硬化颗粒数量。',
      review: 'ApoB 与 LDL 相关，建议随血脂一起复查。'
    },
    {
      key: 'lpa', name: '脂蛋白(a)', group: 'lipid', icon: '🧬', sys: 'circulatory',
      base: 'mg/L', units: [{ u: 'mg/L', f: 1 }], decimals: 0, step: 1, plausible: [0, 2000],
      zones: [z(300, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '主要受遗传决定，升高提示心血管风险增加。',
      review: 'Lp(a) 由遗传决定、相对稳定；单次升高即可作为长期风险参考，无需反复复查。'
    },

    /* ================= 肝功能 ================= */
    {
      key: 'alt', name: 'ALT 谷丙转氨酶', group: 'liver', icon: '🫀', sys: 'digestive',
      base: 'U/L', units: [{ u: 'U/L', f: 1 }], decimals: 0, step: 1, plausible: [1, 2000],
      zones: [z(40, LEVEL.NORMAL, '正常'), z(80, LEVEL.WARN, '轻度升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '肝细胞损伤较敏感的指标。',
      review: '转氨酶可因熬夜、饮酒、剧烈运动、药物或脂肪肝短期波动；建议休息、忌酒后 2–4 周复查，并加做腹部超声。'
    },
    {
      key: 'ast', name: 'AST 谷草转氨酶', group: 'liver', icon: '🫀', sys: 'digestive',
      base: 'U/L', units: [{ u: 'U/L', f: 1 }], decimals: 0, step: 1, plausible: [1, 2000],
      zones: [z(40, LEVEL.NORMAL, '正常'), z(80, LEVEL.WARN, '轻度升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: 'AST/ALT 比值升高时需警惕酒精性或进展性肝病。',
      review: 'AST 也来自肌肉，剧烈运动后可升高；建议结合 ALT 与肌酸激酶，休息后复查。'
    },
    {
      key: 'ggt', name: 'GGT γ-谷氨酰转肽酶', group: 'liver', icon: '🫀', sys: 'digestive',
      base: 'U/L', units: [{ u: 'U/L', f: 1 }], decimals: 0, step: 1, plausible: [1, 2000],
      zones: [z(60, LEVEL.NORMAL, '正常'), z(120, LEVEL.WARN, '轻度升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '对酒精摄入和胆道问题较敏感。',
      review: 'GGT 对饮酒极敏感；建议完全忌酒 4 周后复查，可同时查肝胆超声。'
    },
    {
      key: 'alp', name: '碱性磷酸酶 ALP', group: 'liver', icon: '🦴', sys: 'digestive',
      base: 'U/L', units: [{ u: 'U/L', f: 1 }], decimals: 0, step: 1, plausible: [10, 1500],
      zones: [z(45, LEVEL.WARN, '偏低'), z(125, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '肝胆与骨骼疾病均可升高。',
      review: 'ALP 升高需鉴别肝胆与骨骼来源；建议结合 GGT 与骨代谢指标复查。'
    },
    {
      key: 'tbili', name: '总胆红素', group: 'liver', icon: '🟡', sys: 'digestive',
      base: 'μmol/L', units: [{ u: 'μmol/L', f: 1 }, { u: 'mg/dL', f: 0.0585 }],
      decimals: 1, step: 0.5, plausible: [1, 500],
      zones: [z(20.5, LEVEL.NORMAL, '正常'), z(34.2, LEVEL.WARN, '轻度升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '轻度升高常见于 Gilbert 综合征（良性）。',
      review: '轻度胆红素升高可为良性（Gilbert 综合征），熬夜、饥饿时可加重；建议正常作息、进食后复查并分直接/间接胆红素。'
    },
    {
      key: 'dbili', name: '直接胆红素', group: 'liver', icon: '🟡', sys: 'digestive',
      base: 'μmol/L', units: [{ u: 'μmol/L', f: 1 }, { u: 'mg/dL', f: 0.0585 }],
      decimals: 1, step: 0.5, plausible: [0, 300],
      zones: [z(6.8, LEVEL.NORMAL, '正常'), z(12, LEVEL.WARN, '轻度升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '',
      review: '直接胆红素升高多提示胆汁排泄问题；建议复查并结合肝胆超声。'
    },
    {
      key: 'ibili', name: '间接胆红素', group: 'liver', icon: '🟡', sys: 'digestive',
      base: 'μmol/L', units: [{ u: 'μmol/L', f: 1 }, { u: 'mg/dL', f: 0.0585 }],
      decimals: 1, step: 0.5, plausible: [0, 400],
      zones: [z(12, LEVEL.NORMAL, '正常'), z(20, LEVEL.WARN, '轻度升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '间接胆红素 = 总胆红素 − 直接胆红素。',
      review: '间接胆红素轻度升高可见于良性体质性黄疸；建议复查并与总/直接胆红素对照。'
    },
    {
      key: 'tp', name: '总蛋白 TP', group: 'liver', icon: '🧪', sys: 'digestive',
      base: 'g/L', units: [{ u: 'g/L', f: 1 }], decimals: 1, step: 0.1, plausible: [30, 130],
      zones: [z(65, LEVEL.WARN, '偏低'), z(85, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: '总蛋白受营养与脱水影响；建议结合白蛋白/球蛋白复查。'
    },
    {
      key: 'alb', name: '白蛋白 ALB', group: 'liver', icon: '🧪', sys: 'digestive',
      base: 'g/L', units: [{ u: 'g/L', f: 1 }], decimals: 1, step: 0.1, plausible: [10, 80],
      zones: [z(40, LEVEL.WARN, '偏低'), z(55, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '反映营养与肝脏合成功能。',
      review: '白蛋白偏低可源于营养、炎症或肝肾丢失；建议复查并评估饮食与肝功能。'
    },
    {
      key: 'glb', name: '球蛋白 GLB', group: 'liver', icon: '🧪', sys: 'digestive',
      base: 'g/L', units: [{ u: 'g/L', f: 1 }], decimals: 1, step: 0.1, plausible: [5, 90],
      zones: [z(20, LEVEL.WARN, '偏低'), z(40, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '包含免疫球蛋白等。',
      review: '球蛋白升高可见于慢性炎症或免疫反应；建议结合白球比复查。'
    },
    {
      key: 'ag', name: '白球比 A/G', group: 'liver', icon: '🧮', sys: 'digestive', derived: true,
      base: '', units: [{ u: '', f: 1 }], decimals: 2, step: 0.01, needs: ['alb', 'glb'], stealth: true,
      zones: [z(1.0, LEVEL.ABNORMAL, '明显偏低'), z(1.2, LEVEL.WARN, '偏低'),
              z(2.5, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '白球比 = 白蛋白 ÷ 球蛋白，用于评估肝合成与免疫状态。',
      review: '白球比由白蛋白与球蛋白计算得出，单次异常建议同期复查肝功能全套。'
    },

    /* ================= 肾功能 ================= */
    {
      key: 'cr', name: '肌酐 Cr', group: 'kidney', icon: '💧', sys: 'urogenital',
      base: 'μmol/L', units: [{ u: 'μmol/L', f: 1 }, { u: 'mg/dL', f: 88.4 }],
      decimals: 0, step: 1, plausible: [10, 2000],
      zones: function (p) {
        return (p && p.sex === 'female')
          ? [z(41, LEVEL.WARN, '偏低'), z(73, LEVEL.NORMAL, '正常'), z(100, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显升高')]
          : [z(57, LEVEL.WARN, '偏低'), z(97, LEVEL.NORMAL, '正常'), z(130, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显升高')];
      },
      desc: '受肌肉量与饮食影响，需结合 eGFR 判断肾功能。',
      review: '肌酐受肌肉量、饮食与运动影响；建议结合 eGFR 与尿检复查，必要时加做胱抑素 C。'
    },
    {
      key: 'bun', name: '尿素氮 BUN', group: 'kidney', icon: '💧', sys: 'urogenital',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }, { u: 'mg/dL', f: 2.8 }],
      decimals: 2, step: 0.1, plausible: [0.5, 60],
      zones: [z(2.9, LEVEL.WARN, '偏低'), z(8.2, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '受蛋白摄入与脱水影响。',
      review: '尿素氮受高蛋白饮食、脱水影响较大；建议正常饮水、清淡饮食后复查。'
    },
    {
      key: 'egfr', name: 'eGFR 估算肾小球滤过率', group: 'kidney', icon: '🧮', sys: 'urogenital', derived: true,
      base: 'mL/min/1.73m²', units: [{ u: 'mL/min/1.73m²', f: 1 }], decimals: 0, step: 1,
      needs: ['cr'], requiresAge: true,
      zones: [z(60, LEVEL.ABNORMAL, '明显降低'), z(90, LEVEL.WARN, '轻度降低'), z(null, LEVEL.NORMAL, '正常')],
      desc: '由肌酐、年龄、性别估算（MDRD 公式），用于评估肾功能分期。',
      review: 'eGFR 为估算值，受肌酐与体型影响；单次偏低建议结合尿检、胱抑素 C 复查确认。'
    },
    {
      key: 'cysc', name: '胱抑素 C CysC', group: 'kidney', icon: '💧', sys: 'urogenital',
      base: 'mg/L', units: [{ u: 'mg/L', f: 1 }], decimals: 2, step: 0.01, plausible: [0.1, 10],
      zones: [z(0.51, LEVEL.WARN, '偏低'), z(1.09, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '较肌酐更少受肌肉量影响的肾功能指标。',
      review: '胱抑素 C 受甲状腺功能与炎症影响；单次升高建议复查并评估肾功能。'
    },
    {
      key: 'ua', name: '血尿酸', group: 'kidney', icon: '📈', sys: 'urogenital',
      base: 'μmol/L', units: [{ u: 'μmol/L', f: 1 }, { u: 'mg/dL', f: 0.0168 }],
      decimals: 0, step: 1, plausible: [50, 1200],
      zones: function (p) {
        var hi = (p && p.sex === 'female') ? 360 : 420;
        return [z(hi, LEVEL.NORMAL, '正常'), z(540, LEVEL.WARN, '升高'), z(null, LEVEL.ABNORMAL, '明显升高')];
      },
      desc: '高尿酸血症切点：男性 >420、女性 >360 μmol/L。',
      review: '尿酸受前一晚饮酒、海鲜、剧烈运动与脱水影响；建议低嘌呤饮食、正常饮水 1–2 周后复查。'
    },
    {
      key: 'uacr', name: '尿微量白蛋白/肌酐 ACR', group: 'kidney', icon: '🧫', sys: 'urogenital',
      base: 'mg/g', units: [{ u: 'mg/g', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 3000],
      zones: [z(30, LEVEL.NORMAL, '正常'), z(300, LEVEL.WARN, '微量白蛋白尿'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '早期肾损伤的敏感指标，糖尿病患者应定期查。',
      review: 'ACR 受运动、发热、经期影响；建议晨尿、避免剧烈运动后复查两次确认。'
    },

    /* ================= 电解质 ================= */
    {
      key: 'k', name: '血钾 K', group: 'electro', icon: '⚡', sys: 'other',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }], decimals: 1, step: 0.1, plausible: [1, 10],
      zones: [z(3.0, LEVEL.ABNORMAL, '明显偏低'), z(3.5, LEVEL.WARN, '偏低'),
              z(5.3, LEVEL.NORMAL, '正常'), z(6.0, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显偏高')],
      desc: '与心律、肌肉功能密切相关，异常需重视。',
      review: '血钾受饮食、补钾药物与标本溶血影响；建议复查并避免挤压采血，必要时查心电图。'
    },
    {
      key: 'na', name: '血钠 Na', group: 'electro', icon: '⚡', sys: 'other',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }], decimals: 0, step: 1, plausible: [90, 200],
      zones: [z(135, LEVEL.WARN, '偏低'), z(147, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: '血钠受饮水与利尿剂影响；建议复查并评估水盐摄入。'
    },
    {
      key: 'cl', name: '血氯 Cl', group: 'electro', icon: '⚡', sys: 'other',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }], decimals: 0, step: 1, plausible: [60, 160],
      zones: [z(99, LEVEL.WARN, '偏低'), z(110, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: '血氯通常与血钠同步变化；建议复查电解质。'
    },
    {
      key: 'ca', name: '血钙 Ca', group: 'electro', icon: '🦴', sys: 'motor',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }, { u: 'mg/dL', f: 4.008 }],
      decimals: 2, step: 0.01, plausible: [0.5, 6],
      zones: [z(2.11, LEVEL.WARN, '偏低'), z(2.52, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '与骨骼、甲状旁腺功能相关。',
      review: '血钙需结合白蛋白校正；建议复查并加查甲状旁腺激素与维生素 D。'
    },
    {
      key: 'phos', name: '血磷 P', group: 'electro', icon: '🦴', sys: 'motor',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }, { u: 'mg/dL', f: 3.1 }],
      decimals: 2, step: 0.01, plausible: [0.1, 6],
      zones: [z(0.85, LEVEL.WARN, '偏低'), z(1.51, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: '血磷受饮食与肾功能影响；建议复查并与钙、肾功能同评。'
    },
    {
      key: 'mg', name: '血镁 Mg', group: 'electro', icon: '⚡', sys: 'other',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }], decimals: 2, step: 0.01, plausible: [0.1, 4],
      zones: [z(0.75, LEVEL.WARN, '偏低'), z(1.02, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: '血镁异常常伴电解质紊乱；建议复查电解质全套。'
    },

    /* ================= 甲状腺 ================= */
    {
      key: 'tsh', name: '促甲状腺激素 TSH', group: 'thyroid', icon: '🦋', sys: 'endocrine',
      base: 'μIU/mL', units: [{ u: 'μIU/mL', f: 1 }, { u: 'mIU/L', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 200],
      zones: [z(0.27, LEVEL.WARN, '偏低'), z(4.2, LEVEL.NORMAL, '正常'), z(10, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '筛查甲状腺功能的首选指标。',
      review: 'TSH 受应激、药物、睡眠与检测时间影响；建议复查时同时查 FT3/FT4 并加做甲状腺抗体与超声。'
    },
    {
      key: 'ft3', name: '游离 T3 (FT3)', group: 'thyroid', icon: '🦋', sys: 'endocrine',
      base: 'pmol/L', units: [{ u: 'pmol/L', f: 1 }, { u: 'pg/mL', f: 0.651 }], decimals: 2, step: 0.01, plausible: [0, 60],
      zones: [z(3.1, LEVEL.WARN, '偏低'), z(6.8, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: 'FT3 需与 TSH、FT4 联合判读；建议复查甲功三项。'
    },
    {
      key: 'ft4', name: '游离 T4 (FT4)', group: 'thyroid', icon: '🦋', sys: 'endocrine',
      base: 'pmol/L', units: [{ u: 'pmol/L', f: 1 }, { u: 'ng/dL', f: 0.0777 }], decimals: 2, step: 0.01, plausible: [0, 120],
      zones: [z(12, LEVEL.WARN, '偏低'), z(22, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: 'FT4 需与 TSH 联合判读；建议复查甲功三项。'
    },
    {
      key: 'tt3', name: '总 T3 (TT3)', group: 'thyroid', icon: '🦋', sys: 'endocrine',
      base: 'nmol/L', units: [{ u: 'nmol/L', f: 1 }, { u: 'ng/dL', f: 0.0154 }], decimals: 2, step: 0.01, plausible: [0, 20],
      zones: [z(1.3, LEVEL.WARN, '偏低'), z(3.1, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: 'TT3 受甲状腺结合球蛋白影响；建议与游离激素联合复查。'
    },
    {
      key: 'tt4', name: '总 T4 (TT4)', group: 'thyroid', icon: '🦋', sys: 'endocrine',
      base: 'nmol/L', units: [{ u: 'nmol/L', f: 1 }, { u: 'μg/dL', f: 0.0777 }], decimals: 1, step: 0.1, plausible: [0, 500],
      zones: [z(66, LEVEL.WARN, '偏低'), z(181, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: 'TT4 受甲状腺结合球蛋白影响；建议与游离激素联合复查。'
    },

    /* ================= 心脏与炎症 ================= */
    {
      key: 'ldh', name: '乳酸脱氢酶 LDH', group: 'cardiac', icon: '❤️', sys: 'circulatory',
      base: 'U/L', units: [{ u: 'U/L', f: 1 }], decimals: 0, step: 1, plausible: [30, 3000],
      zones: [z(120, LEVEL.WARN, '偏低'), z(250, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '分布于心、肝、肌肉等，特异性较低。',
      review: 'LDH 来源广泛（心、肝、肌肉、溶血均可升高）；建议复查并联合肝功能、心肌酶判断。'
    },
    {
      key: 'ck', name: '肌酸激酶 CK', group: 'cardiac', icon: '💪', sys: 'motor',
      base: 'U/L', units: [{ u: 'U/L', f: 1 }], decimals: 0, step: 1, plausible: [10, 20000],
      zones: function (p) {
        return (p && p.sex === 'female')
          ? [z(26, LEVEL.WARN, '偏低'), z(140, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')]
          : [z(38, LEVEL.WARN, '偏低'), z(174, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')];
      },
      desc: '主要来自肌肉，剧烈运动后可显著升高。',
      review: 'CK 对运动极敏感，健身或体力劳动后可升高数倍；建议休息 3–5 天、避免运动后复查。'
    },
    {
      key: 'ckmb', name: '肌酸激酶同工酶 CK-MB', group: 'cardiac', icon: '❤️', sys: 'circulatory',
      base: 'U/L', units: [{ u: 'U/L', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 500],
      zones: [z(24, LEVEL.NORMAL, '正常'), z(48, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '心肌损伤标志物之一。',
      review: 'CK-MB 升高需结合肌钙蛋白与心电图判断；若有胸痛应尽快就医，勿仅凭单次结果判断。'
    },
    {
      key: 'hcy', name: '同型半胱氨酸 Hcy', group: 'cardiac', icon: '🧬', sys: 'circulatory',
      base: 'μmol/L', units: [{ u: 'μmol/L', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 200],
      zones: [z(15, LEVEL.NORMAL, '正常'), z(30, LEVEL.WARN, '轻度升高'), z(null, LEVEL.ABNORMAL, '升高')],
      desc: '升高与心脑血管风险相关，常伴叶酸/B12 缺乏。',
      review: 'Hcy 受叶酸、维生素 B12 与肾功能影响；建议补充叶酸/B12 后 4–8 周复查。'
    },
    {
      key: 'crp', name: '超敏 C 反应蛋白 hs-CRP', group: 'cardiac', icon: '🔥', sys: 'immune',
      base: 'mg/L', units: [{ u: 'mg/L', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 300],
      zones: [z(1, LEVEL.NORMAL, '低风险'), z(3, LEVEL.WARN, '中风险'), z(10, LEVEL.ABNORMAL, '高（急性期）'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '低度慢性炎症指标，急性感染期结果不可用。',
      review: 'CRP 在感染、外伤、剧烈运动后可短期升高；建议症状消退 2 周后复查。'
    },
    {
      key: 'ige', name: '免疫球蛋白 E (IgE)', group: 'cardiac', icon: '🤧', sys: 'immune',
      base: 'IU/mL', units: [{ u: 'IU/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 20000],
      zones: [z(100, LEVEL.NORMAL, '正常'), z(300, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '与过敏体质相关。',
      review: 'IgE 升高提示过敏倾向，建议结合过敏原检测与症状记录复查。'
    },

    /* ================= 营养与造血 ================= */
    {
      key: 'ferritin', name: '铁蛋白 Ferritin', group: 'nutri', icon: '🥬', sys: 'circulatory',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }, { u: 'μg/L', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 5000],
      zones: function (p) {
        return (p && p.sex === 'female')
          ? [z(13, LEVEL.ABNORMAL, '偏低（铁缺乏）'), z(30, LEVEL.WARN, '偏低'), z(150, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')]
          : [z(30, LEVEL.ABNORMAL, '偏低（铁缺乏）'), z(50, LEVEL.WARN, '偏低'), z(400, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')];
      },
      desc: '反映体内铁储备，是缺铁最敏感的指标。',
      review: '铁蛋白是急性期反应蛋白，炎症时会假性升高；建议空腹复查并结合血红蛋白、铁代谢判断。'
    },
    {
      key: 'iron', name: '血清铁 Fe', group: 'nutri', icon: '🥬', sys: 'circulatory',
      base: 'μmol/L', units: [{ u: 'μmol/L', f: 1 }, { u: 'μg/dL', f: 5.587 }], decimals: 1, step: 0.1, plausible: [0, 200],
      zones: function (p) {
        return (p && p.sex === 'female')
          ? [z(9, LEVEL.WARN, '偏低'), z(27, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')]
          : [z(11, LEVEL.WARN, '偏低'), z(30, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')];
      },
      desc: '血清铁波动较大，需结合铁蛋白判断。',
      review: '血清铁受当天饮食与昼夜节律影响；建议晨起空腹复查并加查铁蛋白。'
    },
    {
      key: 'vitd', name: '25-羟维生素 D', group: 'nutri', icon: '☀️', sys: 'motor',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }, { u: 'nmol/L', f: 2.5 }], decimals: 1, step: 0.1, plausible: [0, 200],
      zones: [z(10, LEVEL.ABNORMAL, '严重缺乏'), z(20, LEVEL.WARN, '缺乏'), z(30, LEVEL.WARN, '不足'), z(null, LEVEL.NORMAL, '充足')],
      desc: '与骨骼、免疫及情绪相关；现代人普遍不足。',
      review: '维生素 D 与日照、季节相关；建议补充后 8–12 周复查，冬季结果偏低属常见。'
    },
    {
      key: 'vitb12', name: '维生素 B12', group: 'nutri', icon: '🥬', sys: 'nervous',
      base: 'pg/mL', units: [{ u: 'pg/mL', f: 1 }, { u: 'pmol/L', f: 0.738 }], decimals: 1, step: 0.1, plausible: [0, 3000],
      zones: [z(180, LEVEL.WARN, '偏低'), z(914, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '缺乏可致贫血与周围神经症状。',
      review: 'B12 偏低建议结合叶酸、血常规与神经症状复查，素食者与老年人为高危人群。'
    },
    {
      key: 'folate', name: '叶酸 Folate', group: 'nutri', icon: '🥬', sys: 'circulatory',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }, { u: 'nmol/L', f: 0.2266 }], decimals: 1, step: 0.1, plausible: [0, 100],
      zones: [z(3.1, LEVEL.WARN, '偏低'), z(20, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '',
      review: '叶酸与 B12 相互关联；建议联合复查并评估饮食摄入。'
    },

    /* ================= 肿瘤标志物（筛查参考，不用于诊断） ================= */
    {
      key: 'afp', name: '甲胎蛋白 AFP', group: 'tumor', icon: '🎗️', sys: 'digestive',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 100000],
      zones: [z(7, LEVEL.NORMAL, '正常'), z(20, LEVEL.WARN, '轻度升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '肝癌与生殖细胞肿瘤筛查参考，肝炎、妊娠可升高。',
      review: 'AFP 在肝炎活动期、妊娠时可升高；建议 1–3 个月复查并结合腹部超声，勿单凭一次判断。'
    },
    {
      key: 'cea', name: '癌胚抗原 CEA', group: 'tumor', icon: '🎗️', sys: 'digestive',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 5000],
      zones: [z(5, LEVEL.NORMAL, '正常'), z(10, LEVEL.WARN, '轻度升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '消化道肿瘤筛查参考，吸烟者可轻度升高。',
      review: '吸烟者 CEA 可轻度升高；建议戒烟后 1–3 个月复查，并结合胃肠镜等检查。'
    },
    {
      key: 'ca125', name: 'CA125', group: 'tumor', icon: '🎗️', sys: 'urogenital',
      base: 'U/mL', units: [{ u: 'U/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 5000],
      zones: [z(35, LEVEL.NORMAL, '正常'), z(70, LEVEL.WARN, '轻度升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '卵巢相关肿瘤筛查参考，经期、盆腔炎可升高。',
      review: 'CA125 在经期、盆腔炎症、子宫内膜异位时可升高；建议避开经期 1–3 个月复查并做妇科超声。'
    },
    {
      key: 'ca199', name: 'CA19-9', group: 'tumor', icon: '🎗️', sys: 'digestive',
      base: 'U/mL', units: [{ u: 'U/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 5000],
      zones: [z(37, LEVEL.NORMAL, '正常'), z(74, LEVEL.WARN, '轻度升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '胰腺、胆道肿瘤筛查参考，胆道炎症可升高。',
      review: 'CA19-9 在胆道炎症、胆管梗阻时可升高；建议炎症消退后复查并结合腹部影像。'
    },
    {
      key: 'psa', name: '前列腺特异抗原 PSA', group: 'tumor', icon: '🎗️', sys: 'urogenital',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 1000],
      zones: [z(4, LEVEL.NORMAL, '正常'), z(10, LEVEL.WARN, '轻度升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '男性前列腺癌筛查参考，前列腺炎、增生可升高。',
      review: 'PSA 在射精、骑行、前列腺按摩或炎症后可升高；建议避免上述因素 1 周后复查（男性专项）。'
    },

    /* ================= 尿液 ================= */
    {
      key: 'u_ph', name: '尿液 pH', group: 'urine', icon: '🧫', sys: 'urogenital',
      base: '', units: [{ u: '', f: 1 }], decimals: 1, step: 0.1, plausible: [4, 10],
      zones: [z(4.6, LEVEL.WARN, '偏酸'), z(8.0, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏碱')],
      desc: '尿液酸碱度，受饮食与标本放置时间影响。',
      review: '尿液 pH 受饮食（肉/蔬果）与标本放置影响；建议晨起新鲜中段尿复查。'
    },
    {
      key: 'u_sg', name: '尿比重', group: 'urine', icon: '🧫', sys: 'urogenital',
      base: '', units: [{ u: '', f: 1 }], decimals: 3, step: 0.001, plausible: [1, 1.06],
      zones: [z(1.003, LEVEL.WARN, '偏低'), z(1.030, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '反映肾脏浓缩稀释功能。',
      review: '尿比重受饮水影响明显；建议正常饮水后复查晨尿。'
    },

    /* ================= 体格与血压（补充） ================= */
    {
      key: 'whr', name: '腰臀比 WHR', group: 'body', icon: '📐', sys: 'motor',
      base: '', units: [{ u: '', f: 1 }], decimals: 2, step: 0.01, plausible: [0.5, 1.5],
      zones: function (p) {
        var hi = (p && p.sex === 'female') ? 0.85 : 0.9;
        return [z(hi, LEVEL.NORMAL, '正常'), z(null, LEVEL.ABNORMAL, '中心性肥胖')];
      },
      desc: '腰围 ÷ 臀围，评估脂肪分布的中心性。',
      review: '腰臀比测量需在同一放松状态下进行；单次数值受着装与测量点影响，建议固定方法复测确认。'
    },
    {
      key: 'rhr', name: '静息心率', group: 'body', icon: '💓', sys: 'circulatory',
      base: '次/分', units: [{ u: '次/分', f: 1 }], decimals: 0, step: 1, plausible: [30, 220],
      zones: [z(60, LEVEL.WARN, '偏慢'), z(100, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏快')],
      desc: '晨起静卧、未活动时测得的心率最稳定。',
      review: '静息心率受睡眠、咖啡因、紧张与服药影响；建议连续数日晨起测量取趋势，而非纠结单次。'
    },
    {
      key: 'spo2', name: '血氧饱和度 SpO₂', group: 'body', icon: '🫁', sys: 'circulatory',
      base: '%', units: [{ u: '%', f: 1 }], decimals: 0, step: 1, plausible: [50, 100],
      zones: [z(90, LEVEL.ABNORMAL, '明显偏低'), z(95, LEVEL.WARN, '偏低'), z(null, LEVEL.NORMAL, '正常')],
      desc: '指夹式脉搏血氧仪测量，受末梢循环与涂抹指甲油影响。',
      review: 'SpO₂ 偏低时先确认手指温暖、无指甲油、佩戴贴合；若持续 <92% 应就医，单次偏低多为测量误差。'
    },
    {
      key: 'abi', name: '踝臂指数 ABI', group: 'body', icon: '🦵', sys: 'circulatory',
      base: '', units: [{ u: '', f: 1 }], decimals: 2, step: 0.01, plausible: [0.3, 1.5],
      zones: [z(0.9, LEVEL.WARN, '偏低（下肢缺血可能）'), z(1.3, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高（血管钙化可能）')],
      desc: '踝部与肱部收缩压之比，筛查下肢动脉病变。',
      review: 'ABI 受测量袖带与体位影响；若 <0.9 建议血管外科就诊并复查，糖尿病者血管钙化可假性偏高。'
    },
    {
      key: 'basal_temp', name: '基础体温', group: 'body', icon: '🌡️', sys: 'other',
      base: '°C', units: [{ u: '°C', f: 1 }], decimals: 1, step: 0.1, plausible: [34, 40],
      zones: [z(36.0, LEVEL.WARN, '偏低'), z(37.0, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '晨起未活动、同一温度计测得，女性可反映排卵周期。',
      review: '基础体温需每日同一时间、同法测量；单次波动意义不大，建议连续记录整月看双相变化。'
    },
    {
      key: 'testo', name: '睾酮 T', group: 'body', icon: '🧬', sys: 'endocrine',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }, { u: 'nmol/L', f: 3.47 }], decimals: 2, step: 0.01, plausible: [0, 20],
      zones: function (p) {
        var lo, hi;
        if (p && p.sex === 'female') { lo = 0.1; hi = 0.9; }
        else { lo = 2.8; hi = 8.0; }
        return [z(lo, LEVEL.WARN, '偏低'), z(hi, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')];
      },
      desc: '男性主要雄激素，女性由卵巢与肾上腺少量分泌。',
      review: '睾酮受采血时间与应激影响；男性偏低建议复查性腺轴，女性偏高需排查多囊卵巢综合征。'
    },
    {
      key: 'prl', name: '催乳素 PRL', group: 'body', icon: '🧬', sys: 'endocrine',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }, { u: 'mIU/L', f: 21.2 }], decimals: 1, step: 0.1, plausible: [0, 300],
      zones: function (p) {
        var hi = (p && p.sex === 'female') ? 29.2 : 17.7;
        return [z(4, LEVEL.WARN, '偏低'), z(hi, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')];
      },
      desc: '升高可致月经紊乱、溢乳与性欲下降。',
      review: 'PRL 受睡眠、乳头刺激与应激影响，应在上午安静状态下复查；明显升高需排查垂体微腺瘤。'
    },

    /* ================= 血常规（补充） ================= */
    {
      key: 'rdw_cv', name: '红细胞分布宽度 CV', group: 'blood', icon: '⭕', sys: 'circulatory',
      base: '%', units: [{ u: '%', f: 1 }], decimals: 1, step: 0.1, plausible: [9, 25],
      zones: [z(11.5, LEVEL.NORMAL, '正常'), z(14.5, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显偏高')],
      desc: '反映红细胞大小异质性，升高提示贫血形态不均。',
      review: 'RDW 升高常伴随缺铁或混合性贫血；建议结合铁代谢与血红蛋白复查，必要时加查维生素 B12/叶酸。'
    },
    {
      key: 'rdw_sd', name: '红细胞分布宽度 SD', group: 'blood', icon: '⭕', sys: 'circulatory',
      base: 'fL', units: [{ u: 'fL', f: 1 }], decimals: 1, step: 0.1, plausible: [30, 80],
      zones: [z(39, LEVEL.NORMAL, '正常'), z(46, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显偏高')],
      desc: '红细胞体积分布宽度的绝对值。',
      review: 'RDW-SD 与 RDW-CV 意义相近；建议结合 MCV 与铁代谢结果一起复查判断。'
    },
    {
      key: 'plt_pct', name: '血小板压积 PCT', group: 'blood', icon: '🟣', sys: 'immune',
      base: '%', units: [{ u: '%', f: 1 }], decimals: 2, step: 0.01, plausible: [0.01, 1.0],
      zones: [z(0.11, LEVEL.WARN, '偏低'), z(0.28, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '血小板在血液中所占体积比例，随血小板数量变化。',
      review: 'PCT 主要反映血小板总量；若同时 PLT 正常则多无临床意义，建议复查血常规。'
    },
    {
      key: 'mpv', name: '平均血小板体积 MPV', group: 'blood', icon: '🟣', sys: 'immune',
      base: 'fL', units: [{ u: 'fL', f: 1 }], decimals: 1, step: 0.1, plausible: [3, 30],
      zones: [z(7.6, LEVEL.WARN, '偏低'), z(13.2, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '反映血小板生成与活化状态。',
      review: 'MPV 需结合 PLT 一起看；单独异常多受检测影响，建议复查血常规确认。'
    },
    {
      key: 'pdw', name: '血小板分布宽度 PDW', group: 'blood', icon: '🟣', sys: 'immune',
      base: 'fL', units: [{ u: 'fL', f: 1 }], decimals: 1, step: 0.1, plausible: [5, 30],
      zones: [z(9.0, LEVEL.WARN, '偏低'), z(17.0, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '反映血小板体积大小不均程度。',
      review: 'PDW 单独轻度异常临床意义有限；建议结合 MPV 与 PLT 一起复查。'
    },

    /* ================= 血糖与胰岛（补充） ================= */
    {
      key: 'ga', name: '糖化白蛋白 GA', group: 'glu', icon: '🧬', sys: 'endocrine',
      base: '%', units: [{ u: '%', f: 1 }], decimals: 1, step: 0.1, plausible: [5, 40],
      zones: [z(11, LEVEL.NORMAL, '正常'), z(17, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '反映近 2–4 周平均血糖，比 HbA1c 更短窗口。',
      review: 'GA 受血清白蛋白代谢影响（如肝病、肾病）；若与 HbA1c 不符，建议复查并评估白蛋白。'
    },
    {
      key: 'a1_5ag', name: '1,5-脱水葡萄糖醇', group: 'glu', icon: '🧪', sys: 'endocrine',
      base: 'mg/dL', units: [{ u: 'mg/dL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 40],
      zones: [z(10, LEVEL.ABNORMAL, '明显降低'), z(14, LEVEL.WARN, '偏低'), z(null, LEVEL.NORMAL, '正常')],
      desc: '反映近 1–2 周血糖波动，尤其餐后高血糖。',
      review: '1,5-AG 受肾功能影响；数值降低提示近期血糖波动，建议结合 GA 与 HbA1c 复查。'
    },

    /* ================= 血脂（补充） ================= */
    {
      key: 'sdldl', name: '小而密 LDL', group: 'lipid', icon: '🧪', sys: 'circulatory',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }, { u: 'mg/dL', f: 38.67 }], decimals: 2, step: 0.01, plausible: [0, 5],
      zones: [z(0.24, LEVEL.NORMAL, '正常'), z(1.4, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '升高')],
      desc: '致动脉粥样硬化性更强的 LDL 亚组分。',
      review: 'sdLDL 升高与心血管风险相关；建议控制精制碳水与饱和脂肪 4–8 周后复查血脂。'
    },
    {
      key: 'ffa', name: '游离脂肪酸 FFA', group: 'lipid', icon: '🧪', sys: 'circulatory',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }, { u: 'mg/dL', f: 28.05 }], decimals: 2, step: 0.01, plausible: [0, 3],
      zones: [z(0.1, LEVEL.WARN, '偏低'), z(0.6, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '空腹血清游离脂肪酸，反映脂动员状态。',
      review: 'FFA 受空腹时长与应激影响大；建议严格空腹后复查，并关注血糖与胰岛素。'
    },
    {
      key: 'pl', name: '磷脂 PL', group: 'lipid', icon: '🧪', sys: 'circulatory',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }], decimals: 2, step: 0.01, plausible: [0.5, 6],
      zones: [z(1.3, LEVEL.WARN, '偏低'), z(3.2, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '血清磷脂，多与胆固醇、脂蛋白结合。',
      review: '磷脂异常多随血脂整体变化；建议随血脂全套复查，结合 TC/TG 一起判断。'
    },

    /* ================= 肝功能（补充） ================= */
    {
      key: 'tba', name: '总胆汁酸 TBA', group: 'liver', icon: '🫀', sys: 'digestive',
      base: 'μmol/L', units: [{ u: 'μmol/L', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 200],
      zones: [z(10, LEVEL.NORMAL, '正常'), z(20, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '餐后或肝胆阻塞时可明显升高。',
      review: 'TBA 受进食影响，应空腹采血；若升高建议复查并结合肝胆超声与转氨酶。'
    },
    {
      key: 'che', name: '胆碱酯酶 CHE', group: 'liver', icon: '🫀', sys: 'digestive',
      base: 'U/L', units: [{ u: 'U/L', f: 1 }], decimals: 0, step: 1, plausible: [1000, 30000],
      zones: [z(5000, LEVEL.WARN, '偏低'), z(12000, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '反映肝脏合成功能，有机磷中毒时骤降。',
      review: 'CHE 降低提示肝脏合成储备下降或营养不良；建议结合白蛋白复查，并排查有机磷暴露。'
    },
    {
      key: 'pa', name: '前白蛋白 PA', group: 'liver', icon: '🫀', sys: 'digestive',
      base: 'mg/L', units: [{ u: 'mg/L', f: 1 }], decimals: 0, step: 1, plausible: [50, 800],
      zones: [z(200, LEVEL.WARN, '偏低'), z(400, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '半衰期短，比白蛋白更敏感反映近期营养与肝功能。',
      review: 'PA 受炎症与营养双重影响；偏低建议改善蛋白摄入 1–2 周后复查，并查白蛋白与 CRP。'
    },
    {
      key: 'nt5', name: "5'-核苷酸酶 5'-NT", group: 'liver', icon: '🫀', sys: 'digestive',
      base: 'U/L', units: [{ u: 'U/L', f: 1 }], decimals: 0, step: 1, plausible: [0, 200],
      zones: [z(10, LEVEL.NORMAL, '正常'), z(20, LEVEL.WARN, '偏高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '肝胆疾病时升高，对胆汁淤积较特异。',
      review: "5'-NT 升高需鉴别肝胆与骨骼来源；建议结合 ALP、GGT 与肝胆超声复查。"
    },
    {
      key: 'mao', name: '单胺氧化酶 MAO', group: 'liver', icon: '🫀', sys: 'digestive',
      base: 'U/L', units: [{ u: 'U/L', f: 1 }], decimals: 0, step: 1, plausible: [0, 100],
      zones: [z(11, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '升高与肝纤维化、肝硬化相关。',
      review: 'MAO 升高需警惕肝纤维化；建议结合肝功能与肝脏弹性/超声随访复查。'
    },

    /* ================= 肾功能（补充） ================= */
    {
      key: 'b2mg', name: 'β2 微球蛋白', group: 'kidney', icon: '💧', sys: 'urogenital',
      base: 'mg/L', units: [{ u: 'mg/L', f: 1 }, { u: 'mg/dL', f: 0.1 }], decimals: 2, step: 0.01, plausible: [0.5, 10],
      zones: [z(1.0, LEVEL.WARN, '偏低'), z(3.0, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '升高反映肾小球滤过下降或淋巴增殖性疾病。',
      review: 'β2-MG 受肾功能与炎症双重影响；建议结合肌酐、胱抑素 C 与尿 β2-MG 复查。'
    },
    {
      key: 'u_pro_24h', name: '24h 尿蛋白定量', group: 'kidney', icon: '💧', sys: 'urogenital',
      base: 'g/24h', units: [{ u: 'g/24h', f: 1 }, { u: 'mg/24h', f: 1000 }], decimals: 2, step: 0.01, plausible: [0, 20],
      zones: [z(0.15, LEVEL.NORMAL, '正常'), z(0.5, LEVEL.WARN, '升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '收集 24 小时尿液测定蛋白总量，比试纸更准。',
      review: '24h 定量受留尿完整度影响；若结果异常请确认无遗漏并复查，必要时做尿蛋白电泳。'
    },
    {
      key: 'u_nag', name: '尿 NAG 酶', group: 'kidney', icon: '💧', sys: 'urogenital',
      base: 'U/L', units: [{ u: 'U/L', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 200],
      zones: [z(21, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '肾小管上皮细胞溶酶体酶，反映早期肾小管损伤。',
      review: 'NAG 升高提示肾小管损伤；建议避开感染与剧烈运动后复查，并评估用药史。'
    },
    {
      key: 'u_b2mg', name: '尿 β2 微球蛋白', group: 'kidney', icon: '💧', sys: 'urogenital',
      base: 'mg/L', units: [{ u: 'mg/L', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 50],
      zones: [z(0.3, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '升高提示肾小管重吸收障碍。',
      review: '尿 β2-MG 升高指向肾小管功能受损；建议复查并避免酸性尿标本放置过久影响结果。'
    },

    /* ================= 电解质与酸碱（补充） ================= */
    {
      key: 'anion_gap', name: '阴离子间隙 AG', group: 'electro', icon: '⚡', sys: 'other',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 40],
      zones: [z(8, LEVEL.WARN, '偏低'), z(16, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: 'Na − (Cl + HCO₃)，评估代谢性酸中毒类型。',
      review: 'AG 升高常见于乳酸、酮症或尿毒症酸中毒；建议结合血气与电解质成套复查。'
    },
    {
      key: 'co2cp', name: '二氧化碳结合力 CO₂CP', group: 'electro', icon: '⚡', sys: 'other',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }], decimals: 1, step: 0.1, plausible: [5, 50],
      zones: [z(22, LEVEL.WARN, '偏低'), z(31, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '反映血浆碳酸氢盐储备，间接提示酸碱状态。',
      review: 'CO₂CP 偏低提示代谢性酸中毒可能；建议结合血气与电解质复查，并排查腹泻/糖尿病酮症。'
    },
    {
      key: 'hco3', name: '实际碳酸氢根 HCO₃⁻', group: 'electro', icon: '⚡', sys: 'other',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }], decimals: 1, step: 0.1, plausible: [5, 50],
      zones: [z(22, LEVEL.WARN, '偏低'), z(28, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '动脉血气中的代谢性成分。',
      review: 'HCO₃⁻ 异常需结合 pH 与 PaCO₂ 判读；建议复查血气全套，勿单凭一项判断酸碱失衡。'
    },
    {
      key: 'be', name: '碱剩余 BE', group: 'electro', icon: '⚡', sys: 'other',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }], decimals: 1, step: 0.1, plausible: [-20, 20],
      zones: [z(-3, LEVEL.WARN, '偏低'), z(3, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '反映代谢性酸碱失衡的代偿程度。',
      review: 'BE 需结合 pH、HCO₃⁻ 与 PaCO₂ 一起解读；单次偏差建议复查血气全套。'
    },
    {
      key: 'lactate', name: '血乳酸 Lac', group: 'electro', icon: '⚡', sys: 'other',
      base: 'mmol/L', units: [{ u: 'mmol/L', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 20],
      zones: [z(2.2, LEVEL.NORMAL, '正常'), z(4, LEVEL.WARN, '升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '组织缺氧与灌注不足时升高。',
      review: '乳酸升高可因运动、休克或感染；建议安静状态下复查，持续升高应排查组织灌注问题。'
    },
    {
      key: 'osm', name: '血浆渗透压', group: 'electro', icon: '⚡', sys: 'other',
      base: 'mOsm/kg', units: [{ u: 'mOsm/kg', f: 1 }], decimals: 0, step: 1, plausible: [200, 400],
      zones: [z(280, LEVEL.WARN, '偏低'), z(320, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '反映血浆中溶质浓度，评估水盐平衡。',
      review: '渗透压受饮水与电解质影响；明显偏离时建议复查电解质并评估脱水/水中毒状态。'
    },

    /* ================= 甲状腺（补充） ================= */
    {
      key: 'tpoab', name: '抗甲状腺过氧化物酶抗体 TPOAb', group: 'thyroid', icon: '🦋', sys: 'endocrine',
      base: 'IU/mL', units: [{ u: 'IU/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 2000],
      zones: [z(34, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '桥本甲状腺炎最主要的自身抗体。',
      review: 'TPOAb 升高提示自身免疫性甲状腺炎；建议结合 TSH 与 FT4 每年随访，孕妇尤需关注。'
    },
    {
      key: 'tgab', name: '抗甲状腺球蛋白抗体 TgAb', group: 'thyroid', icon: '🦋', sys: 'endocrine',
      base: 'IU/mL', units: [{ u: 'IU/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 3000],
      zones: [z(115, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '常与 TPOAb 同时出现于自身免疫性甲状腺病。',
      review: 'TgAb 可干扰甲状腺球蛋白检测；若计划随访 Tg，需先确认 TgAb 是否阳性。'
    },
    {
      key: 'trab', name: '促甲状腺受体抗体 TRAb', group: 'thyroid', icon: '🦋', sys: 'endocrine',
      base: 'IU/L', units: [{ u: 'IU/L', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 50],
      zones: [z(1.75, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: 'Graves 病（毒性弥漫性甲状腺肿）的致病抗体。',
      review: 'TRAb 阳性支持 Graves 病诊断；建议结合 FT3/FT4 与 TRAb 水平评估抗甲状腺药物疗程。'
    },
    {
      key: 'calc', name: '降钙素 CT', group: 'thyroid', icon: '🦋', sys: 'endocrine',
      base: 'pg/mL', units: [{ u: 'pg/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 500],
      zones: function (p) {
        var hi = (p && p.sex === 'female') ? 5.0 : 8.4;
        return [z(hi, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')];
      },
      desc: '甲状腺髓样癌的肿瘤标志物。',
      review: '降钙素升高需警惕甲状腺髓样癌；建议结合甲状腺超声与癌胚抗原复查，必要时穿刺。'
    },
    {
      key: 'pth', name: '甲状旁腺激素 PTH', group: 'thyroid', icon: '🦋', sys: 'endocrine',
      base: 'pg/mL', units: [{ u: 'pg/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 500],
      zones: [z(15, LEVEL.WARN, '偏低'), z(65, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '调节钙磷代谢，升高常见于甲状旁腺功能亢进。',
      review: 'PTH 需与血钙、维生素 D 同看；孤立异常建议复查，并评估是否继发于低钙或肾病。'
    },

    /* ================= 心脏与炎症（补充） ================= */
    {
      key: 'ctni', name: '肌钙蛋白 I cTnI', group: 'cardiac', icon: '❤️', sys: 'circulatory',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }, { u: 'μg/L', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 100],
      zones: [z(0.04, LEVEL.NORMAL, '正常'), z(0.4, LEVEL.WARN, '升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '心肌损伤最特异、最敏感的标志物。',
      review: 'cTnI 升高（尤其伴胸痛）必须尽快就医排查心梗；轻微升高也可见于心肌炎，勿拖延复查。'
    },
    {
      key: 'ctnt', name: '肌钙蛋白 T cTnT', group: 'cardiac', icon: '❤️', sys: 'circulatory',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 100],
      zones: [z(0.1, LEVEL.NORMAL, '正常'), z(0.5, LEVEL.WARN, '升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '与 cTnI 类似，用于心肌损伤诊断。',
      review: 'cTnT 升高提示心肌损伤；若伴胸闷胸痛请立即就医，慢性肾病者也可轻度升高需鉴别。'
    },
    {
      key: 'myoglobin', name: '肌红蛋白 Mb', group: 'cardiac', icon: '❤️', sys: 'circulatory',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 1000],
      zones: [z(90, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '心肌与骨骼肌损伤均 early 升高，特异性较低。',
      review: '肌红蛋白出现早但特异性差，骨骼肌损伤也可升高；建议结合肌钙蛋白动态复查。'
    },
    {
      key: 'bnp', name: '脑钠肽 BNP', group: 'cardiac', icon: '❤️', sys: 'circulatory',
      base: 'pg/mL', units: [{ u: 'pg/mL', f: 1 }], decimals: 0, step: 1, plausible: [0, 5000],
      zones: [z(100, LEVEL.NORMAL, '正常'), z(400, LEVEL.WARN, '升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '心力衰竭筛查与严重程度评估。',
      review: 'BNP 升高提示心功能不全可能；建议结合 NT-proBNP 与心脏超声复查，并排查肺源性疾病。'
    },
    {
      key: 'ntprobnp', name: 'NT-proBNP', group: 'cardiac', icon: '❤️', sys: 'circulatory',
      base: 'pg/mL', units: [{ u: 'pg/mL', f: 1 }], decimals: 0, step: 1, plausible: [0, 10000],
      zones: [z(125, LEVEL.NORMAL, '正常'), z(450, LEVEL.WARN, '升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '与 BNP 同源，半衰期更长，更适合心衰排除。',
      review: 'NT-proBNP 随年龄升高，肾衰也会升高；建议结合肾功能与心脏超声复查解读。'
    },
    {
      key: 'ddimer', name: 'D-二聚体 D-Dimer', group: 'cardiac', icon: '🩸', sys: 'circulatory',
      base: 'mg/L', units: [{ u: 'mg/L', f: 1 }, { u: 'μg/mL', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 20],
      zones: [z(0.5, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '纤维蛋白降解产物，升高提示体内有血栓形成或溶解。',
      review: 'D-二聚体升高不等于血栓；老年患者与炎症也可升高，需结合症状与影像排查肺栓塞/深静脉血栓。'
    },
    {
      key: 'crp_conv', name: '常规 C 反应蛋白 CRP', group: 'cardiac', icon: '🔥', sys: 'immune',
      base: 'mg/L', units: [{ u: 'mg/L', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 300],
      zones: [z(10, LEVEL.NORMAL, '正常'), z(40, LEVEL.WARN, '升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '与 hs-CRP 同指标，常规法用于感染/炎症急性期。',
      review: '常规 CRP 升高提示活动性炎症或感染；建议症状消退后复查，并区分感染与组织损伤来源。'
    },
    {
      key: 'pct', name: '降钙素原 PCT', group: 'cardiac', icon: '🔥', sys: 'immune',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 100],
      zones: [z(0.5, LEVEL.NORMAL, '正常'), z(2, LEVEL.WARN, '升高'), z(null, LEVEL.ABNORMAL, '明显升高')],
      desc: '细菌感染与脓毒症的特异性标志物。',
      review: 'PCT 升高提示细菌感染可能；建议结合体温与感染指标复查，勿据单次结果经验性使用抗生素。'
    },

    /* ================= 营养与造血（补充） ================= */
    {
      key: 'vit_a', name: '维生素 A（视黄醇）', group: 'nutri', icon: '🥕', sys: 'digestive',
      base: 'mg/L', units: [{ u: 'mg/L', f: 1 }, { u: 'μmol/L', f: 3.49 }], decimals: 2, step: 0.01, plausible: [0, 3],
      zones: [z(0.2, LEVEL.WARN, '偏低'), z(0.8, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '缺乏影响视力与免疫，过量可中毒。',
      review: '维生素 A 偏低建议增加动物肝脏与深色蔬果摄入 1–2 月后复查；偏高需停补剂防蓄积中毒。'
    },
    {
      key: 'vit_e', name: '维生素 E（生育酚）', group: 'nutri', icon: '🥑', sys: 'digestive',
      base: 'mg/L', units: [{ u: 'mg/L', f: 1 }, { u: 'μmol/L', f: 2.32 }], decimals: 1, step: 0.1, plausible: [0, 60],
      zones: [z(5, LEVEL.WARN, '偏低'), z(20, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '脂溶性抗氧化维生素。',
      review: '维生素 E 偏低常见于脂肪吸收不良；建议结合血脂与饮食复查，补充需适度以免影响凝血。'
    },
    {
      key: 'epo', name: '促红细胞生成素 EPO', group: 'nutri', icon: '🩸', sys: 'endocrine',
      base: 'mU/mL', units: [{ u: 'mU/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 500],
      zones: [z(4.3, LEVEL.WARN, '偏低'), z(29, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '肾分泌，刺激红细胞生成，肾性贫血时相对不足。',
      review: 'EPO 偏低伴贫血提示肾性贫血；建议结合肾功能与血红蛋白复查，必要时评估促红素治疗。'
    },
    {
      key: 'tibc', name: '总铁结合力 TIBC', group: 'nutri', icon: '🥬', sys: 'circulatory',
      base: 'μmol/L', units: [{ u: 'μmol/L', f: 1 }, { u: 'μg/dL', f: 5.587 }], decimals: 1, step: 0.1, plausible: [10, 150],
      zones: [z(50, LEVEL.WARN, '偏低'), z(77, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏高')],
      desc: '反映血液中转铁蛋白结合铁的总能力。',
      review: 'TIBC 升高常见于缺铁，降低见于炎症/肝病；建议结合血清铁与铁蛋白复查判断铁状态。'
    },

    /* ================= 肿瘤标志物（补充，筛查参考） ================= */
    {
      key: 'ca153', name: 'CA15-3', group: 'tumor', icon: '🎗️', sys: 'other',
      base: 'U/mL', units: [{ u: 'U/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 2000],
      zones: [z(31, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '乳腺癌随访常用标志物，良性疾病也可轻度升高。',
      review: 'CA15-3 轻度升高可见于乳腺良性疾病；建议结合乳腺超声/钼靶，持续升高时复查并随访。'
    },
    {
      key: 'ca724', name: 'CA72-4', group: 'tumor', icon: '🎗️', sys: 'other',
      base: 'U/mL', units: [{ u: 'U/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 1000],
      zones: [z(6.9, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '胃肠道与卵巢肿瘤相关标志物。',
      review: 'CA72-4 升高需结合胃镜与影像；炎症与消化性溃疡也可轻度升高，建议 1–3 月复查。'
    },
    {
      key: 'cyfra', name: 'CYFRA21-1', group: 'tumor', icon: '🎗️', sys: 'other',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 500],
      zones: [z(3.3, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '非小细胞肺癌常用标志物。',
      review: 'CYFRA21-1 升高建议结合胸部 CT 复查；肾功能不全与良性肺病也可轻度升高。'
    },
    {
      key: 'nse', name: '神经元特异性烯醇化酶 NSE', group: 'tumor', icon: '🎗️', sys: 'other',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 300],
      zones: [z(16.3, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '小细胞肺癌与神经内分泌肿瘤标志物。',
      review: 'NSE 对溶血极敏感，标本需尽快分离；升高建议结合胸部影像复查，并排除标本溶血。'
    },
    {
      key: 'scc', name: '鳞状细胞癌抗原 SCC', group: 'tumor', icon: '🎗️', sys: 'other',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }], decimals: 1, step: 0.1, plausible: [0, 200],
      zones: [z(1.5, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '鳞癌（宫颈、肺、食管等）相关标志物。',
      review: 'SCC 升高建议结合相应部位影像与内镜复查；皮肤疾患与炎症也可轻度升高。'
    },
    {
      key: 'fpsa', name: '游离 PSA fPSA', group: 'tumor', icon: '🎗️', sys: 'urogenital',
      base: 'ng/mL', units: [{ u: 'ng/mL', f: 1 }], decimals: 2, step: 0.01, plausible: [0, 100],
      zones: [z(1.0, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '与总 PSA 同查，计算 fPSA/PSA 比值提高特异性。',
      review: 'fPSA 升高需结合总 PSA 与 f/t 比值判断；建议避开骑行、射精等因素 1 周后复查（男性专项）。'
    },
    {
      key: 'he4', name: '人附睾蛋白 HE4', group: 'tumor', icon: '🎗️', sys: 'urogenital',
      base: 'pmol/L', units: [{ u: 'pmol/L', f: 1 }], decimals: 0, step: 1, plausible: [0, 2000],
      zones: [z(140, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高')],
      desc: '卵巢癌敏感标志物，常与 CA125 联用。',
      review: 'HE4 升高建议结合 CA125、妇科超声与 ROMA 指数复查；经期与良性疾病也可轻度升高。'
    },

    /* ================= 尿液（补充） ================= */
    {
      key: 'u_wbc', name: '尿白细胞', group: 'urine', icon: '🧫', sys: 'urogenital',
      base: '/μL', units: [{ u: '/μL', f: 1 }], decimals: 0, step: 1, plausible: [0, 2000],
      zones: [z(25, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高（泌尿系感染可能）')],
      desc: '尿沉渣中白细胞计数，升高提示泌尿系感染。',
      review: '尿白细胞升高提示感染可能；建议清洁中段尿、避开经期复查，并结合尿培养判断。'
    },
    {
      key: 'u_rbc', name: '尿红细胞', group: 'urine', icon: '🧫', sys: 'urogenital',
      base: '/μL', units: [{ u: '/μL', f: 1 }], decimals: 0, step: 1, plausible: [0, 2000],
      zones: [z(25, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '升高（血尿可能）')],
      desc: '尿沉渣中红细胞计数，升高提示血尿。',
      review: '尿红细胞升高需区分肾性与非肾性；建议避开剧烈运动与月经，复查并结合尿相位差镜检。'
    },
    {
      key: 'u_vol_24h', name: '24h 尿量', group: 'urine', icon: '🧫', sys: 'urogenital',
      base: 'mL/24h', units: [{ u: 'mL/24h', f: 1 }, { u: 'L/24h', f: 0.001 }], decimals: 0, step: 10, plausible: [100, 8000],
      zones: [z(1000, LEVEL.WARN, '偏少'), z(2000, LEVEL.NORMAL, '正常'), z(null, LEVEL.WARN, '偏多')],
      desc: '24 小时总尿量，评估水代谢与肾功能。',
      review: '24h 尿量受饮水与留尿完整度影响；明显多尿或少尿建议准确留尿复查并查血糖与电解质。'
    }
  ];

  var BY_KEY = {};
  METRICS.forEach(function (m) { BY_KEY[m.key] = m; });

  /* ---------------- 用户自定义指标（v1.8.2）----------------
   * 批量识别遇到未内置参数时，用户可手动确认注册为自定义指标：
   * { key, name, abbr, unit, refLo, refHi } → 生成一个带参考区间的
   * 数值指标（无区间则 zones:null，仅记录趋势）。
   * 持久化在 localStorage['metamarker.userMetrics.v1']，启动时恢复。 */
  var USER_METRICS_KEY = 'metamarker.userMetrics.v1';
  function userMetricDef(d) {
    if (!d || !d.key || !d.name) return null;
    var unit = String(d.unit || '');
    var lo = (d.refLo === '' || d.refLo == null || isNaN(Number(d.refLo))) ? null : Number(d.refLo);
    var hi = (d.refHi === '' || d.refHi == null || isNaN(Number(d.refHi))) ? null : Number(d.refHi);
    var zones = null;
    if (lo !== null || hi !== null) {
      zones = [];
      if (lo !== null) zones.push(z(lo, LEVEL.WARN, '偏低'));
      zones.push(z(hi, LEVEL.NORMAL, '正常'));
      zones.push(z(null, LEVEL.WARN, '偏高'));
    }
    return {
      key: String(d.key), name: String(d.name), group: 'other', icon: '🧾', sys: 'other',
      base: unit, units: [{ u: unit, f: 1 }], decimals: 2, step: 0.01,
      plausible: [0, 1000000], zones: zones, userDefined: true,
      abbr: String(d.abbr || ''),
      desc: '用户自定义指标（批量识别时手动确认创建）。',
      review: '自定义指标参考范围由你手动填写，仅供参考；具体解读请以医院报告或医生意见为准。'
    };
  }
  function loadUserMetrics() {
    try {
      var raw = global.localStorage.getItem(USER_METRICS_KEY);
      if (!raw) return;
      var arr = JSON.parse(raw);
      (arr || []).forEach(function (d) {
        var m = userMetricDef(d);
        if (!m) return;
        if (BY_KEY[m.key]) return;            /* 与内置冲突时内置优先 */
        METRICS.push(m); BY_KEY[m.key] = m;
      });
    } catch (e) { }
  }
  function registerUserMetric(d) {
    var m = userMetricDef(d);
    if (!m) return null;
    if (!BY_KEY[m.key]) { METRICS.push(m); }
    else {   /* 已存在（重复确认）→ 覆盖定义 */
      for (var i = 0; i < METRICS.length; i++) if (METRICS[i].key === m.key) { METRICS[i] = m; break; }
    }
    BY_KEY[m.key] = m;
    try {
      var arr = [];
      METRICS.forEach(function (x) { if (x.userDefined) arr.push({ key: x.key, name: x.name, abbr: x.abbr, unit: x.base, refLo: (x.zones && x.zones[0] && x.zones[0].upTo), refHi: (x.zones && x.zones[1] ? x.zones[1].upTo : null) }); });
      global.localStorage.setItem(USER_METRICS_KEY, JSON.stringify(arr));
    } catch (e) { }
    return m;
  }
  loadUserMetrics();

  /* ---------------- 单位换算 ---------------- */
  function unitInfo(key, unit) {
    var m = BY_KEY[key]; if (!m) return null;
    if (!unit) return m.units[0];
    for (var i = 0; i < m.units.length; i++) if (m.units[i].u === unit) return m.units[i];
    return m.units[0];
  }
  function toBase(key, value, unit) { var u = unitInfo(key, unit); return value / (u ? u.f : 1); }
  function fromBase(key, value, unit) { var u = unitInfo(key, unit); return value * (u ? u.f : 1); }
  function unitOptions(key) { return (BY_KEY[key] || { units: [] }).units.map(function (x) { return x.u; }); }

  /* ---------------- 分级判定 ---------------- */
  var CUSTOM = {};
  function setCustomZones(key, arr) { if (!arr) delete CUSTOM[key]; else CUSTOM[key] = arr; }
  function zonesFor(key, profile) {
    var m = BY_KEY[key]; if (!m || !m.zones) return null;
    var zs = (typeof m.zones === 'function') ? m.zones(profile || {}) : m.zones;
    var c = CUSTOM[key];
    if (c && c.length) {
      var out = [], ci = 0, ok = true;
      for (var i = 0; i < zs.length; i++) {
        if (zs[i].upTo === null) { out.push({ upTo: null, level: zs[i].level, label: zs[i].label }); continue; }
        if (ci >= c.length || c[ci] === null || c[ci] === '' || isNaN(c[ci])) { ok = false; break; }
        out.push({ upTo: parseFloat(c[ci]), level: zs[i].level, label: zs[i].label }); ci++;
      }
      if (ok && ci === c.length) zs = out;
    }
    return zs;
  }
  function customBoundaries(key, profile) {
    var zs = zonesFor(key, profile);
    if (!zs) return [];
    return zs.filter(function (x) { return x.upTo !== null; })
             .map(function (x) { return { upTo: x.upTo, level: x.level, label: x.label }; });
  }
  function evaluate(key, baseValue, profile) {
    var zs = zonesFor(key, profile);
    if (!zs) return { level: LEVEL.NORMAL, label: '—' };
    for (var i = 0; i < zs.length; i++) {
      if (zs[i].upTo === null || baseValue <= zs[i].upTo) return { level: zs[i].level, label: zs[i].label };
    }
    var last = zs[zs.length - 1];
    return { level: last.level, label: last.label };
  }
  function refText(key, profile) {
    var zs = zonesFor(key, profile);
    if (!zs) return '个体化目标';
    var normals = zs.filter(function (x) { return x.level === LEVEL.NORMAL; });
    if (!normals.length) return '—';
    var lo = null, hi = null;
    for (var i = 0; i < zs.length; i++) {
      if (zs[i].level === LEVEL.NORMAL) { if (lo === null) lo = (i === 0 ? null : zs[i - 1].upTo); hi = zs[i].upTo; }
    }
    var s;
    if (hi === null && lo === null) s = '不限';
    else if (hi === null) s = '> ' + fmtNum(lo);
    else if (lo === null) s = '< ' + fmtNum(hi);
    else s = fmtNum(lo) + ' – ' + fmtNum(hi);
    return s;
  }
  function fmtNum(v) { return (Math.round(v * 100) / 100).toString(); }

  /* ---------------- 衍生指标计算 ---------------- */
  function computeDerived(key, dayMap, profile) {
    if (key === 'bmi') {
      if (!profile || !profile.height || dayMap.weight == null) return null;
      var h = profile.height / 100;
      return dayMap.weight / (h * h);
    }
    if (key === 'homa_ir') {
      if (dayMap.fbg == null || dayMap.fins == null) return null;
      return dayMap.fbg * dayMap.fins / 22.5;
    }
    if (key === 'nonhdl') {
      if (dayMap.tc == null || dayMap.hdl == null) return null;
      return dayMap.tc - dayMap.hdl;
    }
    if (key === 'ag') {
      if (dayMap.alb == null || dayMap.glb == null || dayMap.glb === 0) return null;
      return dayMap.alb / dayMap.glb;
    }
    if (key === 'egfr') {
      if (dayMap.cr == null || !profile) return null;
      var age = null;
      if (profile.birthDate) {
        var b = new Date(profile.birthDate);
        if (!isNaN(b)) {
          var now = new Date();
          age = now.getFullYear() - b.getFullYear();
          var mm = now.getMonth() - b.getMonth();
          if (mm < 0 || (mm === 0 && now.getDate() < b.getDate())) age--;
        }
      }
      if (age == null || age <= 0) return null;
      var scrMgdl = dayMap.cr / 88.4;           /* μmol/L -> mg/dL */
      if (scrMgdl <= 0) return null;
      var female = profile.sex === 'female';
      var e = 175 * Math.pow(scrMgdl, -1.154) * Math.pow(age, -0.203) * (female ? 0.742 : 1);
      return e;
    }
    return null;
  }

  /* ---------------- 数值格式化 ---------------- */
  function format(key, baseValue, unit) {
    var m = BY_KEY[key]; if (!m) return String(baseValue);
    if (baseValue === null || baseValue === undefined || isNaN(baseValue)) return '—';
    var v = fromBase(key, baseValue, unit || m.base);
    var d = m.decimals;
    var s = d === 0 ? Math.round(v).toString() : v.toFixed(d);
    return s + (m.base && m.units.length && m.base ? ' ' + (unit || m.base) : (unit || ''));
  }
  function formatNum(key, baseValue, unit) {
    var m = BY_KEY[key]; if (!m) return String(baseValue);
    if (baseValue === null || baseValue === undefined || isNaN(baseValue)) return '—';
    var v = fromBase(key, baseValue, unit || m.base);
    return m.decimals === 0 ? Math.round(v).toString() : v.toFixed(m.decimals);
  }
  /* 该指标首次异常的差异化复查建议 */
  function reviewText(key) {
    var m = BY_KEY[key];
    if (!m) return '单次结果可能受多种因素影响，建议不同日期复查确认，不要仅凭一次结果判断。';
    return m.review || ('单次 ' + m.name + ' 结果可能受近期作息与身体状况影响，建议不同日期复查确认，不要仅凭一次结果判断。');
  }

  global.MT = global.MT || {};
  global.MT.LEVEL = LEVEL;
  global.MT.GROUPS = GROUPS;
  global.MT.METRICS = METRICS;
  global.MT.metric = function (k) { return BY_KEY[k] || null; };
  global.MT.toBase = toBase;
  global.MT.fromBase = fromBase;
  global.MT.unitOptions = unitOptions;
  global.MT.evaluate = evaluate;
  global.MT.refText = refText;
  global.MT.computeDerived = computeDerived;
  global.MT.format = format;
  global.MT.formatNum = formatNum;
  global.MT.zonesFor = zonesFor;
  global.MT.setCustomZones = setCustomZones;
  global.MT.customBoundaries = customBoundaries;
  global.MT.reviewText = reviewText;
  global.MT.registerUserMetric = registerUserMetric;   /* v1.8.2：用户自定义指标 */
})(window);
