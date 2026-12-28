package com.metabotrack.app;

import android.content.Context;
import android.util.Log;

import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.SpeechService;

import java.util.ArrayList;
import java.util.List;

/**
 * Vosk 本地离线语音识别（v1.5.0）。
 *
 * 彻底替代系统级 SpeechRecognizer（小爱 / Jovi / 小布等厂商引擎）：
 *  · libvosk.so（Apache 2.0，alphacep/vosk-api 0.3.45）+ JNA 打包进 APK；
 *  · 中文小模型 vosk-model-small-cn-0.22（Apache 2.0）随包内置，
 *    首次启动时后台解压到 filesDir，之后直接加载；
 *  · SpeechService 内置 AudioRecord 16kHz / mono / PCM16 采集线程，
 *    流式解码出 partial / final 文本；
 *  · 全流程在应用本地完成：不调用系统语音服务、不联网、不依赖
 *    厂商系统能力，全机型表现一致。
 *
 * v1.5.0 修复（本地识别模型加载失败）：
 *  根因是 copyAssetDir 的叶子分支把目标路径拼错了一层——递归时 out 已经是
 *  「完整目标文件路径」（如 vosk-model/am/final.mdl），叶子分支却又执行
 *  new File(out, name)，于是模型被写到 vosk-model/am/final.mdl/final.mdl，
 *  Vosk 按 am/final.mdl 找不到真正的模型文件 → 抛异常 → model-load-failed。
 *  同时：modelExtracted() 原来只判 exists()（目录也会返回 true），
 *  现改为 isFile() + 长度 > 0；并改为「启动即后台预热」，与提示文案一致。
 */
public class VoskASR {

    public interface Callback {
        void onReady();
        void onPartial(String text);
        void onFinal(String text);
        void onError(String code);
    }

    private static final String TAG = "VoskASR";
    private static final int SAMPLE_RATE = 16000;

    private static volatile VoskASR instance = null;

    private final Context ctx;
    private final Object lock = new Object();
    private volatile Model model = null;
    private volatile boolean modelLoading = false;
    private volatile boolean modelFailed = false;
    private volatile boolean modelPrepared = false;   /* 预热（解压+加载）是否已完成 */
    private volatile SpeechService svc = null;
    /* v1.6.0：词表约束（Vosk grammar）。录入化验数值场景下，把解码限制在
       "指标名 + 数字 + 单位"的词表内，能显著提升数值与指标名的识别准确率。
       由前端通过 voiceSetWords() 下发（指标名 / 同义俗称 / 中文数字 / 单位词）。 */
    private volatile String grammar = null;
    private final List<Callback> pending = new ArrayList<Callback>();

    private VoskASR(Context ctx) {
        this.ctx = ctx.getApplicationContext();
        /* JNA：libjnidispatch.so 已打进 lib/<abi>/，这里显式预载，
           避免首次 new Model() 时才触发动态链接失败。 */
        try {
            System.loadLibrary("jnidispatch");
        } catch (Throwable t) {
            Log.w(TAG, "jnidispatch preload failed (will retry lazily)", t);
        }
        try {
            org.vosk.LibVosk.setLogLevel(org.vosk.LogLevel.WARNINGS);
        } catch (Throwable ignored) { }
    }

    /** 单例：模型全局一份（首次加载约 1-2s，只做一次，之后常驻内存） */
    public static VoskASR get(Context ctx) {
        if (instance == null) {
            synchronized (VoskASR.class) {
                if (instance == null) instance = new VoskASR(ctx);
            }
        }
        return instance;
    }

    public boolean isReady() { return model != null; }

    /* ------------------------------------------------------------------
     * 预热：应用启动时后台解压 + 加载，让首次点击语音录入即可用
     * ------------------------------------------------------------------ */

