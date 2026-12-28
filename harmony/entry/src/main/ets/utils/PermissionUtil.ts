import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN: number = 0x0A11;
const TAG: string = 'MetaboTrack';

/**
 * 运行时权限申请封装。用于睡眠模块的麦克风权限。
 */
export class PermissionUtil {
  private ctx: common.UIAbilityContext;

  constructor(ctx: common.UIAbilityContext) {
    this.ctx = ctx;
  }

  public async ensure(perms: Array<Permissions>): Promise<boolean> {
    try {
      const atManager = abilityAccessCtrl.createAtManager();
      const result = await atManager.requestPermissionsFromUser(this.ctx, perms);
      const codes: Array<number> = result.authResults;
      for (let i = 0; i < codes.length; i++) {
        if (codes[i] !== 0) {
          return false;
        }
      }
      return true;
    } catch (e) {
      hilog.error(DOMAIN, TAG, 'requestPermissionsFromUser failed: %{public}s', JSON.stringify(e));
      return false;
    }
  }
}
