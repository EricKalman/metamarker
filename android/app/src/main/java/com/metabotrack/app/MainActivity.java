package com.metabotrack.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.RenderProcessGoneDetail;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 体鉴 Metamarker 安卓壳。
 *
 * 权限原则（重要）：
 *  · 不在启动时一次性索要任何权限；
 *  · 用到哪个功能（麦克风录音 / 语音录入 / 服药提醒通知），才由前端动态申请；
 *  · 用户拒绝后不退出、不反复弹窗，仅该功能不可用，其余功能照常；
 *  · AndroidManifest 只声明真正用到的权限。
 *
 * v1.5.0：彻底移除运动健康绑定（Health Connect）相关代码与依赖——
 *         应用不再读取任何系统健康数据源，运动页改为纯手动录入。
 *         随之删除 connect-client / kotlin / guava / protobuf 等依赖 jar。
 */
public class MainActivity extends Activity {

    private static final String HOST = "appassets.androidplatform.net";
    private static final String ORIGIN = "https://" + HOST;

    private static final int REQ_MIC = 1001;
    private static final int REQ_FILE = 1002;
    private static final int REQ_NOTIFY = 1004;

    /* v1.8.2 全局容错：未捕获异常自动重启（防风暴：60s 窗口内最多 3 次） */
    private static final String CRASH_PREFS = "metamarker_crashes";
    private static final String CRASH_KEY = "ts";
    private static final int MAX_RESTARTS = 3;
    private static final long RESTART_WINDOW_MS = 60_000L;

    private WebView web;
    private volatile String micCallback = null;        /* JS 回调名 */
    private PermissionRequest pendingWebPerm = null;   /* WebView 发起的权限请求 */
    private ValueCallback<Uri[]> fileCallback = null;  /* 文件选择回调 */
    private boolean restartedByCrash = false;          /* 本次是崩溃自动重启（跳过引导） */

    /* 语音识别（v1.4.4 起）：纯本地 Vosk 离线引擎，见 VoskASR */
    private volatile boolean pendingVoice = false;     /* 等待麦克风权限授权后再启动识别 */
    private String pendingVoiceLang = null;            /* 等权限期间暂存的识别语言 */

    /* v1.8.3：原生 TTS 朗读（安卓 WebView 无 Web Speech API，走系统 TextToSpeech） */
    private android.speech.tts.TextToSpeech tts = null;
    private volatile boolean ttsReady = false;
    private volatile String pendingTtsText = null;     /* 引擎初始化期间挂起的朗读文本 */

