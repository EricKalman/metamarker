/* =========================================================================
 * 体鉴 Metamarker - 临床词典（v1.8.0）
 * 内置常见临床检验/检查术语的通俗解释，帮助用户看懂自己的化验单。
 * 全部内容为通用科普参考，不构成诊疗建议。
 * 纯本地静态数据，无任何网络请求。
 * ========================================================================= */
(function (global) {
  'use strict';

  /* 术语分类 */
  var CATS = [
    { id: 'lab', name: '化验单常见', icon: '🧪' },
    { id: 'report', name: '检查报告常见', icon: '📋' },
    { id: 'term', name: '临床术语', icon: '📖' },
    { id: 'abbrev', name: '缩写与符号', icon: '🔤' }
  ];

  /* 词条：{ term, cat, explain, related: [指标key] } */
  var TERMS = [
    /* ================ 化验单常见 ================ */
    { term: '参考区间', cat: 'lab', explain: '化验单上标注的正常值范围，由实验室根据健康人群统计得出。超出参考区间不一定代表患病，需结合症状与复查判断。不同医院、不同检测方法的参考区间可能不同。', related: [] },
    { term: '临界值', cat: 'lab', explain: '刚好落在参考区间边缘附近的数值。建议择期复查、观察趋势，而不是仅凭一次结果下结论。', related: [] },
    { term: '危急值', cat: 'lab', explain: '明显偏离正常、可能危及生命或需立即处理的检验结果。医院会第一时间电话通知医生，患者应立即就医。', related: [] },
    { term: '空腹采血', cat: 'lab', explain: '采血前 8–10 小时不进食（可少量饮水），通常指前一晚晚饭后至次日早晨采血。血糖、血脂等指标需空腹采血才有可比性。', related: ['fbg', 'tc', 'tg'] },
    { term: '餐后 2 小时', cat: 'lab', explain: '从吃第一口饭开始计时的 2 小时。用于餐后血糖检测，反映身体对糖负荷的处理能力。', related: ['pg2h'] },
    { term: '复查', cat: 'lab', explain: '间隔一段时间后再次检测同一指标。用于排除偶然误差、观察变化趋势。多数指标异常后建议 1–4 周后复查。', related: [] },
    { term: '糖化血红蛋白', cat: 'lab', explain: '反映近 2–3 个月平均血糖水平的指标，不受单次进食影响，是评估长期血糖控制的金标准。', related: ['hba1c'] },
    { term: '空腹血糖受损', cat: 'lab', explain: '空腹血糖处于 6.1–7.0 mmol/L 之间的状态，属于糖尿病前期，提示胰岛功能已开始下降，是生活方式干预的关键窗口。', related: ['fbg'] },
    { term: '糖耐量减低', cat: 'lab', explain: '餐后 2 小时血糖处于 7.8–11.1 mmol/L 之间的状态，同属糖尿病前期，部分人可通过饮食运动逆转。', related: ['pg2h'] },
    { term: '胰岛素抵抗', cat: 'lab', explain: '身体细胞对胰岛素的反应减弱，需要更多胰岛素才能维持正常血糖。常伴中心性肥胖、黑棘皮征，是 2 型糖尿病的前奏。', related: ['fins', 'homa_ir'] },
    { term: 'HOMA-IR', cat: 'lab', explain: '用空腹血糖与空腹胰岛素计算的胰岛素抵抗指数（血糖×胰岛素/22.5）。数值越高提示抵抗越明显，通常 >2.5 提示关注。', related: ['homa_ir', 'fbg', 'fins'] },
    { term: '血脂四项', cat: 'lab', explain: '总胆固醇、甘油三酯、低密度脂蛋白胆固醇、高密度脂蛋白胆固醇的合称，是评估心血管风险的基础组合。', related: ['tc', 'tg', 'ldl', 'hdl'] },
    { term: '坏胆固醇', cat: 'lab', explain: '低密度脂蛋白胆固醇（LDL-C）的俗称，把胆固醇运往血管壁，水平过高会沉积形成斑块，是动脉粥样硬化的主要危险因素。', related: ['ldl'] },
    { term: '好胆固醇', cat: 'lab', explain: '高密度脂蛋白胆固醇（HDL-C）的俗称，把血管壁的胆固醇运回肝脏代谢，水平较高通常对血管有保护作用。', related: ['hdl'] },
    { term: '非高密度脂蛋白胆固醇', cat: 'lab', explain: '总胆固醇减去高密度脂蛋白胆固醇，代表所有"致动脉粥样硬化"的胆固醇总和，甘油三酯高时尤其有参考价值。', related: ['nonhdl', 'tc', 'hdl'] },
    { term: '转氨酶升高', cat: 'lab', explain: 'ALT/AST 高于参考区间，常见原因包括脂肪肝、饮酒、药物、剧烈运动与熬夜。轻度升高建议复查并查肝脏超声。', related: ['alt', 'ast'] },
    { term: '胆红素升高', cat: 'lab', explain: '总胆红素高于参考区间。轻度升高且其余肝功能正常时，部分人为体质性（Gilbert 综合征）；明显升高伴皮肤发黄需就医。', related: ['tbil'] },
    { term: '肌酐', cat: 'lab', explain: '肌肉代谢的废物，经肾脏排出。血肌酐升高通常提示肾功能下降，但受肌肉量影响大，需结合 eGFR 判断。', related: ['cr', 'egfr'] },
    { term: 'eGFR（估算肾小球滤过率）', cat: 'lab', explain: '用肌酐、年龄、性别计算的肾脏滤过能力估算值。≥90 正常，60–89 轻度下降，<60 持续存在提示慢性肾脏病，需专科评估。', related: ['egfr', 'cr'] },
    { term: '尿蛋白', cat: 'lab', explain: '尿液中出现蛋白质，提示肾小球滤过屏障可能受损。持续性蛋白尿需肾内科进一步检查（尿微量白蛋白/肌酐比）。', related: [] },
    { term: '尿酸升高', cat: 'lab', explain: '血尿酸超过 420 μmol/L 即为高尿酸血症。长期升高可引发痛风、损伤肾脏，与饮食嘌呤、果糖饮料、饮酒关系密切。', related: ['ua'] },
    { term: '贫血', cat: 'lab', explain: '血红蛋白低于参考区间，导致携氧能力下降。常见类型有缺铁性（小细胞）、巨幼细胞性（大细胞）等，需结合 MCV/MCH 分型。', related: ['hgb', 'mcv', 'mch'] },
    { term: '小细胞性贫血', cat: 'lab', explain: '平均红细胞体积（MCV）偏低的贫血，最常见原因是缺铁，需查铁蛋白确认。', related: ['mcv', 'hgb'] },
    { term: '大细胞性贫血', cat: 'lab', explain: '平均红细胞体积（MCV）偏高的贫血，常见于维生素 B12 或叶酸缺乏，需进一步检查原因。', related: ['mcv', 'hgb'] },
    { term: '白细胞升高', cat: 'lab', explain: '常见于细菌感染、应激、剧烈运动后。轻度升高无症状时建议 1–2 周后复查血常规。', related: ['wbc'] },
    { term: '白细胞减少', cat: 'lab', explain: '常见于病毒感染恢复期、药物影响。明显减少或反复出现需血液科评估。', related: ['wbc'] },
    { term: '血小板减少', cat: '容易出现瘀斑、出血倾向。轻度减少可见于病毒感染后，明显减少需血液科就诊。', cat: 'lab', explain: '容易出现瘀斑、出血倾向。轻度减少可见于病毒感染后，明显减少需血液科就诊。', related: ['plt'] },
    { term: '血沉增快', cat: 'lab', explain: '红细胞沉降率超过参考区间，为非特异性炎症信号，可因感染、免疫病、贫血等引起，需结合 CRP 与症状判断。', related: ['esr'] },
    { term: 'CRP（C 反应蛋白）', cat: 'lab', explain: '肝脏产生的急性期蛋白，炎症或组织损伤时迅速升高，比血沉更灵敏。细菌感染时常明显升高，病毒感染多为轻度。', related: ['crp'] },
    { term: '甲功五项', cat: 'lab', explain: 'TSH、FT3、FT4（及 TT3、TT4）的合称，用于评估甲状腺功能。TSH 是最敏感的筛查指标。', related: ['tsh', 'ft3', 'ft4'] },
    { term: 'TSH 升高', cat: 'lab', explain: '促甲状腺激素升高多提示甲状腺功能减退（甲减）或亚临床甲减，需结合 FT4 判断，由内分泌科医生解读。', related: ['tsh', 'ft4'] },
    { term: '甲状腺结节', cat: 'lab', explain: '甲状腺内的局灶性病变，绝大多数为良性。超声分级 TI-RADS 3 类以下恶性风险低，遵医嘱定期随访即可。', related: [] },
    { term: '肿瘤标志物', cat: 'lab', explain: '由肿瘤细胞或机体反应产生的物质，用于辅助诊断与疗效监测。轻度升高不等于患癌（炎症也可引起），明显升高或持续上升需专科检查。', related: [] },
    { term: '幽门螺杆菌阳性', cat: 'lab', explain: '提示胃内存在幽门螺杆菌感染，与慢性胃炎、消化性溃疡及胃癌相关。是否根除治疗由消化科医生评估（结合症状与胃镜）。', related: [] },
    { term: '便潜血阳性', cat: 'lab', explain: '提示消化道可能存在少量出血，痔疮、肠道炎症、息肉均可引起。需复查并遵医嘱进一步检查（肠镜）。', related: [] },
    { term: '空腹胰岛素', cat: 'lab', explain: '空腹状态下测定的胰岛素水平，与空腹血糖一起用于计算胰岛素抵抗指数。需与空腹血糖同日采集。', related: ['fins'] },
    { term: '同型半胱氨酸', cat: 'lab', explain: '氨基酸代谢中间产物，水平升高与心血管风险相关，叶酸/B 族维生素缺乏时升高。', related: [] },
    { term: '维生素 D 缺乏', cat: 'lab', explain: '25-羟维生素 D 低于 20 ng/mL 提示缺乏，与骨质疏松、免疫调节相关，可经晒太阳与补充剂改善（遵医嘱）。', related: [] },
    { term: '铁蛋白', cat: 'lab', explain: '体内铁储备的指标。偏低提示缺铁（缺铁性贫血早期），升高可见于炎症、肝脏疾病等。', related: [] },

    /* ================ 检查报告常见 ================ */
    { term: '超声报告"回声增强"', cat: 'report', explain: '超声图像上组织反射比正常更亮。脂肪肝常表现为"肝实质回声增强"，需结合肝功能判断。', related: ['alt'] },
    { term: '脂肪肝', cat: 'report', explain: '肝细胞内脂肪堆积过多的状态，与肥胖、饮酒、代谢异常相关。多数通过减重、饮食调整与运动可改善。', related: ['alt', 'ggt', 'tg'] },
    { term: '肝囊肿', cat: 'report', explain: '肝脏内含液体的囊性结构，绝大多数为先天性、良性，通常无需处理，遵医嘱定期复查超声即可。', related: [] },
    { term: '肾囊肿', cat: 'report', explain: '肾脏内含液体的囊性结构，多为良性。单纯性小囊肿通常只需定期复查，复杂囊肿需专科评估。', related: [] },
    { term: '胆囊息肉', cat: 'report', explain: '胆囊壁向腔内突起的病变，多为胆固醇性息肉（良性）。单发、直径 >1cm、基底宽者需外科评估。', related: [] },
    { term: '胆囊结石', cat: 'report', explain: '胆囊内形成的结石。无症状者通常观察随访；反复发作右上腹痛需外科评估。', related: [] },
    { term: '甲状腺 TI-RADS 分级', cat: 'report', explain: '甲状腺超声的恶性风险分级：1–2 类基本良性，3 类低风险（<5%），4 类及以上需专科评估是否穿刺。', related: [] },
    { term: '乳腺 BI-RADS 分级', cat: 'report', explain: '乳腺影像的恶性风险分级：1–2 类良性，3 类恶性风险 <2%（定期随访），4 类及以上需活检评估。', related: [] },
    { term: '肺结节', cat: 'report', explain: '肺内直径 ≤3cm 的局灶阴影，绝大多数为良性（陈旧炎症、淋巴结等）。医生会按大小、密度与变化趋势决定随访间隔。', related: [] },
    { term: '磨玻璃结节', cat: 'report', explain: 'CT 上呈淡淡磨砂玻璃样的肺结节，部分为早期病变表现。小而稳定的磨玻璃结节常多年不变，遵医嘱随访。', related: [] },
    { term: '心电图 ST-T 改变', cat: 'report', explain: '心电图上 ST 段/T 波形态变化，可见于心肌缺血，也常见于体位、情绪、电解质影响。需结合症状与心内科评估。', related: [] },
    { term: '窦性心律不齐', cat: 'report', explain: '窦房结主导的心律随呼吸快慢略不均齐，年轻人中非常常见，多为生理现象，一般无需治疗。', related: [] },
    { term: '窦性心动过缓', cat: 'report', explain: '静息心率低于 60 次/分。运动人群常见且无害；若伴头晕、乏力、晕厥需心内科评估。', related: [] },
    { term: '早搏', cat: 'report', explain: '提前出现的心脏搏动，健康人也可偶发。无器质性心脏病且偶发时通常无需治疗；频发伴心慌需评估。', related: [] },
    { term: '左心室舒张功能减退', cat: 'report', explain: '心脏超声上心室松弛能力下降的表现，随年龄增长常见，需结合血压与症状综合判断。', related: [] },
    { term: '颈动脉斑块', cat: 'report', explain: '颈动脉内膜下的粥样硬化斑块，提示全身动脉粥样硬化可能。医生会按狭窄程度与稳定性决定治疗与随访。', related: ['ldl'] },
    { term: '骨密度 T 值', cat: 'report', explain: '与年轻成人平均值相比的骨密度差值：≥-1 正常，-1 至 -2.5 为骨量减少，≤-2.5 为骨质疏松。', related: [] },
    { term: '骨量减少', cat: 'report', explain: '骨密度 T 值在 -1 至 -2.5 之间，是骨质疏松的前期状态。负重运动、钙与维生素 D 摄入有助于延缓进展。', related: [] },
    { term: '胃镜"慢性非萎缩性胃炎"', cat: 'report', explain: '胃镜下胃黏膜轻度炎症表现，是体检中最常见的胃镜诊断之一，多数无需特殊治疗，对症处理即可。', related: [] },
    { term: '肠化生', cat: 'report', explain: '胃黏膜细胞被肠型细胞替代的病理改变，属于慢性萎缩性胃炎的伴随表现，需遵医嘱定期胃镜随访。', related: [] },
    { term: 'HP 阳性（胃镜病理）', cat: 'report', explain: '病理切片发现幽门螺杆菌，提示活动性感染。是否根除治疗由消化科医生结合胃镜表现决定。', related: [] },
    { term: '宫颈 TCT/HPV 筛查', cat: 'report', explain: '宫颈癌筛查的两种方法：TCT 看细胞形态，HPV 查病毒。两者联合筛查间隔通常为 3–5 年（遵当地指南）。', related: [] },
    { term: '尿常规镜检白细胞', cat: 'report', explain: '尿液中白细胞增多，提示泌尿系统可能存在感染。留取中段尿复查可减少污染干扰。', related: [] },
    { term: '尿酸盐结晶', cat: 'report', cat2: 'report', explain: '关节超声或双能 CT 发现的尿酸钠结晶沉积，是痛风的影像学证据。', related: ['ua'] },

    /* ================ 临床术语 ================ */
    { term: '代谢综合征', cat: 'term', explain: '中心性肥胖合并以下至少两项：血压升高、血糖升高、甘油三酯升高、高密度脂蛋白降低。提示心血管与糖尿病风险显著上升。', related: ['waist', 'sbp', 'fbg', 'tg', 'hdl'] },
    { term: '糖尿病前期', cat: 'term', explain: '空腹血糖受损与糖耐量减低的统称，血糖高于正常但未达糖尿病标准。此阶段生活方式干预效果最好。', related: ['fbg', 'pg2h', 'hba1c'] },
    { term: '2 型糖尿病', cat: 'term', explain: '以胰岛素抵抗伴分泌相对不足为特征的慢性病，占糖尿病的 90% 以上。诊断需由医生结合多次血糖与 HbA1c 确定。', related: ['fbg', 'hba1c'] },
    { term: '高血压', cat: 'term', explain: '未使用降压药情况下非同日三次测量收缩压 ≥140 和/或舒张压 ≥90 mmHg。家庭自测血压 ≥135/85 提示可能高血压。', related: ['sbp', 'dbp'] },
    { term: '白大衣高血压', cat: 'term', explain: '诊室血压偏高但家庭自测正常的现象，由紧张引起。家庭血压记录有助于识别。', related: ['sbp', 'dbp'] },
    { term: '隐匿性高血压', cat: 'term', explain: '诊室血压正常但家庭自测或动态血压偏高，危害与持续性高血压相同，需医生评估。', related: ['sbp', 'dbp'] },
    { term: '动脉粥样硬化', cat: 'term', explain: '脂质在动脉壁沉积形成斑块的慢性过程，是冠心病、脑梗的共同基础。控制血脂、血压、血糖与吸烟可延缓进展。', related: ['ldl', 'sbp'] },
    { term: '冠心病', cat: 'term', explain: '冠状动脉粥样硬化使管腔狭窄、心肌供血不足的疾病。典型表现为活动后胸闷胸痛，需心内科评估。', related: [] },
    { term: '心力衰竭', cat: 'term', explain: '心脏泵血能力下降的综合征，表现为活动耐量下降、下肢水肿、夜间憋醒。需规范治疗与长期管理。', related: [] },
    { term: '慢性肾脏病', cat: 'term', explain: '肾脏结构或功能异常超过 3 个月。按 eGFR 分期 G1–G5，早中期通过控制血压血糖、避免肾毒性药物可延缓进展。', related: ['cr', 'egfr'] },
    { term: '痛风', cat: 'term', explain: '尿酸盐结晶沉积在关节引发的炎症，典型表现为夜间突发第一跖趾关节红肿热痛。急性期需休息并遵医嘱用药。', related: ['ua'] },
    { term: '骨质疏松症', cat: 'term', explain: '骨量减少与骨微结构破坏导致骨脆性增加的疾病，轻微外伤即可骨折。绝经后女性与高龄老人高发。', related: [] },
    { term: '桥本甲状腺炎', cat: 'term', explain: '自身免疫性甲状腺炎，抗体攻击甲状腺组织，早期甲功正常，逐渐发展为甲减。需内分泌科随访。', related: ['tsh', 'ft4'] },
    { term: '亚临床甲减', cat: 'term', explain: 'TSH 升高但 FT4 正常的状态。多数观察随访即可，是否用药由内分泌科医生决定。', related: ['tsh', 'ft4'] },
    { term: '缺铁性贫血', cat: 'term', explain: '铁摄入不足、吸收障碍或丢失过多导致的贫血。补铁前应查明原因（尤其消化道隐性失血）。', related: ['hgb', 'mcv'] },
    { term: '肠易激综合征', cat: 'term', explain: '反复腹痛伴排便习惯改变、但检查无器质性病变的功能性肠病。压力管理与饮食调整是基础治疗。', related: [] },
    { term: '胃食管反流病', cat: 'term', explain: '胃内容物反流引起烧心、反酸的疾病。减重、抬高床头、避免睡前饮食可改善。', related: [] },
    { term: '脂肪性肝病', cat: 'term', explain: '以肝细胞脂肪变为特征的肝病，分酒精性与非酒精性。非酒精性脂肪肝与代谢异常密切相关，减重是核心干预。', related: ['alt', 'ggt'] },
    { term: '睡眠呼吸暂停', cat: 'term', explain: '睡眠中反复出现呼吸暂停或低通气，表现为鼾声大、白天嗜睡。长期未治疗增加心血管风险，可做睡眠监测确诊。', related: [] },
    { term: '失眠障碍', cat: 'term', explain: '入睡困难、睡眠维持困难或早醒，且影响白天状态，每周 ≥3 次、持续 ≥3 个月。认知行为治疗是首选。', related: [] },
    { term: '抑郁症', cat: 'term', explain: '持续情绪低落、兴趣减退 ≥2 周伴生理症状的疾病，需要规范治疗。若出现自伤念头请立即求助心理危机热线。', related: [] },
    { term: '焦虑障碍', cat: 'term', explain: '过度担忧与躯体紧张持续存在、难以自控的疾病。规范治疗有效，回避会加重。', related: [] },
    { term: '多囊卵巢综合征', cat: 'term', explain: '育龄女性常见的内分泌疾病，表现为月经稀发、高雄激素表现与卵巢多囊样改变，常伴胰岛素抵抗。', related: ['fins'] },
    { term: '甲状腺功能亢进', cat: 'term', explain: '甲状腺激素分泌过多导致心慌、怕热多汗、体重下降、手抖的疾病，需内分泌科规范治疗。', related: ['tsh', 'ft3', 'ft4'] },
    { term: '高黏血症', cat: 'term', explain: '民间对血液黏稠度高的说法，并非规范临床诊断。相关因素包括脱水、红细胞增多、血脂升高等，应关注具体指标。', related: ['hct', 'tg'] },
    { term: '免疫力低下', cat: 'term', explain: '通俗说法，医学上需区分免疫缺陷（少见）与亚健康状态。规律作息、均衡营养、疫苗接种是基础。', related: [] },
    { term: '亚健康', cat: 'term', explain: '介于健康与疾病之间的状态，表现为疲劳、睡眠差、效率下降。虽非疾病，但持续存在建议体检排查。', related: [] },

    /* ================ 缩写与符号 ================ */
    { term: 'WBC / RBC / HGB / PLT', cat: 'abbrev', explain: '白细胞 / 红细胞 / 血红蛋白 / 血小板的英文缩写，血常规的核心四项。', related: ['wbc', 'rbc', 'hgb', 'plt'] },
    { term: 'ALT / AST', cat: 'abbrev', explain: '丙氨酸氨基转移酶 / 天冬氨酸氨基转移酶，肝细胞损伤时释放入血，是最常用的肝功能酶学指标。', related: ['alt', 'ast'] },
    { term: 'GGT', cat: 'abbrev', explain: 'γ-谷氨酰转肽酶，胆道疾病与饮酒、脂肪肝时升高。', related: ['ggt'] },
    { term: 'ALP', cat: 'abbrev', explain: '碱性磷酸酶，来自肝脏与骨骼。儿童生长期与孕妇生理性升高。', related: [] },
    { term: 'TBIL / DBIL', cat: 'abbrev', explain: '总胆红素 / 直接胆红素，评估黄疸与胆道梗阻的指标。', related: ['tbil'] },
    { term: 'BUN / Cr', cat: 'abbrev', explain: '尿素氮 / 肌酐，反映肾脏排泄功能的常用指标。', related: ['urea', 'cr'] },
    { term: 'UA', cat: 'abbrev', explain: '尿酸，嘌呤代谢终产物，升高与痛风、肾结石相关。', related: ['ua'] },
    { term: 'TC / TG / LDL-C / HDL-C', cat: 'abbrev', explain: '总胆固醇 / 甘油三酯 / 低密度脂蛋白胆固醇 / 高密度脂蛋白胆固醇。', related: ['tc', 'tg', 'ldl', 'hdl'] },
    { term: 'FBG / OGTT / HbA1c', cat: 'abbrev', explain: '空腹血糖 / 口服葡萄糖耐量试验 / 糖化血红蛋白，血糖评估三件套。', related: ['fbg', 'pg2h', 'hba1c'] },
    { term: 'TSH / FT3 / FT4', cat: 'abbrev', explain: '促甲状腺激素 / 游离三碘甲状腺原氨酸 / 游离甲状腺素，甲状腺功能核心组合。', related: ['tsh', 'ft3', 'ft4'] },
    { term: 'hs-CRP', cat: 'abbrev', explain: '超敏 C 反应蛋白，比普通 CRP 能检测更低浓度的炎症水平，用于心血管风险评估。', related: ['crp'] },
    { term: 'PSA', cat: 'abbrev', explain: '前列腺特异性抗原，前列腺癌筛查指标。轻度升高也见于前列腺增生与炎症。', related: [] },
    { term: 'CEA / AFP / CA19-9', cat: 'abbrev', explain: '癌胚抗原 / 甲胎蛋白 / 糖类抗原 19-9，常用肿瘤标志物。轻度升高不等于患癌，需动态观察。', related: [] },
    { term: '↑ / ↓ 箭头', cat: 'abbrev', explain: '化验单上表示高于（↑）或低于（↓）参考区间的标记。有箭头不一定是病，需医生结合临床解读。', related: [] },
    { term: 'H / L 标记', cat: 'abbrev', explain: 'High / Low 的缩写，含义同 ↑/↓，表示结果高于或低于参考区间。', related: [] },
    { term: 'mmol/L 与 mg/dL', cat: 'abbrev', explain: '血糖、血脂的两种浓度单位。血糖 1 mmol/L ≈ 18 mg/dL；胆固醇 1 mmol/L ≈ 38.7 mg/dL。看化验单先看单位。', related: ['fbg', 'tc'] },
    { term: 'μU/mL 与 pmol/L', cat: 'abbrev', explain: '胰岛素的两种单位，1 μU/mL ≈ 6.945 pmol/L。比较数值时务必先统一单位。', related: ['fins'] },
    { term: 'IU/L 与 U/L', cat: 'abbrev', explain: '酶活性的国际单位，转氨酶等肝功能指标常用。1 IU/L = 1 U/L（针对同一方法）。', related: ['alt', 'ast'] },
    { term: 'TI-RADS / BI-RADS / LI-RADS', cat: 'abbrev', explain: '甲状腺 / 乳腺 / 肝脏影像报告的标准化分级系统，数字越大恶性风险越高。', related: [] },
    { term: 'K/L（比值）', cat: 'abbrev', explain: '免疫球蛋白轻链 κ 与 λ 的比值，用于浆细胞疾病筛查。', related: [] }
  ];

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toast(m, k) { if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(m, k); }

  var filterCat = '';
  var query = '';

  function catName(id) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i].name;
    return '全部';
  }

  function render(container) {
    container.innerHTML =
      '<div class="panel">' +
      '  <div class="panel-title">临床词典 <span class="muted small" id="dict-count"></span></div>' +
      '  <p class="muted small">看不懂化验单上的词？在这里查。全部为通用科普解释，不构成诊疗建议；具体结果请咨询医生。</p>' +
      '  <div class="entry-tools" style="margin-top:12px">' +
      '    <input id="dict-search" class="metric-search" type="text" placeholder="🔍 搜索术语，如 参考区间 / HOMA-IR / TI-RADS" />' +
      '  </div>' +
      '  <div class="metric-tabs" id="dict-cats"></div>' +
      '</div>' +
      '<div id="dict-list"></div>';

    var se = $('#dict-search');
    if (se) se.addEventListener('input', function () { query = this.value; paint(); });

    var catHost = $('#dict-cats');
    var cats = [{ id: '', name: '全部' }].concat(CATS.map(function (c) { return { id: c.id, name: c.icon + ' ' + c.name }; }));
    catHost.innerHTML = cats.map(function (c) {
      return '<button class="tab-pill' + (c.id === filterCat ? ' active' : '') + '" data-dictcat="' + c.id + '">' + esc(c.name) + '</button>';
    }).join('');
    catHost.addEventListener('click', function (e) {
      var b = e.target.closest('[data-dictcat]'); if (!b) return;
      filterCat = b.dataset.dictcat;
      var pills = catHost.querySelectorAll('[data-dictcat]');
      for (var i = 0; i < pills.length; i++) pills[i].classList.toggle('active', pills[i].dataset.dictcat === filterCat);
      paint();
    });

    paint();
  }

  function paint() {
    var host = $('#dict-list'); if (!host) return;
    var q = query.trim().toLowerCase();
    var list = TERMS.filter(function (t) {
      if (filterCat && t.cat !== filterCat) return false;
      if (!q) return true;
      return (t.term + ' ' + t.explain).toLowerCase().indexOf(q) >= 0;
    });

    var cnt = $('#dict-count');
    if (cnt) cnt.textContent = '共 ' + TERMS.length + ' 条';

    if (!list.length) {
      host.innerHTML = '<div class="panel"><p class="muted small">没有匹配的术语。换个关键词试试，或咨询医生。</p></div>';
      return;
    }

    var html = '<div class="dict-list">';
    list.forEach(function (t, i) {
      var cat = null;
      for (var c = 0; c < CATS.length; c++) if (CATS[c].id === t.cat) cat = CATS[c];
      /* 相关指标：可跳转到趋势页查看 */
      var rel = '';
      if (t.related && t.related.length) {
        var chips = t.related.map(function (k) {
          var m = global.MT.metric(k);
          if (!m) return '';
          return '<button class="tag-chip" data-dictmetric="' + esc(k) + '">' + esc(m.name) + '</button>';
        }).join('');
        if (chips) rel = '<div class="dict-related"><span class="muted small">相关指标：</span>' + chips + '</div>';
      }
      html += '<div class="dict-item" data-dict="' + i + '">' +
        '<div class="dict-head">' +
        '<b class="dict-term">' + esc(t.term) + '</b>' +
        '<span class="dict-cat">' + (cat ? cat.icon + ' ' + esc(cat.name) : '') + '</span>' +
        '</div>' +
        '<p class="dict-explain">' + esc(t.explain) + '</p>' +
        rel +
        '</div>';
    });
    html += '</div>';
    host.innerHTML = html;

    /* 相关指标点击 → 趋势页 */
    host.querySelectorAll('[data-dictmetric]').forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.dictmetric;
        var app = global.MT.app;
        if (app && app.state) app.state.trendMetric = k;
        if (app && app.go) app.go('trend');
      };
    });
  }

  global.MT = global.MT || {};
  global.MT.Dict = { render: render, terms: TERMS, cats: CATS };
})(window);
