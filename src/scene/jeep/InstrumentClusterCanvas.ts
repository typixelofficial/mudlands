import * as THREE from 'three';
import type { VehicleTelemetry } from '../../types/game';

/**
 * Live 3D Cockpit Instrument Cluster Canvas Renderer (1024x384).
 * High-contrast dark automotive OLED cluster matching a real modern 4x4 Jeep:
 *  - Left Analog Dial: Tachometer (0–5 x1000 RPM) with glowing crimson needle & redline arc
 *  - Center Digital Display: Large crisp white Speed (km/h), bold Drive Gear (D1–D5 / R / N),
 *    crisp top warning tell-tales, and live Fuel / Coolant bars
 *  - Right Analog Dial: Speedometer (0–140 km/h) with glowing crimson needle & 4WD indicator
 */
export class InstrumentClusterCanvas {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 384;
    this.ctx = this.canvas.getContext('2d')!;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
  }

  private drawDial(
    cx: number,
    cy: number,
    radius: number,
    value: number,
    minVal: number,
    maxVal: number,
    majorSteps: number,
    label: string,
    unit: string,
    redlineStartRatio: number | null,
    bottomBadge: { text: string; color: string } | null,
    backlit: boolean
  ): void {
    const ctx = this.ctx;
    const startAngle = Math.PI * 0.74;
    const endAngle = Math.PI * 2.26;
    const sweep = endAngle - startAngle;

    ctx.save();

    // Brushed metallic outer bezel ring
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 9, 0, Math.PI * 2);
    ctx.fillStyle = '#11151b';
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = backlit ? '#64748b' : '#2d333d';
    ctx.stroke();

    // Deep obsidian dial face with subtle inner depth gradient
    const faceGrad = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius);
    faceGrad.addColorStop(0, '#0e131b');
    faceGrad.addColorStop(0.75, '#070a0f');
    faceGrad.addColorStop(1, '#030507');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = faceGrad;
    ctx.fill();

    // Subtle luminous outer accent ring
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 4, startAngle, endAngle);
    ctx.strokeStyle = backlit ? 'rgba(226, 232, 240, 0.22)' : 'rgba(100, 116, 139, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Redline arc if applicable
    if (redlineStartRatio !== null) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 13, startAngle + sweep * redlineStartRatio, endAngle);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.92)';
      ctx.lineWidth = 10;
      ctx.stroke();
    }

    // Crisp illuminated tick marks & numerals
    const totalMinor = majorSteps * 4;
    for (let i = 0; i <= totalMinor; i++) {
      const frac = i / totalMinor;
      const ang = startAngle + frac * sweep;
      const isMajor = i % 4 === 0;
      const inRed = redlineStartRatio !== null && frac >= redlineStartRatio;

      const rOuter = radius - 8;
      const rInner = isMajor ? radius - 26 : radius - 16;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner);
      ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter);
      ctx.strokeStyle = inRed
        ? '#ef4444'
        : isMajor
          ? backlit
            ? '#ffffff'
            : '#cbd5e1'
          : '#94a3b8';
      ctx.lineWidth = isMajor ? 3.5 : 1.6;
      ctx.stroke();

      if (isMajor) {
        const tickVal = Math.round(minVal + frac * (maxVal - minVal));
        const rText = radius - 46;
        ctx.fillStyle = inRed ? '#f87171' : backlit ? '#f8fafc' : '#cbd5e1';
        ctx.font = '700 22px "Chakra Petch", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(tickVal), cx + Math.cos(ang) * rText, cy + Math.sin(ang) * rText);
      }
    }

    // Dial label & unit
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 14px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy - 36);

    ctx.fillStyle = '#64748b';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText(unit, cx, cy + 44);

    if (bottomBadge) {
      ctx.fillStyle = bottomBadge.color;
      ctx.font = '700 16px "Chakra Petch", sans-serif';
      ctx.fillText(bottomBadge.text, cx, cy + 86);
    }

    // Glowing red automotive needle
    const ratio = Math.max(0, Math.min(1, (value - minVal) / (maxVal - minVal)));
    const needleAngle = startAngle + ratio * sweep;

    ctx.save();
    ctx.shadowColor = 'rgba(239, 68, 68, 0.85)';
    ctx.shadowBlur = backlit ? 12 : 0;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(needleAngle) * 24, cy - Math.sin(needleAngle) * 24);
    ctx.lineTo(cx + Math.cos(needleAngle) * (radius - 18), cy + Math.sin(needleAngle) * (radius - 18));
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();

    // Brushed center hub cap
    ctx.beginPath();
    ctx.arc(cx, cy, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#181e27';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#94a3b8';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();

    ctx.restore();
  }

  private drawMiniGaugeBar(
    x: number,
    y: number,
    w: number,
    label: string,
    ratio: number,
    valueText: string,
    accentHex: string,
    warn: boolean
  ): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 11px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, x, y - 6);

    ctx.fillStyle = warn ? '#ef4444' : '#e2e8f0';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(valueText, x + w, y - 6);

    ctx.fillStyle = '#0d131c';
    ctx.fillRect(x, y, w, 9);
    ctx.strokeStyle = '#2a3545';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, 9);

    const fillW = Math.max(0, Math.min(1, ratio)) * (w - 2);
    ctx.fillStyle = warn ? '#ef4444' : accentHex;
    ctx.fillRect(x + 1, y + 1, fillW, 7);
  }

  update(telemetry: VehicleTelemetry, odometerKm: number, seatBeltOn = true): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const backlit = telemetry.headlightsOn || telemetry.engineStatus !== 'off';

    // Deep pitch-black curved cluster housing
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#070a0f');
    bgGrad.addColorStop(1, '#020406');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle cool white-blue ambient glow across top rim
    ctx.fillStyle = backlit ? 'rgba(56, 189, 248, 0.12)' : 'rgba(148, 163, 184, 0.04)';
    ctx.fillRect(0, 0, w, 6);

    // 1. LEFT MAIN DIAL: Tachometer (0–5 x1000 RPM, redline at 4.2) — matches reference layout
    this.drawDial(
      196,
      202,
      150,
      telemetry.rpm / 1000,
      0,
      5,
      5,
      'RPM',
      'x1000',
      0.84,
      {
        text: telemetry.drivetrain,
        color: telemetry.drivetrain === '4L' ? '#f97316' : '#38bdf8',
      },
      backlit
    );

    // 2. RIGHT MAIN DIAL: Speedometer (0–140 km/h) — matches reference layout
    this.drawDial(
      828,
      202,
      150,
      telemetry.speedKmh,
      0,
      140,
      7,
      'SPEED',
      'KM/H',
      null,
      {
        text: telemetry.diffLock ? 'DIFF LOCK' : `${Math.round(telemetry.coolantTempC)}°C`,
        color: telemetry.diffLock
          ? '#f97316'
          : telemetry.warnings.overheat
            ? '#ef4444'
            : '#22c55e',
      },
      backlit
    );

    // 3. CENTER HIGH-CONTRAST DIGITAL DRIVER DISPLAY (matching reference big white "32 km/h · D3")
    const midX = 368;
    const midW = 288;
    const midCx = midX + midW * 0.5;

    ctx.fillStyle = '#070b11';
    ctx.fillRect(midX, 24, midW, 340);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(midX, 24, midW, 340);

    // Top Tell-Tale Warning Lamp Bar (Turn Arrows + Lights + Brake + Belt + Engine + Temp)
    const leftIndOn =
      telemetry.indicatorBlinkOn &&
      (telemetry.indicators === 'left' || telemetry.indicators === 'hazard');
    const rightIndOn =
      telemetry.indicatorBlinkOn &&
      (telemetry.indicators === 'right' || telemetry.indicators === 'hazard');

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 22px "Chakra Petch", sans-serif';
    ctx.fillStyle = leftIndOn ? '#22c55e' : '#1e293b';
    ctx.fillText('◀', midX + 24, 48);
    ctx.fillStyle = rightIndOn ? '#22c55e' : '#1e293b';
    ctx.fillText('▶', midX + midW - 24, 48);

    // Colored status icon lamps along top row
    ctx.font = '700 12px "Chakra Petch", sans-serif';
    const anyLampWorking = telemetry.leftHeadlightWorking || telemetry.rightHeadlightWorking;
    ctx.fillStyle = telemetry.headlightsOn
      ? anyLampWorking
        ? '#38bdf8'
        : '#f59e0b'
      : '#1e293b';
    ctx.fillText('BEAM', midX + 74, 48);

    const brakeWarn = telemetry.handbrake || telemetry.warnings.brake;
    ctx.fillStyle = brakeWarn ? '#ef4444' : '#1e293b';
    ctx.fillText('(P)', midX + 124, 48);

    ctx.fillStyle = !seatBeltOn ? '#ef4444' : '#1e293b';
    ctx.fillText('BELT', midX + 168, 48);

    const engWarn =
      telemetry.warnings.engine ||
      telemetry.warnings.overheat ||
      telemetry.engineStatus === 'stalled' ||
      telemetry.engineStatus === 'no_fuel';
    ctx.fillStyle = engWarn ? '#f97316' : '#1e293b';
    ctx.fillText('ENG', midX + 216, 48);

    // Hero Digital Speedometer (Large crisp white digits like "32")
    ctx.save();
    if (backlit) {
      ctx.shadowColor = 'rgba(255, 255, 255, 0.35)';
      ctx.shadowBlur = 10;
    }
    ctx.fillStyle = backlit ? '#ffffff' : '#64748b';
    ctx.font = '700 84px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.round(telemetry.speedKmh)), midCx, 124);
    ctx.restore();

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('km/h', midCx, 174);

    // Bold Drive / Manual Gear Display ("D3", "R", "N", "P", or "M2")
    let gearDisplay: string;
    let gearColor = '#ffffff';
    if (telemetry.handbrake && telemetry.speedKmh < 1 && telemetry.gear === 0) {
      gearDisplay = 'P';
      gearColor = '#ef4444';
    } else if (telemetry.gear === -1) {
      gearDisplay = 'R';
      gearColor = '#f59e0b';
    } else if (telemetry.gear === 0) {
      gearDisplay = 'N';
      gearColor = '#94a3b8';
    } else {
      const prefix = telemetry.transmissionMode === 'manual' ? 'M' : 'D';
      gearDisplay = `${prefix}${telemetry.gear}`;
      gearColor = telemetry.isShifting ? '#fb923c' : '#22c55e';
    }

    ctx.fillStyle = gearColor;
    ctx.font = '700 38px "Chakra Petch", sans-serif';
    ctx.fillText(gearDisplay, midCx, 224);

    // Subtle divider line
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(midX + 18, 254, midW - 36, 1.5);

    // Live Fuel & Coolant Bars side-by-side
    const barW = (midW - 44) * 0.5;
    this.drawMiniGaugeBar(
      midX + 16,
      284,
      barW,
      telemetry.warnings.fuelLeak ? 'LEAK!' : 'FUEL',
      telemetry.fuelPct / 100,
      `${Math.round(telemetry.fuelPct)}%`,
      '#f97316',
      telemetry.fuelPct < 18 || telemetry.warnings.fuelLeak
    );
    this.drawMiniGaugeBar(
      midX + 28 + barW,
      284,
      barW,
      'TEMP',
      (telemetry.coolantTempC - 40) / 84,
      `${Math.round(telemetry.coolantTempC)}°C`,
      '#38bdf8',
      telemetry.coolantTempC > 102 || telemetry.isOverheating
    );

    // Footer: Odometer + Wipers + Oil Pressure / Winch
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`ODO ${odometerKm.toFixed(1)} km`, midX + 16, 326);

    ctx.textAlign = 'right';
    const wiperLabels = ['WPR OFF', 'WPR INT', 'WPR LO', 'WPR HI'];
    ctx.fillStyle = telemetry.wiperMode > 0 ? '#f59e0b' : '#64748b';
    ctx.fillText(wiperLabels[telemetry.wiperMode], midX + midW - 16, 326);

    // Bottom thin status strip (Winch / Tyre warning / Oil)
    ctx.textAlign = 'center';
    ctx.font = '700 11px "Chakra Petch", sans-serif';
    if (telemetry.winch.attached) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`WINCH LOCKED · ${telemetry.winch.currentDistM.toFixed(1)}m`, midCx, 350);
    } else if (telemetry.warnings.tyre) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillText('CHECK TYRE PRESSURE (TPMS)', midCx, 350);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.fillText(`OIL ${telemetry.oilPressureBar.toFixed(1)} BAR · ${telemetry.drivetrain}`, midCx, 350);
    }

    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