    @Override
    protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        installCrashHandler();
    }

    /* =========================================================================
     * v1.8.2 全局容错（用户要求：出 BUG 别直接暴死，实在不行自动重启）
     *  · 未捕获异常 → 记录崩溃时间戳 → 自动重启 Activity（PendingIntent）；
     *  · 60 秒窗口内最多 3 次，超限不再重启（防崩溃循环刷屏）；
     *  · 前端 JS 也可通过 MTAndroid.restartApp() 主动请求重启。
     * ========================================================================= */
    private void installCrashHandler() {
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
            @Override
            public void uncaughtException(Thread t, Throwable e) {
                try {
                    android.util.Log.e("Metamarker", "uncaught", e);
                    long now = System.currentTimeMillis();
                    android.content.SharedPreferences sp =
                            getSharedPreferences(CRASH_PREFS, MODE_PRIVATE);
                    String raw = sp.getString(CRASH_KEY, "");
                    StringBuilder keep = new StringBuilder();
                    int n = 0;
                    if (raw != null && !raw.isEmpty()) {
                        for (String s : raw.split(",")) {
                            try {
                                long v = Long.parseLong(s.trim());
                                if (now - v <= RESTART_WINDOW_MS) { keep.append(v).append(','); n++; }
                            } catch (NumberFormatException ignored) { }
                        }
                    }
                    if (n < MAX_RESTARTS) {
                        keep.append(now);
                        sp.edit().putString(CRASH_KEY, keep.toString()).commit();
                        /* 崩溃自动重启：重建本 Activity，数据在 localStorage 不丢。
                         * 用 AlarmManager + PendingIntent（CustomActivityOnCrash 同款方案），
                         * 400ms 后拉起新实例。不用 setExact（Android 12+ 需精确闹钟权限）。 */
                        Intent i = new Intent(MainActivity.this, MainActivity.class);
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                                | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                        int fl = PendingIntent.FLAG_ONE_SHOT;
                        if (Build.VERSION.SDK_INT >= 23) fl |= PendingIntent.FLAG_IMMUTABLE;
                        PendingIntent pi = PendingIntent.getActivity(MainActivity.this, 0, i, fl);
                        AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                        am.set(AlarmManager.RTC, now + 400, pi);
                    }
                } catch (Throwable ignored) { }
                if (prev != null) prev.uncaughtException(t, e);
            }
        });
    }

    /** 运行满 1 分钟即清空重启计数（正常使用中偶发崩溃不会累积到上限） */
    private void clearCrashCounterIfHealthy() {
        try {
            android.content.SharedPreferences sp = getSharedPreferences(CRASH_PREFS, MODE_PRIVATE);
            sp.edit().putString(CRASH_KEY, "").commit();
        } catch (Throwable ignored) { }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        /* ---- 常规系统栏布局（v1.4.3 调整） ----
         * 用户反馈 edge-to-edge（内容画进状态栏）观感差：内容与状态栏图标重叠、
         * 滚动时顶部透出缝隙。改回标准布局：窗口内容从状态栏底部开始排，
         * 状态栏底色与页面背景一致（styles.xml 半透明 surface 色），无缝衔接。
         * WebView 不再需要 env(safe-area-inset-top) 顶开。 */
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                getWindow().setDecorFitsSystemWindows(true);
            } else {
                getWindow().getDecorView().setSystemUiVisibility(0);
            }
        } catch (Throwable ignored) { }

        setupWeb();

        /* 通知点击启动（Activity 被回收时走 onCreate） */
        handleIntentRoute(getIntent());

        /* v1.4.3 权限策略：以功能完整运行为首要目标。
         * 语音录入 / 睡眠录音都依赖麦克风，冷启动即申请（用户拒绝后不反复弹，
         * 使用对应功能时仍可再申请）。存储走系统文件选择器无需权限。 */
        try {
            if (!hasMic()) askMicSystem();
        } catch (Throwable ignored) { }

        /* v1.5.0：启动即后台预热本地语音模型（解压 + 加载），
         * 让首次点击语音录入就能直接用，而不是等到点击时才准备。 */
        try { VoskASR.get(this).prepareAsync(); } catch (Throwable ignored) { }

        /* v1.5.0：启动即建立服药提醒通道并排程当天闹钟（含开机后恢复） */
        try { MedReminder.get(this).rescheduleAll(); } catch (Throwable ignored) { }

        /* v1.8.2：运行满 1 分钟说明本次启动是健康的 → 清空崩溃重启计数，
         * 避免用户正常使用中偶发一次崩溃后，下次崩溃被"风暴限制"拦住不重启。 */
        web.postDelayed(new Runnable() {
            @Override public void run() { clearCrashCounterIfHealthy(); }
        }, 60_000L);
    }

    /* ---------------- WebView 创建（onCreate 与渲染崩溃重建共用） ---------------- */
    @SuppressLint("SetJavaScriptEnabled")
    private void setupWeb() {
        web = new WebView(this);
        WebSettings st = web.getSettings();
        st.setJavaScriptEnabled(true);
        st.setDomStorageEnabled(true);
        st.setDatabaseEnabled(true);
        st.setAllowFileAccess(false);
        st.setAllowContentAccess(false);
        /* 必须用设备真实视口渲染，否则会按 980px 桌面宽度排版再缩放，响应式失效 */
        st.setLoadWithOverviewMode(false);
        st.setUseWideViewPort(false);
        st.setLayoutAlgorithm(WebSettings.LayoutAlgorithm.NORMAL);
        st.setSupportZoom(false);
        st.setBuiltInZoomControls(false);
        st.setDisplayZoomControls(false);
        try { st.setTextZoom(100); } catch (Throwable ignored) { }
        st.setMediaPlaybackRequiresUserGesture(false);
        st.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= 21) st.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        web.addJavascriptInterface(new Bridge(), "MTAndroid");

        web.setWebChromeClient(new WebChromeClient() {

            /* 网页请求麦克风：系统权限已授予才放行，否则先动态申请。
             * 注意：不能清 micCallback —— requestMic() 可能正等着它回调，
             * 两条链路（WebView 权限请求 / JS 桥请求）共用一次系统授权结果。 */
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        boolean needMic = false;
                        try {
                            for (String r : request.getResources()) {
                                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) needMic = true;
                            }
                        } catch (Throwable ignored) { }
                        if (!needMic || hasMic()) {
                            try { request.grant(request.getResources()); } catch (Throwable ignored) { }
                            return;
                        }
                        pendingWebPerm = request;
                        askMicSystem();
                    }
                });
            }

            /* 关键：让 <input type="file"> 在安卓上能弹出选择器（上传报告 PDF / 图片） */
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (fileCallback != null) {
                    try { fileCallback.onReceiveValue(null); } catch (Throwable ignored) { }
                }
                fileCallback = callback;
                /* v1.8.2：不再强制 image/* + application/pdf 过滤 ——
                   跨格式导入需要选 .json / .csv，旧过滤导致选不到文件。
                   统一放开为所有可打开类型，由前端 accept 属性自行约束。 */
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(intent, "选择文件"), REQ_FILE);
                } catch (Throwable t) {
                    fileCallback = null;
                    toast("无法打开文件选择器：" + t.getMessage());
                    return false;
                }
                return true;
            }
        });

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serve(request.getUrl());
            }

            @Override
            @SuppressWarnings("deprecation")
            public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
                return serve(Uri.parse(url));
            }

            /* v1.8.2 全局容错：渲染进程崩溃（系统内存不足被杀 / 页面 OOM）→
             * 原地重建 WebView 并重新加载，用户只看到一次界面闪动，不退出应用。 */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                try {
                    if (web != null) {
                        try { web.destroy(); } catch (Throwable ignored) { }
                        web = null;
                    }
                    runOnUiThread(new Runnable() {
                        @Override public void run() { rebuildWeb(); }
                    });
                } catch (Throwable ignored) { }
                return true;   /* true = 已自行处理，系统不再杀 Activity */
            }
        });

        web.loadUrl(ORIGIN + "/index.html");
        setContentView(web);
    }

    /** v1.8.2：渲染进程崩溃后的原地重建（防递归：重建失败不再重试，交给崩溃重启兜底） */
    private void rebuildWeb() {
        try {
            setupWeb();
            toast("界面已自动恢复");
        } catch (Throwable t) {
            /* 重建也失败 → 走 Activity 重启兜底 */
            try {
                Intent i = new Intent(this, MainActivity.class);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                startActivity(i);
                finish();
            } catch (Throwable ignored) { }
        }
    }

    /* ---------------- assets -> https://appassets.androidplatform.net/ ---------------- */
    private WebResourceResponse serve(Uri uri) {
        try {
            if (uri == null || !HOST.equals(uri.getHost())) return null;
            String path = uri.getPath();
            if (path == null || path.length() == 0 || "/".equals(path)) path = "/index.html";
            if (path.contains("..")) return null;
            InputStream in = getAssets().open("www" + path);
            Map<String, String> headers = new HashMap<String, String>();
            headers.put("Access-Control-Allow-Origin", "*");
            headers.put("Cache-Control", "no-cache");
            return new WebResourceResponse(mimeOf(path), null, 200, "OK", headers, in);
        } catch (Throwable t) {
            return null;
        }
    }

    private String mimeOf(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".gz")) return "application/gzip";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    private boolean hasMic() {
        if (Build.VERSION.SDK_INT >= 23) {
            try {
                return checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                        == PackageManager.PERMISSION_GRANTED;
            } catch (Throwable t) { return true; }
        }
        return true;
    }

    private void askMicSystem() {
        if (Build.VERSION.SDK_INT >= 23) {
            try {
                requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            } catch (Throwable t) {
                replyMic(false);
            }
        } else {
            replyMic(true);
        }
    }

    private void replyMic(final boolean granted) {
        final PermissionRequest pr = pendingWebPerm;
        pendingWebPerm = null;
        final String cb = micCallback;
        micCallback = null;
        if (web == null) return;
        /* 语音录入在等麦克风授权：授权通过后立即开始识别（带回暂存的语言） */
        final boolean voiceWait = pendingVoice;
        final String voiceLang = pendingVoiceLang;
        pendingVoice = false;
        pendingVoiceLang = null;
        web.post(new Runnable() {
            @Override
            public void run() {
                if (pr != null) {
                    try {
                        if (granted) pr.grant(pr.getResources()); else pr.deny();
                    } catch (Throwable ignored) { }
                }
                if (cb != null) {
                    js("try{window.__mtMic(" + q(cb) + "," + granted + ")}catch(e){}");
                }
                if (voiceWait) {
                    if (granted) startVoiceNative(voiceLang);
                    else js("try{window.__mtVoiceError('mic-denied')}catch(e){}");
                }
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_MIC) {
            boolean granted = grantResults != null && grantResults.length > 0
                    && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            replyMic(granted);
            super.onRequestPermissionsResult(requestCode, permissions, grantResults);
            return;
        }
        if (requestCode == REQ_NOTIFY) {
            boolean granted = grantResults != null && grantResults.length > 0
                    && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            js("try{window.__mtNotifyPerm(" + granted + ")}catch(e){}");
            super.onRequestPermissionsResult(requestCode, permissions, grantResults);
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            Uri[] out = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                out = new Uri[]{data.getData()};
            }
            if (fileCallback != null) {
                try { fileCallback.onReceiveValue(out); } catch (Throwable ignored) { }
                fileCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    /* 点击服药通知 → 回到应用并跳转用药提醒模块（通知里带 extra goto=meds） */
    private void handleIntentRoute(Intent i) {
        if (i == null) return;
        String go = null;
        try { go = i.getStringExtra("goto"); } catch (Throwable ignored) { }
        if (go == null) return;
        final String v = go;
        web.postDelayed(new Runnable() {
            @Override
            public void run() {
                js("try{window.__mtGo&&window.__mtGo(" + q(v) + ")}catch(e){}");
            }
        }, 600);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIntentRoute(intent);
    }

    @Override
    protected void onDestroy() {
        try { VoskASR.get(this).destroy(); } catch (Throwable ignored) { }
        if (tts != null) {
            try { tts.stop(); tts.shutdown(); } catch (Throwable ignored) { }
            tts = null;
            ttsReady = false;
        }
        if (web != null) {
            try {
                web.destroy();
            } catch (Throwable ignored) { }
            web = null;
        }
        super.onDestroy();
    }

    /* =========================================================================
     * 语音录入（v1.4.4 重做：纯本地离线识别）
     *
     * 彻底移除系统级 SpeechRecognizer（小爱 / Jovi / 小布等厂商引擎）：
     *  · VoskASR 内置 libvosk.so + 中文小模型，AudioRecord 采集 → 本地流式
     *    解码 → partial / final 文本回传网页；
     *  · 不调用系统语音服务、不联网、不依赖厂商系统能力，全机型统一表现。
     *  · 模型首次解压约 67MB 到 filesDir（一次性），之后常驻内存秒启。
     * ========================================================================= */
    private void startVoiceNative(final String lang) {
        VoskASR.get(this).start(new VoskASR.Callback() {
            @Override public void onReady() {
                js("try{window.__mtVoiceReady()}catch(e){}");
            }
            @Override public void onPartial(String text) {
                js("try{window.__mtVoicePartial(" + q(text) + ")}catch(e){}");
            }
            @Override public void onFinal(String text) {
                js("try{window.__mtVoiceResult(" + q(text) + ")}catch(e){}");
            }
            @Override public void onError(String code) {
                js("try{window.__mtVoiceError(" + q(code) + ")}catch(e){}");
            }
        });
    }

    private void destroyVoice() {
        try { VoskASR.get(this).stop(); } catch (Throwable ignored) { }
    }

    /**
     * v1.6.0：下发语音识别词表（Vosk grammar，JSON 数组字符串）。
     * 把解码限制在"指标名 + 数字 + 单位"范围内，显著提升数值识别准确率。
     */
    private void setVoiceWords(final String json) {
        try { VoskASR.get(this).setGrammar(json); } catch (Throwable ignored) { }
    }

    /* =========================================================================
     * v1.8.3：原生 TTS 朗读（系统 TextToSpeech）
     *  安卓 WebView 不带 Web Speech API，前端 speechSynthesis 恒为 undefined，
     *  导致"朗读报告要点"提示设备不支持。改走系统 TTS 引擎：
     *  国产 ROM（小米/华为/OPPO/vivo/荣耀等）均内置中文语音引擎，离线可用。
     *  引擎首次初始化约数百毫秒，期间到达的文本挂起 pendingTtsText，就绪后补播。
     * v1.8.4：speak 返回 true=已交给就绪引擎立即朗读（前端不再"无声无息"）；
     *         新增 4 秒初始化看门狗，引擎始终起不来时回调 __mtTtsError。
     * ========================================================================= */
    private boolean speakNative(final String text) {
        try {
            if (tts == null) {
                pendingTtsText = text;
                tts = new android.speech.tts.TextToSpeech(this, new android.speech.tts.TextToSpeech.OnInitListener() {
                    @Override
                    public void onInit(int status) {
                        if (status == android.speech.tts.TextToSpeech.SUCCESS && tts != null) {
                            ttsReady = true;
                            try { tts.setLanguage(java.util.Locale.SIMPLIFIED_CHINESE); } catch (Throwable ignored) { }
                            tts.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() {
                                @Override public void onStart(String utteranceId) { }
                                @Override public void onDone(String utteranceId) {
                                    js("try{window.__mtTtsDone&&window.__mtTtsDone()}catch(e){}");
                                }
                                @Override public void onError(String utteranceId) {
                                    js("try{window.__mtTtsDone&&window.__mtTtsDone()}catch(e){}");
                                }
                            });
                            String p = pendingTtsText;
                            pendingTtsText = null;
                            if (p != null) doSpeak(p);
                        } else {
                            ttsReady = false;
                            pendingTtsText = null;
                            js("try{window.__mtTtsError&&window.__mtTtsError('tts-init-failed')}catch(e){}");
                        }
                    }
                });
                /* v1.8.4：初始化看门狗 —— 4 秒仍未就绪则告知前端，避免无反馈干等 */
                new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(new Runnable() {
                    @Override public void run() {
                        if (!ttsReady) {
                            js("try{window.__mtTtsError&&window.__mtTtsError('tts-timeout')}catch(e){}");
                        }
                    }
                }, 4000);
                return false;   /* 引擎启动中，文本已挂起 */
            }
            if (ttsReady) {
                doSpeak(text);
                return true;
            }
            pendingTtsText = text;   /* 引擎初始化中：挂起等待 */
            return false;
        } catch (Throwable t) {
            pendingTtsText = null;
            js("try{window.__mtTtsError&&window.__mtTtsError('tts-error')}catch(e){}");
            return false;
        }
    }

    private void doSpeak(String text) {
        try {
            if (text == null) text = "";
            if (text.length() > 800) text = text.substring(0, 800);
            tts.speak(text, android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, "mt");
        } catch (Throwable t) {
            js("try{window.__mtTtsError&&window.__mtTtsError('tts-speak-failed')}catch(e){}");
        }
    }

    /* =========================================================================
     * 用药提醒（v1.5.0）：详见 MedReminder
     *  · 前端把药品计划 JSON 交给 MedReminder 排程；
     *  · 到点由 AlarmManager 触发广播 → 发系统通知（适配各厂商通知栏）；
     *  · 点击通知直接回到本 Activity 并跳转到用药提醒模块。
     * ========================================================================= */

    /* ================= JS 桥 ================= */
    class Bridge {

        /** 导出文件到系统下载目录 */
        @JavascriptInterface
        public void saveFile(String name, String base64) {
            try {
                byte[] data = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
                String where;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    cv.put(MediaStore.MediaColumns.MIME_TYPE, mimeFor(name));
                    cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) throw new IllegalStateException("无法创建文件");
                    OutputStream os = getContentResolver().openOutputStream(uri);
                    os.write(data);
                    os.flush();
                    os.close();
                    where = "Download/" + name;
                } else {
                    File dir = getExternalFilesDir(null);
                    if (dir == null) dir = getFilesDir();
                    File f = new File(dir, name);
                    FileOutputStream fo = new FileOutputStream(f);
                    fo.write(data);
                    fo.flush();
                    fo.close();
                    where = f.getAbsolutePath();
                }
                toast("已保存：" + where);
            } catch (Throwable t) {
                toast("保存失败：" + t.getMessage());
            }
        }

        /**
         * 动态申请麦克风权限（用到才申请）。
         * cb: JS 回调名，结果通过 window.__mtMic(cb, granted) 回调。
         */
        @JavascriptInterface
        public void requestMic(final String cb) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    micCallback = cb;
                    if (hasMic()) { replyMic(true); return; }
                    askMicSystem();
                }
            });
        }

        /**
         * 原生语音识别（安卓 WebView 没有 webkitSpeechRecognition）。
         * 结果回传：window.__mtVoiceResult(text) / __mtVoicePartial(text) / __mtVoiceError(code)
         */
        @JavascriptInterface
        public void startVoice(final String lang) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (!hasMic()) {
                        /* 等权限期间暂存语言，授权回来接着用 */
                        pendingVoice = true;
                        pendingVoiceLang = lang;
                        askMicSystem();
                        return;
                    }
                    startVoiceNative(lang);
                }
            });
        }

        @JavascriptInterface
        public void stopVoice() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() { destroyVoice(); }
            });
        }

        /** v1.6.0：下发识别词表，提升化验数值的识别准确率 */
        @JavascriptInterface
        public void voiceSetWords(final String json) {
            try { setVoiceWords(json); } catch (Throwable ignored) { }
        }

        /** v1.8.3：原生 TTS 朗读（系统文字转语音，国产 ROM 全覆盖）。
         *  v1.8.4：返回 true = 已交给就绪引擎立即朗读；false = 引擎启动中（已挂起，就绪自动补播）。 */
        @JavascriptInterface
        public boolean speak(final String text) {
            if (text == null || text.length() == 0) return false;
            if (android.os.Looper.myLooper() == android.os.Looper.getMainLooper()) {
                return speakNative(text);
            }
            final java.util.concurrent.CountDownLatch latch = new java.util.concurrent.CountDownLatch(1);
            final boolean[] res = { false };
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try { res[0] = speakNative(text); } finally { latch.countDown(); }
                }
            });
            try { latch.await(500, java.util.concurrent.TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) { }
            return res[0];
        }

        /** v1.8.3：停止朗读 */
        @JavascriptInterface
        public void stopSpeak() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try { if (tts != null) tts.stop(); } catch (Throwable ignored) { }
                }
            });
        }

        /** 用户不同意隐私政策 → 直接退出应用 */
        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try { finishAndRemoveTask(); } catch (Throwable t) { finish(); }
                }
            });
        }

        /** v1.8.2：前端恢复面板「重启应用」按钮 → 重建本 Activity（数据不丢） */
        @JavascriptInterface
        public void restartApp() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent i = new Intent(MainActivity.this, MainActivity.class);
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                        startActivity(i);
                        finish();
                    } catch (Throwable t) {
                        try { finish(); } catch (Throwable ignored) { }
                    }
                }
            });
        }

        /* ---------------- 用药提醒（v1.5.0） ---------------- */

        /**
         * 把药品计划交给原生排程。planJson:
         * [{"id":"m1","name":"二甲双胍","dose":"1片","times":["08:00","20:00"],
         *   "cycle":1,"startDate":"2026-09-18"}]
         * cycle: 1=每天 2=隔天 n=每 n 天
         */
        @JavascriptInterface
        public void medsSchedule(final String planJson) {
            try { MedReminder.get(MainActivity.this).setPlan(planJson); } catch (Throwable ignored) { }
        }

        /** 通知权限状态：granted | denied | not-needed（Android 13 以下无需运行时权限） */
        @JavascriptInterface
        public String medsNotifyPermission() {
            return MedReminder.get(MainActivity.this).permissionState();
        }

        /** 动态申请通知权限（Android 13+） */
        @JavascriptInterface
        public void medsRequestNotify() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() { MedReminder.get(MainActivity.this).requestPermission(MainActivity.this); }
            });
        }

        /** 当前设备是否已忽略电池优化（未忽略时提醒可能延迟，引导用户加入白名单） */
        @JavascriptInterface
        public String medsBatteryOptimized() {
            return MedReminder.get(MainActivity.this).batteryOptimized() ? "yes" : "no";
        }

        /** 打开电池优化设置页（各厂商入口不同，用系统统一 Intent） */
        @JavascriptInterface
        public void medsOpenBatterySettings() {
            try { MedReminder.get(MainActivity.this).openBatterySettings(MainActivity.this); } catch (Throwable ignored) { }
        }

        /** 立即发一条测试通知，方便用户确认通知是否被系统拦截 */
        @JavascriptInterface
        public void medsTestNotify() {
            try { MedReminder.get(MainActivity.this).notifyNow("用药提醒测试", "如果你看到这条通知，说明提醒通道正常。", 999999); }
            catch (Throwable ignored) { }
        }

        /** 同步「尚未确认服药」的快照，供每 30 分钟巡检提醒使用 */
        @JavascriptInterface
        public void medsSetPending(final String json) {
            try { MedReminder.get(MainActivity.this).setPending(json); } catch (Throwable ignored) { }
        }

        /** v1.6.0：体检/复诊提醒计划。checkupsJson:
         *  [{"id":"c1","title":"年度体检","date":"2026-10-01","time":"08:30","note":"空腹"}] */
        @JavascriptInterface
        public void medsSetCheckups(final String checkupsJson) {
            try { MedReminder.get(MainActivity.this).setCheckups(checkupsJson); } catch (Throwable ignored) { }
        }

        /**
         * v1.6.0：系统分享。把 base64 解码后的文件通过系统分享面板分享出去。
         * name: 文件名（含扩展名），mime: 内容类型，base64: 文件内容的 base64。
         */
        @JavascriptInterface
        public void shareFile(final String name, final String mime, final String base64) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        byte[] data = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
                        Uri uri;
                        if (Build.VERSION.SDK_INT >= 29) {
                            ContentValues cv = new ContentValues();
                            cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                            cv.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                            cv.put(MediaStore.MediaColumns.RELATIVE_PATH,
                                    Environment.DIRECTORY_DOWNLOADS + "/Metamarker");
                            uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                            if (uri == null) throw new IllegalStateException("无法创建分享文件");
                            OutputStream os = getContentResolver().openOutputStream(uri);
                            os.write(data);
                            os.flush();
                            os.close();
                        } else {
                            /* 低版本用 file:// uri 分享，需放宽 VM 策略避免 FileUriExposedException */
                            android.os.StrictMode.setVmPolicy(android.os.StrictMode.VmPolicy.LAX);
                            File d = new File(getExternalFilesDir(null), "share");
                            if (d != null) d.mkdirs();
                            File f = new File(d, name);
                            FileOutputStream fo = new FileOutputStream(f);
                            fo.write(data);
                            fo.flush();
                            fo.close();
                            uri = Uri.fromFile(f);
                        }
                        Intent send = new Intent(Intent.ACTION_SEND);
                        send.setType(mime);
                        send.putExtra(Intent.EXTRA_STREAM, uri);
                        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        try { send.setClipData(android.content.ClipData.newRawUri("", uri)); } catch (Throwable ignored) { }
                        startActivity(Intent.createChooser(send, "分享报告"));
                    } catch (Throwable t) {
                        toast("分享失败：" + t.getMessage());
                    }
                }
            });
        }

        /**
         * v1.6.0：自动备份。静默把数据以 JSON 写入下载目录（API 29+）或应用私有备份
         * 目录（API 26-28），不拉起任何 UI，仅以 toast 反馈结果。
         * name: 备份文件名（含 .json），base64: 备份内容的 base64。
         */
        @JavascriptInterface
        public void autoBackup(final String name, final String base64) {
            try {
                byte[] data = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
                String where;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    cv.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    cv.put(MediaStore.MediaColumns.RELATIVE_PATH,
                            Environment.DIRECTORY_DOWNLOADS + "/Metamarker");
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) throw new IllegalStateException("无法创建备份文件");
                    OutputStream os = getContentResolver().openOutputStream(uri);
                    os.write(data);
                    os.flush();
                    os.close();
                    where = "Download/Metamarker/" + name;
                } else {
                    File d = new File(getExternalFilesDir(null), "backups");
                    if (d != null) d.mkdirs();
                    File f = new File(d, name);
                    FileOutputStream fo = new FileOutputStream(f);
                    fo.write(data);
                    fo.flush();
                    fo.close();
                    where = f.getAbsolutePath();
                }
                toast("自动备份完成：" + where);
            } catch (Throwable t) {
                toast("自动备份失败：" + t.getMessage());
            }
        }

        String mimeFor(String n) {
            String l = (n == null ? "" : n.toLowerCase());
            if (l.endsWith(".png")) return "image/png";
            if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
            if (l.endsWith(".pdf")) return "application/pdf";
            if (l.endsWith(".csv")) return "text/csv";
            if (l.endsWith(".json")) return "application/json";
            return "application/octet-stream";
        }
    }

    /* ---------------- 小工具 ---------------- */

    /** 主线程执行 JS */
    private void js(final String script) {
        if (web == null) return;
        web.post(new Runnable() {
            @Override
            public void run() {
                try { web.evaluateJavascript(script, null); } catch (Throwable ignored) { }
            }
        });
    }

    /** JS 字符串字面量转义 */
    private static String q(String s) {
        if (s == null) return "''";
        StringBuilder sb = new StringBuilder("'");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\'') sb.append("\\'");
            else if (c == '\\') sb.append("\\\\");
            else if (c == '\n') sb.append("\\n");
            else if (c == '\r') sb.append("\\r");
            else if (c == '<') sb.append("\\u003C");
            else if (c == '"') sb.append("\\\"");
            else sb.append(c);
        }
        return sb.append('\'').toString();
    }

    private void toast(final String msg) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show();
            }
        });
    }
}
