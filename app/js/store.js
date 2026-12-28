/* =========================================================================
 * MetaboTrack - 数据层
 * 全部数据保存在浏览器 localStorage（桌面端为 WebView2 独立存储区），
 * 应用本身不发起任何网络请求。
 * ========================================================================= */
(function (global) {
  'use strict';

  var KEY = 'metamarker.v1';
  var OLD_KEY = 'metabotrack.v1';   /* 旧版本数据键，用于首次升级时迁移 */
  var VERSION = 1;

  var DEFAULT = {
    version: VERSION,
    profile: {
      name: '', height: null, birthDate: '', sex: '',
      targets: {},              /* { weight: 70, fbg: 5.6 }  基准单位 */
      createdAt: ''
    },
    prefs: {
      theme: 'auto',            /* light | dark | auto */
      units: {},                /* { fbg: 'mmol/L', weight: 'kg' } */
      dashboardOrder: []
    },
    thresholds: {},             /* { fbg: [3.9, 6.1, 7.0] } 自定义边界 */
    records: [],
    archives: [],            /* 上传的检测报告档案：{id,fileName,type,reportDate,note,recordId,thumb,text} */
    sleeps: [],              /* 睡眠记录：{id,start,end,durationSec,deepPct,lightPct,noise,sworeEpisodes,dreamEpisodes,onset,wake,wave,summary} */
    activities: {},          /* 每日运动：{ 'YYYY-MM-DD': {steps,distanceKm,activeMin,calories,source} } */
    /* v1.5.0 疾病档案：{id,name,libKey,cat,diagnoseDate,hospital,desc,status,attachments:[{id,kind,name,thumb,text}],createdAt,updatedAt} */
    diseases: [],
    /* v1.5.0 用药计划：{id,name,dose,times:['08:00'],cycle:1,startDate,note,enabled,createdAt} */
    meds: [],
    /* v1.5.0 服药记录：{ 'YYYY-MM-DD': { 'medId|HH:mm': ISO时间戳 } } */
    medLogs: {},
    /* v1.6.0 体检/复诊提醒：{id,title,date,time,note,diseaseId,createdAt} */
    checkups: [],
    meta: { lastBackup: '', disclaimerAck: false }
  };

  var state = null;

  /* =========================================================================
   * 应用密码锁 + 本地加密（v1.6.0）
   *  · 口令本身不落盘：只存随机 salt 与派生密钥（verifier），无法反推密码；
   *  · 解锁后密码仅存在于内存变量 sessionPass，关闭应用即失效；
   *  · 已设置密码时，写入 localStorage 的是密文（crypto.js 的本地对称加密）。
   * ========================================================================= */
  var LOCK_KEY = 'metamarker.lock';
  var sessionPass = null;      /* 解锁后的会话密码（仅内存） */
  var needUnlock = false;      /* 载入时数据仍是密文且未解锁 */

  /* =========================================================================
   * 多用户本地档案（v1.8.0）
   *  · 注册表 metamarker.profiles：{current: id, list: [{id, name, createdAt}]}
   *  · 每个用户的数据存独立槽位 metamarker.profile.<id>（密文/明文与主键同规则）；
   *  · 主键 metamarker.v1 永远是"当前用户"的数据（单用户老用户零迁移成本）。
   *  · 切换用户 = 当前数据写回其槽位 + 目标槽位数据载入主键 + 重载。
   *  · 密码锁为全局（LOCK_KEY 不分用户），切换前若锁定则拒绝。
   * ========================================================================= */
  var PROFILES_KEY = 'metamarker.profiles';
  function profilesInfo() {
    try {
      var o = JSON.parse(global.localStorage.getItem(PROFILES_KEY) || 'null');
      if (o && Object.prototype.toString.call(o.list) === '[object Array]') return o;
    } catch (e) { }
    return { current: 'main', list: [{ id: 'main', name: '默认档案', createdAt: '' }] };
  }
  function saveProfilesInfo(o) {
    try { global.localStorage.setItem(PROFILES_KEY, JSON.stringify(o)); } catch (e) { }
  }
  function slotKey(id) { return 'metamarker.profile.' + id; }
  /** 当前档案列表（含当前 id） */
  function profiles() {
    var o = profilesInfo();
    if (!o.current) o.current = 'main';
    var has = o.list.some(function (p) { return p.id === o.current; });
    if (!has) { o.list.unshift({ id: 'main', name: '默认档案', createdAt: '' }); o.current = 'main'; }
    return o;
  }
  /**
   * 新建本地档案（最多 8 个）。返回新档案 id，失败返回 null。
   * 注意：不切换，只创建槽位；切换用 switchProfile。
   */
  function createProfile(name) {
    if (needUnlock && sessionPass === null) return null;   /* 锁定态禁止 */
    var o = profiles();
    if (o.list.length >= 8) return null;
    name = String(name || '').trim().slice(0, 12) || ('档案' + (o.list.length + 1));
    var id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    o.list.push({ id: id, name: name, createdAt: new Date().toISOString() });
    saveProfilesInfo(o);
    return id;
  }
  function renameProfile(id, name) {
    var o = profiles();
    name = String(name || '').trim().slice(0, 12);
    if (!name) return false;
    for (var i = 0; i < o.list.length; i++) {
      if (o.list[i].id === id) { o.list[i].name = name; saveProfilesInfo(o); return true; }
    }
    return false;
  }
  /** 删除档案（不可删当前；至少保留一个） */
  function deleteProfile(id) {
    var o = profiles();
    if (id === o.current) return false;
    if (o.list.length <= 1) return false;
    var keep = [];
    for (var i = 0; i < o.list.length; i++) if (o.list[i].id !== id) keep.push(o.list[i]);
    o.list = keep;
    saveProfilesInfo(o);
    try { global.localStorage.removeItem(slotKey(id)); } catch (e) { }
    return true;
  }
  /**
   * 切换档案。成功返回 true（调用方需整页刷新状态）。
   * 步骤：当前主键数据（原样，密文或明文）写回当前用户槽位 →
   *       目标槽位数据（若有）载入主键 → 更新 current → 重载内存态。
   * 锁定态（密文未解锁）时拒绝切换，避免空档案覆盖。
   */
  function switchProfile(id) {
    var o0 = profiles();
    if (id === o0.current) return true;   /* 切到自身：无操作（锁定态也安全） */
    if (needUnlock && sessionPass === null) return false;
    var o = profiles();
    var exists = o.list.some(function (p) { return p.id === id; });
    if (!exists) return false;
    /* v1.9.0 原子性：先备份主键/目标槽位/注册表三处，任一步失败整体回滚，
     * 避免「主键已被目标数据覆盖但注册表仍指向旧档案」的错位状态。 */
    var bkKey = null, bkSlot = null, bkReg = null;
    try {
      bkKey = global.localStorage.getItem(KEY);
      bkSlot = global.localStorage.getItem(slotKey(id));
      bkReg = global.localStorage.getItem(PROFILES_KEY);
    } catch (e) { }
    try {
      /* 1. 当前数据原样写回当前槽位（保持密文/明文原貌，不二次加密） */
      var cur = global.localStorage.getItem(KEY);
      if (cur !== null) global.localStorage.setItem(slotKey(o.current), cur);
      /* 2. 目标槽位 → 主键（无数据则清空主键，载入空白） */
      var target = global.localStorage.getItem(slotKey(id));
      if (target !== null) global.localStorage.setItem(KEY, target);
      else global.localStorage.removeItem(KEY);
      /* 3. 更新注册表 */
      o.current = id;
      saveProfilesInfo(o);
    } catch (e) {
      try {   /* 整体回滚 */
        if (bkKey !== null) global.localStorage.setItem(KEY, bkKey);
        else global.localStorage.removeItem(KEY);
        if (bkSlot !== null) global.localStorage.setItem(slotKey(id), bkSlot);
        else global.localStorage.removeItem(slotKey(id));
        if (bkReg !== null) global.localStorage.setItem(PROFILES_KEY, bkReg);
        else global.localStorage.removeItem(PROFILES_KEY);
      } catch (e2) { }
      MTerr('E1015', e);
      return false;
    }
    /* 4. 重载内存态（新档案的明文/密文） */
    sessionPass = null;      /* 会话密码不跨档案 */
    needUnlock = false;
    load();
    return true;
  }


  function C() { return global.MT && global.MT.crypto ? global.MT.crypto : null; }
  function lockInfo() {
    try { return JSON.parse(global.localStorage.getItem(LOCK_KEY) || 'null'); }
    catch (e) { return null; }
  }
  function hasPass() {
    var l = lockInfo();
    return !!(l && l.enabled && l.salt && l.verifier);
  }
  /** 数据已加密但当前未解锁（需要用户输密码才能继续） */
  function isLocked() { return needUnlock && sessionPass === null; }
  function setPass(pin) {
    var c = C();
    if (!c) return false;
    /* v1.6.1 修复：开启密码锁前必须持有真实明文数据。
     * 若当前内存态是"锁定占位空档案"（needUnlock 且未解锁），绝不允许加密落盘——
     * 否则空档案会把磁盘上的真实密文覆盖掉，造成全部数据丢失。 */
    if (needUnlock && sessionPass === null) {
      var raw0 = null;
      try { raw0 = global.localStorage.getItem(KEY); } catch (e) { }
      if (raw0 && c.isEncrypted(raw0)) {
        MTerr('E1014', null);
        return false;
      }
    }
    var salt = c.randomHex(16);
    var verifier = c.deriveKey(pin, salt);
    try {
      global.localStorage.setItem(LOCK_KEY, JSON.stringify({ enabled: true, salt: salt, verifier: verifier }));
    } catch (e) { return false; }
    sessionPass = String(pin);
    save(true);
    return true;
  }
  function clearPass() {
    /* v1.6.1 修复：关闭密码锁同样不得在"锁定占位空档案"状态下重写明文 */
    if (needUnlock && sessionPass === null) {
      var c0 = C();
      var raw0 = null;
      try { raw0 = global.localStorage.getItem(KEY); } catch (e) { }
      if (c0 && raw0 && c0.isEncrypted(raw0)) {
        MTerr('E1014', null);
        return false;
      }
    }
    try { global.localStorage.setItem(LOCK_KEY, JSON.stringify({ enabled: false, salt: '', verifier: '' })); }
    catch (e) { }
    sessionPass = null;
    save(true);   /* 以明文重写 */
    return true;
  }
  function unlock(pin) {
    var c = C(), l = lockInfo();
    if (!c || !l) return true;
    if (c.deriveKey(pin, l.salt) !== l.verifier) return false;
    sessionPass = String(pin);
    return true;
  }
  function verifyPass(pin) {
    var c = C(), l = lockInfo();
    if (!c || !l) return true;
    return c.deriveKey(pin, l.salt) === l.verifier;
  }
  /** v1.6.0：切回前台时重新上锁——清掉内存会话密码，数据回到密文未解锁态。
   *  落盘数据保持密文不变（save 不会执行），解锁需再次输入密码。 */
  function relock() {
    if (!hasPass()) return false;
    sessionPass = null;
    needUnlock = true;
    return true;
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid() {
    return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function load() {
    var raw = null;
    try { raw = global.localStorage.getItem(KEY); } catch (e) { MTerr('E1001', e); }

    /* 已加密：未解锁时直接返回空档案并置 needUnlock，由界面弹出密码锁 */
    needUnlock = false;
    if (raw && C() && C().isEncrypted(raw)) {
      if (sessionPass === null) {
        needUnlock = true;
        state = clone(DEFAULT);
        state.profile.createdAt = new Date().toISOString();
        return state;
      }
      try {
        raw = C().decrypt(raw, sessionPass);
      } catch (e) {
        MTerr('E1005', e);
        needUnlock = true;
        state = clone(DEFAULT);
        return state;
      }
    }
    if (!raw) {
      /* 从旧版 Metabo track 迁移一次 */
      try { raw = global.localStorage.getItem(OLD_KEY); } catch (e) { }
      if (raw) {
        try { global.localStorage.setItem(KEY, raw); global.localStorage.removeItem(OLD_KEY); } catch (e) { MTerr('E1004', e); }
      }
    }
    if (!raw) { state = clone(DEFAULT); state.profile.createdAt = new Date().toISOString(); return state; }
    try { state = JSON.parse(raw); }
    catch (e) { MTerr('E1002', e); state = clone(DEFAULT); }
    /* 结构补齐（v1.6.1：state 可能被 JSON.parse 换成 DEFAULT，需防御性检查子对象存在） */
    var d = clone(DEFAULT);
    if (!state) state = clone(DEFAULT);
    if (!state.profile) state.profile = d.profile;
    if (!state.prefs) state.prefs = d.prefs;
    for (var k in d) if (!(k in state)) state[k] = d[k];
    for (var pk in d.profile) if (!(pk in state.profile)) state.profile[pk] = d.profile[pk];
    for (var fk in d.prefs) if (!(fk in state.prefs)) state.prefs[fk] = d.prefs[fk];
    if (!state.profile.targets) state.profile.targets = {};
    if (!state.records) state.records = [];
    if (!state.diseases) state.diseases = [];
    if (!state.meds) state.meds = [];
    if (!state.medLogs) state.medLogs = {};
    if (!state.checkups) state.checkups = [];
    /* v1.6.0：疾病档案补齐就诊时间线数组 */
    state.diseases.forEach(function (dz) { if (!dz.visits) dz.visits = []; });
    applyThresholds();
    return state;
  }

  var saveTimer = null;
  function save(immediate) {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (immediate) { persist(); return; }
    saveTimer = setTimeout(persist, 200);
  }
  function persist() {
    try {
      /* v1.6.1 修复（恶性数据丢失防护）：数据仍处于"密文未解锁"状态时，
       * 内存里的 state 只是锁定占位空档案，绝不允许它落盘覆盖真实密文。
       * 该防护兜底所有写入路径（save/persist/setPref/addRecord/...）。 */
      if (needUnlock && sessionPass === null) {
        var raw0 = null;
        try { raw0 = global.localStorage.getItem(KEY); } catch (e) { }
        if (raw0 && C() && C().isEncrypted(raw0)) return;   /* 磁盘密文完好，拒绝空档案覆盖 */
      }
      var json = JSON.stringify(state);
      /* 已开启密码锁 → 落盘为密文 */
      if (sessionPass !== null && C() && hasPass()) {
        var enc = C().encrypt(json, sessionPass);
        if (enc) json = enc;
      }
      global.localStorage.setItem(KEY, json);
    } catch (e) { MTerr('E1003', e); }
  }

  /* v1.9.0：页面关闭/切后台前同步落盘。save() 有 200ms 防抖，
   * 用户若在防抖窗口内关闭应用，最后一次修改会静默丢失。 */
  function flushSync() {
    if (!saveTimer) return;
    clearTimeout(saveTimer); saveTimer = null;
    persist();
  }
  if (typeof global.addEventListener === 'function') {
    global.addEventListener('beforeunload', flushSync);
    global.addEventListener('pagehide', flushSync);
  }

  /* 错误码上报（errors.js 先于 store.js 语义上加载；运行时通过全局取，避免加载顺序依赖） */
  function MTerr(code, e) {
    try { if (global.MT && global.MT.err) global.MT.err.toastErr(code, e); } catch (ignored) { }
  }

  function applyThresholds() {
    if (!global.MT || !global.MT.setCustomZones) return;
    global.MT.METRICS.forEach(function (m) {
      if (state.thresholds && state.thresholds[m.key]) global.MT.setCustomZones(m.key, state.thresholds[m.key]);
      else global.MT.setCustomZones(m.key, null);
    });
  }

  /* ---------------- 档案 ---------------- */
  function profile() { return state.profile; }
  function prefs() { return state.prefs; }
  function age() {
    var b = state.profile.birthDate;
    if (!b) return null;
    var d = new Date(b); if (isNaN(d)) return null;
    var now = new Date();
    var a = now.getFullYear() - d.getFullYear();
    var m = now.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
    return a;
  }
  function saveProfile(p) {
    for (var k in p) state.profile[k] = p[k];
    save();
  }
  function setPref(k, v) { state.prefs[k] = v; save(); }
  function setUnitPref(key, unit) { state.prefs.units[key] = unit; save(); }
  function unitFor(key) {
    return state.prefs.units[key] || (global.MT.metric(key) ? global.MT.metric(key).base : '');
  }
  function setThreshold(key, arr) {
    if (!state.thresholds) state.thresholds = {};
    state.thresholds[key] = arr;
    applyThresholds(); save();
  }

  /* ---------------- 记录增删改 ---------------- */
  function all() { return state.records.slice(); }
  function sorted() {
    return state.records.slice().sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
  }
  function addRecord(rec) {
    rec.id = rec.id || uid();
    state.records.push(rec);
    save(true);
    return rec;
  }
  function updateRecord(id, patch) {
    for (var i = 0; i < state.records.length; i++) {
      if (state.records[i].id === id) {
        for (var k in patch) state.records[i][k] = patch[k];
        save(true); return state.records[i];
      }
    }
    return null;
  }
  function deleteRecord(id) {
    state.records = state.records.filter(function (r) { return r.id !== id; });
    save(true);
  }
  function findRecord(id) {
    for (var i = 0; i < state.records.length; i++) if (state.records[i].id === id) return state.records[i];
    return null;
  }
  /**
   * 单独修改一条记录里的某一项指标（报告解析结果解耦后可逐项编辑）。
   * value 为 null / NaN 时视为删除该项。
   */
  function setRecordMetric(id, key, value, unit) {
    var r = findRecord(id);
    if (!r || !r.metrics) return null;
    if (value === null || value === undefined || (typeof value === 'number' && isNaN(value))) {
      delete r.metrics[key];
      if (!Object.keys(r.metrics).length) { deleteRecord(id); return null; }
    } else {
      r.metrics[key] = { value: value, unit: unit || (r.metrics[key] && r.metrics[key].unit) || '' };
    }
    save(true);
    return r;
  }
  function clearAll() { state.records = []; save(true); }

  /* ---------------- 报告档案 ---------------- */
  function addArchive(a) {
    a.id = a.id || uid();
    state.archives.push(a);
    save(true);
    return a;
  }
  function updateArchive(id, patch) {
    for (var i = 0; i < state.archives.length; i++) {
      if (state.archives[i].id === id) { for (var k in patch) state.archives[i][k] = patch[k]; save(true); return state.archives[i]; }
    }
    return null;
  }
  function deleteArchive(id) {
    state.archives = state.archives.filter(function (a) { return a.id !== id; });
    save(true);
  }
  function archives() { return state.archives.slice(); }
  /**
   * 全数据标签体系（v1.6.0）：统计 records / archives 两处 tags 的出现次数，
   * 返回 [{tag, count}]，按 count 降序。
   * v1.8.3：不再合并 sleeps 的标签 —— 睡眠标签（喝咖啡/熬夜/出差等）只属于
   * 睡眠模块，此前混入全数据标签导致它们出现在身体档案-档案库里（用户反馈）。
   * 注：addRecord / updateRecord / addArchive / updateArchive 均为泛化合并（for..in patch），
   * tags 字段已可透传，无需额外白名单处理。
   */
  function allTags() {
    var cnt = {};
    function bump(list) {
      (list || []).forEach(function (it) {
        var tags = it && it.tags;
        if (!tags || !tags.length) return;
        tags.forEach(function (t) { if (!t) return; cnt[t] = (cnt[t] || 0) + 1; });
      });
    }
    bump(state.records);
    bump(state.archives);
    var out = [];
    for (var k in cnt) out.push({ tag: k, count: cnt[k] });
    out.sort(function (a, b) { return b.count - a.count; });
    return out;
  }
  /**
   * 某个系统下的报告档案。
   * 重要：一份报告只归属"一个"系统 —— 以归档时选定的 systemId 为准。
   * 旧逻辑会把"记录涉及的每个系统"都算进去，导致一份体检报告在
   * 循环 / 消化 / 内分泌……每个系统里都重复出现一份，这是错误的。
   */
  function archivesForSystem(sysId) {
    return state.archives.filter(function (a) {
      if (a.systemId) return a.systemId === sysId;
      /* 早期数据没有 systemId：回退到"该记录最主要归属的系统"，仍然只算一次 */
      var rec = a.recordId ? findRecord(a.recordId) : null;
      var main = rec && global.MT.primarySystemOfRecord ? global.MT.primarySystemOfRecord(rec) : 'other';
      return (main || 'other') === sysId;
    });
  }
  function archiveCountForSystem(sysId) { return archivesForSystem(sysId).length; }

  /* ---------------- 睡眠记录 ---------------- */
  function addSleep(a) {
    a.id = a.id || uid();
    state.sleeps.push(a);
    save(true);
    return a;
  }
  function deleteSleep(id) {
    state.sleeps = state.sleeps.filter(function (s) { return s.id !== id; });
    save(true);
  }
  function sleeps() { return state.sleeps.slice().sort(function (a, b) { return a.start < b.start ? 1 : -1; }); }

  /* ---------------- 每日运动 ---------------- */
  function setActivity(day, obj) {
    if (obj === null || obj === undefined) { delete state.activities[day]; }
    else { state.activities[day] = obj; }
    save(true);
    return obj;
  }
  function activity(day) { return state.activities[day] || null; }
  function activities() {
    return Object.keys(state.activities)
      .filter(function (d) { return !!state.activities[d]; })
      .sort()
      .map(function (d) { return { day: d, data: state.activities[d] }; });
  }

  /* ---------------- 疾病档案（v1.5.0） ---------------- */
  function addDisease(d) {
    d.id = d.id || uid();
    d.createdAt = d.createdAt || new Date().toISOString();
    d.updatedAt = d.createdAt;
    state.diseases.push(d);
    save(true);
    return d;
  }
  function updateDisease(id, patch) {
    for (var i = 0; i < state.diseases.length; i++) {
      if (state.diseases[i].id === id) {
        for (var k in patch) state.diseases[i][k] = patch[k];
        state.diseases[i].updatedAt = new Date().toISOString();
        save(true);
        return state.diseases[i];
      }
    }
    return null;
  }
  function deleteDisease(id) {
    state.diseases = state.diseases.filter(function (d) { return d.id !== id; });
    save(true);
  }
  function diseases() {
    return state.diseases.slice().sort(function (a, b) {
      return (a.diagnoseDate || '') < (b.diagnoseDate || '') ? 1 : -1;
    });
  }
  function findDisease(id) {
    for (var i = 0; i < state.diseases.length; i++) if (state.diseases[i].id === id) return state.diseases[i];
    return null;
  }

  /* ---------------- 用药提醒（v1.5.0） ---------------- */
  function addMed(m) {
    m.id = m.id || uid();
    m.createdAt = m.createdAt || new Date().toISOString();
    m.enabled = m.enabled === false ? false : true;
    state.meds.push(m);
    save(true);
    return m;
  }
  function updateMed(id, patch) {
    for (var i = 0; i < state.meds.length; i++) {
      if (state.meds[i].id === id) {
        for (var k in patch) state.meds[i][k] = patch[k];
        save(true);
        return state.meds[i];
      }
    }
    return null;
  }
  function deleteMed(id) {
    state.meds = state.meds.filter(function (m) { return m.id !== id; });
    save(true);
  }
  function meds() { return state.meds.slice(); }

  /** 标记某天某个时间点的药已服用 */
  function markMedTaken(day, medId, time) {
    if (!state.medLogs[day]) state.medLogs[day] = {};
    state.medLogs[day][medId + '|' + time] = new Date().toISOString();
    save(true);
  }
  function unmarkMedTaken(day, medId, time) {
    if (state.medLogs[day]) {
      delete state.medLogs[day][medId + '|' + time];
      save(true);
    }
  }
  function medTaken(day, medId, time) {
    return !!(state.medLogs[day] && state.medLogs[day][medId + '|' + time]);
  }
  function medLogs() { return state.medLogs; }

  /* ---------------- 体检 / 复诊提醒（v1.6.0） ---------------- */
  function addCheckup(c) {
    c.id = c.id || uid();
    c.createdAt = c.createdAt || new Date().toISOString();
    state.checkups.push(c);
    save(true);
    return c;
  }
  function updateCheckup(id, patch) {
    for (var i = 0; i < state.checkups.length; i++) {
      if (state.checkups[i].id === id) {
        for (var k in patch) state.checkups[i][k] = patch[k];
        save(true); return state.checkups[i];
      }
    }
    return null;
  }
  function deleteCheckup(id) {
    state.checkups = state.checkups.filter(function (c) { return c.id !== id; });
    save(true);
  }
  function checkups() {
    return state.checkups.slice().sort(function (a, b) {
      return (a.date + ' ' + (a.time || '')) < (b.date + ' ' + (b.time || '')) ? -1 : 1;
    });
  }
  function findCheckup(id) {
    for (var i = 0; i < state.checkups.length; i++) if (state.checkups[i].id === id) return state.checkups[i];
    return null;
  }

  /* ---------------- 序列与衍生 ---------------- */
  function dayOf(s) { return String(s).slice(0, 10); }

  /* 同一天（自然日）内所有记录的指标合并，取该指标当天的最后一条 */
  function dayBuckets() {
    var map = {};
    sorted().forEach(function (r) {
      var d = dayOf(r.date);
      if (!map[d]) map[d] = { day: d, metrics: {} };
      for (var k in r.metrics) map[d].metrics[k] = r.metrics[k].value;
    });
    return Object.keys(map).sort().map(function (d) { return map[d]; });
  }

  /* 返回 [{date, day, value(基准单位), level, label, recordId}] 升序 */
  function series(key) {
    var m = global.MT.metric(key);
    if (!m) return [];
    var prof = state.profile;
    var out = [];
    if (m.derived) {
      dayBuckets().forEach(function (b) {
        var v = global.MT.computeDerived(key, b.metrics, prof);
        if (v === null || v === undefined || isNaN(v)) return;
        var ev = global.MT.evaluate(key, v, prof);
        out.push({ date: b.day + 'T12:00', day: b.day, value: v, level: ev.level, label: ev.label, recordId: null });
      });
    } else {
      sorted().forEach(function (r) {
        var it = r.metrics[key];
        if (!it || it.value === null || isNaN(it.value)) return;
        var ev = global.MT.evaluate(key, it.value, prof);
        out.push({ date: r.date, day: dayOf(r.date), value: it.value, level: ev.level, label: ev.label, recordId: r.id });
      });
    }
    return out;
  }

  function latest(key) { var s = series(key); return s.length ? s[s.length - 1] : null; }
  function previous(key) { var s = series(key); return s.length > 1 ? s[s.length - 2] : null; }

  /* 某指标是否录入过 */
  function hasData(key) { return series(key).length > 0; }

  /* 趋势告警：连续 3 次上升，且当前处于预警或异常区间 */
  function trendAlert(key) {
    var s = series(key);
    if (s.length < 3) return null;
    var a = s[s.length - 3], b = s[s.length - 2], c = s[s.length - 1];
    if (!(a.value < b.value && b.value < c.value)) return null;
    if (c.level === 'normal') return null;
    return { points: [a, b, c], current: c };
  }

  /* 是否"首次出现"异常（用于"需复查确认"提示） */
  function isFirstOccurrence(key) {
    var s = series(key);
    if (!s.length) return false;
    var cur = s[s.length - 1];
    if (cur.level === 'normal') return false;
    for (var i = s.length - 2; i >= 0; i--) {
      if (s[i].level !== 'normal') return false;
    }
    return true;
  }

  /* 今日是否已录入 */
  function todayCount() {
    var t = new Date(); var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    var d = t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate());
    return state.records.filter(function (r) { return dayOf(r.date) === d; }).length;
  }

  /* ---------------- 仪表盘数据 ---------------- */
  function dashboardItems() {
    var prof = state.profile;
    var items = [];
    global.MT.METRICS.forEach(function (m) {
      var s = series(m.key);
      if (!s.length) return;
      var cur = s[s.length - 1], prev = s.length > 1 ? s[s.length - 2] : null;
      var spark = s.slice(-10).map(function (p) { return p.value; });
      var status = global.MT.evaluate(m.key, cur.value, prof);
      /* 体重：状态优先取 BMI */
      if (m.key === 'weight') {
        var b = global.MT.computeDerived('bmi', { weight: cur.value }, prof);
        if (b !== null) status = global.MT.evaluate('bmi', b, prof);
      }
      items.push({
        key: m.key, metric: m, latest: cur, prev: prev, spark: spark,
        status: status, alert: trendAlert(m.key), firstTime: isFirstOccurrence(m.key),
        count: s.length
      });
    });
    var rank = { abnormal: 0, warn: 1, normal: 2 };
    items.sort(function (a, b) {
      var d = rank[a.status.level] - rank[b.status.level];
      if (d !== 0) return d;
      return (b.latest.date > a.latest.date) ? 1 : -1;
    });
    return items;
  }

  /* ---------------- 导入导出 ---------------- */
  function exportJSON() {
    return JSON.stringify({
      app: 'Metamarker', version: VERSION,
      exportedAt: new Date().toISOString(),
      data: state
    }, null, 2);
  }
  function importJSON(text, mode) {
    var obj = JSON.parse(text);
    var d = obj && obj.data ? obj.data : obj;
    if (!d || !d.records) throw new Error('文件格式不正确：缺少 records 字段');
    if (mode === 'replace') {
      state = d;
    } else {
      var seen = {};
      state.records.forEach(function (r) { seen[r.id] = 1; });
      d.records.forEach(function (r) {
        if (!r.id) r.id = uid();
        if (seen[r.id]) { r.id = uid(); }
        state.records.push(r);
      });
      if (d.profile) for (var k in d.profile) if (d.profile[k]) state.profile[k] = d.profile[k];
    }
    var dd = clone(DEFAULT);
    for (var kk in dd) if (!(kk in state)) state[kk] = dd[kk];
    for (var pk in dd.profile) if (!(pk in state.profile)) state.profile[pk] = dd.profile[pk];
    applyThresholds();
    save(true);
    return state.records.length;
  }

  function csvEscape(v) {
    v = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function exportCSV() {
    var rows = [['日期', '时间', '指标名', '数值', '单位', '状态', '数据来源', '备注']];
    sorted().forEach(function (r) {
      var dt = String(r.date).replace('T', ' ');
      var d = dt.slice(0, 10), t = dt.slice(11, 16);
      for (var k in r.metrics) {
        var m = global.MT.metric(k); if (!m) continue;
        var it = r.metrics[k];
        var unit = it.unit || m.base;
        var ev = global.MT.evaluate(k, it.value, state.profile);
        rows.push([d, t, m.name, global.MT.formatNum(k, it.value, unit), unit || '',
          ev.label, r.source || '', r.note || '']);
      }
    });
    /* 追加衍生指标 */
    dayBuckets().forEach(function (b) {
      ['bmi', 'homa_ir', 'nonhdl'].forEach(function (dk) {
        var v = global.MT.computeDerived(dk, b.metrics, state.profile);
        if (v === null) return;
        var m = global.MT.metric(dk);
        var ev = global.MT.evaluate(dk, v, state.profile);
        rows.push([b.day, '', m.name + '（计算值）', v.toFixed(m.decimals), m.base || '', ev.label, '系统计算', '']);
      });
    });
    return '\ufeff' + rows.map(function (r) { return r.map(csvEscape).join(','); }).join('\r\n');
  }

  /* ---------------- 原生文件桥接 ---------------- */
  function b64encode(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return global.btoa(bin);
  }
  function b64decode(b64) {
    var bin = global.atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function nativeSave(name, mime, content) {
    /* WebView2 */
    try {
      var host = global.chrome && global.chrome.webview && global.chrome.webview.hostObjects &&
        global.chrome.webview.hostObjects.app;
      if (host) { host.SaveFile(name, mime, b64encode(content)); return Promise.resolve(true); }
    } catch (e) { }
    /* Android */
    try {
      if (global.MTAndroid && global.MTAndroid.saveFile) {
        global.MTAndroid.saveFile(name, b64encode(content)); return Promise.resolve(true);
      }
    } catch (e) { }
    /* 浏览器回退 */
    var blob = new Blob([content], { type: (mime || 'text/plain') + ';charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return Promise.resolve(true);
  }

  function nativeOpen(accept) {
    /* WebView2 */
    try {
      var host = global.chrome && global.chrome.webview && global.chrome.webview.hostObjects &&
        global.chrome.webview.hostObjects.app;
      if (host) {
        var r = host.OpenFile(accept || '.json');
        if (!r) return Promise.resolve(null);
        var o = JSON.parse(r);
        return Promise.resolve({ name: o.name, content: b64decode(o.data) });
      }
    } catch (e) { }
    return new Promise(function (resolve) {
      var inp = document.createElement('input');
      inp.type = 'file'; inp.accept = accept || '.json';
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.onchange = function () {
        var f = inp.files && inp.files[0];
        if (!f) { inp.remove(); resolve(null); return; }
        var fr = new FileReader();
        fr.onload = function () { resolve({ name: f.name, content: String(fr.result) }); inp.remove(); };
        fr.onerror = function () { resolve(null); inp.remove(); };
        fr.readAsText(f, 'utf-8');
      };
      inp.click();
    });
  }

  /* ---------------- 示例数据 ---------------- */
  function loadDemo() {
    var today = new Date();
    var recs = [];
    function d(off) {
      var t = new Date(today.getTime() - off * 86400000);
      var p = function (n) { return n < 10 ? '0' + n : '' + n; };
      return t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate());
    }
    var w = 78.4, fbg = 6.4, ins = 14.2;
    for (var i = 120; i >= 0; i -= 6) {
      var jitter = (Math.random() - 0.5);
      w = w - 0.28 + jitter * 0.25;
      fbg = fbg - 0.012 + jitter * 0.14;
      ins = ins - 0.05 + jitter * 0.4;
      var day = d(i);
      var m = {
        weight: { value: Math.round(w * 10) / 10, unit: 'kg' },
        fbg: { value: Math.round(fbg * 100) / 100, unit: 'mmol/L' }
      };
      if (i % 24 === 0) {
        m.fins = { value: Math.round(ins * 10) / 10, unit: 'μU/mL' };
        m.alt = { value: Math.round(58 - i * 0.12 + jitter), unit: 'U/L' };
        m.tc = { value: Math.round((5.4 - i * 0.004) * 100) / 100, unit: 'mmol/L' };
        m.hdl = { value: Math.round((1.02 + i * 0.0008) * 100) / 100, unit: 'mmol/L' };
        m.tg = { value: Math.round((2.1 - i * 0.004) * 100) / 100, unit: 'mmol/L' };
        m.ldl = { value: Math.round((3.5 - i * 0.004) * 100) / 100, unit: 'mmol/L' };
        m.hba1c = { value: Math.round((6.2 - i * 0.002) * 10) / 10, unit: '%' };
      }
      recs.push({ id: uid(), date: day + 'T08:00', metrics: m, source: '示例数据', note: '' });
    }
    state.records = recs;
    if (!state.profile.height) state.profile.height = 172;
    if (!state.profile.birthDate) state.profile.birthDate = '1988-06-15';
    if (!state.profile.sex) state.profile.sex = 'male';
    if (!state.profile.targets.weight) state.profile.targets.weight = 70;
    if (!state.profile.targets.fbg) state.profile.targets.fbg = 5.6;
    save(true);
  }

  global.MT = global.MT || {};
  global.MT.store = {
    KEY: KEY, VERSION: VERSION,
    load: load, save: save,
    state: function () { return state; },
    hasPass: hasPass, isLocked: isLocked, setPass: setPass, clearPass: clearPass,
    unlock: unlock, verifyPass: verifyPass, relock: relock,
    profiles: profiles, createProfile: createProfile, renameProfile: renameProfile,
    deleteProfile: deleteProfile, switchProfile: switchProfile,
    profile: profile, prefs: prefs, age: age, saveProfile: saveProfile,
    setPref: setPref, setUnitPref: setUnitPref, unitFor: unitFor, setThreshold: setThreshold,
    applyThresholds: applyThresholds,
    all: all, sorted: sorted, addRecord: addRecord, updateRecord: updateRecord,
    deleteRecord: deleteRecord, findRecord: findRecord, setRecordMetric: setRecordMetric,
    clearAll: clearAll, uid: uid, dayOf: dayOf,
    addArchive: addArchive, updateArchive: updateArchive, deleteArchive: deleteArchive,
    archives: archives, allTags: allTags, archivesForSystem: archivesForSystem, archiveCountForSystem: archiveCountForSystem,
    addSleep: addSleep, deleteSleep: deleteSleep, sleeps: sleeps,
    setActivity: setActivity, activity: activity, activities: activities,
    addDisease: addDisease, updateDisease: updateDisease, deleteDisease: deleteDisease,
    diseases: diseases, findDisease: findDisease,
    addMed: addMed, updateMed: updateMed, deleteMed: deleteMed, meds: meds,
    markMedTaken: markMedTaken, unmarkMedTaken: unmarkMedTaken, medTaken: medTaken,
    medLogs: medLogs,
    addCheckup: addCheckup, updateCheckup: updateCheckup, deleteCheckup: deleteCheckup,
    checkups: checkups, findCheckup: findCheckup,
    dayBuckets: dayBuckets, series: series, latest: latest, previous: previous,
    hasData: hasData, trendAlert: trendAlert, isFirstOccurrence: isFirstOccurrence,
    todayCount: todayCount, dashboardItems: dashboardItems,
    exportJSON: exportJSON, importJSON: importJSON, exportCSV: exportCSV,
    nativeSave: nativeSave, nativeOpen: nativeOpen,
    loadDemo: loadDemo
  };
})(window);
