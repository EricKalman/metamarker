import { common, Permissions } from '@kit.AbilityKit';
import { webview } from '@kit.ArkWeb';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { picker, fileIo, fileUri } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { textToSpeech } from '@kit.CoreSpeechKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { systemShare } from '@kit.ShareKit';
import { SleepRecorder, SleepReport } from '../audio/SleepRecorder';
import { HealthFetcher } from '../health/HealthFetcher';
import { PermissionUtil } from '../utils/PermissionUtil';

const DOMAIN: number = 0x0A11;
const TAG: string = 'MetaboBridge';
const MIC: Permissions = 'ohos.permission.MICROPHONE';

/**
 * 注入到 WebView 的原生对象（JS 侧名字为 MTNative）。
 * 页面加载完成后由 inject() 装配 window.MT.nativeSleep / MT.health.fetchToday，
 * 于是同一套前端（metabo/app/）在鸿蒙 WebView 中即可使用原生录音与健康数据。
 */
export class MetaboBridge {
  private controller: webview.WebviewController;
  private ctx: common.UIAbilityContext;
  private perm: PermissionUtil;
  private recorder: SleepRecorder;
  private health: HealthFetcher;
  private recording: boolean = false;
  /* 适老模式 TTS 状态 */
  private ttsEngine: textToSpeech.TextToSpeechEngine | null = null;
  private ttsReady: boolean = false;
  private pendingSpeak: string = '';
  private ttsSeq: number = 0;

  constructor(controller: webview.WebviewController, ctx: common.UIAbilityContext) {
    this.controller = controller;
    this.ctx = ctx;
    this.perm = new PermissionUtil(ctx);
    this.recorder = new SleepRecorder();
    this.health = new HealthFetcher();
  }

  /** JS: MTNative.platform() */
  public platform(): string {
    return 'harmony';
  }

  /** JS: MTNative.requestSleep() —— 仅申请权限 */
  public requestSleep(): void {
    this.perm.ensure([MIC]).then((ok: boolean) => {
      if (!ok) {
        this.fireError('未获得麦克风权限');
      }
    });
  }

  /** JS: MTNative.startSleep() */
  public startSleep(): void {
    if (this.recording) {
      return;
    }
    this.perm.ensure([MIC]).then((ok: boolean) => {
      if (!ok) {
        this.fireError('未获得麦克风权限');
        return;
      }
      this.recorder.start((rms: number) => {
        this.eval('window.MT && window.MT.Sleep && window.MT.Sleep._onLevel(' + rms.toFixed(4) + ');');
      }).then(() => {
        this.recording = true;
      }).catch((e: Object) => {
        hilog.error(DOMAIN, TAG, 'startSleep failed: %{public}s', JSON.stringify(e));
        this.fireError('录音启动失败');
      });
    });
  }

  /** JS: MTNative.stopSleep() */
  public stopSleep(): void {
    if (!this.recording) {
      return;
    }
    this.recording = false;
    this.recorder.stop().then((report: SleepReport) => {
      const payload: string = JSON.stringify(report);
      this.eval('window.MT && window.MT.Sleep && window.MT.Sleep._onReport(' + payload + ');');
    }).catch((e: Object) => {
      hilog.error(DOMAIN, TAG, 'stopSleep failed: %{public}s', JSON.stringify(e));
      this.fireError('录音分析失败');
    });
  }

  /** JS: MTNative.fetchToday() → JSON 字符串（兼容旧契约） */
  public fetchToday(): string {
    return this.health.fetchTodayJson('huawei');
  }

  /** JS: MTNative.healthConnect(app) → '{"ok":true}' 或 '{"ok":false,"msg":"..."}' */
  public healthConnect(app: string): string {
    return this.health.connect(app);
  }

  /** JS: MTNative.healthFetchToday(app) → JSON 字符串 */
  public healthFetchToday(app: string): string {
    return this.health.fetchTodayJson(app);
  }

  /** JS: MTNative.exitApp() —— 退出应用（前端设置页「退出」入口） */
  public exitApp(): void {
    try {
      this.ctx.terminateSelf();
    } catch (e) {
      hilog.error(DOMAIN, TAG, 'terminateSelf failed: %{public}s', JSON.stringify(e));
    }
  }

