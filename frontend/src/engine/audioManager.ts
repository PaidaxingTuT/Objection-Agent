import { Howl, Howler } from 'howler';
import {
  AUDIO_BGM_FADE_MS,
  AUDIO_BGM_GAIN,
  AUDIO_BGM_STOP_FADE_MS,
  AUDIO_BLIP_GAIN,
  AUDIO_BLIP_THROTTLE_MS,
  AUDIO_DEFAULT_VOLUME,
  AUDIO_SFX_GAIN,
} from '../config/constants';
import type { BannerType, Lang, SpeakerId } from '../types/protocol';
import { getBgmPath, getSfxPath, getVoiceAudioPath } from './assetMap';

class WebAudioSynth {
  private ctx: AudioContext | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    this.ensureContext();
  }

  playBlip(gender: 'male' | 'female', volume: number) {
    const ctx = this.ensureContext();
    if (!ctx || volume <= 0) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(gender === 'female' ? 680 : 370, now);
    gain.gain.setValueAtTime(0.06 * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  playDeskSlam(volume: number) {
    const ctx = this.ensureContext();
    if (!ctx || volume <= 0) return;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 0.16);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.45 * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  playGavel(volume: number) {
    const ctx = this.ensureContext();
    if (!ctx || volume <= 0) return;
    const strikes = [0, 0.22];
    for (const offset of strikes) {
      const now = ctx.currentTime + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.11);
      gain.gain.setValueAtTime(0.38 * volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    }
  }

  playDamage(volume: number) {
    const ctx = this.ensureContext();
    if (!ctx || volume <= 0) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.28);
    gain.gain.setValueAtTime(0.28 * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.31);
  }

  playShout(volume: number) {
    const ctx = this.ensureContext();
    if (!ctx || volume <= 0) return;
    const now = ctx.currentTime;
    const freqs = [440, 554.37, 659.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now + idx * 0.02);
      gain.gain.setValueAtTime(0.12 * volume, now + idx * 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.02);
      osc.stop(now + 0.28);
    });
  }

  playChime(volume: number) {
    const ctx = this.ensureContext();
    if (!ctx || volume <= 0) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, now);
    osc.frequency.setValueAtTime(1046.5, now + 0.08);
    gain.gain.setValueAtTime(0.18 * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }
}

class AudioManager {
  private volume = AUDIO_DEFAULT_VOLUME;
  private muted = false;
  private currentBgmKey: string | null = null;
  private currentBgmHowl: Howl | null = null;
  private currentVoiceHowl: Howl | null = null;
  private sfxCache = new Map<string, Howl>();
  private failedUrls = new Set<string>();
  private lastBlipAt = 0;
  private synth = new WebAudioSynth();

  unlock() {
    this.synth.unlock();
    try {
      if (Howler.ctx && Howler.ctx.state === 'suspended') {
        void Howler.ctx.resume().catch(() => {});
      }
    } catch {
      // 忽略浏览器音频上下文恢复异常
    }
  }

  getVolume() {
    return this.volume;
  }

  isMuted() {
    return this.muted;
  }

