export interface BuiltinRadioTrack {
  id: string;
  title: string;
  artist: string;
  station: string;
  artworkHex: string;
  bpm: number;
  chords: number[][]; // 4-bar chord progression (MIDI notes)
  bassLine: number[]; // 16-step MIDI bass pattern
  leadLine: Array<number | null>; // 16-step melodic motif
  style: 'chill' | 'highway' | 'night' | 'folk';
}

export const BUILTIN_RADIO_TRACKS: BuiltinRadioTrack[] = [
  {
    id: 'malabar-monsoon',
    title: 'Malabar Monsoon Chill',
    artist: 'FM 94.3 Kochi',
    station: '94.3 FM',
    artworkHex: '#0ea5e9',
    bpm: 92,
    chords: [
      [57, 60, 64, 67], // Am7
      [53, 57, 60, 64], // Fmaj7
      [55, 59, 62, 67], // G6
      [52, 55, 59, 62], // Em7
    ],
    bassLine: [45, 45, 0, 45, 41, 41, 0, 41, 43, 43, 0, 43, 40, 40, 43, 40],
    leadLine: [72, null, 76, 74, 72, null, 69, null, 71, null, 74, 72, 71, null, 67, null],
    style: 'chill',
  },
  {
    id: 'western-ghats-highway',
    title: 'Western Ghats Highway',
    artist: 'NH-66 Trucker FM',
    station: '98.1 FM',
    artworkHex: '#f97316',
    bpm: 112,
    chords: [
      [62, 66, 69], // D
      [57, 61, 64], // A
      [59, 62, 66], // Bm
      [55, 59, 62], // G
    ],
    bassLine: [38, 0, 38, 45, 45, 0, 45, 40, 47, 0, 47, 42, 43, 0, 43, 45],
    leadLine: [74, 76, 78, null, 76, 74, 73, null, 74, 76, 78, 81, 79, 78, 76, null],
    style: 'highway',
  },
  {
    id: 'kochi-night-express',
    title: 'Kochi Night Express',
    artist: 'Midnight Diesel FM',
    station: '101.5 FM',
    artworkHex: '#8b5cf6',
    bpm: 102,
    chords: [
      [55, 58, 62, 65], // Gm7
      [51, 55, 58, 62], // Ebmaj7
      [53, 57, 60, 65], // F6
      [50, 53, 57, 60], // Dm7
    ],
    bassLine: [43, 43, 43, 43, 39, 39, 39, 39, 41, 41, 41, 41, 38, 38, 41, 43],
    leadLine: [74, null, 77, null, 74, 72, 70, null, 72, null, 74, 72, 69, null, 70, null],
    style: 'night',
  },
  {
    id: 'highland-trail-beats',
    title: 'Highland Trail Groove',
    artist: 'Munnar Hills Radio',
    station: '104.8 FM',
    artworkHex: '#10b981',
    bpm: 118,
    chords: [
      [60, 64, 67], // C
      [55, 59, 62], // G
      [57, 60, 64], // Am
      [53, 57, 60], // F
    ],
    bassLine: [48, 0, 48, 48, 43, 0, 43, 43, 45, 0, 45, 45, 41, 0, 43, 45],
    leadLine: [76, 79, 81, 79, 76, null, 74, 72, 76, 79, 84, 81, 79, 76, 74, null],
    style: 'folk',
  },
];

export interface ActiveTrackMeta {
  title: string;
  artist: string;
  badge: string;
  artworkHex: string;
  isCustom: boolean;
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Real In-Cabin Stereo & Music Player:
 * - Plays 4 built-in procedural Web Audio road-trip / Kerala highway tracks (100% offline & zero broken URLs)
 * - Supports loading user's own MP3 / WAV / OGG audio files directly into the cabin playlist
 * - Routes audio through cabin acoustic EQ (rich inside cockpit, subtly muffled outside in third-person view)
 * - Exposes live 10-band spectrum values to animate the 3D dashboard Stereo Head Unit display!
 */
class CabinMusicPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private cabinFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Custom MP3/WAV playback element
  private audioEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBins: Uint8Array<ArrayBuffer> | null = null;

  private playing = false;
  private muted = false;
  private volume = 0.55;
  private inCockpit = true;
  private trackIndex = 0;
  private customUrls: Array<{ title: string; artist: string; url: string }> = [];

  // Procedural step sequencer state
  private stepTimer: number | null = null;
  private currentStep = 0;
  private playStartSec = 0;
  public readonly spectrumBands = new Float32Array(10);

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 14000;
    filter.Q.value = 0.7;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume * 0.42;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.78;
    this.analyser = analyser;
    this.analyserBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    filter.connect(analyser);
    analyser.connect(master);
    master.connect(ctx.destination);

