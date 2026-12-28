/* =========================================================================
 * 体鉴 Metamarker - 老年模式深度适配（v1.8.0）
 *  · TTS 语音朗读：用系统 speechSynthesis 朗读今日概况 / 报告要点，
 *    大按钮触发，语速放缓（纯本地系统语音，无网络）；
 *  · 子女协助卡：一键生成给家人看的协助说明（大字版），
 *    含长辈档案、当前健康状况概览与常用操作指引。
 * ========================================================================= */
(function (global) {
  'use strict';

  var S = global.MT.store;

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toast(m, k) { if (global.MT.ui && global.MT.ui.toast) global.MT.ui.toast(m, k); }

  /* =====================================================================
   * TTS 语音朗读（系统本地语音）
   * v1.8.3：安卓 WebView 不带 Web Speech API（speechSynthesis），
   *   改走原生 TextToSpeech 桥（MTAndroid.speak / stopSpeak）——
   *   国产 ROM（小米/华为/OPPO/vivo 等）都自带系统 TTS 引擎，全覆盖；
   *   桌面 WebView2 / 浏览器仍走 speechSynthesis。
   * ===================================================================== */
  function supported() {
    return !!(global.speechSynthesis && global.SpeechSynthesisUtterance);
  }
  /* 安卓原生 TTS 可用（桥方法存在即认为可用；引擎初始化失败会回调 __mtTtsError） */
  function nativeTts() {
    return !!(global.MTAndroid && typeof global.MTAndroid.speak === 'function');
  }

  var speaking = false;
  function speak(text, onEnd) {
    if (!text) return false;
    if (nativeTts()) {
      try {
        global.__mtTtsDone = function () {
          speaking = false; refreshBtns();
          if (onEnd) try { onEnd(); } catch (e) { }
        };
        global.__mtTtsError = function (code) {
          speaking = false; refreshBtns();
          toast('本机语音服务不可用（' + (code || 'tts') + '）：请在系统设置中检查「文字转语音（TTS）」是否已启用', 'error');
        };
        /* v1.8.4：原生 speak 返回 true=已交给就绪引擎朗读；false=引擎启动中已挂起 */
        var ok = false;
        try { ok = global.MTAndroid.speak(String(text).slice(0, 800)); } catch (e) { ok = false; }
        speaking = true;
        refreshBtns();
        if (!ok) toast('语音引擎启动中，就绪后自动朗读，请稍候', 'ok');
        return true;
      } catch (e) {
        speaking = false;
        toast('朗读失败：' + (e && e.message), 'error');
        return false;
      }
    }
    if (!supported()) { toast('当前设备不支持语音朗读', 'error'); return false; }
    try {
      global.speechSynthesis.cancel();
      var u = new global.SpeechSynthesisUtterance(String(text).slice(0, 800));
      u.lang = 'zh-CN';
      u.rate = 0.85;      /* 放慢语速，长辈听得清 */
      u.pitch = 1;
      u.onend = function () { speaking = false; refreshBtns(); if (onEnd) try { onEnd(); } catch (e) { } };
      u.onerror = function () { speaking = false; refreshBtns(); };
      speaking = true;
      refreshBtns();
      global.speechSynthesis.speak(u);
      return true;
    } catch (e) {
      speaking = false;
      toast('朗读失败：' + (e && e.message), 'error');
      return false;
    }
  }

  function stop() {
    if (nativeTts()) {
      try { global.MTAndroid.stopSpeak(); } catch (e) { }
      speaking = false;
      refreshBtns();
      return;
    }
    if (!supported()) return;
    try { global.speechSynthesis.cancel(); } catch (e) { }
    speaking = false;
    refreshBtns();
  }
  function isSpeaking() { return speaking; }

  /* 所有 [data-tts-stop] 按钮状态刷新 */
  function refreshBtns() {
    var btns = document.querySelectorAll('[data-tts-stop]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].textContent = speaking ? '⏹ 停止朗读' : btns[i].getAttribute('data-tts-label') || '🔊 朗读';
    }
  }

  /* ---------------- 朗读内容生成 ---------------- */

  /** 今日概况（仪表盘） */
  function dashboardText() {
    var items = S.dashboardItems();
    var abn = items.filter(function (i) { return i.status.level === 'abnormal'; });
    var warn = items.filter(function (i) { return i.status.level === 'warn'; });
    var prof = S.profile();
    var t = '';
    t += (prof.name ? prof.name : '您') + '您好。';
    t += '今天已录入 ' + S.todayCount() + ' 条记录。';
    if (!items.length) {
      t += '目前还没有指标数据。可以点录入按钮，添加第一条记录。';
    } else if (abn.length) {
      t += '有 ' + abn.length + ' 项指标超出参考范围：';
      abn.slice(0, 5).forEach(function (it) {
        t += it.metric.name + '，' + global.MT.format(it.key, it.latest.value, S.unitFor(it.key)) + '。';
      });
      t += '建议就医咨询。';
    } else if (warn.length) {
      t += '有 ' + warn.length + ' 项指标预警，请留意最近的饮食与作息。';
      t + '';
    } else {
      t += '各项指标都在正常范围内，请继续保持。';
    }
    /* 用药提醒 */
    try {
      var meds = (S.meds ? S.meds() : []).filter(function (m) { return m.enabled !== false; });
      if (meds.length) t += '当前有 ' + meds.length + ' 种在用药物，记得按时服药。';
    } catch (e) { }
    return t;
  }

  /** 报告要点（给 renderReport 后朗读） */
  function reportText() {
    var items = S.dashboardItems();
    var abn = items.filter(function (i) { return i.status.level === 'abnormal'; });
    var t = '健康报告要点。';
    t += '共 ' + S.all().length + ' 条记录。';
    if (abn.length) {
      t += '以下 ' + abn.length + ' 项超出参考范围：';
      abn.slice(0, 8).forEach(function (it) {
        t += it.metric.name + ' ' + global.MT.format(it.key, it.latest.value, S.unitFor(it.key)) + '。';
      });
      t += '请携带报告就医咨询。';
    } else {
      t += '近期指标均在参考范围内。';
    }
    return t;
  }

  /* =====================================================================
   * 子女协助卡（大字版说明 + 状况概览）
   * ===================================================================== */
  function assistCard() {
    var prof = S.profile();
    var items = S.dashboardItems();
    var abn = items.filter(function (i) { return i.status.level === 'abnormal'; });
    var warn = items.filter(function (i) { return i.status.level === 'warn'; });
    var meds = (S.meds ? S.meds() : []).filter(function (m) { return m.enabled !== false; });
    var dz = (S.diseases ? S.diseases() : []);

    var health = !items.length ? '暂无指标记录'
      : (abn.length ? ('有 ' + abn.length + ' 项指标超出参考范围，建议陪同就医')
        : (warn.length ? ('有 ' + warn.length + ' 项指标预警，注意饮食作息')
          : '各项指标均在参考范围内'));

    var dzTxt = dz.length
      ? dz.slice(0, 6).map(function (d) { return d.name; }).join('、')
      : '无记录';
    var medTxt = meds.length
      ? meds.slice(0, 6).map(function (m) { return m.name + (m.times && m.times.length ? '（' + m.times.join('/') + '）' : ''); }).join('；')
      : '无在用药物';

    var guide =
      '1. 数据都存在手机（电脑）本机里，不上传、不联网，请放心。' +
      '2. 常用功能就六个大按钮：录入数据、上传报告、看趋势、生成报告、睡眠、设置。' +
      '3. 每次带长辈去医院，可以点「生成报告」，把长图或 PDF 给医生看。' +
      '4. 用药提醒到点会弹通知，点掉即可；漏服会在应用里标记。' +
      '5. 如遇界面看不清，设置里打开老年人模式，字会变大。' +
      '6. 忘记应用密码时无法找回，只能卸载重装并导入旧备份，请帮长辈定期导出 JSON 备份。';

    var box = $('#modal-box');
    box.innerHTML =
      '<h3>👨‍👩‍👧 子女协助卡</h1>'.replace('</h1>', '</h3>') +
      '<p class="muted small">给家人看的情况说明与使用指引（大字版），可朗读、可导出图片。</p>' +
      '<div class="assist-card">' +
      '<div class="assist-row"><i>档案</i><b>' + esc(prof.name || '未命名') + '</b></div>' +
      '<div class="assist-row"><i>当前状况</i><b>' + esc(health) + '</b></div>' +
      (dz.length ? '<div class="assist-row"><i>疾病档案</i><b>' + esc(dzTxt) + '</b></div>' : '') +
      (meds.length ? '<div class="assist-row"><i>在用药物</i><b>' + esc(medTxt) + '</b></div>' : '') +
      '<div class="assist-guide"><b>使用指引（给家人）</b><p>' + esc(guide) + '</p></div>' +
      '<div class="assist-foot">由 体鉴 Metamarker 在本机生成 · 仅用于家人协助参考</div>' +
      '</div>' +
      '<div class="row end wrap" style="margin-top:14px">' +
      '<button class="btn ghost" data-tts-stop data-tts-label="🔊 朗读协助卡">🔊 朗读协助卡</button>' +
      '<button class="btn ghost" id="assist-close">关闭</button>' +
      '<button class="btn primary" id="assist-png">导出图片</button>' +
      '</div>';
    $('#modal').hidden = false;

    var ttsBtn = box.querySelector('[data-tts-stop]');
    if (ttsBtn) ttsBtn.onclick = function () {
      if (isSpeaking()) { stop(); return; }
      speak('协助卡。档案：' + (prof.name || '未命名') + '。当前状况：' + health +
        (dz.length ? '。疾病档案：' + dzTxt : '') +
        (meds.length ? '。在用药物：' + medTxt : '') +
        '。使用指引：' + guide);
    };
    $('#assist-close').onclick = function () { stop(); $('#modal').hidden = true; };
    $('#assist-png').onclick = function () { exportAssist(); };
  }

  /* 协助卡导出 PNG */
  function exportAssist() {
    var card = $('#modal-box') && $('#modal-box').querySelector('.assist-card');
    if (!card) return;
    if (!global.html2canvas) { toast('导出组件未加载', 'error'); return; }
    toast('正在生成图片…');
    global.html2canvas(card, {
      scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false
    }).then(function (canvas) {
      var url = canvas.toDataURL('image/png');
      var b64 = url.split(',')[1];
      var name = '子女协助卡.png';
      var R = global.MT.report;
      if (R && R.saveBinary) {
        R.saveBinary(name, 'image/png', b64).then(function () { toast('已导出 ' + name, 'ok'); });
      } else {
        var bin = global.atob(b64);
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        var blob = new Blob([arr], { type: 'image/png' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
        toast('已导出 ' + name, 'ok');
      }
    }).catch(function (e) { toast('导出失败：' + (e && e.message), 'error'); });
  }

  global.MT = global.MT || {};
  global.MT.Elder = {
    speak: speak, stop: stop, isSpeaking: isSpeaking, supported: supported,
    dashboardText: dashboardText, reportText: reportText,
    assistCard: assistCard
  };
})(window);
