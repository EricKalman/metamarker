/* =========================================================================
 * 体鉴 Metamarker - 上传原件本地存储（IndexedDB）
 * 用户上传的检测报告「原件」（图片 / PDF）以 Blob 形式保存在本机 IndexedDB，
 * 不占 localStorage、不上传云端；可在「身体档案 → 档案库」中随时打开 / 下载 / 删除。
 * ========================================================================= */
(function (global) {
  'use strict';
  var DB = 'metamarker.files', STORE = 'files', VER = 1;

  function open() {
    return new Promise(function (res, rej) {
      if (!global.indexedDB) { rej(new Error('当前环境不支持 IndexedDB')); return; }
      var r = global.indexedDB.open(DB, VER);
      r.onupgradeneeded = function () {
        try { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); } catch (e) { }
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }

  function run(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(STORE, mode), st = t.objectStore(STORE), req;
        try { req = fn(st); } catch (e) { rej(e); return; }
        t.oncomplete = function () { res(req && req.result !== undefined ? req.result : true); };
        t.onerror = function () { rej(t.error); };
        t.onabort = function () { rej(t.error); };
      });
    });
  }

  function put(id, blob, meta) {
    return run('readwrite', function (st) {
      return st.put({ id: id, blob: blob, meta: meta || {}, at: new Date().toISOString() }, id);
    }).then(function () { return true; }).catch(function () { return false; });
  }
  function get(id) {
    return run('readonly', function (st) { return st.get(id); }).catch(function () { return null; });
  }
  function del(id) {
    return run('readwrite', function (st) { return st.delete(id); }).then(function () { return true; }).catch(function () { return false; });
  }
  function keys() {
    return run('readonly', function (st) { return st.getAllKeys(); }).catch(function () { return []; });
  }
  /* 仅取元信息（不复制 Blob 内容），用于档案库列表 */
  function list() {
    return run('readonly', function (st) { return st.getAll(); }).then(function (all) {
      return (all || []).map(function (r) {
        return {
          id: r.id, size: (r.blob && r.blob.size) || 0,
          type: (r.blob && r.blob.type) || '', meta: r.meta || {}, at: r.at
        };
      });
    }).catch(function () { return []; });
  }
  /* 统计占用（字节） */
  function usage() {
    return run('readonly', function (st) { return st.getAll(); }).then(function (all) {
      var n = 0, bytes = 0;
      (all || []).forEach(function (r) { n++; bytes += (r && r.blob && r.blob.size) || 0; });
      return { count: n, bytes: bytes };
    }).catch(function () { return { count: 0, bytes: 0 }; });
  }

  global.MT = global.MT || {};
  global.MT.Files = { put: put, get: get, del: del, keys: keys, list: list, usage: usage };
})(window);
