import { audio } from '@kit.AudioKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN: number = 0x0A11;
const TAG: string = 'SleepRecorder';

const SAMPLE_RATE: number = 16000;
const WIN_SEC: number = 2;                       /* 每 2 秒一个分析窗 */
const WIN_SAMPLES: number = SAMPLE_RATE * WIN_SEC;
export const MIN_MS: number = 10 * 60 * 1000;    /* 不足 10 分钟无法生成报告 */

/** 与 PC / Web 版完全一致的睡眠报告结构 */
export interface SleepReport {
  id: string;
  start: string;
  end: string;
  durationSec: number;
  deepPct: number;
  lightPct: number;
  noise: number;
  snoreEpisodes: number;
  dreamEpisodes: number;
  onsetMin: number;
  wakeMin: number | null;
  wave: number[];
  summary: string;
}

export type LevelCb = (rms: number) => void;

/**
 * 睡眠录音与离线分析。使用 AudioCapturer 采集 16k/单声道/16bit PCM，
 * 以 2 秒为窗计算 RMS 与过零率，再按与 Web 版 analyze() 相同的规则估算睡眠结构。
 */
export class SleepRecorder {
  private capturer: audio.AudioCapturer | null = null;
  private reading: boolean = false;
  private startTs: number = 0;
  private winSumSq: number = 0;
  private winZcr: number = 0;
  private winCount: number = 0;
  private prevSample: number = 0;
  private rms: number[] = [];
  private zcr: number[] = [];
  private onLevel: LevelCb | null = null;

  public isRecording(): boolean {
    return this.reading;
  }

  public async start(onLevel: LevelCb): Promise<void> {
    this.onLevel = onLevel;
    this.rms = [];
    this.zcr = [];
    this.winSumSq = 0;
    this.winZcr = 0;
    this.winCount = 0;
    this.prevSample = 0;

    const streamInfo: audio.AudioStreamInfo = {
      samplingRate: audio.AudioSamplingRate.SAMPLE_RATE_16000,
      channels: audio.AudioChannel.CHANNEL_1,
      sampleFormat: audio.AudioSampleFormat.SAMPLE_FORMAT_S16LE,
      encodingType: audio.AudioEncodingType.ENCODING_TYPE_RAW
    };
    const capturerInfo: audio.AudioCapturerInfo = {
      source: audio.SourceType.SOURCE_TYPE_MIC,
      capturerFlags: 0
    };
    const options: audio.AudioCapturerOptions = {
      streamInfo: streamInfo,
      capturerInfo: capturerInfo
    };

    const cap: audio.AudioCapturer = await audio.createAudioCapturer(options);
    this.capturer = cap;
    cap.on('readData', (buffer: ArrayBuffer) => {
      if (this.reading) {
        this.handleData(buffer);
      }
    });
    this.reading = true;
    this.startTs = Date.now();
    await cap.start();
  }

  public async stop(): Promise<SleepReport> {
    this.reading = false;
    if (this.capturer !== null) {
      try {
        await this.capturer.stop();
      } catch (e) {
        hilog.warn(DOMAIN, TAG, 'capturer stop: %{public}s', JSON.stringify(e));
      }
      try {
        this.capturer.release();
      } catch (e) {
        hilog.warn(DOMAIN, TAG, 'capturer release: %{public}s', JSON.stringify(e));
      }
      this.capturer = null;
    }
    const durMs: number = Date.now() - this.startTs;
    return this.buildReport(durMs);
  }

  private handleData(buffer: ArrayBuffer): void {
    const samples: Int16Array = new Int16Array(buffer);
    const n: number = samples.length;
    if (n === 0) {
      return;
    }
    let chunkSumSq: number = 0;
    for (let i = 0; i < n; i++) {
      const v: number = samples[i] / 32768;
      this.winSumSq += v * v;
      const prev: number = (i > 0) ? (samples[i - 1] / 32768) : this.prevSample;
      if ((prev < 0 && v >= 0) || (prev >= 0 && v < 0)) {
        this.winZcr++;
      }
      this.prevSample = v;
      chunkSumSq += v * v;
      this.winCount++;
      if (this.winCount >= WIN_SAMPLES) {
        this.rms.push(Math.sqrt(this.winSumSq / WIN_SAMPLES));
        this.zcr.push(this.winZcr);
        this.winSumSq = 0;
        this.winZcr = 0;
        this.winCount = 0;
      }
    }
    if (this.onLevel !== null) {
      this.onLevel(Math.sqrt(chunkSumSq / n));
    }
  }

