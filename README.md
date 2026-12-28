<p align="center">
  <img src="assets/banner.svg" width="100%" alt="体鉴 Metamarker">
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-1E9E8A?style=for-the-badge" alt="MIT"></a>
  <img src="https://img.shields.io/badge/Version-2.0.0-0E6E63?style=for-the-badge" alt="Version 2.0.0">
  <img src="https://img.shields.io/badge/Offline-100%25%20Local-2BB8A2?style=for-the-badge" alt="Offline 100% Local">
  <img src="https://img.shields.io/badge/Platforms-Windows%20%7C%20Android%20%7C%20HarmonyOS-0B3A39?style=for-the-badge" alt="Platforms Windows Android HarmonyOS">
</p>

<p align="center">
  <a href="https://github.com/EricKalman/metamarker/releases">⬇️ 立即下载 Releases</a> ·
  <a href="https://erickalman.github.io/metamarker/">🌐 项目主页</a> ·
  <a href="https://erickalman.github.io/metamarker/privacy.html">🛡️ 在线隐私政策</a> ·
  <a href="docs/使用指南.md">📘 功能使用指南</a> ·
  <a href="THIRD_PARTY_NOTICES.md">📄 第三方署名</a> ·
  <a href="https://metamarker.top/">👤 作者个人主页</a>
</p>

<p align="center">
  <a href="PRIVACY.md">PRIVACY</a> ·
  <a href="SECURITY.md">SECURITY</a> ·
  <a href="CONTRIBUTING.md">CONTRIBUTING</a> ·
  <a href="CODE_OF_CONDUCT.md">CODE OF CONDUCT</a> ·
  <a href="LICENSE">LICENSE</a> ·
  <a href="android/README.md">Android 版说明</a> ·
  <a href="harmony/README.md">HarmonyOS 版说明</a>
</p>

> 🔓 **完全免费开源（MIT License）**：没有任何付费墙、内购、会员或广告，不收集任何数据。源代码公开可审计，欢迎自由下载、修改与二次分发。

---

## 一句话定位

体鉴 Metamarker 是一款**完全离线、零数据上传**的个人代谢与睡眠健康档案工具：把体检报告、用药、睡眠与身体指标收进一个本地加密的私人档案库，随时生成趋势图与就诊摘要。开源社区版 **v2.0.0**，MIT 免费，**无广告、无内购、无注册**。

> ⚕️ **它是记录工具，不是诊断工具。** 所有图表、参考区间与统计都只做客观呈现，不给出任何诊断结论。

## 核心承诺

| 🛡️ 完全离线 | 🔐 密码锁与多档案 | 📋 仅记录不诊断 |
| :--- | :--- | :--- |
| 不联网、不上传、不注册，不读 IMEI/位置/通讯录，无广告或统计 SDK；安卓版甚至**未声明 `INTERNET` 联网权限**，从系统层面杜绝数据外传。 | 密码锁本地对称加密（随机 salt 派生密钥），敏感档案落盘即加密；最多 8 个独立档案，家庭成员各自隔离、互不可见。 | 只做指标记录、单位换算、趋势与统计呈现。参考区间带与异常点着色仅用于提示复查，不构成医学判断。 |

---

## 功能矩阵

| 模块 | 真实功能 |
| :--- | :--- |
| 📊 **指标与派生计算** | 13 大类、上百项临床检验指标（血糖血脂、肝肾功、甲状腺、血常规、尿检等）；单位自动换算（mg/dL ⇄ mmol/L）与自定义参考区间；BMI / HOMA-IR / eGFR 派生指标自动计算 |
| 📈 **趋势与可视化** | ECharts 趋势图，参考区间色带（markArea）、异常点着色、sparkline 缩略走势与两次报告对比；仪表盘「健康数据全景」四宫格、指标四色构成条、近期足迹（只客观统计、不诊断） |
| 🧍 **身体档案** | 人体 10 大系统可视化档案视图（器官热点点击定位，联动原件库）；已确诊疾病档案与通俗临床词典 |
| 🌙 **睡眠分析** | 麦克风整夜声学特征采集，Sadeh (1994) + Cole-Kripke 双算法表决按 30 秒 epoch 分期（清醒/浅睡/深睡/REM） |
| 🔍 **报告识别与录入** | 本地离线 RapidOCR（ONNX）/ Tesseract.js 识别图片与 PDF 化验单，支持批量核对后写入；安卓 Vosk 离线中文语音录入与数字纠偏 |
| 💊 **用药与提醒** | 服药提醒、多时间点贴片状态（待服/到点/错过/已服）、库存余量与依从率统计、复诊倒计时；安卓本地闹钟提醒 |
| 🧾 **报告导出** | 长图 PNG / 分页 PDF；年度健康总结海报；就诊用**五段式结构化病历摘要 PDF**（带时间戳与内容哈希） |
| 🧮 **工具箱** | 安全自定义公式计算器（非 eval）；JSON 备份与 CSV 宽松列匹配导入；TTS 语音朗读适老模式 |
| 👥 **多用户与安全** | 多用户档案隔离；密码锁对称加密（忘记密码无法找回，请定期导出备份）；最多 8 个独立档案 |
| 🎨 **界面与主题** | 统一线性 SVG 图标；浅色玉青 / 深色墨青双主题精修（侧栏/顶栏一键切换）；美化层 `app/css/v20-polish.css` 与 `app/js/ui-polish.js` 独立增量 |

