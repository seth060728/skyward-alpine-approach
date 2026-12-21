// SKYWARD: Alpine Approach — Canvas 2D avionics HUD, Chase triple-MFD pod, and Cockpit glass panel.
(function (global) {
  'use strict';

  const CFG = global.SKYWARD_CONFIG;
  const M = global.SKYWARD_MATH;
  const PHYS = global.SKYWARD_PHYSICS;
  const TERRAIN = global.SKYWARD_TERRAIN;

  const COL_HUD = '#52ffd6';
  const COL_HUD_DIM = 'rgba(82, 255, 214, 0.45)';
  const COL_AMBER = '#ffc857';
  const COL_WARN = '#ff5a5f';
  const COL_CYAN = '#48d1ff';

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function headingDegFromYaw(yaw) {
    return ((yaw * CFG.RAD_TO_DEG) % 360 + 360) % 360;
  }

  function formatHdg(deg) {
    const n = Math.round(deg) % 360;
    return String(n).padStart(3, '0');
  }

  // ---- Top Heading Compass Tape ----
  function drawHeadingTape(ctx, w, state, target) {
    const tapeW = Math.min(440, w * 0.36);
    const x0 = (w - tapeW) * 0.5;
    const y0 = 18;
    const h = 38;
    const hdg = headingDegFromYaw(state.yaw);

    ctx.save();
    roundRectPath(ctx, x0, y0, tapeW, h, 6);
    ctx.fillStyle = 'rgba(7, 15, 26, 0.58)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(82, 255, 214, 0.38)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 + 14, y0 + 2, tapeW - 28, h - 4);
    ctx.clip();

    const pxPerDeg = tapeW / 72;
    const startDeg = Math.floor((hdg - 40) / 5) * 5;
    ctx.font = '600 11px Consolas, "Courier New", monospace';
    ctx.textAlign = 'center';
    for (let d = startDeg; d <= hdg + 40; d += 5) {
      const diff = d - hdg;
      const sx = w * 0.5 + diff * pxPerDeg;
      const normD = ((d % 360) + 360) % 360;
      const major = normD % 10 === 0;
      ctx.strokeStyle = major ? COL_HUD : COL_HUD_DIM;
      ctx.lineWidth = major ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(sx, y0 + h - 3);
      ctx.lineTo(sx, y0 + h - (major ? 12 : 7));
      ctx.stroke();
      if (major && sx > x0 + 28 && sx < x0 + tapeW - 28) {
        let lbl = formatHdg(normD);
        if (normD === 0) lbl = 'N';
        else if (normD === 90) lbl = 'E';
        else if (normD === 180) lbl = 'S';
        else if (normD === 270) lbl = 'W';
        ctx.fillStyle = (normD % 90 === 0) ? COL_AMBER : COL_HUD;
        ctx.fillText(lbl, sx, y0 + 18);
      }
    }

    // Gold bearing caret to active ring or RWY 07.
    if (target) {
      const dx = target.pos[0] - state.pos[0];
      const dz = target.pos[2] - state.pos[2];
      const brg = headingDegFromYaw(Math.atan2(dx, -dz));
      let rel = brg - hdg;
      if (rel > 180) rel -= 360;
      if (rel < -180) rel += 360;
      const bx = M.clamp(w * 0.5 + rel * pxPerDeg, x0 + 14, x0 + tapeW - 14);
      ctx.fillStyle = COL_AMBER;
      ctx.beginPath();
      ctx.moveTo(bx, y0 + h - 2);
      ctx.lineTo(bx - 6, y0 + h - 10);
      ctx.lineTo(bx + 6, y0 + h - 10);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Digital HDG box centered below tape.
    const boxW = 68;
    roundRectPath(ctx, w * 0.5 - boxW * 0.5, y0 + h + 3, boxW, 24, 4);
    ctx.fillStyle = 'rgba(7, 18, 28, 0.88)';
    ctx.fill();
    ctx.strokeStyle = COL_HUD;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#eafffa';
    ctx.font = '700 14px Consolas, "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`HDG ${formatHdg(hdg)}`, w * 0.5, y0 + h + 20);
    ctx.restore();
  }

  // ---- Left Airspeed Tape & Throttle Bar ----
  function drawSpeedTape(ctx, w, h, state) {
    const kts = state.speed * CFG.MPS_TO_KTS;
    const tapeH = Math.min(250, h * 0.36);
    const x = Math.max(92, w * 0.14);
    const cy = state.cameraMode === 'cockpit' ? h * 0.38 : h * 0.44;
    const y0 = cy - tapeH * 0.5;
    const tapeW = 62;

    ctx.save();
    roundRectPath(ctx, x - tapeW, y0, tapeW, tapeH, 6);
    ctx.fillStyle = 'rgba(7, 15, 26, 0.52)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(82, 255, 214, 0.34)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.rect(x - tapeW + 2, y0 + 12, tapeW - 4, tapeH - 24);
    ctx.clip();

    const pxPerKt = 2.0;
    const startK = Math.floor((kts - 70) / 10) * 10;
    ctx.font = '600 11px Consolas, "Courier New", monospace';
    ctx.textAlign = 'right';
    for (let k = Math.max(0, startK); k <= kts + 70; k += 10) {
      const sy = cy - (k - kts) * pxPerKt;
      if (sy < y0 + 18 || sy > y0 + tapeH - 18) continue;
      const major = k % 20 === 0;
      ctx.strokeStyle = k < 100 ? COL_WARN : (major ? COL_HUD : COL_HUD_DIM);
      ctx.lineWidth = major ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x - 2, sy);
      ctx.lineTo(x - (major ? 14 : 8), sy);
      ctx.stroke();
      if (major && sy > y0 + 24 && sy < y0 + tapeH - 20 && Math.abs(sy - cy) > 22) {
        ctx.fillStyle = k < 100 ? COL_WARN : COL_HUD;
        ctx.fillText(String(k), x - 18, sy + 4);
      }
    }
    ctx.restore();

    // Digital SPD readout box (solid dark backing so scrolling ticks never bleed through).
    roundRectPath(ctx, x - tapeW - 8, cy - 15, tapeW + 12, 30, 4);
    ctx.fillStyle = 'rgba(6, 14, 24, 0.98)';
    ctx.fill();
    ctx.strokeStyle = state.stalling ? COL_WARN : COL_HUD;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = state.stalling ? COL_WARN : '#eafffa';
    ctx.font = '700 16px Consolas, "Courier New", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.round(kts)), x - 4, cy + 6);

    roundRectPath(ctx, x - tapeW, y0 - 20, tapeW, 16, 3);
    ctx.fillStyle = 'rgba(6, 14, 24, 0.72)';
    ctx.fill();
    ctx.fillStyle = COL_HUD;
    ctx.font = '700 11px Consolas, "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SPD KTS', x - tapeW * 0.5, y0 - 8);

    // Vertical Throttle Bar beside SPD tape.
    const barX = x - tapeW - 22;
    const barH = tapeH * 0.78;
    const barY = cy - barH * 0.5;
    roundRectPath(ctx, barX, barY, 9, barH, 4);
    ctx.fillStyle = 'rgba(7, 15, 26, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(82, 255, 214, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const fillH = barH * M.clamp(state.throttle, 0, 1);
    const isAB = state.throttle > CFG.AIRCRAFT.afterburnerThreshold;
    ctx.fillStyle = isAB ? '#ff7a2f' : COL_HUD;
    ctx.fillRect(barX + 1.5, barY + barH - fillH, 6, fillH);

    ctx.fillStyle = isAB ? '#ff944d' : COL_AMBER;
    ctx.font = '700 10px Consolas, "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(isAB ? 'AB' : `${Math.round(state.throttle * 100)}%`, barX + 4, barY + barH + 14);
    ctx.restore();
  }

  // ---- Right Altitude Tape & Radar AGL ----
  function drawAltitudeTape(ctx, w, h, state) {
    const altFt = Math.max(0, state.pos[1] * CFG.M_TO_FT);
    const aglFt = Math.max(0, state.agl * CFG.M_TO_FT);
    const vsiFpm = state.vsi * CFG.M_TO_FT * 60;
    const tapeH = Math.min(250, h * 0.36);
    const x = Math.min(w - 92, w * 0.86);
    const cy = state.cameraMode === 'cockpit' ? h * 0.38 : h * 0.44;
    const y0 = cy - tapeH * 0.5;
    const tapeW = 66;

    ctx.save();
    roundRectPath(ctx, x, y0, tapeW, tapeH, 6);
    ctx.fillStyle = 'rgba(7, 15, 26, 0.52)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(82, 255, 214, 0.34)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 2, y0 + 12, tapeW - 4, tapeH - 24);
    ctx.clip();

    const pxPerFt = 0.52;
    const startA = Math.floor((altFt - 260) / 50) * 50;
    ctx.font = '600 11px Consolas, "Courier New", monospace';
    ctx.textAlign = 'left';
    for (let a = Math.max(0, startA); a <= altFt + 260; a += 50) {
      const sy = cy - (a - altFt) * pxPerFt;
      if (sy < y0 + 18 || sy > y0 + tapeH - 18) continue;
      const major = a % 100 === 0;
      ctx.strokeStyle = major ? COL_HUD : COL_HUD_DIM;
      ctx.lineWidth = major ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x + 2, sy);
      ctx.lineTo(x + (major ? 14 : 8), sy);
      ctx.stroke();
      if (major && sy > y0 + 24 && sy < y0 + tapeH - 20 && Math.abs(sy - cy) > 22) {
        ctx.fillStyle = COL_HUD;
        ctx.fillText(String(a), x + 18, sy + 4);
      }
    }
    ctx.restore();

    // Digital ALT box (solid dark backing so scrolling ticks never bleed through).
    roundRectPath(ctx, x - 4, cy - 15, tapeW + 12, 30, 4);
    ctx.fillStyle = 'rgba(6, 14, 24, 0.98)';
    ctx.fill();
    ctx.strokeStyle = COL_HUD;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#eafffa';
    ctx.font = '700 16px Consolas, "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(Math.round(altFt)), x + 6, cy + 6);

    roundRectPath(ctx, x, y0 - 20, tapeW, 16, 3);
    ctx.fillStyle = 'rgba(6, 14, 24, 0.72)';
    ctx.fill();
    ctx.fillStyle = COL_HUD;
    ctx.font = '700 11px Consolas, "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ALT FT', x + tapeW * 0.5, y0 - 8);

    // Radar AGL + VSI readout below tape.
    roundRectPath(ctx, x - 2, y0 + tapeH + 8, tapeW + 12, 38, 5);
    ctx.fillStyle = 'rgba(7, 15, 26, 0.78)';
    ctx.fill();
    ctx.strokeStyle = aglFt < 90 ? COL_AMBER : 'rgba(82, 255, 214, 0.4)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.font = '700 11px Consolas, "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = aglFt < 90 ? COL_AMBER : COL_HUD;
    ctx.fillText(`AGL ${Math.round(aglFt)} FT`, x + 4, y0 + tapeH + 23);
    ctx.fillStyle = vsiFpm < -650 ? COL_WARN : '#b7f5e8';
    const sign = vsiFpm >= 0 ? '+' : '';
    ctx.fillText(`VS ${sign}${Math.round(vsiFpm)}`, x + 4, y0 + tapeH + 39);
    ctx.restore();
  }

  // ---- Center Pitch Ladder, Flight Path Vector & Target Diamond ----
  function drawCenterAvionics(ctx, w, h, state, cam, target) {
    const cx = w * 0.5;
    const cy = state.cameraMode === 'cockpit' ? h * 0.37 : h * 0.43;
    const pitchDeg = state.pitch * CFG.RAD_TO_DEG;
    const pxPerDeg = 6.2;
    const landedDim = state.landed && state.speed < 2.5 ? 0.30 : 1.0;

    ctx.save();
    ctx.globalAlpha = landedDim;
    ctx.beginPath();
    ctx.rect(cx - 190, cy - 125, 380, 250);
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate(-state.roll);

    // Horizon line & pitch rungs (-20..+20 deg).
    ctx.font = '600 10px Consolas, "Courier New", monospace';
    for (let deg = -30; deg <= 30; deg += 10) {
      const y = (pitchDeg - deg) * pxPerDeg;
      if (Math.abs(y) > 135) continue;
      const isHorizon = deg === 0;
      const halfSpan = isHorizon ? 128 : 54;
      const gap = 22;
      ctx.strokeStyle = isHorizon ? 'rgba(82, 255, 214, 0.85)' : 'rgba(82, 255, 214, 0.55)';
      ctx.lineWidth = isHorizon ? 1.8 : 1.25;
      ctx.setLineDash(deg < 0 ? [6, 5] : []);

      ctx.beginPath();
      ctx.moveTo(-halfSpan, y);
      ctx.lineTo(-gap, y);
      ctx.moveTo(gap, y);
      ctx.lineTo(halfSpan, y);
      if (!isHorizon) {
        const tick = deg > 0 ? 7 : -7;
        ctx.moveTo(-halfSpan, y);
        ctx.lineTo(-halfSpan, y + tick);
        ctx.moveTo(halfSpan, y);
        ctx.lineTo(halfSpan, y + tick);
      }
      ctx.stroke();

      if (!isHorizon) {
        ctx.setLineDash([]);
        ctx.fillStyle = COL_HUD;
        ctx.textAlign = 'right';
        ctx.fillText(String(deg), -halfSpan - 5, y + 3);
        ctx.textAlign = 'left';
        ctx.fillText(String(deg), halfSpan + 5, y + 3);
      }
    }
    ctx.setLineDash([]);
    ctx.restore();

    // Fixed boresight reticle + velocity vector symbol.
    ctx.save();
    ctx.globalAlpha = landedDim;
    ctx.strokeStyle = COL_HUD;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.moveTo(cx - 22, cy);
    ctx.lineTo(cx - 8, cy);
    ctx.moveTo(cx + 8, cy);
    ctx.lineTo(cx + 22, cy);
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx, cy - 16);
    ctx.stroke();
    ctx.restore();

    // 3D-projected Target Diamond Box onto active ring or RWY 07 touchdown — badge anchored neatly above top rim (12 o'clock) so center sightline & runway piano keys stay 100% clear!
    if (target && cam) {
      const distM = M.vec3Len(M.vec3Sub(target.pos, state.pos));
      if (!(target.kind === 'runway' && distM < 165)) {
        const p = M.projectToScreen(cam.vp, target.pos, w, h);
        const topRimPos = [target.pos[0], target.pos[1] + (target.radius || 20) * 1.18, target.pos[2]];
        const pTop = M.projectToScreen(cam.vp, topRimPos, w, h);
        const tx = M.clamp(p.x, 76, w - 76);
        const ty = M.clamp(p.y, 76, h - (state.cameraMode === 'cockpit' ? 240 : 155));
        ctx.save();
        ctx.strokeStyle = target.kind === 'runway' ? '#52ffd6' : COL_AMBER;
        ctx.lineWidth = 1.6;
        if (p.visible && !p.behind) {
          const s = 10;
          ctx.beginPath();
          ctx.moveTo(tx, ty - s);
          ctx.lineTo(tx + s, ty);
          ctx.lineTo(tx, ty + s);
          ctx.lineTo(tx - s, ty);
          ctx.closePath();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(tx, ty, 9, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Anchor compact waypoint distance badge neatly right below the top heading box (ZERO overlap with pitch bars, FPM, or runway!).
        const lblW = 112;
        const lblX = (w - lblW) * 0.5;
        const lblY = 89;

        ctx.fillStyle = 'rgba(6, 14, 24, 0.74)';
        roundRectPath(ctx, lblX, lblY, lblW, 18, 3);
        ctx.fill();
        ctx.strokeStyle = target.kind === 'runway' ? 'rgba(82,255,214,0.45)' : 'rgba(255,200,87,0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = target.kind === 'runway' ? '#52ffd6' : COL_AMBER;
        ctx.font = '700 10px Consolas, "Courier New", monospace';
        ctx.textAlign = 'center';
        const distTxt = distM >= 1000 ? `${(distM / 1852).toFixed(2)} NM` : `${Math.round(distM)} M`;
        ctx.fillText(`${target.kind === 'runway' ? 'RWY 07' : 'GATE ' + String(state.nextRing + 1).padStart(2, '0')} · ${distTxt}`, lblX + lblW * 0.5, lblY + 12.5);
        ctx.restore();
      }
    }
  }

  // ---- Top-Left & Top-Right Mission & Systems Panels ----
  function drawCornerTelemetry(ctx, w, state) {
    ctx.save();
    // Top-left sortie panel.
    roundRectPath(ctx, 18, 18, 224, 78, 8);
    ctx.fillStyle = 'rgba(7, 15, 26, 0.66)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(82, 255, 214, 0.38)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = COL_HUD;
    ctx.font = '700 12px Consolas, "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('SKYWARD · VX-7 ALPINE', 30, 37);

    ctx.fillStyle = '#eafffa';
    ctx.font = '700 17px Consolas, "Courier New", monospace';
    ctx.fillText(`SCORE ${String(state.score).padStart(5, '0')}`, 30, 60);

    ctx.font = '700 11px Consolas, "Courier New", monospace';
    const phaseTxt = state.nextRing < CFG.RINGS.length
      ? `GATES ${state.ringsCleared}/${CFG.RINGS.length}`
      : 'FINAL RWY 07';
    ctx.fillStyle = COL_AMBER;
    ctx.fillText(phaseTxt, 30, 82);
    if (state.skimming) {
      ctx.fillStyle = COL_CYAN;
      ctx.fillText('LOW SKIM +', 142, 82);
    } else if (state.combo > 1) {
      ctx.fillStyle = '#ffd166';
      ctx.fillText(`COMBO x${state.combo}`, 142, 82);
    }

    // Top-right systems panel (Fuel, Hull, Gear/Brk/View + live Weather mode [T]).
    const rx = w - 244;
    roundRectPath(ctx, rx, 18, 226, 98, 8);
    ctx.fillStyle = 'rgba(7, 15, 26, 0.68)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(82, 255, 214, 0.38)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.font = '700 11px Consolas, "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = state.fuel < 22 ? COL_WARN : COL_HUD;
    ctx.fillText(`FUEL ${Math.round(state.fuel)}%`, rx + 12, 37);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(rx + 94, 28, 118, 9);
    ctx.fillStyle = state.fuel < 22 ? COL_WARN : COL_HUD;
    ctx.fillRect(rx + 94, 28, 118 * M.clamp(state.fuel / 100, 0, 1), 9);

    ctx.fillStyle = state.integrity < 60 ? COL_AMBER : '#b7f5e8';
    ctx.fillText(`HULL ${Math.round(state.integrity)}%`, rx + 12, 56);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(rx + 94, 47, 118, 9);
    ctx.fillStyle = state.integrity < 60 ? COL_WARN : '#48d1ff';
    ctx.fillRect(rx + 94, 47, 118 * M.clamp(state.integrity / 100, 0, 1), 9);

    // Status LED pills: GEAR, BRK, VIEW.
    function drawLed(lx, ly, lw, txt, active, activeCol) {
      roundRectPath(ctx, lx, ly, lw, 18, 4);
      ctx.fillStyle = active ? activeCol : 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.fillStyle = active ? '#041218' : '#7ea2ad';
      ctx.font = '700 10px Consolas, "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(txt, lx + lw * 0.5, ly + 13);
    }
    drawLed(rx + 12, 66, 62, state.gearDown ? 'GEAR DN' : 'GEAR UP', state.gearDown, '#48f0a0');
    drawLed(rx + 80, 66, 62, 'AIRBRK', state.airbrake, COL_AMBER);
    drawLed(rx + 148, 66, 64, state.cameraMode === 'cockpit' ? 'COCKPIT' : 'CHASE', true, '#48d1ff');

    // Weather / Time-of-Day indicator strip ([T] cycles SUNSET / CLOUDY / AURORA).
    const wMode = state.weather || 'sunset';
    const wCol = wMode === 'aurora' ? '#48f0c8' : (wMode === 'cloudy' ? '#b8d8f4' : '#ffba5a');
    const wTxt = wMode === 'aurora' ? 'WX: AURORA NIGHT [T]' : (wMode === 'cloudy' ? 'WX: CLOUD SEA [T]' : 'WX: SUNSET CLEAR [T]');
    roundRectPath(ctx, rx + 12, 89, 200, 19, 4);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = wCol;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = wCol;
    ctx.font = '700 10px Consolas, "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(wTxt, rx + 112, 102);
    ctx.restore();
  }

  // ---- Cached Offscreen Topographic Terrain Minimap Canvas (built once from exact 3D WorldMap!) ----
  let minimapCanvas = null;
  function getMinimapCanvas() {
    if (minimapCanvas) return minimapCanvas;
    const wm = TERRAIN.getWorldMap();
    const mw = 256;
    const mh = 192;
    const cv = document.createElement('canvas');
    cv.width = mw;
    cv.height = mh;
    const mctx = cv.getContext('2d');
    const img = mctx.createImageData(mw, mh);
    const out = img.data;

    for (let y = 0; y < mh; y++) {
      const sz = Math.min(wm.height - 1, Math.floor((y / mh) * wm.height));
      for (let x = 0; x < mw; x++) {
        const sx = Math.min(wm.width - 1, Math.floor((x / mw) * wm.width));
        const idx = (sz * wm.width + sx) * 4;
        const hNorm = wm.data[idx + 2] / 255;
        const sunV = wm.data[idx] / 255;
        const h = hNorm * 620.0 - 30.0;
        let r, g, b;
        if (h <= 0.4) {
          const d = M.clamp(-h / 26.0, 0, 1);
          r = M.lerp(18, 6, d);
          g = M.lerp(66, 28, d);
          b = M.lerp(96, 52, d);
        } else if (h < 4.5) {
          r = 44; g = 112; b = 122;
        } else if (h < 62) {
          const t = (h - 4.5) / 57.5;
          r = M.lerp(24, 42, t);
          g = M.lerp(62, 82, t);
          b = M.lerp(52, 64, t);
        } else if (h < 145) {
          const t = (h - 62) / 83;
          r = M.lerp(54, 96, t);
          g = M.lerp(76, 114, t);
          b = M.lerp(92, 134, t);
        } else {
          const t = M.clamp((h - 145) / 140, 0, 1);
          r = M.lerp(132, 214, t);
          g = M.lerp(164, 232, t);
          b = M.lerp(190, 246, t);
        }
        // Subtle hillshade & elevation contour lines every 55m.
        const shade = h > 0.4 ? (0.82 + sunV * 0.30) : 1.0;
        const contour = h > 12 && ((h % 55) < 3.6) ? 1.18 : 1.0;
        const o = (y * mw + x) * 4;
        out[o + 0] = M.clamp(Math.round(r * shade * contour), 0, 255);
        out[o + 1] = M.clamp(Math.round(g * shade * contour), 0, 255);
        out[o + 2] = M.clamp(Math.round(b * shade * contour), 0, 255);
        out[o + 3] = 255;
      }
    }
    mctx.putImageData(img, 0, 0);
    minimapCanvas = cv;
    return minimapCanvas;
  }

  // ---- Calibrated Aviation Attitude Indicator / Artificial Horizon (ADI) ----
  function drawAttitudeGauge(ctx, x, y, w, h, state) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fillStyle = '#06101b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(82, 255, 214, 0.58)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const cx = x + w * 0.5;
    const cy = y + h * 0.55;
    const rad = Math.min(w * 0.42, h * 0.40);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate(-state.roll);
    const pxPerDeg = rad / 30;
    const pitchDeg = state.pitch * CFG.RAD_TO_DEG;
    const pitchPx = M.clamp(pitchDeg, -40, 40) * pxPerDeg;

    // Sky hemisphere gradient (adapts cleanly to weather readability).
    const skyGrad = ctx.createLinearGradient(0, -rad * 1.6 + pitchPx, 0, pitchPx);
    if (state.weather === 'aurora') {
      skyGrad.addColorStop(0.0, '#07223e');
      skyGrad.addColorStop(1.0, '#14627a');
    } else {
      skyGrad.addColorStop(0.0, '#0e3c72');
      skyGrad.addColorStop(1.0, '#2a7ec2');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-rad * 1.8, -rad * 1.8 + pitchPx, rad * 3.6, rad * 1.8);

    // Ground hemisphere gradient.
    const gndGrad = ctx.createLinearGradient(0, pitchPx, 0, rad * 1.6 + pitchPx);
    gndGrad.addColorStop(0.0, '#8a5528');
    gndGrad.addColorStop(1.0, '#442611');
    ctx.fillStyle = gndGrad;
    ctx.fillRect(-rad * 1.8, pitchPx, rad * 3.6, rad * 1.8);

    // Crisp horizon line & calibrated pitch ladder (-20..+20 deg).
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-rad * 1.4, pitchPx);
    ctx.lineTo(rad * 1.4, pitchPx);
    ctx.stroke();

    ctx.font = '700 8px Consolas, "Courier New", monospace';
    ctx.fillStyle = 'rgba(240, 252, 255, 0.92)';
    for (const d of [-20, -10, -5, 5, 10, 20]) {
      const py = pitchPx - d * pxPerDeg;
      if (Math.abs(py) > rad * 0.92) continue;
      const major = Math.abs(d) >= 10;
      const hw = major ? rad * 0.36 : rad * 0.18;
      ctx.strokeStyle = major ? 'rgba(255,255,255,0.90)' : 'rgba(255,255,255,0.62)';
      ctx.lineWidth = major ? 1.3 : 1.0;
      ctx.beginPath();
      ctx.moveTo(-hw, py);
      ctx.lineTo(hw, py);
      ctx.stroke();
      if (major) {
        ctx.textAlign = 'right';
        ctx.fillText(String(Math.abs(d)), -hw - 3, py + 3);
        ctx.textAlign = 'left';
        ctx.fillText(String(Math.abs(d)), hw + 3, py + 3);
      }
    }

    // Rotating top bank pointer triangle along inner roll arc.
    ctx.fillStyle = '#ffc857';
    ctx.beginPath();
    ctx.moveTo(0, -rad + 3);
    ctx.lineTo(-4, -rad + 9);
    ctx.lineTo(4, -rad + 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Fixed upper roll bank scale ticks (0, ±10, ±20, ±30, ±45, ±60 deg).
    ctx.save();
    ctx.translate(cx, cy);
    for (const deg of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      const a = (-90 + deg) * CFG.DEG;
      const rIn = rad - (deg === 0 || Math.abs(deg) === 30 || Math.abs(deg) === 60 ? 5.5 : 3.5);
      ctx.strokeStyle = deg === 0 ? COL_AMBER : 'rgba(215, 245, 255, 0.72)';
      ctx.lineWidth = deg === 0 ? 1.6 : 1.0;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
      ctx.lineTo(Math.cos(a) * (rad + 1), Math.sin(a) * (rad + 1));
      ctx.stroke();
    }
    ctx.restore();

    // Fixed gold aircraft delta-wing reference symbol + center dot.
    ctx.strokeStyle = COL_AMBER;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - rad * 0.50, cy);
    ctx.lineTo(cx - rad * 0.14, cy);
    ctx.lineTo(cx - rad * 0.14, cy + 5);
    ctx.moveTo(cx + rad * 0.50, cy);
    ctx.lineTo(cx + rad * 0.14, cy);
    ctx.lineTo(cx + rad * 0.14, cy + 5);
    ctx.stroke();
    ctx.fillStyle = COL_AMBER;
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Crisp outer bezel ring.
    ctx.strokeStyle = 'rgba(130, 225, 255, 0.56)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();

    // Clean corner digital readouts (ADI label, G-load, Pitch/Roll degrees).
    ctx.fillStyle = COL_HUD;
    ctx.font = '700 10px Consolas, "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ADI', x + 7, y + 13);
    ctx.textAlign = 'right';
    ctx.fillStyle = Math.abs(state.gLoad) > 3.2 ? COL_AMBER : '#b7f5e8';
    ctx.fillText(`${state.gLoad.toFixed(1)}G`, x + w - 7, y + 13);

    const rollDeg = Math.round(state.roll * CFG.RAD_TO_DEG);
    const pSign = pitchDeg >= 0 ? '+' : '';
    ctx.font = '700 9px Consolas, "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9fd7e8';
    ctx.fillText(`P${pSign}${Math.round(pitchDeg)}°`, x + 7, y + h - 5);
    ctx.textAlign = 'right';
    ctx.fillText(`R${rollDeg >= 0 ? '+' : ''}${rollDeg}°`, x + w - 7, y + h - 5);
    ctx.restore();
  }

  // ---- Tactical Topographic Minimap (Terrain Elevation, Fjord, Route, 8 Rings, RWY 07 & Breadcrumb Trail) ----
  function drawRadarMfd(ctx, x, y, w, h, state) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fillStyle = '#05111b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(82, 255, 214, 0.58)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const mapX = x + 6;
    const mapY = y + 17;
    const mapW = w - 12;
    const mapH = h - 23;
    const cx = mapX + mapW * 0.5;
    const cy = mapY + mapH * 0.54;
    const rangeM = 1150;
    const scale = Math.min(mapW, mapH) * 0.48 / rangeM;

    ctx.save();
    roundRectPath(ctx, mapX, mapY, mapW, mapH, 5);
    ctx.clip();

    // 1. Live heading-up topographic terrain & fjord water canvas underneath!
    const W = CFG.WORLD;
    const worldW = W.maxX - W.minX;
    const worldH = W.maxZ - W.minZ;
    const topo = getMinimapCanvas();
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-state.yaw);
    ctx.globalAlpha = 0.86;
    ctx.drawImage(
      topo,
      (W.minX - state.pos[0]) * scale,
      (W.minZ - state.pos[2]) * scale,
      worldW * scale,
      worldH * scale
    );
    ctx.restore();

    // Subtle dark tactical vignette + range rings for crisp overlay contrast.
    ctx.strokeStyle = 'rgba(82, 255, 214, 0.22)';
    ctx.lineWidth = 0.9;
    for (const f of [0.46, 0.92]) {
      ctx.beginPath();
      ctx.arc(cx, cy, rangeM * scale * f, 0, Math.PI * 2);
      ctx.stroke();
    }

    const cosY = Math.cos(state.yaw);
    const sinY = Math.sin(state.yaw);
    function toMap(wx, wz) {
      const dx = wx - state.pos[0];
      const dz = wz - state.pos[2];
      const rx = dx * cosY + dz * sinY;
      const rf = dx * sinY - dz * cosY;
      return [cx + rx * scale, cy - rf * scale];
    }

    // 2. Planned full route line (all 8 rings -> RWY 07 threshold).
    const r0 = toMap(CFG.RUNWAY.threshold[0], CFG.RUNWAY.threshold[2]);
    const r1 = toMap(CFG.RUNWAY.departure[0], CFG.RUNWAY.departure[2]);
    ctx.strokeStyle = 'rgba(255, 200, 87, 0.50)';
    ctx.lineWidth = 1.3;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    for (let i = 0; i < CFG.RINGS.length; i++) {
      const rp = toMap(CFG.RINGS[i].pos[0], CFG.RINGS[i].pos[2]);
      if (i === 0) ctx.moveTo(rp[0], rp[1]);
      else ctx.lineTo(rp[0], rp[1]);
    }
    ctx.lineTo(r0[0], r0[1]);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. Pilot breadcrumb flight path trail.
    if (state.flightTrail && state.flightTrail.length > 1) {
      ctx.strokeStyle = 'rgba(72, 209, 255, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < state.flightTrail.length; i++) {
        const tp = toMap(state.flightTrail[i][0], state.flightTrail[i][1]);
        if (i === 0) ctx.moveTo(tp[0], tp[1]);
        else ctx.lineTo(tp[0], tp[1]);
      }
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }

    // 4. RWY 07 runway strip with crisp threshold accent.
    ctx.strokeStyle = '#06151c';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(r0[0], r0[1]);
    ctx.lineTo(r1[0], r1[1]);
    ctx.stroke();
    ctx.strokeStyle = '#52ffd6';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(r0[0], r0[1]);
    ctx.lineTo(r1[0], r1[1]);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(r0[0], r0[1], 2.5, 0, Math.PI * 2);
    ctx.fill();

    // 5. All 8 target rings (cleared=dim green, active next=pulsing gold ring, upcoming=cyan).
    const pulse = 0.7 + 0.3 * Math.sin(state.time * 6.0);
    for (let i = 0; i < CFG.RINGS.length; i++) {
      const rp = toMap(CFG.RINGS[i].pos[0], CFG.RINGS[i].pos[2]);
      if (i < state.nextRing) {
        ctx.fillStyle = 'rgba(72, 240, 160, 0.55)';
        ctx.beginPath();
        ctx.arc(rp[0], rp[1], 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (i === state.nextRing) {
        ctx.strokeStyle = `rgba(255, 209, 102, ${pulse.toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(rp[0], rp[1], 6.0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = COL_AMBER;
        ctx.beginPath();
        ctx.arc(rp[0], rp[1], 3.3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = COL_CYAN;
        ctx.beginPath();
        ctx.arc(rp[0], rp[1], 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Player jet silhouette at center.
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#041218';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx - 5.5, cy + 5.5);
    ctx.lineTo(cx, cy + 2.5);
    ctx.lineTo(cx + 5.5, cy + 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 7. North compass indicator 'N' rotating along top perimeter.
    const nAng = -state.yaw - Math.PI * 0.5;
    const nr = Math.min(mapW, mapH) * 0.42;
    const nx = M.clamp(cx + Math.cos(nAng) * nr, mapX + 9, mapX + mapW - 9);
    const ny = M.clamp(cy + Math.sin(nAng) * nr, mapY + 10, mapY + mapH - 6);
    ctx.fillStyle = 'rgba(6, 16, 26, 0.78)';
    ctx.fillRect(nx - 6, ny - 6, 12, 11);
    ctx.fillStyle = COL_AMBER;
    ctx.font = '700 9px Consolas, "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', nx, ny + 3);
    ctx.restore();

    // Top bezel header: NAV MAP + RWY 07 distance.
    ctx.fillStyle = COL_HUD;
    ctx.font = '700 10px Consolas, "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('NAV MAP', x + 7, y + 13);
    const rwyDist = Math.hypot(CFG.RUNWAY.threshold[0] - state.pos[0], CFG.RUNWAY.threshold[2] - state.pos[2]);
    ctx.textAlign = 'right';
    ctx.fillStyle = COL_AMBER;
    ctx.fillText(`RWY ${rwyDist >= 1000 ? (rwyDist / 1000).toFixed(1) + 'K' : Math.round(rwyDist) + 'M'}`, x + w - 7, y + 13);
    ctx.restore();
  }

  // ---- Lit Twin-Engine & Landing Systems MFD (shared by Chase MFD & Cockpit Right MFD) ----
  function drawEngineMfd(ctx, x, y, w, h, state, papiWhites) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fillStyle = '#07111c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(82, 255, 214, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = COL_HUD;
    ctx.font = '700 10px Consolas, "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ENG · SYS', x + 8, y + 14);

    // Twin N1 RPM circular gauges.
    const rpm = state.fuel > 0 ? Math.round(28 + state.throttle * 76) : 0;
    const isAB = state.throttle > CFG.AIRCRAFT.afterburnerThreshold;
    const dialR = Math.min(24, h * 0.21);
    const dialY = y + h * 0.43;
    const xs = [x + w * 0.28, x + w * 0.72];

    for (let i = 0; i < 2; i++) {
      const dx = xs[i];
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(dx, dialY, dialR, Math.PI * 0.75, Math.PI * 2.25);
      ctx.stroke();

      const frac = M.clamp(rpm / 105, 0, 1);
      ctx.strokeStyle = isAB ? '#ff8533' : COL_HUD;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(dx, dialY, dialR, Math.PI * 0.75, Math.PI * (0.75 + frac * 1.5));
      ctx.stroke();

      ctx.fillStyle = '#eafffa';
      ctx.font = '700 11px Consolas, "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${rpm}`, dx, dialY + 4);
      ctx.fillStyle = '#8bb5c4';
      ctx.font = '600 9px Consolas, "Courier New", monospace';
      ctx.fillText(`N${i + 1}`, dx, dialY + dialR + 9);
    }

    // Bottom annunciator row: 3-GREEN GEAR + PAPI 4-LAMP indicator.
    const rowY = y + h - 22;
    const gearCol = state.gearDeploy > 0.85 ? '#48f0a0' : (state.gearDown ? COL_AMBER : '#4b5f6e');
    ctx.fillStyle = gearCol;
    for (let g = 0; g < 3; g++) {
      ctx.beginPath();
      ctx.arc(x + 16 + g * 10, rowY + 6, 3.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = '700 9px Consolas, "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = gearCol;
    ctx.fillText(state.gearDown ? 'GEAR' : 'UP', x + 46, rowY + 9);

    // Mini PAPI lights reflecting live glideslope (innermost/rightmost lamp turns white first, matching 3D RWY 07 PAPI 1:1!).
    for (let p = 0; p < 4; p++) {
      ctx.fillStyle = (3 - p) < papiWhites ? '#fff7d6' : '#ff3d3d';
      ctx.fillRect(x + w - 58 + p * 12, rowY + 2, 8, 8);
    }
    ctx.restore();
  }

  // ---- Chase View Bottom Lit Triple-Instrument Pod ----
  function drawChaseInstrumentPod(ctx, w, h, state, papiWhites) {
    const podW = Math.min(588, w * 0.48);
    const podH = 122;
    const x0 = (w - podW) * 0.5;
    const y0 = h - podH - 12;
    const gap = 10;
    const cellW = (podW - gap * 2) / 3;

    ctx.save();
    roundRectPath(ctx, x0 - 10, y0 - 8, podW + 20, podH + 16, 12);
    ctx.fillStyle = 'rgba(6, 12, 22, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(82, 255, 214, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    drawAttitudeGauge(ctx, x0, y0, cellW, podH, state);
    drawRadarMfd(ctx, x0 + cellW + gap, y0, cellW, podH, state);
    drawEngineMfd(ctx, x0 + (cellW + gap) * 2, y0, cellW, podH, state, papiWhites);
    ctx.restore();
  }

  // ---- Cockpit View Sculpted Canopy Arch, Combiner Glass & Recessed Lit Glass-Cockpit Panel ----
  function drawCockpitPanel(ctx, w, h, state, papiWhites) {
    const panelTop = Math.round(h * 0.67);
    ctx.save();

    // Subtle sunlit windscreen diagonal reflection sheen + faint HUD combiner glass frame.
    const glassGrad = ctx.createLinearGradient(w * 0.12, 0, w * 0.88, panelTop);
    glassGrad.addColorStop(0.0, 'rgba(255, 200, 140, 0.045)');
    glassGrad.addColorStop(0.45, 'rgba(130, 195, 240, 0.015)');
    glassGrad.addColorStop(1.0, 'rgba(40, 80, 130, 0.03)');
    ctx.fillStyle = glassGrad;
    ctx.fillRect(0, 0, w, panelTop + 30);

    // Sculpted 3D-beveled outer fighter canopy arch, side A-pillars, compact tinted glass HUD combiner & recessed cockpit glareshield!
    function drawStrut(xBot, yBot, xTop, yTop, flip) {
      ctx.beginPath();
      ctx.moveTo(xBot - flip * 16, yBot);
      ctx.lineTo(xTop - flip * 12, yTop);
      ctx.lineTo(xTop + flip * 16, yTop);
      ctx.lineTo(xBot + flip * 26, yBot);
      ctx.closePath();
      const sg = ctx.createLinearGradient(xBot - flip * 16, yBot, xBot + flip * 26, yBot);
      sg.addColorStop(0.0, '#090e16');
      sg.addColorStop(0.38, '#263448');
      sg.addColorStop(0.68, '#172233');
      sg.addColorStop(1.0, '#070b12');
      ctx.fillStyle = sg;
      ctx.fill();

      // Sunlit machined titanium chamfer edge along inner canopy rail.
      ctx.strokeStyle = flip > 0 ? 'rgba(255, 206, 144, 0.48)' : 'rgba(154, 192, 234, 0.38)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(xBot + flip * 23, yBot);
      ctx.lineTo(xTop + flip * 14, yTop);
      ctx.stroke();

      // Machined hex fasteners along inner canopy bow.
      ctx.fillStyle = 'rgba(204, 222, 242, 0.36)';
      for (let i = 1; i <= 7; i++) {
        const t = i / 8;
        const rx = M.lerp(xBot + flip * 8, xTop + flip * 4, t);
        const ry = M.lerp(yBot, yTop, t);
        ctx.beginPath();
        ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    drawStrut(6, panelTop + 34, w * 0.088, -4, 1);
    drawStrut(w - 6, panelTop + 34, w * 0.912, -4, -1);

    // Continuous curved upper canopy bow smoothly joining both A-pillars.
    ctx.strokeStyle = 'rgba(14, 22, 34, 0.92)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(w * 0.082, -2);
    ctx.quadraticCurveTo(w * 0.5, 24, w * 0.918, -2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 206, 144, 0.34)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(w * 0.086, 5);
    ctx.quadraticCurveTo(w * 0.5, 30, w * 0.914, 5);
    ctx.stroke();

    // Subtle realistic optical green-tinted fighter HUD combiner glass seated on sculpted glareshield mount (NO harsh cyan wireframe!).
    const hudW = 316;
    const hudTop = Math.round(h * 0.175);
    const hudBot = panelTop - 16;
    const hudL = (w - hudW) * 0.5;
    const hudR = (w + hudW) * 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(hudL + 22, hudTop);
    ctx.lineTo(hudR - 22, hudTop);
    ctx.lineTo(hudR, hudBot);
    ctx.lineTo(hudL, hudBot);
    ctx.closePath();
    const hGlass = ctx.createLinearGradient(hudL, hudTop, hudR, hudBot);
    hGlass.addColorStop(0.0, 'rgba(72, 230, 195, 0.045)');
    hGlass.addColorStop(0.5, 'rgba(110, 210, 235, 0.015)');
    hGlass.addColorStop(1.0, 'rgba(72, 230, 195, 0.040)');
    ctx.fillStyle = hGlass;
    ctx.fill();
    ctx.strokeStyle = 'rgba(165, 220, 212, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    for (const bx of [hudL + 6, hudR - 14]) {
      ctx.fillStyle = '#243042';
      ctx.fillRect(bx, hudBot - 16, 8, 26);
      ctx.strokeStyle = 'rgba(255, 206, 144, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, hudBot - 16, 8, 26);
    }
    ctx.restore();

    // Multi-layered contoured matte-carbon & brushed-titanium glareshield console with sculpted 3D bevels & sunlight catch!
    ctx.beginPath();
    ctx.moveTo(0, panelTop + 30);
    ctx.quadraticCurveTo(w * 0.5, panelTop - 36, w, panelTop + 30);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, panelTop - 28, 0, h);
    grad.addColorStop(0.0, '#2c3648');
    grad.addColorStop(0.08, '#1d2534');
    grad.addColorStop(0.22, '#141b28');
    grad.addColorStop(0.68, '#0d131f');
    grad.addColorStop(1.0, '#080c15');
    ctx.fillStyle = grad;
    ctx.fill();

    // Sculpted 3D recessed glareshield lip shadow (clean matte aerospace finish — zero flat horizontal pinstripe lines!).
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(0, panelTop + 36);
    ctx.quadraticCurveTo(w * 0.5, panelTop - 26, w, panelTop + 36);
    ctx.stroke();

    // Warm golden sunlit rim highlight along top edge of glareshield.
    ctx.strokeStyle = 'rgba(255, 198, 134, 0.50)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, panelTop + 29);
    ctx.quadraticCurveTo(w * 0.5, panelTop - 37, w, panelTop + 29);
    ctx.stroke();

    // Master caution & landing status light strip centered on glareshield.
    const stripW = 348;
    const stripX = (w - stripW) * 0.5;
    const stripY = panelTop - 6;
    roundRectPath(ctx, stripX, stripY, stripW, 25, 5);
    ctx.fillStyle = '#080e18';
    ctx.fill();
    ctx.strokeStyle = 'rgba(155, 188, 224, 0.42)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const pills = [
      { txt: state.stalling ? 'STALL' : 'NORM', on: true, col: state.stalling ? COL_WARN : '#48f0a0' },
      { txt: state.gearDown ? 'GEAR 3-GRN' : 'GEAR UP', on: state.gearDown, col: '#48f0a0' },
      { txt: `PAPI ${papiWhites}W/${4 - papiWhites}R`, on: true, col: papiWhites === 2 ? '#48f0a0' : COL_AMBER },
      { txt: state.airbrake ? 'SPD BRK' : 'FLAPS OK', on: true, col: state.airbrake ? COL_AMBER : COL_CYAN },
    ];
    for (let i = 0; i < pills.length; i++) {
      const px = stripX + 7 + i * 85;
      roundRectPath(ctx, px, stripY + 3.5, 79, 18, 3);
      ctx.fillStyle = pills[i].on ? pills[i].col : 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.fillStyle = pills[i].on ? '#041218' : '#6d8290';
      ctx.font = '700 10px Consolas, "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(pills[i].txt, px + 39.5, stripY + 15.5);
    }

    // Three recessed 3D-beveled Glass-Cockpit MFDs with machined frames, corner hex screws & softkey bezels.
    const mfdY = panelTop + 30;
    const mfdH = h - mfdY - 14;
    const totalW = Math.min(936, w * 0.79);
    const startX = (w - totalW) * 0.5;
    const gap = 20;
    const cellW = (totalW - gap * 2) / 3;

    for (let i = 0; i < 3; i++) {
      const bx = startX + i * (cellW + gap) - 7;
      roundRectPath(ctx, bx, mfdY - 7, cellW + 14, mfdH + 14, 10);
      const bGrad = ctx.createLinearGradient(bx, mfdY - 7, bx, mfdY + mfdH + 7);
      bGrad.addColorStop(0, '#273347');
      bGrad.addColorStop(0.18, '#172030');
      bGrad.addColorStop(1, '#0c121c');
      ctx.fillStyle = bGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(180, 206, 236, 0.30)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Corner machined hex fasteners & perimeter tactile softkey buttons.
      ctx.fillStyle = 'rgba(195, 215, 238, 0.34)';
      for (const sx of [bx + 5, bx + cellW + 9]) {
        for (const sy of [mfdY - 2, mfdY + mfdH + 2]) {
          ctx.beginPath();
          ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = 'rgba(155, 185, 218, 0.42)';
      for (let b = 0; b < 5; b++) {
        const kx = bx + 30 + b * ((cellW - 46) / 4);
        ctx.fillRect(kx, mfdY - 5.5, 13, 3);
        ctx.fillRect(kx, mfdY + mfdH + 2.5, 13, 3);
      }
    }

    drawAttitudeGauge(ctx, startX, mfdY, cellW, mfdH, state);
    drawRadarMfd(ctx, startX + cellW + gap, mfdY, cellW, mfdH, state);
    drawEngineMfd(ctx, startX + (cellW + gap) * 2, mfdY, cellW, mfdH, state, papiWhites);

    // Subtle anti-glare diagonal glass reflection sheen across all 3 MFD screens.
    for (let i = 0; i < 3; i++) {
      const mx = startX + i * (cellW + gap);
      const sheen = ctx.createLinearGradient(mx, mfdY, mx + cellW, mfdY + mfdH);
      sheen.addColorStop(0.0, 'rgba(255, 212, 162, 0.065)');
      sheen.addColorStop(0.35, 'rgba(180, 220, 255, 0.015)');
      sheen.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(mx, mfdY, cellW, mfdH);
    }
    ctx.restore();
  }

  // ---- Center Event Banner (Smooth Ease-Out Fade & Slide for Ring / Touchdown / Landing Grade / Crash) ----
  function drawBanner(ctx, w, h, state) {
    if (state.bannerTimer <= 0 && !state.crashed && !state.landed) return;
    let reveal = 1.0;
    if (state.landed) {
      const t = M.clamp(state.landingReveal || 0, 0, 1);
      reveal = 1 - Math.pow(1 - t, 3);
    } else {
      const fadeIn = M.smoothstep(0, 0.28, state.bannerAge || 0.28);
      const fadeOut = state.crashed ? 1.0 : M.smoothstep(0, 0.42, state.bannerTimer);
      reveal = fadeIn * fadeOut;
    }
    if (reveal <= 0.01) return;

    const baseY = state.landed ? 106 : Math.max(146, h * 0.205);
    const y = baseY + (1 - reveal) * 12;
    const bw = 460;
    const bh = 62;
    const bx = (w - bw) * 0.5;
    ctx.save();
    ctx.globalAlpha = reveal;
    roundRectPath(ctx, bx, y, bw, bh, 10);
    ctx.fillStyle = 'rgba(7, 15, 26, 0.86)';
    ctx.fill();
    ctx.strokeStyle = state.bannerColor || COL_HUD;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = state.bannerColor || COL_HUD;
    ctx.font = '700 20px Consolas, "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(state.bannerText, w * 0.5, y + 29);

    if (state.bannerSub) {
      ctx.fillStyle = '#d8f3ec';
      ctx.font = '600 12px Consolas, "Courier New", monospace';
      ctx.fillText(state.bannerSub, w * 0.5, y + 50);
    }
    ctx.restore();
  }

  // ---- RWY 07 Glideslope, Gear, Flare & Rollout Guidance Strip ----
  function drawApproachAssist(ctx, w, h, state, papiWhites) {
    if (state.crashed || state.landed) return;
    const rwy = TERRAIN.isOnRunway(state.pos[0], state.pos[2]);
    let cue = 'ON GLIDESLOPE · 2W/2R';
    let col = '#48f0a0';

    if (state.onGround) {
      if (!rwy.onDeck) return;
      cue = state.noseOnGround
        ? 'NOSEWHEEL DOWN · AUTO-BRAKE DECELERATING'
        : 'MAIN WHEELS DOWN · SPOILERS · LOWERING NOSE';
      col = '#52ffd6';
    } else {
      const distToThr = -rwy.distToThreshold;
      const onApproach = state.nextRing >= CFG.RINGS.length - 2 || (distToThr > -480 && distToThr < 620 && Math.abs(rwy.across) < 180);
      if (!onApproach) return;

      const kts = state.speed * CFG.MPS_TO_KTS;
      const aglM = state.pos[1] - (CFG.RUNWAY.elevation + 0.25);
      if (!state.gearDown && distToThr < 620) {
        cue = 'LOWER LANDING GEAR [G]';
        col = COL_WARN;
      } else if (rwy.distToThreshold > -110 && aglM < 16) {
        cue = aglM < 8 ? 'FLARE NOW · PULL NOSE UP [S] · IDLE' : 'HOLD GLIDESLOPE · PREPARE FLARE';
        col = '#52ffd6';
      } else if (kts > 155 && distToThr < 520) {
        cue = 'SLOW TO APPROACH SPD (<140 KTS) [CTRL / B]';
        col = COL_AMBER;
      } else if (papiWhites >= 3) {
        cue = 'GLIDESLOPE HIGH · DESCEND GENTLY';
        col = COL_AMBER;
      } else if (papiWhites <= 1) {
        cue = 'GLIDESLOPE LOW · PULL UP SLIGHTLY';
        col = COL_AMBER;
      }
    }

    const boxW = 336;
    const boxH = 26;
    const bx = (w - boxW) * 0.5;
    const by = 112;
    ctx.save();
    roundRectPath(ctx, bx, by, boxW, boxH, 5);
    ctx.fillStyle = 'rgba(6, 14, 24, 0.80)';
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = col;
    ctx.font = '700 11px Consolas, "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(cue, w * 0.5, by + 17);
    ctx.restore();
  }

  function createHud(canvas) {
    const ctx = canvas.getContext('2d');
    function render(state, renderInfo, mouseStick) {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const target = PHYS.getActiveTarget(state);
      const papiWhites = renderInfo ? renderInfo.papiWhites : 2;

      // Render cockpit canopy struts & lower panel BEFORE HUD tapes/panels so HUD projects cleanly on top.
      if (state.cameraMode === 'cockpit') {
        drawCockpitPanel(ctx, w, h, state, papiWhites);
      }

      drawHeadingTape(ctx, w, state, target);
      drawSpeedTape(ctx, w, h, state);
      drawAltitudeTape(ctx, w, h, state);
      drawCenterAvionics(ctx, w, h, state, renderInfo ? renderInfo.cam : null, target);
      drawCornerTelemetry(ctx, w, state);

      if (state.cameraMode !== 'cockpit') {
        drawChaseInstrumentPod(ctx, w, h, state, papiWhites);
      }

      drawApproachAssist(ctx, w, h, state, papiWhites);

      // Subtle virtual mouse joystick reticle when actively dragging.
      if (mouseStick && mouseStick.active) {
        const cx = w * 0.5;
        const cy = h * 0.44;
        ctx.save();
        ctx.strokeStyle = 'rgba(82, 255, 214, 0.42)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, 48, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = COL_AMBER;
        ctx.beginPath();
        ctx.arc(cx + mouseStick.x * 46, cy + mouseStick.y * 46, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      drawBanner(ctx, w, h, state);
    }
    return { render };
  }

  global.SKYWARD_HUD = { createHud };
})(window);
