/* =========================================================================
 * Metamarker - 通用错误码体系 (v1.4.1+)
 * 所有可预期的错误统一走 MT.report(code, detail)：
 *   · code  形如 'E1010'（E+四位：首位为域，后三位为序号）
 *   · 用户看到的是友好文案；日志里存 code + detail + 堆栈 + 时间
 *   · 设置 → 关于 → 「运行诊断」可查看最近 50 条，方便报 bug 时一并发回
 * 域划分：
 *   E1xxx 数据与存储   E2xxx 识别与语音   E3xxx 图表与报告
 *   E4xxx 平台桥接     E5xxx 文件与导出   E0xxx 未知/兜底
 * ========================================================================= */
(function (global) {
  'use strict';

  var LOG_KEY = 'metamarker.errlog.v1';
  var MAX = 50;

  /* 错误码表：code → [用户文案, 是否严重(serious 会弹窗而非 toast)] */
  var TABLE = {
    /* ---- E1xxx 数据与存储 ---- */
    E1001: ['本地数据读取失败，已恢复为空白档案。若之前有记录，请从备份导入。', true],
    E1002: ['本地数据解析失败（可能被外部修改），已尝试保留可读部分。', true],
    E1003: ['保存失败：本地存储空间不足。请导出备份后清理旧记录。', true],
    E1004: ['数据迁移出错：旧版数据未能完整迁移。', true],
    E1005: ['数据解锁失败：密码不正确或数据已损坏。', true],
    E1014: ['操作已取消：数据仍处于加密锁定状态，请先输入应用密码解锁后再进行该操作。', true],
    E1015: ['档案切换失败：本地存储写入出错，数据未受影响。', true],
    E1602: ['已阻止外部网络连接：本应用为纯本地应用，不发起任何网络请求。', true],
    E1011: ['记录保存失败，请重试。', false],
    E1012: ['记录删除失败，请重试。', false],
    E1013: ['个人资料保存失败，请重试。', false],
    /* ---- E2xxx 识别与语音 ---- */
    E2001: ['图片/报告识别失败，请换一张更清晰的照片。', false],
    E2002: ['识别引擎加载失败（模型文件缺失）。', true],
    E2003: ['语音识别服务不可用。', true],
    E2004: ['语音识别中断（服务断连），已自动重试。', false],
    E2005: ['语音识别失败，请重试或改用手动录入。', true],
    E2006: ['麦克风权限被拒绝。', true],
    E2007: ['语音解析未能识别出指标，请手动核对。', false],
    /* ---- E3xxx 图表与报告 ---- */
    E3001: ['图表渲染失败。', false],
    E3002: ['报告生成失败，请重试。', false],
    E3003: ['报告导出失败（存储空间或权限问题）。', true],
    /* ---- E4xxx 平台桥接 ---- */
    E4001: ['与系统功能通信失败（桥接未就绪）。', false],
    E4002: ['健康数据同步失败。', false],
    E4003: ['健康数据权限未授予。', false],
    E4004: ['睡眠录音启动失败。', true],
    /* ---- E5xxx 文件与导出 ---- */
    E5001: ['文件读取失败。', false],
    E5002: ['文件保存失败（路径不可写）。', true],
    E5003: ['备份导出失败。', true],
    E5004: ['备份导入失败（文件格式不符）。', true],
    /* ---- E0xxx 未知 ---- */
    E0001: ['发生未知错误。', true]
  };

  var mem = [];
  try { mem = JSON.parse(global.localStorage.getItem(LOG_KEY) || '[]'); } catch (e) { mem = []; }
  if (Object.prototype.toString.call(mem) !== '[object Array]') mem = [];

  function persist() {
    try { global.localStorage.setItem(LOG_KEY, JSON.stringify(mem.slice(0, MAX))); } catch (e) { }
  }

  /**
   * 上报错误。code='E1011'；detail 为上下文（字符串或 Error）。
   * 返回用户文案（调用方可拿去 toast / 弹窗）。
   */
  function report(code, detail) {
    if (!TABLE[code]) code = 'E0001';
    var row = TABLE[code];
    var entry = {
      t: new Date().toISOString().replace('T', ' ').slice(0, 19),
      code: code,
      msg: row[0],
      detail: detail ? String(detail && detail.message ? detail.message : detail).slice(0, 300) : ''
    };
    try {
      if (detail && detail.stack) entry.stack = String(detail.stack).slice(0, 500);
    } catch (e) { }
    mem.unshift(entry);
    if (mem.length > MAX) mem.length = MAX;
    persist();
    /* 控制台留痕（桌面端 WebView2 可 F12 查看） */
    try { console.warn('[MT:' + code + ']', detail || row[0]); } catch (e) { }
    return row[0];
  }

  /* 便捷封装：toast 型错误 */
  function toastErr(code, detail) {
    var msg = report(code, detail);
    if (global.MT && global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(msg, 'error');
    return msg;
  }

  function entries() { return mem.slice(); }
  function clear() { mem = []; persist(); }

  global.MT = global.MT || {};
  global.MT.err = { report: report, toastErr: toastErr, entries: entries, clear: clear, table: TABLE };
})(window);
