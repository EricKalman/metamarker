<p align="center">
  <img src="assets/icon-256.png" alt="体鉴 Metamarker Logo" width="112" />
</p>

<h1 align="center">体鉴 Metamarker</h1>

<p align="center">
  <b>完全离线的个人代谢与睡眠健康档案工具</b><br/>
  把散落在各处的化验单、体检报告、睡眠与用药记录，收拢成一份只存在你自己设备上的身体档案
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-2d9c6c.svg?style=for-the-badge" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Platforms-Windows%20%7C%20Android%20%7C%20HarmonyOS-0d9488.svg?style=for-the-badge" alt="Platforms" />
  <img src="https://img.shields.io/badge/Offline-100%25%20Local%20Only-2d9c6c.svg?style=for-the-badge" alt="100% Offline" />
  <img src="https://img.shields.io/badge/Version-2.0.0-blue.svg?style=for-the-badge" alt="v2.0.0" />
</p>

<p align="center">
  <a href="https://github.com/EricKalman/metamarker/releases">下载安装包</a> ·
  <a href="https://github.com/EricKalman/metamarker">GitHub 源码仓库</a> ·
  <a href="https://erickalman.github.io/metamarker/privacy.html">隐私政策</a> ·
  <a href="CONTRIBUTING.md">参与贡献</a> ·
  <a href="SECURITY.md">安全报告</a> ·
  <a href="THIRD_PARTY_NOTICES.md">第三方署名</a>
</p>

> 🔓 **完全免费开源（MIT License）**：本软件没有任何付费墙、内购、会员或广告，不收集任何数据。源代码公开可审计，欢迎你自由下载使用、修改和二次分发。

---

## ✨ 这是什么？

**体鉴（Metamarker）** 是一款完全本地运行的个人代谢与睡眠健康记录工具：

- **零网络、不上传**：不联网、不注册账号、不读取设备标识（IMEI/位置/通讯录等）、不集成任何广告或统计 SDK；安卓端甚至**未声明 `INTERNET` 联网权限**。
- **记录工具，而非诊断工具**：仅做客观记录、通用参考区间对照与趋势整理，**不做疾病诊断、不提供任何诊疗或用药建议**。
- **密码锁加密与多档案**：本地数据对称加密落盘，最多支持 **8 个独立家庭成员档案**互不干扰，支持密码锁保护。
- **开源社区版 v2.0.0 全新界面**：统一线性 SVG 图标、精修浅色医疗玉青与深色墨青护眼双主题（侧栏/顶栏一键切换）、全新仪表盘「健康数据全景」概览板块（指标跟踪、用药进度、睡眠与档案速览、指标状态构成四色条、近期记录足迹）。

## 📸 界面预览（截图均为内置虚构示例数据）

| 浅色工作台 · 新增健康全景面板 | 深色墨青护眼模式 |
|:---:|:---:|
| ![仪表盘浅色](docs/screenshots/01-dashboard-light.jpg) | ![仪表盘深色](docs/screenshots/04-dashboard-dark.jpg) |

| 身体档案 · 十大人体系统视图 | 移动端自适应布局 |
|:---:|:---:|
| ![身体档案](docs/screenshots/03-body.jpg) | ![移动端](docs/screenshots/05-mobile-dashboard.jpg) |

> 在应用「仪表盘」空数据页点击 **「载入示例数据」**，即可像上图一样体验完整功能（全部为虚构测试数值，与任何真人无关）。

---

## 🧩 核心功能一览