---

## 三端架构

一套共享纯前端（`app/`，零外部 CDN），套三层轻原生壳；所有数据与计算都留在本机。

```mermaid
flowchart LR
    CORE["app/ 共享纯前端<br/>HTML + CSS + JS + ECharts<br/>（内置离线 OCR / PDF 库）"]
    CORE --> WIN["Windows 桌面版<br/>C# WinForms + WebView2<br/>.NET 7 单文件自包含"]
    CORE --> AND["Android 手机版<br/>Java WebView + Vosk 离线语音<br/>本地闹钟提醒 · 无联网权限"]
    CORE --> HM["HarmonyOS 鸿蒙源码<br/>ArkTS + ArkWeb · API 12<br/>原生睡眠录音桥"]
    WIN --> STORE[("本地存储<br/>加密档案 / JSON 备份 / CSV 导入")]
    AND --> STORE
    HM --> STORE
    CORE --> ENG["本机离线引擎<br/>RapidOCR · Tesseract<br/>Sadeh + Cole-Kripke"]
```

| 端 | 技术栈 | 形态 |
| :--- | :--- | :--- |
| **Windows** | C# WinForms + WebView2，.NET 7 单文件自包含 | 内嵌本地回环服务器与前端压缩包，解压即用（依赖系统 WebView2 Runtime） |
| **Android** | Java WebView + Vosk 离线语音，AGP 8.2.2 / Java 17 | 本地闹钟提醒、系统文件保存与 TTS 朗读，未声明联网权限（最低 Android 8.0 / API 26） |
| **HarmonyOS** | ArkTS / ArkWeb，API 12 | 完整源码（`harmony/`，前端已同步到 `rawfile`），需用户自行签名编译 |

---

## 界面预览

以下截图均为内置虚构示例数据，不含任何真实个人信息。你也可以在应用「仪表盘」空数据页点击**「载入示例数据」**亲手体验完整功能。

| 浅色工作台 · 健康数据全景 | 深色墨青护眼模式 |
| :---: | :---: |
| <img src="docs/screenshots/01-dashboard-light.jpg" width="100%" alt="浅色仪表盘"> | <img src="docs/screenshots/04-dashboard-dark.jpg" width="100%" alt="深色护眼模式"> |
| 浅色玉青主题，全新「健康数据全景」面板 | 深色墨青主题，夜间长时间查看不刺眼 |

| 身体档案 · 人体十大系统 | 手机竖屏自适应布局 |
| :---: | :---: |
| <img src="docs/screenshots/03-body.jpg" width="100%" alt="身体档案人体系统图"> | <img src="docs/screenshots/05-mobile-dashboard.jpg" width="100%" alt="手机竖屏布局"> |
| 按人体 10 大系统归档指标与疾病档案 | Android 手机版竖屏适配，同样离线可用 |

---

## 下载与安装

