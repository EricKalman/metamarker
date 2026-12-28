import { common } from '@kit.AbilityKit';
import { webview } from '@kit.ArkWeb';
import { MetaboBridge } from '../bridge/MetaboBridge';

/**
 * 鸿蒙版入口页。用 ArkWeb 加载与 PC 版完全相同的纯前端（app/ 已同步到 rawfile），
 * 通过 javaScriptProxy 注入原生能力（原生录音 + 健康数据），保证两端功能一致；
 * 前端 CSS 已做移动端适配（@media max-width:900px），手机屏幕下布局自动切换。
 */
@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();
  private bridge: MetaboBridge = new MetaboBridge(this.controller, getContext(this) as common.UIAbilityContext);
  @State loading: boolean = true;

  build() {
    Stack() {
      Web({ src: $rawfile('index.html'), controller: this.controller })
        .width('100%')
        .height('100%')
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .fileAccess(true)
        .imageAccess(true)
        .javaScriptProxy({
          object: this.bridge,
          name: 'MTNative',
          methodList: ['platform', 'requestSleep', 'startSleep', 'stopSleep',
                       'fetchToday', 'healthConnect', 'healthFetchToday',
                       'exitApp', 'saveFile', 'autoBackup', 'shareFile',
                       'speak', 'stopSpeak'],
          controller: this.controller
        })
        .onPageEnd(() => {
          this.loading = false;
          this.bridge.inject();
        })

      if (this.loading) {
        Column() {
          Text('体鉴 Metamarker')
            .fontSize(24)
            .fontWeight(FontWeight.Bold)
            .fontColor('#2f8470')
          Text('正在加载本地数据…')
            .fontSize(14)
            .fontColor('#6b7280')
            .margin({ top: 10 })
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .backgroundColor('#f6f4ee')
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#f6f4ee')
  }
}