| 模块 | 功能亮点 |
|---|---|
| **指标录入与判定** | 覆盖 13 大类上百项临床检验指标（血糖血脂、肝肾功、甲状腺、血常规、尿检、肿瘤标志物等）；支持单位自动换算（mg/dL ⇄ mmol/L）与自定义参考区间；自动计算 BMI、HOMA-IR、eGFR 等派生指标 |
| **趋势图表** | 基于 ECharts 的趋势曲线，带参考区间色带（markArea）、异常点着色、迷你 sparkline 缩略走势与两次报告对比 |
| **身体档案 · 人体系统图** | 按 10 大人体系统组织指标与报告，可视化器官热点图点击定位，联动档案原件库 |
| **睡眠记录与分析** | 麦克风整夜声学特征采集（能量/过零率/频段占比），采用 **Sadeh (1994) + Cole-Kripke 双算法表决**按 AASM 30 秒 epoch 分期（清醒/浅睡/深睡/REM） |
| **OCR 与语音识别（全离线）** | 内置 **RapidOCR（ONNX）与 Tesseract.js** 识别化验单图片/PDF，支持**批量报告识别统一核对后写入**；安卓端内置 **Vosk 离线中文语音识别**与数字纠偏 |
| **疾病档案与临床词典** | 已确诊疾病档案与证明附件归档、常见病种库；内置通俗临床检验词典帮助看懂化验单 |
| **用药提醒与复诊计划** | 每天/隔天/周期服药提醒、多时间点贴片状态（待服/到点/错过/已服）、库存余量与依从率统计；体检复诊倒计时提醒 |
| **报告导出与年度总结** | 生成体检长图 PNG / 分页 PDF、年度健康数据总结海报、就诊用**五段式结构化病历摘要 PDF**（带时间戳与内容哈希） |
| **安全、导入导出与适老模式** | SHA-256 派生密钥本地对称加密、多用户档案隔离、JSON 备份/CSV 导入（支持通用 CSV 列宽松匹配）、TTS 语音朗读适老模式 |

---

## 🚀 下载与安装