  /**
   * JS: MTNative.saveFile(name, b64)
   * 弹出系统保存面板，由用户选择保存位置后写入文件。
   * 与安卓端 MTAndroid.saveFile 保持相同的调用约定。
   */
  public saveFile(name: string, b64: string): void {
    try {
      const raw: Uint8Array = new util.Base64Helper().decodeSync(b64);
      const opts = new picker.DocumentSaveOptions();
      opts.newFileNames = [name];
      const p = new picker.DocumentViewPicker(this.ctx);
      p.save(opts).then((uris: string[]) => {
        if (!uris || uris.length === 0) {
          return;
        }
        const file: fileIo.File = fileIo.openSync(uris[0], fileIo.OpenMode.WRITE_ONLY | fileIo.OpenMode.CREATE);
        try {
          fileIo.writeSync(file.fd, raw.buffer as ArrayBuffer);
        } finally {
          fileIo.closeSync(file.fd);
        }
      }).catch((e: Object) => {
        hilog.error(DOMAIN, TAG, 'saveFile cancelled/failed: %{public}s', JSON.stringify(e));
      });
    } catch (e) {
      hilog.error(DOMAIN, TAG, 'saveFile failed: %{public}s', JSON.stringify(e));
    }
  }

  /**
   * JS: MTNative.autoBackup(name, b64)
   * 自动备份：把加密后的导出 JSON 写入应用沙箱 backup 目录（无需用户干预）。
   * 与安卓端 MTAndroid.autoBackup 保持相同调用约定。
   */
  public autoBackup(name: string, b64: string): void {
    try {
      const raw: Uint8Array = new util.Base64Helper().decodeSync(b64);
      const dir: string = this.ctx.filesDir + '/backup';
      if (!fileIo.accessSync(dir)) {
        fileIo.mkdirSync(dir);
      }
      const filePath: string = dir + '/' + name;
      const file: fileIo.File = fileIo.openSync(filePath,
        fileIo.OpenMode.WRITE_ONLY | fileIo.OpenMode.CREATE | fileIo.OpenMode.TRUNC);
      try {
        fileIo.writeSync(file.fd, raw.buffer as ArrayBuffer);
      } finally {
        fileIo.closeSync(file.fd);
      }
      hilog.info(DOMAIN, TAG, 'autoBackup written: %{public}s', filePath);
    } catch (e) {
      hilog.error(DOMAIN, TAG, 'autoBackup failed: %{public}s', JSON.stringify(e));
    }
  }

  /**
   * JS: MTNative.shareFile(name, mime, b64)
   * 把报告/图片写入缓存后用系统分享面板分享出去。
   * 与安卓端 MTAndroid.shareFile 保持相同调用约定（name, mime, base64）。
   */
  public shareFile(name: string, mime: string, b64: string): void {
    try {
      const raw: Uint8Array = new util.Base64Helper().decodeSync(b64);
      const filePath: string = this.ctx.cacheDir + '/' + name;
      const file: fileIo.File = fileIo.openSync(filePath,
        fileIo.OpenMode.WRITE_ONLY | fileIo.OpenMode.CREATE | fileIo.OpenMode.TRUNC);
      try {
        fileIo.writeSync(file.fd, raw.buffer as ArrayBuffer);
      } finally {
        fileIo.closeSync(file.fd);
      }
      const uri: string = fileUri.getUriFromPath(filePath);
      let utdType: string = 'general.file';
      if (mime && mime.indexOf('image/') === 0) {
        utdType = 'general.image';
      } else if (mime && (mime.indexOf('text/') === 0 || mime.indexOf('json') >= 0)) {
        utdType = 'general.text';
      }
      const shareData: systemShare.SharedData = new systemShare.SharedData({
        utd: utdType,
        uri: uri,
        title: name,
        description: '体鉴 Metamarker 分享'
      });
      const controller: systemShare.ShareController = new systemShare.ShareController(shareData);
      controller.show(this.ctx, {
        previewMode: systemShare.SharePreviewMode.DEFAULT,
        selectionMode: systemShare.SelectionMode.SINGLE
      });
    } catch (e) {
      hilog.error(DOMAIN, TAG, 'shareFile failed: %{public}s', JSON.stringify(e));
    }
  }

  /* -------------------- 适老模式 TTS（系统本地语音） -------------------- */

  /**
   * JS: MTNative.speak(text)
   * 返回 true=已交给就绪引擎朗读；false=引擎启动中（就绪后自动朗读一次）。
   * 与安卓端 MTAndroid.speak 的返回约定一致（见 app/js/elder.js）。
   */
  public speak(text: string): boolean {
    if (!this.ttsReady) {
      this.pendingSpeak = text;
      this.ensureTts();
      return false;
    }
    this.ttsSpeak(text);
    return true;
  }

