/**
 * 运动健康数据获取。Web 层通过 MT.health.fetchToday() 调用，
 * 期望得到 JSON 字符串：{"steps":8123,"activeMin":42,"distanceKm":5.6}
 * 返回 'null' 时，Web 层自动回退为手动录入（消耗算法完全一致）。
 *
 * ── 如何接入华为运动健康（Health Service Kit）──────────────────────────
 * 1. 在 DevEco 中为工程勾选 / 依赖 Health Service Kit：
 *      oh-package.json5 增加  "dependencies": { "@kit.HealthServiceKit": "..." }
 *    （或在 DevEco 的 SDK 管理里启用 Health Service Kit）
 * 2. module.json5 的 requestPermissions 增加：
 *      { "name": "ohos.permission.READ_HEALTH_DATA" }
 *    并在 AGC 后台申请 Health Kit 的「读取日常活动」数据权限。
 * 3. 在下面 fetchTodayJson() 里用 healthService 查询当日步数/活动：
 *
 *      import { healthService } from '@kit.HealthServiceKit';
 *      // 查询当日 steps / activeCalories 等，聚合为
 *      // '{"steps":8123,"activeMin":42,"distanceKm":5.6}'
 *
 * 未完成上述配置时，返回 'null'，功能自动降级为手动录入，不影响使用。
 */
export class HealthFetcher {
  /**
   * 触发数据源授权（绑定）。返回 JSON 字符串：
   *   '{"ok":true}' 表示已授权；'{"ok":false,"msg":"原因"}' 表示未完成。
   * 接入 Health Service Kit 后在此发起授权并调用 healthService 的授权接口。
   */
  public connect(app: string): string {
    // TODO: 接入 Health Service Kit 后实现真实授权流程。
    return '{"ok":false,"msg":"尚未接入 Health Service Kit（' + app + '）"}';
  }

  /**
   * 读取当日活动数据。返回 'null' 时前端自动回退手动录入。
   */
  public fetchTodayJson(app: string): string {
    // TODO: 接入 Health Service Kit 后，返回当日步数/活动 JSON 字符串。
    return 'null';
  }
}