    public void prepareAsync() {
        synchronized (lock) {
            if (model != null || modelLoading || modelPrepared) return;
            modelLoading = true;
        }
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    loadModelInner();
                    modelPrepared = true;
                } catch (Throwable t) {
                    Log.e(TAG, "prepare failed", t);
                } finally {
                    synchronized (lock) { modelLoading = false; }
                    flushPending();
                }
            }
        }, "vosk-prepare").start();
    }

    /** 真正的解压 + 加载；失败时清掉半成品，便于下次重试 */
    private void loadModelInner() throws Exception {
        if (!modelExtracted()) {
            extractModel();
        }
        if (!modelExtracted()) {
            throw new IllegalStateException("model files incomplete after extract");
        }
        Model m = new Model(modelDir().getAbsolutePath());
        model = m;
        modelFailed = false;
    }

    /* ------------------------------------------------------------------
     * 模型：assets/vosk-model/** → filesDir/vosk-model（首次解压 ~67MB）
     * ------------------------------------------------------------------ */
    private java.io.File modelDir() {
        return new java.io.File(ctx.getFilesDir(), "vosk-model");
    }

    /** 必须用 isFile()：v1.4.4 的 bug 下这里是个"同名目录"，exists() 同样返回 true */
    private boolean modelExtracted() {
        java.io.File dir = modelDir();
        java.io.File mdl = new java.io.File(dir, "am/final.mdl");
        java.io.File fst = new java.io.File(dir, "graph/HCLr.fst");
        return mdl.isFile() && mdl.length() > 0 && fst.isFile() && fst.length() > 0;
    }

    private void extractModel() throws Exception {
        java.io.File out = modelDir();
        if (out.exists()) deleteRecursively(out);
        out.mkdirs();
        copyAssetDir("vosk-model", out);
        Log.i(TAG, "model extracted to " + out.getAbsolutePath());
    }

    /**
     * 递归复制 assets 目录。
     * 约定：out 对目录来说是"目标目录"，对文件来说是"目标文件的完整路径"。
     * （v1.4.4 就是在叶子分支多拼了一层文件名，导致模型路径错位。）
     */
    private void copyAssetDir(String path, java.io.File out) throws Exception {
        String[] list = ctx.getAssets().list(path);
        if (list == null) return;
        if (list.length == 0) {
            java.io.File parent = out.getParentFile();
            if (parent != null) parent.mkdirs();
            java.io.InputStream is = null;
            java.io.OutputStream os = null;
            try {
                is = ctx.getAssets().open(path);
                os = new java.io.FileOutputStream(out);
                byte[] buf = new byte[65536];
                int n;
                while ((n = is.read(buf)) > 0) os.write(buf, 0, n);
            } finally {
                if (is != null) try { is.close(); } catch (Throwable ignored) { }
                if (os != null) try { os.close(); } catch (Throwable ignored) { }
            }
            return;
        }
        out.mkdirs();
        for (String name : list) copyAssetDir(path + "/" + name, new java.io.File(out, name));
    }

    private static void deleteRecursively(java.io.File f) {
        if (f == null || !f.exists()) return;
        java.io.File[] ch = f.listFiles();
        if (ch != null) for (java.io.File c : ch) deleteRecursively(c);
        f.delete();
    }

    /* ------------------------------------------------------------------
     * 对外：start / stop / destroy
     * ------------------------------------------------------------------ */

    /**
     * 开始监听。模型未就绪时后台解压+加载（首次约数秒），就绪后自动开始录音
     * 并回调 onReady；加载期间重复调用不再报错，而是排队到就绪后统一回调。
     */
    public void start(final Callback callback) {
        stop();
        if (model != null) {
            startListening(model, callback);
            return;
        }
        boolean startLoader = false;
        synchronized (lock) {
            if (modelLoading) {
                if (callback != null) pending.add(callback);
                return;
            }
            modelLoading = true;
            startLoader = true;
        }
        if (!startLoader) return;
        if (callback != null) pending.add(callback);

        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (model == null) {
                        if (modelFailed) {
                            /* 上次失败：清掉可能残缺的解压产物，重新解压再试一次 */
                            deleteRecursively(modelDir());
                        }
                        loadModelInner();
                    }
                } catch (Throwable t) {
                    Log.e(TAG, "model load failed", t);
                    modelFailed = true;
                    failPending("model-load-failed");
                    return;
                } finally {
                    synchronized (lock) { modelLoading = false; }
                }
                flushPending();
            }
        }, "vosk-model-load").start();
    }

    /** 加载完成后：用最新的回调开一次监听，其余排队的回调只通知就绪（它们界面已被替换） */
    private void flushPending() {
        Callback latest = null;
        List<Callback> others = new ArrayList<Callback>();
        synchronized (lock) {
            for (int i = 0; i < pending.size(); i++) {
                if (i == pending.size() - 1) latest = pending.get(i);
                else others.add(pending.get(i));
            }
            pending.clear();
        }
        for (Callback c : others) {
            try { c.onReady(); } catch (Throwable ignored) { }
        }
        if (latest == null) return;
        if (model != null) startListening(model, latest);
        else latest.onError("model-load-failed");
    }

    private void failPending(String code) {
        List<Callback> list;
        synchronized (lock) {
            list = new ArrayList<Callback>(pending);
            pending.clear();
        }
        for (Callback c : list) {
            try { c.onError(code); } catch (Throwable ignored) { }
        }
    }

    /** 设置词表约束（JSON 数组字符串）。传 null / 空串表示不约束。 */
    public void setGrammar(String json) {
        if (json == null || json.trim().length() < 4) grammar = null;
        else grammar = json;
    }

    private void startListening(final Model m, final Callback callback) {
        try {
            Recognizer rec;
            String g = grammar;
            if (g != null && g.length() > 0) {
                /* 带词表约束的解码器：数值/指标名准确率明显更高 */
                rec = new Recognizer(m, SAMPLE_RATE, g);
            } else {
                rec = new Recognizer(m, SAMPLE_RATE);
            }
            try { rec.setWords(true); } catch (Throwable ignored) { }
            SpeechService s = new SpeechService(rec, SAMPLE_RATE);
            svc = s;
            s.startListening(new org.vosk.android.RecognitionListener() {
                @Override public void onPartialResult(String json) {
                    if (callback == null) return;
                    String t = extractText(json, true);
                    if (t != null) callback.onPartial(t);
                }
                @Override public void onResult(String json) {
                    if (callback == null) return;
                    String t = extractText(json, false);
                    /* v1.6.0：一句话说完走 final 通道（叠加保留），
                       不再走 partial —— 否则会被下一次 partial 覆盖，
                       表现为"识别结果一秒后消失"。 */
                    if (t != null && t.length() > 0) callback.onFinal(t);
                }
                @Override public void onFinalResult(String json) {
                    if (callback == null) return;
                    String t = extractText(json, false);
                    if (t != null && t.length() > 0) callback.onFinal(t);
                }
                @Override public void onError(Exception e) {
                    Log.w(TAG, "recognizer error", e);
                    if (callback != null) callback.onError("recognizer-error");
                }
                @Override public void onTimeout() {
                    if (callback != null) callback.onError("timeout");
                }
            });
            if (callback != null) callback.onReady();
        } catch (Throwable t) {
            Log.e(TAG, "startListening failed", t);
            if (callback != null) callback.onError("start-failed");
        }
    }

    /**
     * 停止监听（模型保留在内存，下次秒启）。
     *
     * v1.6.0：不能在 stop() 之后立刻 shutdown() —— SpeechService 的识别线程
     * 是在 stop() 之后才取 getFinalResult() 并回调 onFinalResult 的，
     * 立即 shutdown() 会把这条"最后一段文本"掐掉，表现就是
     * "点了停止，识别结果没了"。改为：先优雅 stop，延后再 shutdown。
     */
    public void stop() {
        final SpeechService s = svc;
        svc = null;
        if (s == null) return;
        try { s.stop(); } catch (Throwable ignored) { }
        new Thread(new Runnable() {
            @Override
            public void run() {
                try { Thread.sleep(1500); } catch (Throwable ignored) { }
                try { s.shutdown(); } catch (Throwable ignored) { }
            }
        }, "vosk-stop-shutdown").start();
    }

    /** 彻底释放（Activity 销毁时调用） */
    public void destroy() {
        stop();
        Model m = model;
        model = null;
        if (m != null) {
            try { m.close(); } catch (Throwable ignored) { }
        }
    }

    /* Vosk 返回 {"partial":"..."} 或 {"text":"..."} */
    private static String extractText(String json, boolean partial) {
        if (json == null) return null;
        try {
            JSONObject o = new JSONObject(json);
            String key = partial ? "partial" : "text";
            return o.has(key) ? o.optString(key, "") : null;
        } catch (Throwable t) {
            try {
                java.util.regex.Matcher m = java.util.regex.Pattern
                        .compile("\"" + (partial ? "partial" : "text") + "\"\\s*:\\s*\"([^\"]*)\"")
                        .matcher(json);
                return m.find() ? m.group(1) : null;
            } catch (Throwable ignored) {
                return null;
            }
        }
    }
}