    this.cabinFilter = filter;
    this.masterGain = master;

    // Short white-noise buffer for snare/hi-hat hits
    const len = Math.floor(ctx.sampleRate * 0.25);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;

    return ctx;
  }

  private ensureAudioElement(ctx: AudioContext): HTMLAudioElement {
    if (!this.audioEl) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.loop = true;
      this.audioEl = el;
      this.mediaSource = ctx.createMediaElementSource(el);
      if (this.cabinFilter) {
        this.mediaSource.connect(this.cabinFilter);
      }
    }
    return this.audioEl;
  }

  private stopSequencer(): void {
    if (this.stepTimer !== null) {
      window.clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
  }

  private stopCustomAudio(): void {
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
  }

  private playKick(ctx: AudioContext, now: number, gainPeak: number): void {
    if (!this.cabinFilter) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.13);
    g.gain.setValueAtTime(gainPeak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.cabinFilter);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  private playHat(ctx: AudioContext, now: number, gainPeak: number, open: boolean): void {
    if (!this.cabinFilter || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = open ? 5200 : 7400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainPeak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (open ? 0.16 : 0.055));
    src.connect(hp);
    hp.connect(g);
    g.connect(this.cabinFilter);
    src.start(now);
    src.stop(now + (open ? 0.18 : 0.065));
  }

  private playSnare(ctx: AudioContext, now: number, gainPeak: number): void {
    if (!this.cabinFilter || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainPeak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.cabinFilter);
    src.start(now);
    src.stop(now + 0.16);
  }

  private playNote(
    ctx: AudioContext,
    now: number,
    midi: number,
    durSec: number,
    type: OscillatorType,
    gainPeak: number,
    cutoffHz: number
  ): void {
    if (!this.cabinFilter) return;
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(midiToHz(midi), now);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(cutoffHz, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + durSec);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.cabinFilter);
    osc.start(now);
    osc.stop(now + durSec + 0.02);
  }

  private triggerStep(track: BuiltinRadioTrack): void {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    const now = ctx.currentTime + 0.015;
    const step = this.currentStep % 16;
    const barIdx = Math.floor(step / 4) % track.chords.length;
    const stepDur = 60 / track.bpm / 2; // 8th-note grid

    // 1. Drums
    if (step % 4 === 0 || (track.style === 'folk' && step % 4 === 2)) {
      this.playKick(ctx, now, 0.38);
    }
    if (step % 4 === 2) {
      this.playSnare(ctx, now, track.style === 'chill' ? 0.14 : 0.22);
    }
    this.playHat(ctx, now, step % 2 === 0 ? 0.065 : 0.04, step % 4 === 3);

    // 2. Warm Chord Pad / Rhodes on downbeats of each bar
    if (step % 4 === 0) {
      const chord = track.chords[barIdx];
      const wave: OscillatorType = track.style === 'night' ? 'sawtooth' : 'triangle';
      const cut = track.style === 'night' ? 920 : 1650;
      for (const note of chord) {
        this.playNote(ctx, now, note, stepDur * 3.8, wave, 0.075, cut);
      }
    }

    // 3. Bassline
    const bassMidi = track.bassLine[step];
    if (bassMidi > 0) {
      this.playNote(
        ctx,
        now,
        bassMidi,
        stepDur * 0.9,
        track.style === 'night' ? 'sawtooth' : 'triangle',
        0.22,
        460
      );
    }

    // 4. Melodic Lead Phrase
    const leadMidi = track.leadLine[step];
    if (leadMidi !== null) {
      const wave: OscillatorType =
        track.style === 'highway' ? 'triangle' : track.style === 'folk' ? 'square' : 'sine';
      this.playNote(ctx, now, leadMidi, stepDur * 1.45, wave, 0.09, 2200);
    }

    this.currentStep = (this.currentStep + 1) % 64;
  }

  private startCurrentTrack(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.stopSequencer();
    this.stopCustomAudio();

    const builtinCount = BUILTIN_RADIO_TRACKS.length;
    if (this.trackIndex < builtinCount) {
      const track = BUILTIN_RADIO_TRACKS[this.trackIndex];
      this.currentStep = 0;
      this.playStartSec = performance.now() / 1000;
      this.triggerStep(track);
      const stepMs = (60 / track.bpm / 2) * 1000;
      this.stepTimer = window.setInterval(() => this.triggerStep(track), stepMs);
    } else {
      const custom = this.customUrls[this.trackIndex - builtinCount];
      if (!custom) return;
      const el = this.ensureAudioElement(ctx);
      if (el.src !== custom.url) {
        el.src = custom.url;
      }
      this.playStartSec = performance.now() / 1000;
      void el.play().catch(() => {
        // Ignore autoplay restriction until user gesture
      });
    }
  }

  syncState(params: {
    playing: boolean;
    trackIndex: number;
    volume: number;
    muted: boolean;
    inCockpit: boolean;
    customTracks: Array<{ title: string; artist: string; url: string }>;
  }): void {
    const prevPlaying = this.playing;
    const prevTrack = this.trackIndex;
    this.customUrls = params.customTracks;
    this.volume = params.volume;
    this.muted = params.muted;
    this.inCockpit = params.inCockpit;

    const total = BUILTIN_RADIO_TRACKS.length + this.customUrls.length;
    const safeIdx = total > 0 ? ((params.trackIndex % total) + total) % total : 0;
    this.trackIndex = safeIdx;
    this.playing = params.playing;

    if (this.playing && (!prevPlaying || prevTrack !== safeIdx)) {
      this.startCurrentTrack();
    } else if (!this.playing && prevPlaying) {
      this.stopSequencer();
      this.stopCustomAudio();
    }

    // Smooth cabin vs exterior acoustic EQ & gain
    if (this.ctx && this.masterGain && this.cabinFilter) {
      const now = this.ctx.currentTime;
      const extScale = this.inCockpit ? 1.0 : 0.42;
      const targetGain = this.muted || !this.playing ? 0 : this.volume * 0.48 * extScale;
      const targetCut = this.inCockpit ? 14500 : 1250;
      this.masterGain.gain.setTargetAtTime(targetGain, now, 0.08);
      this.cabinFilter.frequency.setTargetAtTime(targetCut, now, 0.1);
    }
  }

  getActiveTrackMeta(): ActiveTrackMeta {
    const builtinCount = BUILTIN_RADIO_TRACKS.length;
    if (this.trackIndex < builtinCount) {
      const t = BUILTIN_RADIO_TRACKS[this.trackIndex];
      return {
        title: t.title,
        artist: t.artist,
        badge: t.station,
        artworkHex: t.artworkHex,
        isCustom: false,
      };
    }
    const c = this.customUrls[this.trackIndex - builtinCount];
    if (c) {
      return {
        title: c.title,
        artist: c.artist,
        badge: 'USB/MP3',
        artworkHex: '#f59e0b',
        isCustom: true,
      };
    }
    const fallback = BUILTIN_RADIO_TRACKS[0];
    return {
      title: fallback.title,
      artist: fallback.artist,
      badge: fallback.station,
      artworkHex: fallback.artworkHex,
      isCustom: false,
    };
  }

  getDurationSeconds(): number {
    if (this.trackIndex >= BUILTIN_RADIO_TRACKS.length && this.audioEl) {
      const d = this.audioEl.duration;
      return Number.isFinite(d) && d > 0 ? d : 180;
    }
    return 180; // Looping radio broadcast window
  }

  seekTo(seconds: number): void {
    const clamped = Math.max(0, Math.min(this.getDurationSeconds(), seconds));
    if (this.trackIndex >= BUILTIN_RADIO_TRACKS.length && this.audioEl) {
      if (Number.isFinite(this.audioEl.duration) && this.audioEl.duration > 0) {
        this.audioEl.currentTime = clamped;
      }
      return;
    }
    this.playStartSec = performance.now() / 1000 - clamped;
  }

  getElapsedSeconds(): number {
    if (!this.playing) return 0;
    if (this.trackIndex >= BUILTIN_RADIO_TRACKS.length && this.audioEl) {
      return this.audioEl.currentTime || 0;
    }
    const dur = this.getDurationSeconds();
    return Math.max(0, (performance.now() / 1000 - this.playStartSec) % dur);
  }

  sampleSpectrum(): Float32Array {
    if (!this.playing || this.muted || !this.analyser || !this.analyserBins) {
      for (let i = 0; i < this.spectrumBands.length; i++) {
        this.spectrumBands[i] *= 0.82;
      }
      return this.spectrumBands;
    }
    this.analyser.getByteFrequencyData(this.analyserBins);
    const binCount = this.analyserBins.length;
    for (let i = 0; i < this.spectrumBands.length; i++) {
      const idx = Math.min(binCount - 1, Math.floor((i / this.spectrumBands.length) * (binCount * 0.72)));
      const level = this.analyserBins[idx] / 255;
      this.spectrumBands[i] = this.spectrumBands[i] * 0.45 + level * 0.55;
    }
    return this.spectrumBands;
  }

  dispose(): void {
    this.stopSequencer();
    this.stopCustomAudio();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const cabinMusicPlayer = new CabinMusicPlayer();