  setVolume(val: number) {
    this.volume = Math.max(0, Math.min(1, val));
    Howler.volume(this.muted ? 0 : this.volume);
    if (this.currentBgmHowl) {
      this.currentBgmHowl.volume(this.effectiveBgmVolume());
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    Howler.mute(muted);
  }

  private effectiveBgmVolume() {
    return this.muted ? 0 : this.volume * AUDIO_BGM_GAIN;
  }

  private effectiveSfxVolume() {
    return this.muted ? 0 : this.volume * AUDIO_SFX_GAIN;
  }

  playBgm(bgm: string | null | undefined) {
    if (!bgm || bgm === 'keep') return;

    if (bgm === 'silence') {
      this.stopBgm(AUDIO_BGM_STOP_FADE_MS);
      return;
    }

    const url = getBgmPath(bgm);
    if (!url || this.failedUrls.has(url)) return;
    if (this.currentBgmKey === url && this.currentBgmHowl?.playing()) {
      return;
    }

    const prevHowl = this.currentBgmHowl;
    if (prevHowl) {
      prevHowl.fade(prevHowl.volume(), 0, AUDIO_BGM_FADE_MS);
      window.setTimeout(() => {
        prevHowl.stop();
        prevHowl.unload();
      }, AUDIO_BGM_FADE_MS + 20);
    }

    this.currentBgmKey = url;
    const targetVol = this.effectiveBgmVolume();
    const nextHowl = new Howl({
      src: [url],
      loop: true,
      volume: 0,
      onload: () => {
        if (this.currentBgmHowl === nextHowl) {
          nextHowl.fade(0, this.effectiveBgmVolume(), AUDIO_BGM_FADE_MS);
        }
      },
      onloaderror: () => {
        this.failedUrls.add(url);
        if (this.currentBgmHowl === nextHowl) {
          this.currentBgmHowl = null;
          this.currentBgmKey = null;
        }
      },
      onplayerror: () => {
        // 若浏览器拦截自动播放则静默跳过
      },
    });
    this.currentBgmHowl = nextHowl;
    nextHowl.play();
    if (nextHowl.state() === 'loaded') {
      nextHowl.fade(0, targetVol, AUDIO_BGM_FADE_MS);
    }
  }

  stopBgm(fadeMs = AUDIO_BGM_STOP_FADE_MS) {
    const prev = this.currentBgmHowl;
    this.currentBgmHowl = null;
    this.currentBgmKey = null;
    if (!prev) return;
    if (fadeMs > 0) {
      prev.fade(prev.volume(), 0, fadeMs);
      window.setTimeout(() => {
        prev.stop();
        prev.unload();
      }, fadeMs + 30);
    } else {
      prev.stop();
      prev.unload();
    }
  }

  playVoice(speaker: SpeakerId, banner: BannerType, voiceLang: Lang) {
    if (this.muted) return;
    const url = getVoiceAudioPath(speaker, banner, voiceLang);
    if (!url || this.failedUrls.has(url)) {
      this.synth.playShout(this.volume);
      return;
    }

    if (this.currentVoiceHowl) {
      this.currentVoiceHowl.stop();
    }

    const howl = new Howl({
      src: [url],
      volume: this.effectiveSfxVolume(),
      onloaderror: () => {
        this.failedUrls.add(url);
        this.synth.playShout(this.volume);
      },
      onplayerror: () => {
        this.synth.playShout(this.volume);
      },
    });
    this.currentVoiceHowl = howl;
    howl.play();
  }

  playSfx(sfx: string | null | undefined) {
    if (!sfx || this.muted) return;
    const url = getSfxPath(sfx);
    if (!url || this.failedUrls.has(url)) {
      this.playSynthSfx(sfx);
      return;
    }

    let howl = this.sfxCache.get(url);
    if (!howl) {
      howl = new Howl({
        src: [url],
        volume: this.effectiveSfxVolume(),
        onloaderror: () => {
          this.failedUrls.add(url);
          this.sfxCache.delete(url);
          this.playSynthSfx(sfx);
        },
        onplayerror: () => {
          this.playSynthSfx(sfx);
        },
      });
      this.sfxCache.set(url, howl);
    }
    howl.volume(this.effectiveSfxVolume());
    howl.play();
  }

  playBlip(gender: 'male' | 'female') {
    if (this.muted) return;
    const now = performance.now();
    if (now - this.lastBlipAt < AUDIO_BLIP_THROTTLE_MS) return;
    this.lastBlipAt = now;

    const key = gender === 'female' ? 'blip_female' : 'blip_male';
    const url = getSfxPath(key);
    if (!url || this.failedUrls.has(url)) {
      this.synth.playBlip(gender, this.volume);
      return;
    }

    let howl = this.sfxCache.get(url);
    if (!howl) {
      howl = new Howl({
        src: [url],
        volume: this.effectiveSfxVolume() * AUDIO_BLIP_GAIN,
        onloaderror: () => {
          this.failedUrls.add(url);
          this.sfxCache.delete(url);
          this.synth.playBlip(gender, this.volume);
        },
        onplayerror: () => {
          this.synth.playBlip(gender, this.volume);
        },
      });
      this.sfxCache.set(url, howl);
    }
    howl.volume(this.effectiveSfxVolume() * AUDIO_BLIP_GAIN);
    howl.play();
  }

  private playSynthSfx(sfx: string) {
    switch (sfx) {
      case 'desk_slam':
      case 'dramapound':
        this.synth.playDeskSlam(this.volume);
        break;
      case 'gavel':
        this.synth.playGavel(this.volume);
        break;
      case 'damage':
      case 'guilty':
      case 'shock':
      case 'supershock':
        this.synth.playDamage(this.volume);
        break;
      case 'objection':
      case 'hold_it':
      case 'take_that':
        this.synth.playShout(this.volume);
        break;
      default:
        this.synth.playChime(this.volume);
        break;
    }
  }
}

export const audioManager = new AudioManager();
