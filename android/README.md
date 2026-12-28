# 体鉴 Metamarker · Android 工程

原生 WebView 容器（`MainActivity`）+ 离线 Vosk 中文语音识别（`VoskASR`）+ 本地闹钟服药提醒与开机恢复（`MedReminder` / `MedAlarmReceiver` / `MedBootReceiver`）。

## 构建步骤

1. 准备 JDK 17 与 Android SDK（platforms;android-34，build-tools;34.0.0），配置环境变量 `JAVA_HOME` 与 `ANDROID_HOME`。
2. 下载离线语音模型并同步前端（在仓库根目录执行）：

   ```bash
   python scripts/download_models.py
   python scripts/sync_frontend.py
   ```

   说明：`app/` 是共享前端唯一源头，会自动复制到 `android/app/src/main/assets/www`；Vosk 中文小模型（Apache-2.0，约 42MB 压缩包）下载后解压到 `assets/vosk-model`，这两个目录均被 `.gitignore` 忽略。

3. 在 `android/` 目录运行 Gradle（8.5 或更高版本，AGP 8.2.2）：

   ```bash
   gradle assembleDebug
   # 或 release 构建（未配置签名证书时输出未签名包，需自行签名后安装）：
   gradle assembleRelease
   ```

## 签名与数据安全说明

- 若你使用自己生成的测试证书签名，**签名指纹必须与手机上已装版本一致才能覆盖安装**，否则系统会拒绝覆盖；切勿为了装新版直接卸载旧版导致本地健康数据丢失（请先在应用内「设置」导出 JSON 备份）。
- 本项目运行时**不申请 `INTERNET` 权限**，OCR 与语音模型全部打包在本地离线运行。
