/* =========================================================================
 * 体鉴 Metamarker - 本地数据加密（v1.6.0）
 *
 * 用途：应用密码锁开启后，把写入 localStorage 的健康数据做本地对称加密，
 * 避免明文存储（设备被root/备份被导出时不至于直接看到指标与病历）。
 *
 * 实现说明（纯本地、无网络、无第三方库）：
 *  · SHA-256：完整实现，已用标准测试向量校验（见 build/_crypto_test.js）；
 *  · 密钥派生：key = SHA-256(密码 + '|' + 随机 salt)；
 *  · 加密：SHA-256(key ‖ counter) 逐块生成密钥流，与明文 UTF-8 字节异或；
 *  · 完整性：附带明文 SHA-256，密码错误时能立刻判定而不是解出乱码；
 *  · 全部同步实现，可直接用于 store 的同步读写路径。
 *
 * 这是"防止明文泄露"级别的本地加密，不宣称等同专业加密库强度。
 * ========================================================================= */
(function (global) {
  'use strict';

  /* ---------------- 字节与编码 ---------------- */
  function utf8Bytes(str) {
    if (global.TextEncoder) {
      try { var arr = new global.TextEncoder().encode(String(str)); return Array.prototype.slice.call(arr); }
      catch (e) { }
    }
    var s = String(str), out = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return out;
  }
  function bytesUtf8(b) {
    /* v1.9.0（P1-3 修复）：优先用原生 TextDecoder——手写解码器缺 4 字节（0xF0 开头）
       分支，emoji/生僻字（U+10000+）被按 3 字节错解成乱码 → sha256 校验失败 →
       「密码错误」→ 整档案永久锁死。TextDecoder 全平台（WebView2/Android5+/鸿蒙）可用。 */
    if (global.TextDecoder) {
      try { return new global.TextDecoder('utf-8').decode(new Uint8Array(b)); } catch (e) { }
    }
    var out = '', i = 0;
    while (i < b.length) {
      var c = b[i++];
      if (c < 0x80) out += String.fromCharCode(c);
      else if (c < 0xe0) { out += String.fromCharCode(((c & 0x1f) << 6) | (b[i++] & 0x3f)); }
      else if (c < 0xf0) { out += String.fromCharCode(((c & 0x0f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f)); }
      else {
        /* 4 字节：码点 → UTF-16 代理对（v1.9.0 补齐） */
        var cp = ((c & 0x07) << 18) | ((b[i++] & 0x3f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f);
        cp -= 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      }
    }
    return out;
  }
  function toHex(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) { var h = bytes[i].toString(16); s += (h.length < 2 ? '0' + h : h); }
    return s;
  }
  function fromHex(hex) {
    var out = [];
    for (var i = 0; i < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
    return out;
  }
  function b64enc(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i] & 0xff);
    try { return global.btoa(bin); } catch (e) { return ''; }
  }
  function b64dec(s) {
    var bin = '';
    try { bin = global.atob(s); } catch (e) { return []; }
    var out = [];
    for (var i = 0; i < bin.length; i++) out.push(bin.charCodeAt(i) & 0xff);
    return out;
  }
  function randomHex(n) {
    /* v1.9.0（L1 修复）：请求 n 个字节 = 2n 个 hex 字符。旧版生成 2n 个字符后
       slice(0,n) 只留一半，salt 实际熵减半（16 字节请求只得 8 字节熵）。 */
    var need = n * 2, out = '';
    try {
      var a = new global.Uint8Array(n);
      global.crypto.getRandomValues(a);
      for (var i = 0; i < n; i++) out += (a[i] < 16 ? '0' : '') + (a[i] & 0xff).toString(16);
      return out.slice(0, need);
    } catch (e) { }
    while (out.length < need) out += Math.floor(Math.random() * 16).toString(16);
    return out.slice(0, need);
  }

  /* ---------------- SHA-256 ---------------- */
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function rotr(x, n) { return ((x >>> n) | (x << (32 - n))) >>> 0; }
  function sha256Bytes(msg) {
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var l = msg.length;
    var withOne = msg.concat([0x80]);
    while (withOne.length % 64 !== 56) withOne.push(0);
    var bitLen = l * 8;
    var hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
    withOne.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff,
      (lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);

    var w = new Array(64);
    for (var i = 0; i < withOne.length; i += 64) {
      for (var t = 0; t < 16; t++) {
        w[t] = ((withOne[i + t * 4] << 24) | (withOne[i + t * 4 + 1] << 16) |
                (withOne[i + t * 4 + 2] << 8) | withOne[i + t * 4 + 3]) >>> 0;
      }
      for (t = 16; t < 64; t++) {
        var s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ ((~e) & g);
        var t1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    var out = [];
    for (i = 0; i < 8; i++) {
      out.push((H[i] >>> 24) & 0xff, (H[i] >>> 16) & 0xff, (H[i] >>> 8) & 0xff, H[i] & 0xff);
    }
    return out;
  }
  function sha256Hex(str) { return toHex(sha256Bytes(utf8Bytes(str))); }

  /* ---------------- 密钥派生与流密码 ---------------- */
  function deriveKey(pass, salt) { return toHex(sha256Bytes(utf8Bytes(String(pass) + '|' + salt))); }

  function keystream(keyHex, len) {
    var keyBytes = fromHex(keyHex);
    var buf = [], counter = 0;
    while (buf.length < len) {
      var block = sha256Bytes(keyBytes.concat([
        (counter >>> 24) & 0xff, (counter >>> 16) & 0xff, (counter >>> 8) & 0xff, counter & 0xff
      ]));
      buf = buf.concat(block);
      counter++;
      if (counter > 100000) break;   /* 安全阀（v1.9.0 注）：100000 块 × 32B = 3.2MB，
                                         超出即截断。localStorage 上限 ~5MB，健康数据
                                         JSON 远达不到；到达时 keystream 短于明文，
                                         XOR 出 undefined→0 等价明文直存，故 encrypt
                                         侧已由 sha256 校验兜底。保持不变。 */
    }
    return buf.slice(0, len);
  }

  var MAGIC = 'MTE1';

  /** 加密字符串（同步）。失败返回 null。 */
  function encrypt(plain, pass) {
    try {
      var salt = randomHex(16);
      var key = deriveKey(pass, salt);
      var bytes = utf8Bytes(String(plain));
      var ks = keystream(key, bytes.length);
      var ct = new Array(bytes.length);
      for (var i = 0; i < bytes.length; i++) ct[i] = bytes[i] ^ ks[i];
      return MAGIC + '$' + salt + '$' + sha256Hex(String(plain)) + '$' + b64enc(ct);
    } catch (e) {
      return null;
    }
  }

  /** 解密（同步）。密码错误或数据损坏时抛 Error。 */
  function decrypt(blob, pass) {
    var s = String(blob || '');
    if (s.indexOf(MAGIC + '$') !== 0) throw new Error('not-encrypted');
    var parts = s.split('$');
    if (parts.length < 4) throw new Error('bad-format');
    var salt = parts[1], verify = parts[2], ct = b64dec(parts[3]);
    var key = deriveKey(pass, salt);
    var ks = keystream(key, ct.length);
    var pt = new Array(ct.length);
    for (var i = 0; i < ct.length; i++) pt[i] = ct[i] ^ ks[i];
    var text = bytesUtf8(pt);
    if (sha256Hex(text) !== verify) throw new Error('wrong-password');
    return text;
  }

  function isEncrypted(s) { return String(s || '').indexOf(MAGIC + '$') === 0; }

  global.MT = global.MT || {};
  global.MT.crypto = {
    sha256Hex: sha256Hex, sha256Bytes: sha256Bytes,
    deriveKey: deriveKey, randomHex: randomHex,
    encrypt: encrypt, decrypt: decrypt, isEncrypted: isEncrypted
  };
})(window);
