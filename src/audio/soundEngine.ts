import type { SurfaceType, WeatherType } from '../types/game';

/**
 * 100% procedural Web Audio API sound engine for MUDLANDS.
 * Synthesizes:
 * - 4x4 turbo-diesel engine note & spool whistle
 * - Surface-reactive tire, mud squelch, gravel, sand & water-wading splash audio across all 12 surfaces
 * - Monsoon rain ambience + muffled interior cabin rain-on-metal-roof patter
 * - Synchronized windshield wiper rubber-sweep audio
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Engine oscillators & shaping
  private oscPrimary: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscTurbo: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private turboGain: GainNode | null = null;

  // Surface noise (gravel / mud / water / soil / sand / tire roll)
  private surfaceFilter: BiquadFilterNode | null = null;
  private surfaceGain: GainNode | null = null;

  // Exterior rain / monsoon wind noise
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;

  // Interior cabin roof rain-patter resonant filter
  private cabinRainFilter: BiquadFilterNode | null = null;
  private cabinRainGain: GainNode | null = null;

  // Windshield wiper rubber sweep noise
  private wiperFilter: BiquadFilterNode | null = null;
  private wiperGain: GainNode | null = null;

  // Synthesized dual-tone horn (4 selectable cosmetic styles)
  private hornOscA: OscillatorNode | null = null;
  private hornOscB: OscillatorNode | null = null;
  private hornFilter: BiquadFilterNode | null = null;
  private hornGain: GainNode | null = null;

  // Environmental ambience layers (wind gusts, river/waterfall rush, dusk/night cicadas)
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private waterAmbFilter: BiquadFilterNode | null = null;
  private waterAmbGain: GainNode | null = null;
  private insectOsc: OscillatorNode | null = null;
  private insectLfo: OscillatorNode | null = null;
  private insectGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private nextBirdChirpAt = 0;
  private lastSuspensionThumpAt = 0;

  private initialized = false;
  private muted = false;
  private paused = false;
  private volume = 0.65;
  private soundProfile:
    | 'diesel_4x4'
    | 'petrol_vintage'
    | 'rally_turbo'
    | 'thumper_moto'
    | 'dirt_2t'
    | 'heavy_diesel'
    | 'tractor_diesel' = 'diesel_4x4';

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.08 * white) / 1.08;
      lastOut = data[i];
      data[i] *= 2.4;
    }
    return buffer;
  }

  private createWaveshaperCurve(amount = 18): Float32Array<ArrayBuffer> {
    const samples = 256;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted || this.paused ? 0 : this.volume;
    master.connect(ctx.destination);
    this.masterGain = master;

    // 1. Turbo-diesel 4-cylinder engine synthesis
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.14;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 260;
    engineFilter.Q.value = 2.2;

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.createWaveshaperCurve(16);

    const oscPrimary = ctx.createOscillator();
    oscPrimary.type = 'sawtooth';
    oscPrimary.frequency.value = 46;

    const oscSub = ctx.createOscillator();
    oscSub.type = 'triangle';
    oscSub.frequency.value = 23;

    const oscTurbo = ctx.createOscillator();
    oscTurbo.type = 'sine';
    oscTurbo.frequency.value = 620;
    const turboGain = ctx.createGain();
    turboGain.gain.value = 0;

    oscPrimary.connect(shaper);
    oscSub.connect(shaper);
    shaper.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);

    oscTurbo.connect(turboGain);
    turboGain.connect(master);

    oscPrimary.start();
    oscSub.start();
    oscTurbo.start();

    this.oscPrimary = oscPrimary;
    this.oscSub = oscSub;
    this.oscTurbo = oscTurbo;
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;
    this.turboGain = turboGain;

    const noiseBuffer = this.createNoiseBuffer(ctx);

    // 2. Surface tire, mud & water-wading noise loop
    const surfaceSrc = ctx.createBufferSource();
    surfaceSrc.buffer = noiseBuffer;
    surfaceSrc.loop = true;

    const surfaceFilter = ctx.createBiquadFilter();
    surfaceFilter.type = 'bandpass';
    surfaceFilter.frequency.value = 420;
    surfaceFilter.Q.value = 0.9;

    const surfaceGain = ctx.createGain();
    surfaceGain.gain.value = 0;

    surfaceSrc.connect(surfaceFilter);
    surfaceFilter.connect(surfaceGain);
    surfaceGain.connect(master);
    surfaceSrc.start();

    this.surfaceFilter = surfaceFilter;
    this.surfaceGain = surfaceGain;

    // 3. Exterior monsoon rain & wind ambience loop
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuffer;
    rainSrc.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1100;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;

    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    rainSrc.start();

    this.rainFilter = rainFilter;
    this.rainGain = rainGain;

    // 4. Interior cabin rain-on-metal-roof patter (muffled mid-low resonance in cockpit)
    const cabinRainSrc = ctx.createBufferSource();
    cabinRainSrc.buffer = noiseBuffer;
    cabinRainSrc.loop = true;

    const cabinRainFilter = ctx.createBiquadFilter();
    cabinRainFilter.type = 'bandpass';
    cabinRainFilter.frequency.value = 620;
    cabinRainFilter.Q.value = 1.6;

    const cabinRainGain = ctx.createGain();
    cabinRainGain.gain.value = 0;

    cabinRainSrc.connect(cabinRainFilter);
    cabinRainFilter.connect(cabinRainGain);
    cabinRainGain.connect(master);
    cabinRainSrc.start();

    this.cabinRainFilter = cabinRainFilter;
    this.cabinRainGain = cabinRainGain;

    // 5. Windshield wiper rubber blade sweep sound
    const wiperSrc = ctx.createBufferSource();
    wiperSrc.buffer = noiseBuffer;
    wiperSrc.loop = true;

    const wiperFilter = ctx.createBiquadFilter();
    wiperFilter.type = 'bandpass';
    wiperFilter.frequency.value = 520;
    wiperFilter.Q.value = 3.2;

    const wiperGain = ctx.createGain();
    wiperGain.gain.value = 0;

    wiperSrc.connect(wiperFilter);
    wiperFilter.connect(wiperGain);
    wiperGain.connect(master);
    wiperSrc.start();

    this.wiperFilter = wiperFilter;
    this.wiperGain = wiperGain;

    // 6. Dual-tone 4x4 horn synthesizer
    const hornOscA = ctx.createOscillator();
    hornOscA.type = 'sawtooth';
    hornOscA.frequency.value = 400;

    const hornOscB = ctx.createOscillator();
    hornOscB.type = 'sawtooth';
    hornOscB.frequency.value = 500;

    const hornFilter = ctx.createBiquadFilter();
    hornFilter.type = 'bandpass';
    hornFilter.frequency.value = 950;
    hornFilter.Q.value = 1.4;

    const hornGain = ctx.createGain();
    hornGain.gain.value = 0;

    hornOscA.connect(hornFilter);
    hornOscB.connect(hornFilter);
    hornFilter.connect(hornGain);
    hornGain.connect(master);

    hornOscA.start();
    hornOscB.start();

    this.hornOscA = hornOscA;
    this.hornOscB = hornOscB;
    this.hornFilter = hornFilter;
    this.hornGain = hornGain;
    this.noiseBuffer = noiseBuffer;

    // 7. Ambient Monsoon Wind Gust Bed
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.4;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();
    this.windFilter = windFilter;
    this.windGain = windGain;

    // 8. Proximity River & Western Ghats Waterfall Rushing Water
    const waterSrc = ctx.createBufferSource();
    waterSrc.buffer = noiseBuffer;
    waterSrc.loop = true;
    const waterAmbFilter = ctx.createBiquadFilter();
    waterAmbFilter.type = 'bandpass';
    waterAmbFilter.frequency.value = 720;
    waterAmbFilter.Q.value = 0.7;
    const waterAmbGain = ctx.createGain();
    waterAmbGain.gain.value = 0;
    waterSrc.connect(waterAmbFilter);
    waterAmbFilter.connect(waterAmbGain);
    waterAmbGain.connect(master);
    waterSrc.start();
    this.waterAmbFilter = waterAmbFilter;
    this.waterAmbGain = waterAmbGain;

    // 9. Dusk & Night Kerala Forest Insects (Cicadas / Crickets)
    const insectOsc = ctx.createOscillator();
    insectOsc.type = 'sine';
    insectOsc.frequency.value = 4350;
    const insectModGain = ctx.createGain();
    insectModGain.gain.value = 0.5;
    const insectLfo = ctx.createOscillator();
    insectLfo.type = 'sine';
    insectLfo.frequency.value = 16;
    const insectLfoDepth = ctx.createGain();
    insectLfoDepth.gain.value = 0.45;
    insectLfo.connect(insectLfoDepth);
    insectLfoDepth.connect(insectModGain.gain);
    const insectGain = ctx.createGain();
    insectGain.gain.value = 0;
    insectOsc.connect(insectModGain);
    insectModGain.connect(insectGain);
    insectGain.connect(master);
    insectOsc.start();
    insectLfo.start();
    this.insectOsc = insectOsc;
    this.insectLfo = insectLfo;
    this.insectGain = insectGain;

    this.initialized = true;
  }

  setVehicleSoundProfile(
    profile:
      | 'diesel_4x4'
      | 'petrol_vintage'
      | 'rally_turbo'
      | 'thumper_moto'
      | 'dirt_2t'
      | 'heavy_diesel'
      | 'tractor_diesel'
  ): void {
    this.soundProfile = profile;
    if (!this.initialized || !this.oscPrimary || !this.oscSub) return;
    if (profile === 'rally_turbo' || profile === 'dirt_2t') {
      this.oscPrimary.type = 'sawtooth';
      this.oscSub.type = 'square';
    } else if (profile === 'thumper_moto' || profile === 'tractor_diesel') {
      this.oscPrimary.type = 'triangle';
      this.oscSub.type = 'sawtooth';
    } else {
      this.oscPrimary.type = 'sawtooth';
      this.oscSub.type = 'triangle';
    }
  }

  setMuteAndVolume(muted: boolean, volume: number): void {
    this.muted = muted;
    this.volume = volume;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted || this.paused ? 0 : volume,
        this.ctx.currentTime,
        0.06
      );
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted || paused ? 0 : this.volume,
        this.ctx.currentTime,
        0.05
      );
    }
    if (paused && this.hornGain && this.ctx) {
      this.hornGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
    }
  }

  setHorn(
    active: boolean,
    style: 'factory' | 'kerala_bus' | 'rally_twin' | 'expedition_low' = 'factory'
  ): void {
    if (!this.initialized || !this.ctx || !this.hornGain || !this.hornOscA || !this.hornOscB || !this.hornFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active || this.paused) {
      this.hornGain.gain.setTargetAtTime(0, now, 0.025);
      return;
    }

    let fA = 400;
    let fB = 500;
    let filterHz = 950;
    switch (style) {
      case 'kerala_bus':
        fA = 345;
        fB = 435;
        filterHz = 1180;
        break;
      case 'rally_twin':
        fA = 490;
        fB = 615;
        filterHz = 1320;
        break;
      case 'expedition_low':
        fA = 285;
        fB = 355;
        filterHz = 760;
        break;
      default:
        fA = 400;
        fB = 500;
        filterHz = 950;
        break;
    }

    this.hornOscA.frequency.setTargetAtTime(fA, now, 0.015);
    this.hornOscB.frequency.setTargetAtTime(fB, now, 0.015);
    this.hornFilter.frequency.setTargetAtTime(filterHz, now, 0.02);
    this.hornGain.gain.setTargetAtTime(0.22, now, 0.018);
  }

  update(params: {
    rpm: number;
    maxRpm: number;
    throttle: number;
    speedKmh: number;
    surface: SurfaceType;
    slipRatio: number;
    mudSinkage: number;
    weather: WeatherType;
    rainIntensity?: number;
    windStrength?: number;
    timeOfDay?: number;
    riverWaterfallProximity?: number; // 0..1
    villageProximity?: number; // 0..1
    engineActive?: boolean;
    inCockpit?: boolean;
    wiperSpeed?: number;
    waterDepthM?: number;
    windowOpenFactor?: number; // 0 (closed) .. 1 (fully open)
  }): void {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const inCockpit = params.inCockpit === true;
    const winOpen = Math.max(0, Math.min(1, params.windowOpenFactor ?? 0));
    const cabinDamp = inCockpit ? 0.68 + winOpen * 0.28 : 1.0;

    const engineOn = params.engineActive !== false && params.rpm > 120;
    const rpmNorm = Math.max(0, Math.min(1, (params.rpm - 750) / Math.max(1200, params.maxRpm - 750)));

    // Per-vehicle acoustic pitch & timbre shaping
    let baseHz = 36;
    let spanHz = 112;
    let subRatio = 0.5;
    let filterBase = 175;
    let filterSpan = 640;

    switch (this.soundProfile) {
      case 'heavy_diesel':
        baseHz = 26;
        spanHz = 74;
        subRatio = 0.5;
        filterBase = 135;
        filterSpan = 420;
        break;
      case 'tractor_diesel':
        baseHz = 23;
        spanHz = 58;
        subRatio = 0.5;
        filterBase = 125;
        filterSpan = 360;
        break;
      case 'petrol_vintage':
        baseHz = 44;
        spanHz = 138;
        subRatio = 0.5;
        filterBase = 230;
        filterSpan = 760;
        break;
      case 'rally_turbo':
        baseHz = 52;
        spanHz = 195;
        subRatio = 0.5;
        filterBase = 280;
        filterSpan = 1150;
        break;
      case 'thumper_moto':
        baseHz = 32;
        spanHz = 135;
        subRatio = 0.5;
        filterBase = 210;
        filterSpan = 690;
        break;
      case 'dirt_2t':
        baseHz = 68;
        spanHz = 250;
        subRatio = 0.5;
        filterBase = 360;
        filterSpan = 1380;
        break;
      default:
        break;
    }

    const fundamental = baseHz + rpmNorm * spanHz;

    this.oscPrimary?.frequency.setTargetAtTime(fundamental, now, 0.04);
    this.oscSub?.frequency.setTargetAtTime(fundamental * subRatio, now, 0.04);
    this.engineFilter?.frequency.setTargetAtTime(
      (filterBase + rpmNorm * filterSpan + params.throttle * 260) *
        (inCockpit ? 0.74 + winOpen * 0.24 : 1.0),
      now,
      0.05
    );
    this.engineGain?.gain.setTargetAtTime(
      engineOn ? (0.11 + params.throttle * 0.1 + rpmNorm * 0.07) * (inCockpit ? 0.86 + winOpen * 0.12 : 1.0) : 0,
      now,
      0.08
    );

    const turboLevel = engineOn ? Math.max(0, rpmNorm - 0.35) * params.throttle * 0.032 : 0;
    this.oscTurbo?.frequency.setTargetAtTime(640 + rpmNorm * 1450, now, 0.08);
    this.turboGain?.gain.setTargetAtTime(turboLevel * cabinDamp, now, 0.08);

    // Surface interaction audio across all 12 terrain types
    const speedFactor = Math.min(1, params.speedKmh / 48);
    const slipBoost = Math.min(1, params.slipRatio * 0.7);
    const waterDepth = params.waterDepthM ?? 0;
    let targetFreq = 320;
    let targetQ = 0.8;
    let targetSurfGain = 0;

    switch (params.surface) {
      case 'deep_water':
        targetFreq = 580 + speedFactor * 480;
        targetQ = 0.75;
        targetSurfGain = speedFactor * 0.34 + slipBoost * 0.2 + Math.min(0.14, waterDepth * 0.18);
        break;
      case 'shallow_water':
        targetFreq = 820 + speedFactor * 640;
        targetQ = 0.65;
        targetSurfGain = speedFactor * 0.3 + slipBoost * 0.16;
        break;
      case 'deep_mud':
        targetFreq = 205 + slipBoost * 240;
        targetQ = 2.1;
        targetSurfGain = speedFactor * 0.22 + slipBoost * 0.25 + params.mudSinkage * 0.16;
        break;
      case 'mud':
      case 'wet_soil':
        targetFreq = 265 + slipBoost * 280;
        targetQ = 1.65;
        targetSurfGain = speedFactor * 0.18 + slipBoost * 0.2 + params.mudSinkage * 0.12;
        break;
      case 'wet_asphalt':
        targetFreq = 860 + speedFactor * 600;
        targetQ = 0.65;
        targetSurfGain = speedFactor * 0.26 + slipBoost * 0.14;
        break;
      case 'gravel':
        targetFreq = 690 + speedFactor * 520;
        targetQ = 1.1;
        targetSurfGain = speedFactor * 0.22 + slipBoost * 0.16;
        break;
      case 'sand':
      case 'dry_soil':
        targetFreq = 480 + speedFactor * 340;
        targetQ = 1.25;
        targetSurfGain = speedFactor * 0.16 + slipBoost * 0.14;
        break;
      case 'rock':
        targetFreq = 520 + speedFactor * 300;
        targetQ = 1.4;
        targetSurfGain = speedFactor * 0.14 + slipBoost * 0.16;
        break;
      default:
        targetFreq = 310 + speedFactor * 240;
        targetQ = 0.7;
        targetSurfGain = speedFactor * 0.1;
        break;
    }

    this.surfaceFilter?.frequency.setTargetAtTime(targetFreq * (inCockpit ? 0.8 : 1), now, 0.08);
    this.surfaceFilter?.Q.setTargetAtTime(targetQ, now, 0.08);
    this.surfaceGain?.gain.setTargetAtTime(Math.min(0.38, targetSurfGain * cabinDamp), now, 0.08);

    // 7-Mode Weather Rainfall, Wind Gusts, River/Waterfall & Kerala Day/Night Ambience
    const rainInt =
      typeof params.rainIntensity === 'number'
        ? Math.max(0, Math.min(1, params.rainIntensity))
        : params.weather === 'thunderstorm'
          ? 1.0
          : params.weather === 'heavy_rain'
            ? 0.86
            : params.weather === 'light_rain'
              ? 0.42
              : 0;
    const windStr =
      typeof params.windStrength === 'number'
        ? Math.max(0, Math.min(1, params.windStrength))
        : rainInt > 0.7
          ? 0.82
          : 0.2;
    const hour = params.timeOfDay ?? 10.5;
    const isNightOrDusk = hour < 5.8 || hour > 18.2;
    const isDaylight = hour >= 6.0 && hour <= 17.5;

    const windOpenRush = inCockpit ? winOpen * (0.018 + speedFactor * 0.075) : 0;
    const extRainTarget =
      rainInt > 0.02
        ? (inCockpit ? (0.032 + winOpen * 0.13) * rainInt : (0.055 + 0.18 * rainInt)) + windOpenRush
        : 0.008 + windOpenRush;
    const cabinRainTarget =
      rainInt > 0.02 && inCockpit ? (0.045 + 0.125 * rainInt) * (1 - winOpen * 0.32) : 0;

    this.rainFilter?.frequency.setTargetAtTime(
      rainInt > 0.05
        ? inCockpit
          ? 680 + rainInt * 320 + winOpen * 460
          : 980 + rainInt * 540
        : 600 + winOpen * 420,
      now,
      0.16
    );
    this.rainGain?.gain.setTargetAtTime(extRainTarget, now, 0.18);

    this.cabinRainFilter?.frequency.setTargetAtTime(480 + rainInt * 140 + speedFactor * 150, now, 0.18);
    this.cabinRainGain?.gain.setTargetAtTime(cabinRainTarget, now, 0.2);

    // Monsoon wind gusts modulated by weather wind + speed + cabin isolation
    const windGustWave = 0.75 + 0.25 * Math.sin(now * 0.65);
    const windTarget =
      (windStr * 0.075 * windGustWave + speedFactor * 0.035) * (inCockpit ? 0.32 + winOpen * 0.68 : 1.0);
    this.windFilter?.frequency.setTargetAtTime(240 + windStr * 420 + speedFactor * 260, now, 0.22);
    this.windGain?.gain.setTargetAtTime(Math.min(0.14, windTarget), now, 0.22);

    // Proximity river & Western Ghats cliff waterfall rushing water
    const waterProx = Math.max(0, Math.min(1, params.riverWaterfallProximity ?? 0));
    const waterVol = waterProx * 0.14 * (inCockpit ? 0.42 + winOpen * 0.58 : 1.0);
    this.waterAmbFilter?.frequency.setTargetAtTime(520 + waterProx * 460, now, 0.18);
    this.waterAmbGain?.gain.setTargetAtTime(waterVol, now, 0.2);

    // Dusk & night forest cicadas/crickets (quiet during heavy downpour)
    const insectTarget =
      isNightOrDusk && rainInt < 0.55
        ? 0.011 * (1 - rainInt * 1.4) * (inCockpit ? 0.22 + winOpen * 0.78 : 1.0)
        : 0;
    this.insectOsc?.frequency.setTargetAtTime(4180 + Math.sin(now * 0.8) * 240, now, 0.15);
    this.insectLfo?.frequency.setTargetAtTime(14 + Math.sin(now * 0.35) * 4, now, 0.2);
    this.insectGain?.gain.setTargetAtTime(Math.max(0, insectTarget), now, 0.3);

    // Subtle morning/daytime Kerala birdsong in clear, cloudy, or morning fog conditions
    if (isDaylight && rainInt < 0.22 && params.speedKmh < 42 && now >= this.nextBirdChirpAt) {
      this.nextBirdChirpAt = now + 4.5 + Math.random() * 6.5;
      this.playTropicalBirdChirp(inCockpit ? 0.32 + winOpen * 0.65 : 0.85);
    }

    // Subtle windshield wiper rubber-on-glass sweep when active (most audible in cockpit)
    const wSpd = Math.min(4, Math.abs(params.wiperSpeed ?? 0));
    const wiperTarget =
      wSpd > 0.35 ? Math.min(0.055, (wSpd - 0.35) * 0.018) * (inCockpit ? 1.0 : 0.22) : 0;
    this.wiperFilter?.frequency.setTargetAtTime(
      rainInt > 0.15 ? 460 + wSpd * 80 : 680 + wSpd * 95,
      now,
      0.05
    );
    this.wiperGain?.gain.setTargetAtTime(wiperTarget, now, 0.04);
  }

  /**
   * Realistic distance-attenuated rolling monsoon thunder synced with lightning flashes.
   * Close strikes crack sharply before rolling into deep low-frequency valley echo.
   */
  triggerThunder(distanceM = 420): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted || this.paused) {
      return;
    }
    const now = this.ctx.currentTime;
    const closeness = Math.max(0.18, Math.min(1, 1 - distanceM / 1350));
    const duration = 2.2 + (1 - closeness) * 2.2;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160 + closeness * 720, now);
    filter.frequency.exponentialRampToValueAtTime(58, now + duration);
    filter.Q.value = 1.2;

    const gain = this.ctx.createGain();
    const peak = 0.14 + closeness * 0.34;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(peak * 0.45, now + 0.42);
    // Rolling valley rumble re-swell
    gain.gain.linearRampToValueAtTime(peak * 0.62, now + 0.85);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(now);
    src.stop(now + duration + 0.05);
  }

  /** Heavy chassis/coil-over suspension thump on rough ruts, potholes, or landings */
  playSuspensionThump(intensity = 0.6): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSuspensionThumpAt < 0.22) return;
    this.lastSuspensionThumpAt = now;

    const clamped = Math.max(0.15, Math.min(1, intensity));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(92 + clamped * 45, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.15);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16 * clamped, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /** Soft procedural daytime Kerala tropical bird call (koel / whistling thrush inspired) */
  private playTropicalBirdChirp(scale = 0.7): void {
    if (!this.ctx || !this.masterGain || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const base = 1750 + Math.random() * 900;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.28, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(base * 0.94, now + 0.22);

    const vol = 0.018 * Math.max(0.1, Math.min(1, scale));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  /** Realistic electric power-window motor hum when opening/closing door glass */
  playWindowMotor(opening: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const oscHarm = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    oscHarm.type = 'triangle';
    const startFreq = opening ? 168 : 148;
    const endFreq = opening ? 142 : 176;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.linearRampToValueAtTime(endFreq, now + 0.92);
    oscHarm.frequency.setValueAtTime(startFreq * 2.02, now);
    oscHarm.frequency.linearRampToValueAtTime(endFreq * 2.02, now + 0.92);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(380, now);
    filter.Q.value = 1.8;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.07);
    gain.gain.setValueAtTime(0.068, now + 0.82);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.98);

    osc.connect(filter);
    oscHarm.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    oscHarm.start(now);
    osc.stop(now + 1.02);
    oscHarm.stop(now + 1.02);
  }

  /** Tactile metallic seatbelt click */
  playSeatbeltClick(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1150, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.065);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /** Subtle smartphone UI tap / QR lock-on chirp */
  playQrScanChirp(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.setValueAtTime(1760, now + 0.055);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /** Crisp two-tone payment verified chime */
  playPaymentSuccessChime(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    [880, 1174.66, 1760].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  /** Crisp subtle AAA UI hover tick */
  playUiHover(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.025);
    gain.gain.setValueAtTime(0.024, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  /** Tactile metallic mechanical UI click */
  playUiClick(): void {
    this.unlock();
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.045);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.056);
  }

  /** Heavy industrial roll-up garage shutter door opening rumble */
  playGarageDoorOpen(): void {
    this.unlock();
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(68, now);
    osc.frequency.linearRampToValueAtTime(92, now + 0.72);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(160, now);
    filter.Q.value = 2.4;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.82);
  }

  /** Starter motor crank + brief engine bark on vehicle start */
  playEngineStart(): void {
    this.unlock();
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const base =
      this.soundProfile === 'heavy_diesel' || this.soundProfile === 'tractor_diesel'
        ? 42
        : this.soundProfile === 'dirt_2t' || this.soundProfile === 'rally_turbo'
          ? 84
          : 58;
    osc.frequency.setValueAtTime(base * 0.7, now);
    osc.frequency.linearRampToValueAtTime(base * 1.9, now + 0.28);
    osc.frequency.exponentialRampToValueAtTime(base, now + 0.62);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.66);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.7);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}

export const soundEngine = new SoundEngine();