前往 [**Releases**](https://github.com/EricKalman/metamarker/releases) 获取最新版本（每个安装包均附带 `.sha256.txt` 校验文件）：

- Windows：`Metamarker-2.0.0-Windows-x64.zip`
- Android 开源构建签名版（可直接安装）：`Metamarker-2.0.0-Android-debug-signed.apk`
- Android 未签名版（供自行签名）：`Metamarker-2.0.0-Android-release-unsigned.apk`

### 🪟 Windows 桌面版

1. 下载 zip 并**完整解压**到任意普通文件夹（不要直接在压缩包里运行），双击 `Metamarker.exe`（**无需安装 Python 或 .NET 运行时**）。
   - 依赖系统 Edge WebView2 组件（Win10/11 一般已预装；精简系统若提示缺失，按弹窗指引安装微软官方免费 WebView2 Runtime 即可）。
   - 内置**渲染沙箱自动兼容机制**：极少数沙箱异常的系统会自动重启一次进入稳定模式，后续启动直接运行。
2. 首次打开按提示阅读并同意隐私条款；数据默认保存在 `%LOCALAPPDATA%\Metamarker\`（替换 EXE 升级不会清除数据；建议定期导出 JSON 备份）。

### 🤖 Android 手机版

1. 下载 APK 并允许安装「来自此来源的应用」，要求 Android 8.0（API 26）及以上。
2. ⚠️ **测试签名覆盖风险提醒**：从其他渠道安装的非相同签名包**不能直接覆盖安装**。正确做法：**先在旧版中导出 JSON 备份并确认可用** → 卸载旧版 → 安装新版 → 导入备份恢复数据（切勿未备份直接卸载导致本地数据丢失）。

### 📱 HarmonyOS 鸿蒙版

鸿蒙应用必须使用开发者本人签名证书才能装到真机：请用 **DevEco Studio 5.0+（API 12）** 打开 `harmony/` 目录，在 `File → Project Structure → Signing Configs` 配置你自己的调试签名编译安装（详见 [`harmony/README.md`](harmony/README.md)）。

---

## 从源码构建

环境：Python 3.10+；Windows 构建需 .NET SDK 7.0+；Android 构建需 JDK 17 与 Android SDK（`platforms;android-34`、`build-tools;34.0.0`）。

```bash
# 1. 同步共享前端资源到安卓 assets/www 与鸿蒙 rawfile（非破坏式覆盖）
python scripts/sync_frontend.py

# 2. 下载离线语音识别模型（仅构建时下载一次，运行时 100% 离线）
python scripts/download_models.py

# 3. 打包 Windows 单文件版本（输出 dist/windows/Metamarker.exe，内置隐私断言）
python scripts/build_windows.py
```

- **Android 命令行构建**（无需 Android Studio）：在 `android/` 目录下执行 `gradle assembleDebug assembleRelease`，可用 `ANDROID_HOME` 指定 SDK 路径。正式分发请在 `android/keystore.properties`（已被 `.gitignore` 忽略）配置你自己的证书，切勿提交密钥。详见 [`android/README.md`](android/README.md)。
- **HarmonyOS 构建**：在 DevEco Studio 中打开 `harmony/` 编译并自行签名，详见 [`harmony/README.md`](harmony/README.md)。

---

## 隐私、社区与安全

- **永久在线隐私政策（HTTPS，零个人信息）**：<https://erickalman.github.io/metamarker/privacy.html> ｜ 仓库文本版：[PRIVACY.md](PRIVACY.md)
- **数据只存在你的设备上**：卸载应用会清除应用私有存储（localStorage），卸载前请务必导出 JSON 备份。
- **安全问题私密上报**：请通过 [GitHub Private Vulnerability Reporting](https://github.com/EricKalman/metamarker/security/advisories/new) 上报，详见 [SECURITY.md](SECURITY.md)。
- **参与贡献**：阅读 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。第三方开源组件（ECharts、PDF.js、jsPDF、html2canvas、Tesseract、ONNX Runtime、PaddleOCR 模型、Vosk、JNA 等）版权与许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

---

## 关于作者与开源

<p align="center">
  <strong>体鉴 Metamarker</strong> —— MIT 协议免费开源，无广告、无内购、无注册。<br>
  作者：<a href="https://github.com/EricKalman"><strong>@EricKalman</strong></a> ·
  个人主页：<a href="https://metamarker.top/"><strong>https://metamarker.top/</strong></a><br>
  仓库：<a href="https://github.com/EricKalman/metamarker">https://github.com/EricKalman/metamarker</a>
</p>

如果这个工具帮到了你，欢迎给仓库点一个 **Star ⭐**，这是对开源作者最直接的支持！

### 🔗 同作者开源工具推荐

**豆包工作协同桥 Doubao Work Bridge** —— 让 WorkBuddy 主模型当大脑、把子任务并行交给豆包执行的本地协同桥（免费开源 MIT）：

👉 <https://github.com/EricKalman/doubao-work-bridge> · [项目主页](https://erickalman.github.io/doubao-work-bridge/)

---

## ⚕️ 重要医疗免责声明与许可证

- 体鉴 Metamarker 仅作为个人健康数据记录与趋势展示工具，**不具备医疗诊断资质，不提供疾病诊断、治疗方案或用药建议**。
- 软件内的参考区间均为通用参考值（且可自定义），不适用于所有个体；异常点着色与统计结果不构成医学结论，不可用于自我诊断或调整治疗方案。
- 指标解读、用药与停药调整请务必咨询执业医师；如出现身体不适或紧急症状，请立即就医，不要依赖本软件的任何记录或提示。
- 本软件按「现状」提供，与任何医疗机构、药企或手机厂商无官方关联；作者不对因使用本软件产生的直接或间接损失承担责任。
- 基于 **[MIT License](LICENSE)** 开源，可自由使用、修改与再分发。

<p align="center">
  <sub>体鉴 Metamarker v2.0.0 · MIT License · 完全免费 · 完全离线 · GitHub <a href="https://github.com/EricKalman">@EricKalman</a></sub>
</p>