  /** JS: MTNative.stopSpeak() */
  public stopSpeak(): void {
    if (this.ttsEngine && this.ttsEngine.isBusy()) {
      this.ttsEngine.stop();
    }
  }

  /** 懒初始化 TTS 引擎；创建成功后若有待播文本则立即朗读 */
  private ensureTts(): void {
    if (this.ttsEngine) {
      return;
    }
    if (!canIUse('SystemCapability.AI.TextToSpeech')) {
      this.eval("window.__mtTtsError && window.__mtTtsError('unsupported');");
      return;
    }
    const params: textToSpeech.CreateEngineParams = {
      language: 'zh-CN',
      person: 0,
      online: 1,
      extraParams: { 'style': 'interaction-broadcast', 'locate': 'CN' }
    };
    textToSpeech.createEngine(params, (err: BusinessError, engine: textToSpeech.TextToSpeechEngine) => {
      if (err || !engine) {
        hilog.error(DOMAIN, TAG, 'createEngine failed: %{public}s', JSON.stringify(err));
        this.eval("window.__mtTtsError && window.__mtTtsError('create');");
        return;
      }
      this.ttsEngine = engine;
      engine.setListener({
        onStart: (_req: string, _res: textToSpeech.StartResponse) => {},
        onComplete: (_req: string, _res: textToSpeech.CompleteResponse) => {
          this.eval('window.__mtTtsDone && window.__mtTtsDone();');
        },
        onStop: (_req: string, _res: textToSpeech.StopResponse) => {
          this.eval('window.__mtTtsDone && window.__mtTtsDone();');
        },
        onData: (_req: string, _audio: ArrayBuffer, _res: textToSpeech.SynthesisResponse) => {},
        onError: (_req: string, code: number, msg: string) => {
          hilog.error(DOMAIN, TAG, 'tts onError: %{public}d %{public}s', code, msg);
          this.eval("window.__mtTtsError && window.__mtTtsError('" + String(code) + "');");
        }
      });
      this.ttsReady = true;
      if (this.pendingSpeak) {
        const t: string = this.pendingSpeak;
        this.pendingSpeak = '';
        this.ttsSpeak(t);
      }
    });
  }

  private ttsSpeak(text: string): void {
    if (!this.ttsEngine) {
      return;
    }
    const params: textToSpeech.SpeakParams = {
      requestId: 'mt' + (this.ttsSeq++).toString(),
      extraParams: {
        'queueMode': 0,
        'speed': 0.9,
        'volume': 1,
        'pitch': 1,
        'languageContext': 'zh-CN'
      }
    };
    try {
      this.ttsEngine.speak(text, params);
    } catch (e) {
      hilog.error(DOMAIN, TAG, 'ttsSpeak failed: %{public}s', JSON.stringify(e));
      this.eval("window.__mtTtsError && window.__mtTtsError('speak');");
    }
  }

  /** 页面 onPageEnd 后调用：装配 Web 侧桥接对象 */
  public inject(): void {
    const js: string = '(function(){' +
      /* 兼容层：前端既有的 MTAndroid.* 调用统一指向鸿蒙的 MTNative 桥 */
      'try { window.MTAndroid = window.MTNative; } catch(e) { }' +
      'window.MT = window.MT || {};' +
      'window.MT.nativeSleep = {' +
      '  available: true,' +
      '  request: function(){ MTNative.requestSleep(); },' +
      '  start: function(){ MTNative.startSleep(); },' +
      '  stop: function(){ MTNative.stopSleep(); }' +
      '};' +
      'window.MT.health = window.MT.health || {};' +
      'window.MT.health.fetchToday = function(){' +
      '  return new Promise(function(res){' +
      '    try { res(JSON.parse(MTNative.fetchToday() || "null")); } catch(e){ res(null); }' +
      '  });' +
      '};' +
      '})();';
    this.eval(js);
  }

  private fireError(msg: string): void {
    this.eval("window.MT && window.MT.Sleep && window.MT.Sleep._onError('" + msg + "');");
  }

  private eval(js: string): void {
    try {
      this.controller.runJavaScript(js);
    } catch (e) {
      hilog.error(DOMAIN, TAG, 'runJavaScript failed: %{public}s', JSON.stringify(e));
    }
  }
}