请前往本仓库的 [**GitHub Releases 页面**](https://github.com/EricKalman/metamarker/releases) 获取安装包：

### Windows 桌面版（推荐直接下载）
1. 下载 **`Metamarker-2.0.0-Windows-x64.zip`**（内含单文件 `Metamarker.exe` 与说明）。
2. 解压到任意普通文件夹，双击 `Metamarker.exe` 即可运行（**无需安装 Python 或 .NET 运行时**，单文件自包含）。
   - 依赖系统 Edge WebView2 组件（Windows 10/11 一般已预装；极少数精简系统若提示缺 WebView2 运行时，按弹窗指引安装微软官方免费 WebView2 Runtime 即可）。
   - 内置**渲染沙箱自动兼容机制**：在极少数沙箱异常的系统上会自动重启一次进入稳定模式，后续启动直接运行。
3. 首次打开点击「我已阅读并同意」与「同意并开始」（可随时在「隐私权政策」页阅读完整条款），数据默认保存在 `%LOCALAPPDATA%\Metamarker\` 下（升级替换 EXE 不会清除你的数据；建议定期在应用内导出 JSON 备份）。

### Android 版
- 前往 Releases 下载 `Metamarker-2.0.0-Android-debug-signed.apk`（开源构建自动签名，可直接安装）或自行用下方脚本编译并用你自己的证书签名。
- **重要数据提醒**：从其他渠道安装的非相同签名包不能直接覆盖安装；若你手机上已装有旧版应用，请**先在应用内导出 JSON 备份**再卸载旧版安装，切勿直接卸载导致本地数据丢失。
- 系统要求 Android 8.0（API 26）及以上。

### 鸿蒙 HarmonyOS 版
- 开源仓库提供完整 ArkTS 源码（`harmony/`）。由于鸿蒙应用必须使用开发者本人签名证书才能安装到真机，请用 DevEco Studio 打开 `harmony/` 目录并配置你自己的调试签名编译安装（见下方「从源码构建」）。

---

## 🛠️ 从源码构建（三端架构说明）

本项目采用**「一套纯前端 + 三端轻原生壳」**架构：

- **`app/`**：唯一共享前端源码（纯 HTML/CSS/JS + 内置离线 ECharts / RapidOCR / Tesseract 模型库，零外部 CDN）。界面美化层 `app/css/v20-polish.css` 与 `app/js/ui-polish.js` 为独立增量文件。
- **`windows/`**：C# WinForms + WebView2 原生壳（.NET 7 单文件自包含，内嵌本地回环服务器与 `app/` 压缩包）。
- **`android/`**：Java WebView 安卓壳（Gradle AGP 8.2.2，Java 17），原生集成离线 Vosk 语音识别、本地闹钟用药提醒、系统文件保存与 TTS 朗读。
- **`harmony/`**：鸿蒙 ArkTS / ArkWeb 壳（API 12），提供原生睡眠录音桥。

### 1. Windows 构建
需要：.NET SDK 7.0（或更高版本）与联网环境（首次还原 WebView2 NuGet 包）。
```bash
python scripts/build_windows.py
# 输出位于 dist/windows/Metamarker.exe
```

### 2. Android 构建
需要：JDK 17 与 Android SDK（platforms;android-34，build-tools;34.0.0）。无需安装 Android Studio，可直接使用命令行工具：

```bash
# 1) 下载离线语音识别模型（仅构建时下载一次，运行时 100% 离线）
python scripts/download_models.py

# 2) 把共享前端同步到 android/app/src/main/assets/www
python scripts/sync_frontend.py

# 3) 使用你的 Gradle 8.5 构建 APK（在 android/ 目录下执行）
gradle assembleDebug assembleRelease
```

也可以使用环境变量 `ANDROID_HOME` 指定本机 Android SDK 路径。正式对外分发时请在 `android/keystore.properties`（已被 `.gitignore` 忽略）配置你自己的发布签名证书，切勿把密钥文件提交到仓库。

### 3. HarmonyOS 构建
1. 运行 `python scripts/sync_frontend.py` 同步前端到鸿蒙 `rawfile/`。
2. 用 **DevEco Studio 5.0+**（API 12）打开 `harmony/` 目录。
3. 在 `File → Project Structure → Signing Configs` 勾选自动签名生成你自己的调试证书，连接真机编译运行（详见 [harmony/README.md](harmony/README.md)）。

---

## 🔒 隐私与安全设计

- 在线隐私政策（永久 HTTPS 地址，不含个人信息）：https://erickalman.github.io/metamarker/privacy.html
- 仓库文本版：[PRIVACY.md](PRIVACY.md)

- **数据只存在你的设备上**：详见 [PRIVACY.md](PRIVACY.md)。
- **本地密码锁加密**：开启密码锁后数据使用随机 salt 派生密钥对称加密后再写入磁盘；忘记密码无法找回，请务必妥善保管密码并定期导出备份。
- **风险自担**：卸载应用会清除应用私有存储中的 localStorage 数据，卸载前请务必在应用内导出 JSON 备份文件。
- **漏洞报告**：请通过 [GitHub Private Vulnerability Reporting](https://github.com/EricKalman/metamarker/security/advisories/new) 私密上报安全问题（详见 [SECURITY.md](SECURITY.md)）。

## 🤝 参与贡献与社区

本项目因个人原因决定以开源形式回馈社区，希望它能帮到需要记录代谢与睡眠指标的朋友。

- **作者与开源维护**：GitHub **[@EricKalman](https://github.com/EricKalman)**（主页：https://github.com/EricKalman）
- **开源仓库**：https://github.com/EricKalman/metamarker
- 如果这个项目对你有帮助，欢迎到 GitHub 点个 **Star ⭐** 支持一下！
- 贡献代码请阅读 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

## 📄 许可证、第三方署名与免责声明

- 本项目基于 **[MIT License](LICENSE)** 开源。第三方开源组件（ECharts、PDF.js、jsPDF、html2canvas、Tesseract、ONNX Runtime、PaddleOCR 模型、Vosk、JNA 等）的许可证与版权归属详见 **[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)**。
- **重要医疗免责声明**：本软件仅作为个人健康数据记录与趋势展示工具，**不具备医疗诊断资质，不提供疾病诊断、治疗方案或用药建议**。软件内所有参考区间均为通用参考值（且可自定义），不适用于所有个体。任何指标解读、用药与停药决定请务必咨询执业医师；如感到身体不适，请及时就医。
- 本项目为开源社区工具，与任何医疗机构、药企或手机厂商无官方关联。

---

<p align="center">
  用 ❤️ 与代码维护健康档案 · 完全免费 · 完全离线 · GitHub <a href="https://github.com/EricKalman">@EricKalman</a>
</p>