  private buildReport(durMs: number): SleepReport {
    const rms: number[] = this.rms;
    const zcr: number[] = this.zcr;
    const nWin: number = rms.length;

    let maxR: number = 0;
    for (let i = 0; i < nWin; i++) {
      if (rms[i] > maxR) {
        maxR = rms[i];
      }
    }
    if (maxR <= 0) {
      maxR = 1;
    }
    const norm: number[] = [];
    for (let i = 0; i < nWin; i++) {
      norm.push(rms[i] / maxR);
    }

    /* 环境噪音：低分位 RMS → 0..100 */
    const sorted: number[] = norm.slice().sort((a, b) => a - b);
    let noise: number = 0;
    if (sorted.length > 0) {
      const idx: number = Math.floor(sorted.length * 0.12);
      noise = Math.round((sorted[idx] || 0) * 100);
    }

    /* 入睡时间：首个持续安静窗口 */
    let onsetWin: number = 0;
    for (let k = 0; k < norm.length; k++) {
      if (norm[k] < 0.3) {
        let j: number = k;
        while (j < norm.length && norm[j] < 0.4) {
          j++;
        }
        if (j - k >= 2) {
          onsetWin = k;
          break;
        }
        k = j;
      }
    }

    /* 起床时间：末尾最后一段明显活动 */
    let wakeWin: number = -1;
    for (let m = norm.length - 1; m >= 0; m--) {
      if (norm[m] > 0.5) {
        wakeWin = m;
        break;
      }
    }

    /* 打鼾：持续、能量中高、过零率低（偏纯音） */
    let snore: number = 0;
    let inSnore: boolean = false;
    let snoreLen: number = 0;
    /* 梦话：短促、能量中等、过零率高（含辅音） */
    let dream: number = 0;
    let inDream: boolean = false;
    let dreamLen: number = 0;
    for (let p = 0; p < norm.length; p++) {
      const tonal: boolean = zcr[p] < 60;
      const bursty: boolean = zcr[p] >= 60;
      const hi: boolean = norm[p] > 0.25 && norm[p] < 0.85;
      if (hi && tonal) {
        if (!inSnore) {
          inSnore = true;
          snoreLen = 0;
        }
        snoreLen++;
      } else {
        if (inSnore && snoreLen >= 1) {
          snore++;
        }
        inSnore = false;
        snoreLen = 0;
      }
      if (hi && bursty) {
        if (!inDream) {
          inDream = true;
          dreamLen = 0;
        }
        dreamLen++;
      } else {
        if (inDream && dreamLen >= 1 && dreamLen <= 4) {
          dream++;
        }
        inDream = false;
        dreamLen = 0;
      }
    }

    /* 深睡 / 浅睡：安静稳定=深睡，波动/活动=浅睡 */
    let deep: number = 0;
    let light: number = 0;
    for (let q = 0; q < norm.length; q++) {
      if (norm[q] < 0.3) {
        deep++;
      } else {
        light++;
      }
    }
    let deepPct: number = nWin > 0 ? deep / nWin * 100 : 0;
    let lightPct: number = nWin > 0 ? light / nWin * 100 : 0;
    const tot: number = (deepPct + lightPct) || 1;
    deepPct = deepPct / tot * 100;
    lightPct = lightPct / tot * 100;

    const wave: number[] = this.downsample(norm, 100);
    const durSec: number = Math.round(durMs / 1000);
    const startMs: number = this.startTs;
    const endMs: number = startMs + durMs;

    const report: SleepReport = {
      id: 'sl' + startMs,
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString(),
      durationSec: durSec,
      deepPct: Math.round(deepPct),
      lightPct: Math.round(lightPct),
      noise: noise,
      snoreEpisodes: snore,
      dreamEpisodes: dream,
      onsetMin: Math.round(onsetWin * WIN_SEC / 60),
      wakeMin: wakeWin < 0 ? null : Math.round((durSec - wakeWin * WIN_SEC) / 60),
      wave: wave,
      summary: this.buildSummary(durSec, deepPct, noise, snore, dream)
    };
    return report;
  }

  private downsample(arr: number[], n: number): number[] {
    const out: number[] = [];
    if (arr.length === 0) {
      return out;
    }
    const step: number = arr.length / n;
    for (let i = 0; i < n; i++) {
      const v: number = arr[Math.floor(i * step)] || 0;
      out.push(Math.round(v * 100) / 100);
    }
    return out;
  }

  private fmtDur(sec: number): string {
    const s: number = Math.max(0, Math.round(sec));
    const h: number = Math.floor(s / 3600);
    const m: number = Math.floor((s % 3600) / 60);
    if (h > 0) {
      return h + ' 小时 ' + m + ' 分';
    }
    return m + ' 分 ' + (s % 60) + ' 秒';
  }

  private buildSummary(durSec: number, deepPct: number, noise: number, snore: number, dream: number): string {
    let s: string = '本次睡眠约 ' + this.fmtDur(durSec) + '。';
    if (deepPct >= 55) {
      s += '深睡比例理想（' + Math.round(deepPct) + '%），身体修复充分。';
    } else if (deepPct >= 35) {
      s += '深睡比例正常（' + Math.round(deepPct) + '%）。';
    } else {
      s += '深睡偏少（' + Math.round(deepPct) + '%），建议规律作息、睡前少看屏幕。';
    }
    if (snore > 0) {
      s += '检测到 ' + snore + ' 段疑似鼾声，长期打鼾建议留意睡眠呼吸。';
    }
    if (dream > 0) {
      s += '记录到 ' + dream + ' 段类似梦话的语音片段。';
    }
    if (noise > 45) {
      s += '环境噪音偏高（' + noise + '/100），安静环境更利于深睡。';
    } else {
      s += '睡眠环境较安静（噪音 ' + noise + '/100）。';
    }
    return s;
  }
}
