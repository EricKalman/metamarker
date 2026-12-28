# 体鉴 Metamarker · HarmonyOS（鸿蒙）工程

与 Windows / Android 共用 `app/` 目录下的纯前端（HTML/CSS/JS），鸿蒙端通过 ArkWeb 容器加载。

## 构建准备

1. 安装 **DevEco Studio 5.0 及以上** 与 HarmonyOS SDK **API 12**。
2. 先在本仓库根目录执行前端同步脚本，把共享前端写入 `entry/src/main/resources/rawfile/`：

   ```bash
   python scripts/sync_frontend.py
   ```

   （该目录已被 `.gitignore` 忽略，构建前务必先同步。）

3. 用 DevEco Studio 打开本 `harmony/` 目录。
4. 在 DevEco Studio 中打开 `File → Project Structure → Signing Configs`，登录你自己的华为开发者账号并勾选 **Automatically generate signature**（自动为你的本地工程生成调试证书配置；仓库不包含也不应提交任何 `.p12` / `.p7b` 私钥或明文密码）。
5. 连接鸿蒙真机（睡眠录音等功能需真机麦克风）点击 **Run** 运行，或菜单 **Build → Build Hap(s)/APP(s)** 打包。

## 目录与原生桥

- 原生桥对象：`MTNative`（睡眠原生录音启动/停止/权限申请、桥接健康数据接口占位）。具体契约与原 ArkTS 桥实现见 `entry/src/main/ets/` 下源码。
- 权限：`module.json5` 中声明 `ohos.permission.MICROPHONE`，仅睡眠录音与语音录入使用。
