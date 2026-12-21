// SKYWARD: Alpine Approach — Multi-scale eroded alpine terrain, baked world shadow/AO map,
// 3-tier far alpine ranges, 4-species alpha-cutout conifer forest, boulders, cloud sea, and RWY 07 complex.
(function (global) {
  'use strict';

  const CFG = global.SKYWARD_CONFIG;
  const M = global.SKYWARD_MATH;

  // Deterministic 2D isotropic gradient noise (quintic Hermite curve).
  const GRAD_X = new Float32Array([1, -1, 0, 0, 0.70710678, -0.70710678, 0.70710678, -0.70710678]);
  const GRAD_Z = new Float32Array([0, 0, 1, -1, 0.70710678, 0.70710678, -0.70710678, -0.70710678]);

  function hashIdx(ix, iz) {
    let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) & 7;
  }

  function gradNoise(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const h00 = hashIdx(ix, iz);
    const h10 = hashIdx(ix + 1, iz);
    const h01 = hashIdx(ix, iz + 1);
    const h11 = hashIdx(ix + 1, iz + 1);
    const n00 = GRAD_X[h00] * fx + GRAD_Z[h00] * fz;
    const n10 = GRAD_X[h10] * (fx - 1) + GRAD_Z[h10] * fz;
    const n01 = GRAD_X[h01] * fx + GRAD_Z[h01] * (fz - 1);
    const n11 = GRAD_X[h11] * (fx - 1) + GRAD_Z[h11] * (fz - 1);
    const nx0 = n00 + (n10 - n00) * ux;
    const nx1 = n01 + (n11 - n01) * ux;
    return nx0 + (nx1 - nx0) * uz;
  }

  function fbm2(x, z, octaves) {
    let sum = 0;
    let amp = 0.5;
    let maxAmp = 0;
    let freq = 1;
    for (let i = 0; i < octaves; i++) {
      sum += (gradNoise(x * freq, z * freq) * 0.72 + 0.5) * amp;
      maxAmp += amp;
      freq *= 2.04;
      amp *= 0.5;
    }
    return sum / maxAmp;
  }

  // Rotated-octave ridged multifractal (carves organic branching alpine arêtes with zero grid alignment).
  function ridgeFbm(x, z, octaves) {
    let sum = 0;
    let amp = 0.56;
    let freq = 1;
    let weight = 1;
    let px = x;
    let pz = z;
    for (let i = 0; i < octaves; i++) {
      const raw = M.clamp(1 - Math.abs(gradNoise(px * freq, pz * freq) * 1.48), 0, 1);
      const n = raw * raw * weight;
      weight = M.clamp(n * 1.75, 0.16, 1);
      sum += n * amp;
      // Rotate ~37 deg per octave so secondary ridges radiate organically instead of forming parallel pleats.
      const nx = px * 0.8 - pz * 0.6;
      const nz = px * 0.6 + pz * 0.8;
      px = nx;
      pz = nz;
      freq *= 2.07;
      amp *= 0.48;
    }
    return sum;
  }

  // Asymmetric curved alpine massif with knife-edge ridge spine, cross-buttresses, and carved glacial cirques (never a cone).
  function alpineMassif(x, z, px, pz, rx, rz, height, angle, ridgeVal, spurVal) {
    const dx0 = x - px;
    const dz0 = z - pz;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    // Domain-warp massif coords so summit ridges curve naturally instead of forming geometric pyramids.
    const wx = gradNoise(x * 0.0021 + 1.9, z * 0.0021 - 2.4) * rx * 0.26;
    const wz = gradNoise(x * 0.0021 - 3.3, z * 0.0021 + 1.6) * rz * 0.26;
    const lx = ((dx0 + wx) * ca - (dz0 + wz) * sa) / rx;
    const lz = ((dx0 + wx) * sa + (dz0 + wz) * ca) / rz;
    const d = Math.hypot(lx, lz);
    if (d > 2.25) return 0;

    // Primary knife-edge arête spine + diagonal buttress spur + dual concave glacial cirque bowls.
    const spine = Math.exp(-Math.abs(lz) * 2.2) * Math.max(0, 1 - Math.abs(lx) * 0.62);
    const crossSpur = Math.exp(-Math.abs(lx - lz * 0.58) * 2.7) * Math.max(0, 1 - d * 0.56) * 0.64;
    const cirqueCarve =
      Math.exp(-Math.hypot(lx - 0.38, lz + 0.42) * 2.85) * 0.30 +
      Math.exp(-Math.hypot(lx + 0.42, lz - 0.36) * 2.95) * 0.25;

    const env = Math.pow(Math.max(0, 1 - d / 2.25), 1.62);
    const structure = M.clamp(0.40 + spine * 0.74 + crossSpur * 0.50 - cirqueCarve, 0.14, 1.40);
    const detail = 0.60 + ridgeVal * 0.58 + spurVal * 0.28;
    return height * env * structure * detail;
  }

  // Fjord channel centerline Z as a smooth function of X (flows naturally into RWY 07).
  function fjordCenterZ(x) {
    return -0.37 * x - 94 + Math.sin(x * 0.0020 + 0.4) * 20;
  }

  function worldToRunwayLocal(x, z) {
    const r = CFG.RUNWAY;
    const dx = x - r.center[0];
    const dz = z - r.center[2];
    const along = dx * r.dir[0] + dz * r.dir[2];
    const across = dx * r.right[0] + dz * r.right[2];
    return { along, across };
  }

  function runwayLocalToWorld(along, across, yOffset) {
    const r = CFG.RUNWAY;
    return [
      r.center[0] + r.dir[0] * along + r.right[0] * across,
      r.elevation + (yOffset || 0),
      r.center[2] + r.dir[2] * along + r.right[2] * across,
    ];
  }

  // Protection mask [0..1]: 0 on runway island, final approach, and fjord water channel; 1 on mountain flanks.
  function computeErosionMask(x, z, h) {
    if (h < 4.5) return 0;
    const local = worldToRunwayLocal(x, z);
    const rwyClear = Math.max(
      M.smoothstep(340, 425, Math.abs(local.along)),
      M.smoothstep(115, 190, Math.abs(local.across - 12))
    );
    const cZ = fjordCenterZ(x);
    const channelHalfW = x < -200 ? 136 : 178;
    const canyonClear = M.smoothstep(channelHalfW * 0.96, channelHalfW * 1.46, Math.abs(z - cZ));
    return rwyClear * canyonClear * M.smoothstep(4.5, 20.0, h);
  }

  // Analytic macro+meso alpine heightfield before hydraulic/thermal erosion (strictly preserves route & RWY 07).
  function sampleAnalyticHeight(x, z) {
    const r = CFG.RUNWAY;
    const local = worldToRunwayLocal(x, z);

    // 1. Open fjord bay around the runway island & final approach corridor.
    const bayDist = Math.hypot((x - 420) / 760, (z + 250) / 560);
    const inBay = 1 - M.smoothstep(0.68, 1.18, bayDist);

    // 2. Glaciated fjord channel with stepped coastal benches & sweeping alpine shoulders.
    const cZ = fjordCenterZ(x);
    const distChannel = Math.abs(z - cZ);
    const channelHalfW = x < -200 ? 134 : 176;
    const coveWiggle = (fbm2(x * 0.0042 + 2.3, z * 0.0042 - 1.1, 3) - 0.34) * 68;
    const effDist = Math.max(0, distChannel - Math.max(0, coveWiggle));

    // Two-stage glacial trough: broad forested coastal benches -> stepped sunlit alpine massifs framing the sky!
    const benchMask = M.smoothstep(channelHalfW * 0.82, channelHalfW * 1.62, effDist);
    const massifMask = M.smoothstep(channelHalfW * 1.32, channelHalfW * 3.55, effDist);

    // Domain-warped multiplicative ridged multifractal + hanging side-valleys (breaks up extruded canyon walls).
    const warpX = (fbm2(x * 0.0014 + 4.2, z * 0.0014 - 2.8, 3) - 0.5) * 320;
    const warpZ = (fbm2(x * 0.0014 - 3.7, z * 0.0014 + 5.1, 3) - 0.5) * 320;
    const baseHills = fbm2((x + warpX * 0.5) * 0.0012 - 1.2, (z + warpZ * 0.5) * 0.0012 + 2.4, 4);
    const nLarge = ridgeFbm((x + warpX) * 0.00155 + 3.1, (z + warpZ) * 0.00155 - 1.7, 5);
    const nSpur = ridgeFbm((x - warpZ * 0.35) * 0.0044 - 1.9, (z + warpX * 0.35) * 0.0044 + 2.7, 4);
    const nCrag = (ridgeFbm(x * 0.0108 + 0.6, z * 0.0108 - 0.8, 3) - 0.32) * 36;

    // Hanging tributary alpine side-valleys carve rhythmic shoulders & jagged crests along canyon flanks.
    const sideValley = fbm2(x * 0.0030 + 7.1, z * 0.0019 - 3.4, 3);
    const shoulderMod = 0.56 + 0.68 * M.smoothstep(0.22, 0.78, sideValley);

    const lowerBench = benchMask * (38 + baseHills * 44 + nSpur * 30);
    const upperMassif = massifMask * shoulderMod * (98 + nLarge * (235 + baseHills * 175) + nSpur * 92);
    let h = -22 + lowerBench + upperMassif + massifMask * nCrag;

    // Iconic asymmetric Twin-Peak Cathedral Massif + sculpted alpine peaks framing an open golden sunset pass!
    const canyonClear = M.smoothstep(channelHalfW * 0.96, channelHalfW * 2.25, effDist);
    const northCathedral = alpineMassif(x, z,  210, -980, 420, 360, 410,  0.46, nLarge, nSpur);
    const twinPeakNorth  = alpineMassif(x, z, 1340, -610, 360, 300, 430, -0.54, nLarge, nSpur);
    const twinPeakSouth  = alpineMassif(x, z, 1360, -240, 340, 290, 375,  0.34, nSpur,  nLarge);
    const seMassif       = alpineMassif(x, z, 1140,  470, 375, 340, 355, -0.45, nSpur,  nLarge);
    const southCanyonPk  = alpineMassif(x, z, -800,  720, 380, 330, 385,  0.52, nLarge, nSpur);
    const northCanyonPk  = alpineMassif(x, z, -900, -150, 340, 300, 355, -0.36, nLarge, nSpur);
    const midNorthSpur   = alpineMassif(x, z, -280, -540, 320, 270, 340,  0.65, nSpur,  nLarge);
    const midSouthSpur   = alpineMassif(x, z, -180,  640, 345, 295, 345, -0.52, nLarge, nSpur);
    h += canyonClear * (
      northCathedral + twinPeakNorth + twinPeakSouth + seMassif +
      southCanyonPk + northCanyonPk + midNorthSpur + midSouthSpur
    );

    // Carve open bay waters while keeping outer alpine massifs towering cleanly behind RWY 07.
    h = M.lerp(h, -18, inBay * 0.94);

    // 4. Rugged craggy coastal basalt headland for RWY 07 (100% flat runway core, organic rocky shoreline, approach clear).
    const shoreWarpA = (fbm2(x * 0.011 + 3.1, z * 0.011 - 1.7, 3) - 0.5) * 40;
    const shoreWarpB = (fbm2(x * 0.025 - 2.4, z * 0.025 + 4.3, 2) - 0.5) * 16;
    const coreMetric = Math.pow(Math.abs(local.along) / 316, 6) + Math.pow(Math.abs(local.across - 12) / 86, 6);
    const coreFlat = 1 - M.smoothstep(0.55, 1.05, coreMetric);

    const outerAlong = (Math.abs(local.along) + shoreWarpA) / 364;
    const outerAcross = (Math.abs(local.across - 12) + shoreWarpA * 0.50 + shoreWarpB) / 122;
    const outerMetric = Math.pow(Math.max(0, outerAlong), 4) + Math.pow(Math.max(0, outerAcross), 4);
    const outerBlend = 1 - M.smoothstep(0.52, 1.32, outerMetric);
    if (outerBlend > 0.001) {
      // Suppress rocky bluff crags strictly along the RWY 07 approach centerline so short-final flare never clips rock!
      const appCenterGuard = local.along < -250 ? M.smoothstep(38, 76, Math.abs(local.across)) : 1.0;
      const bluffCrag = (ridgeFbm(x * 0.022 + 1.2, z * 0.022 - 0.9, 3) - 0.42) * 7.5 * (1 - coreFlat) * appCenterGuard;
      const targetH = Math.min(r.elevation + Math.max(bluffCrag, -4.5) * outerBlend, r.elevation + 3.0 * appCenterGuard);
      h = M.lerp(h, targetH, outerBlend);
      if (coreFlat > 0.001) h = M.lerp(h, r.elevation, coreFlat);
    }

    // Strictly guarantee clear final approach corridor over bay up to western RWY 07 embankment (prevents autopilot clip).
    if (local.along < -290 && local.along > -980 && Math.abs(local.across) < 160) {
      const appFade = (1 - M.smoothstep(75, 160, Math.abs(local.across))) *
        M.smoothstep(-980, -760, local.along) * (1 - M.smoothstep(-345, -290, local.along));
      h = M.lerp(h, -16, appFade);
    }

    return h;
  }

  let heightfieldCache = null;

  function ensureHeightfield() {
    if (heightfieldCache) return heightfieldCache;

    const W = CFG.WORLD;
    const nx = W.gridX;
    const nz = W.gridZ;
    const stride = nx + 1;
    const count = (nx + 1) * (nz + 1);
    const dx = (W.maxX - W.minX) / nx;
    const dz = (W.maxZ - W.minZ) / nz;

    const heights = new Float32Array(count);
    const protect = new Float32Array(count);
    const erosionMap = new Float32Array(count);

    for (let iz = 0; iz <= nz; iz++) {
      const z = W.minZ + iz * dz;
      for (let ix = 0; ix <= nx; ix++) {
        const x = W.minX + ix * dx;
        const idx = iz * stride + ix;
        const h = sampleAnalyticHeight(x, z);
        heights[idx] = h;
        protect[idx] = computeErosionMask(x, z, h);
      }
    }

    // Pass 1: Hydraulic droplet erosion (32,000 droplets carve branching alpine couloirs & alluvial scree fans).
    let seed = 20261221;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    const droplets = 32000;
    const maxSteps = 54;
    const inertia = 0.36;
    const capFactor = 5.2;
    const erodeRate = 0.22;
    const depositRate = 0.28;
    const evapRate = 0.022;
    const gravity = 4.0;

    for (let d = 0; d < droplets; d++) {
      let px = 2 + rand() * (nx - 4);
      let pz = 2 + rand() * (nz - 4);
      const startIdx = (pz | 0) * stride + (px | 0);
      if (protect[startIdx] < 0.22 || heights[startIdx] < 22) continue;

      let dirX = 0;
      let dirZ = 0;
      let speed = 1.0;
      let water = 1.0;
      let sediment = 0.0;

      for (let step = 0; step < maxSteps; step++) {
        const ix = px | 0;
        const iz = pz | 0;
        if (ix < 1 || ix >= nx - 1 || iz < 1 || iz >= nz - 1) break;

        const fx = px - ix;
        const fz = pz - iz;
        const i00 = iz * stride + ix;
        const i10 = i00 + 1;
        const i01 = i00 + stride;
        const i11 = i01 + 1;

        const h00 = heights[i00], h10 = heights[i10];
        const h01 = heights[i01], h11 = heights[i11];

        const gx = (h10 - h00) * (1 - fz) + (h11 - h01) * fz;
        const gz = (h01 - h00) * (1 - fx) + (h11 - h10) * fx;
        const oldH = h00 * (1 - fx) * (1 - fz) + h10 * fx * (1 - fz) + h01 * (1 - fx) * fz + h11 * fx * fz;

        dirX = dirX * inertia - gx * (1 - inertia);
        dirZ = dirZ * inertia - gz * (1 - inertia);
        const len = Math.hypot(dirX, dirZ);
        if (len < 1e-4) break;
        dirX /= len;
        dirZ /= len;

        const npx = px + dirX;
        const npz = pz + dirZ;
        if (npx < 1 || npx >= nx - 1 || npz < 1 || npz >= nz - 1) break;

        const nix = npx | 0;
        const niz = npz | 0;
        const nfx = npx - nix;
        const nfz = npz - niz;
        const n00 = niz * stride + nix;
        const newH =
          heights[n00] * (1 - nfx) * (1 - nfz) +
          heights[n00 + 1] * nfx * (1 - nfz) +
          heights[n00 + stride] * (1 - nfx) * nfz +
          heights[n00 + stride + 1] * nfx * nfz;

        const dH = newH - oldH;
        const cap = Math.max(-dH * speed * water * capFactor, 0.04);

        const w00 = (1 - fx) * (1 - fz);
        const w10 = fx * (1 - fz);
        const w01 = (1 - fx) * fz;
        const w11 = fx * fz;

        if (sediment > cap || dH > 0) {
          const deposit = dH > 0 ? Math.min(dH, sediment) : (sediment - cap) * depositRate;
          sediment -= deposit;
          const d00 = deposit * w00 * protect[i00];
          const d10 = deposit * w10 * protect[i10];
          const d01 = deposit * w01 * protect[i01];
          const d11 = deposit * w11 * protect[i11];
          heights[i00] += d00; heights[i10] += d10; heights[i01] += d01; heights[i11] += d11;
          erosionMap[i00] += d00; erosionMap[i10] += d10; erosionMap[i01] += d01; erosionMap[i11] += d11;
        } else {
          const erode = Math.min((cap - sediment) * erodeRate, -dH);
          sediment += erode;
          const eCore = erode * 0.36;
          const eCard = erode * 0.11;
          const eDiag = erode * 0.05;
          const e00 = eCore * w00 * protect[i00];
          const e10 = eCore * w10 * protect[i10];
          const e01 = eCore * w01 * protect[i01];
          const e11 = eCore * w11 * protect[i11];
          heights[i00] -= e00; heights[i10] -= e10; heights[i01] -= e01; heights[i11] -= e11;
          erosionMap[i00] -= e00; erosionMap[i10] -= e10; erosionMap[i01] -= e01; erosionMap[i11] -= e11;

          const cx = (px + 0.5) | 0;
          const cz = (pz + 0.5) | 0;
          if (cx > 1 && cx < nx - 1 && cz > 1 && cz < nz - 1) {
            const cIdx = cz * stride + cx;
            let ni = cIdx - 1; let ew = eCard * protect[ni]; heights[ni] -= ew; erosionMap[ni] -= ew;
            ni = cIdx + 1; ew = eCard * protect[ni]; heights[ni] -= ew; erosionMap[ni] -= ew;
            ni = cIdx - stride; ew = eCard * protect[ni]; heights[ni] -= ew; erosionMap[ni] -= ew;
            ni = cIdx + stride; ew = eCard * protect[ni]; heights[ni] -= ew; erosionMap[ni] -= ew;
            ni = cIdx - stride - 1; ew = eDiag * protect[ni]; heights[ni] -= ew; erosionMap[ni] -= ew;
            ni = cIdx - stride + 1; ew = eDiag * protect[ni]; heights[ni] -= ew; erosionMap[ni] -= ew;
            ni = cIdx + stride - 1; ew = eDiag * protect[ni]; heights[ni] -= ew; erosionMap[ni] -= ew;
            ni = cIdx + stride + 1; ew = eDiag * protect[ni]; heights[ni] -= ew; erosionMap[ni] -= ew;
          }
        }

        speed = Math.sqrt(Math.max(speed * speed - dH * gravity, 0.25));
        water *= (1 - evapRate);
        px = npx;
        pz = npz;
        if (heights[n00] < 1.5 || protect[n00] < 0.05) break;
      }
    }

    // Pass 2: Thermal talus relaxation (4 passes build natural scree aprons & eliminate single-cell spikes).
    const talusThresh = 8.4;
    for (let pass = 0; pass < 4; pass++) {
      for (let iz = 1; iz < nz; iz++) {
        for (let ix = 1; ix < nx; ix++) {
          const idx = iz * stride + ix;
          const pm = protect[idx];
          if (pm < 0.12) continue;
          const h = heights[idx];
          let maxDiff = 0;
          let lowIdx = -1;
          let diff = h - heights[idx - 1]; if (diff > maxDiff) { maxDiff = diff; lowIdx = idx - 1; }
          diff = h - heights[idx + 1]; if (diff > maxDiff) { maxDiff = diff; lowIdx = idx + 1; }
          diff = h - heights[idx - stride]; if (diff > maxDiff) { maxDiff = diff; lowIdx = idx - stride; }
          diff = h - heights[idx + stride]; if (diff > maxDiff) { maxDiff = diff; lowIdx = idx + stride; }
          if (maxDiff > talusThresh && lowIdx >= 0 && protect[lowIdx] > 0.12) {
            const move = (maxDiff - talusThresh) * 0.24 * pm * protect[lowIdx];
            heights[idx] -= move;
            heights[lowIdx] += move;
            erosionMap[lowIdx] += move * 0.90;
          }
        }
      }
    }

    // Pass 3: Bake RGBA8 WorldMap (R = soft raymarched sun shadow, G = 8-dir horizon skyAO, B = normHeight, A = snowTrap).
    const worldMapData = new Uint8Array(count * 4);
    const sun = CFG.SUN_DIR;
    const sunHoriz = Math.hypot(sun[0], sun[2]) || 1;
    const sStepX = (sun[0] / sunHoriz) / dx;
    const sStepZ = (sun[2] / sunHoriz) / dz;
    const sunTan = sun[1] / sunHoriz;

    const aoDirs = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707],
    ];
    const aoRadii = [3, 9, 20];

    for (let iz = 0; iz <= nz; iz++) {
      for (let ix = 0; ix <= nx; ix++) {
        const idx = iz * stride + ix;
        const h0 = Math.max(heights[idx], 0);

        // Adaptive raymarch toward golden-hour sun for crisp-yet-soft alpine mountain cast shadows.
        let minClear = 1.0;
        let distM = 12.0;
        for (let step = 0; step < 28; step++) {
          const rx = ix + sStepX * distM;
          const rz = iz + sStepZ * distM;
          if (rx < 0 || rx >= nx || rz < 0 || rz >= nz) break;
          const rix = rx | 0;
          const riz = rz | 0;
          const rfx = rx - rix;
          const rfz = rz - riz;
          const ri0 = riz * stride + rix;
          const sh =
            heights[ri0] * (1 - rfx) * (1 - rfz) +
            heights[ri0 + 1] * rfx * (1 - rfz) +
            heights[ri0 + stride] * (1 - rfx) * rfz +
            heights[ri0 + stride + 1] * rfx * rfz;
          const rayY = h0 + distM * sunTan;
          const margin = (rayY - sh) / (distM * 0.08 + 4.5);
          if (margin < minClear) {
            minClear = margin;
            if (minClear <= -0.5) break;
          }
          distM += 12.0 + step * 3.8;
        }
        const sunVis = M.smoothstep(-0.32, 0.65, minClear);

        // 8-direction multi-radius horizon Sky-AO (deepens valleys/cirques, opens high crests).
        let occSum = 0;
        for (let d = 0; d < 8; d++) {
          let maxSlope = 0;
          for (let ri = 0; ri < 3; ri++) {
            const rad = aoRadii[ri];
            const ax = Math.min(nx, Math.max(0, (ix + aoDirs[d][0] * rad + 0.5) | 0));
            const az = Math.min(nz, Math.max(0, (iz + aoDirs[d][1] * rad + 0.5) | 0));
            const dh = heights[az * stride + ax] - h0;
            if (dh > 0) {
              const sl = dh / (rad * 7.6);
              if (sl > maxSlope) maxSlope = sl;
            }
          }
          occSum += Math.atan(maxSlope * 1.15) / (Math.PI * 0.5);
        }
        const skyAO = M.clamp(1.0 - (occSum / 8.0) * 0.90, 0.24, 1.0);
        const normH = M.clamp((heights[idx] + 30.0) / 620.0, 0.0, 1.0);
        const snowTrap = M.clamp(0.48 - erosionMap[idx] * 0.085 + (1.0 - skyAO) * 0.36, 0.0, 1.0);

        const o = idx * 4;
        worldMapData[o + 0] = Math.round(sunVis * 255);
        worldMapData[o + 1] = Math.round(skyAO * 255);
        worldMapData[o + 2] = Math.round(normH * 255);
        worldMapData[o + 3] = Math.round(snowTrap * 255);
      }
    }

    heightfieldCache = {
      minX: W.minX, maxX: W.maxX, minZ: W.minZ, maxZ: W.maxZ,
      nx, nz, stride, dx, dz, heights, erosionMap,
      worldMap: { width: nx + 1, height: nz + 1, data: worldMapData },
    };
    return heightfieldCache;
  }

  function getWorldMap() {
    return ensureHeightfield().worldMap;
  }

  function sampleTerrainHeight(x, z) {
    const hf = ensureHeightfield();
    if (x < hf.minX || x > hf.maxX || z < hf.minZ || z > hf.maxZ) {
      return sampleAnalyticHeight(x, z);
    }
    const gx = (x - hf.minX) / hf.dx;
    const gz = (z - hf.minZ) / hf.dz;
    const ix = Math.min(hf.nx - 1, Math.max(0, gx | 0));
    const iz = Math.min(hf.nz - 1, Math.max(0, gz | 0));
    const fx = gx - ix;
    const fz = gz - iz;
    const i00 = iz * hf.stride + ix;
    const h00 = hf.heights[i00];
    const h10 = hf.heights[i00 + 1];
    const h01 = hf.heights[i00 + hf.stride];
    const h11 = hf.heights[i00 + hf.stride + 1];
    return h00 * (1 - fx) * (1 - fz) + h10 * fx * (1 - fz) + h01 * (1 - fx) * fz + h11 * fx * fz;
  }

  function sampleErosionAt(x, z) {
    const hf = ensureHeightfield();
    if (x < hf.minX || x > hf.maxX || z < hf.minZ || z > hf.maxZ) return 0;
    const ix = Math.min(hf.nx, Math.max(0, Math.round((x - hf.minX) / hf.dx)));
    const iz = Math.min(hf.nz, Math.max(0, Math.round((z - hf.minZ) / hf.dz)));
    return hf.erosionMap[iz * hf.stride + ix];
  }

  function sampleTerrainNormal(x, z) {
    const eps = 3.2;
    const hL = sampleTerrainHeight(x - eps, z);
    const hR = sampleTerrainHeight(x + eps, z);
    const hD = sampleTerrainHeight(x, z - eps);
    const hU = sampleTerrainHeight(x, z + eps);
    return M.vec3Norm([hL - hR, 2 * eps, hD - hU]);
  }

  function isOnRunway(x, z) {
    const local = worldToRunwayLocal(x, z);
    const r = CFG.RUNWAY;
    const halfL = r.length * 0.5;
    const halfW = r.width * 0.5;
    return {
      onDeck: local.along >= -halfL - 48 && local.along <= halfL + 36 && Math.abs(local.across) <= halfW + 14,
      onAsphalt: Math.abs(local.along) <= halfL && Math.abs(local.across) <= halfW,
      along: local.along,
      across: local.across,
      distToThreshold: local.along + halfL,
    };
  }

  // Build 4 seamless Uint16 terrain chunks (2x2 of 220x160 = 35,581 verts/chunk -> smooth ~7.5m resolution).
  function buildTerrainMesh() {
    const hf = ensureHeightfield();
    const { nx, nz, stride, dx, dz, heights, erosionMap, minX, minZ } = hf;
    const midX = nx >> 1;
    const midZ = nz >> 1;

    function buildChunk(ixStart, ixEnd, izStart, izEnd) {
      const cNx = ixEnd - ixStart;
      const cNz = izEnd - izStart;
      const cStride = cNx + 1;
      const verts = new Float32Array((cNx + 1) * (cNz + 1) * 9);
      const indices = new Uint16Array(cNx * cNz * 6);

      let vi = 0;
      for (let iz = izStart; iz <= izEnd; iz++) {
        const z = minZ + iz * dz;
        const iz0 = Math.max(0, iz - 1), iz1 = Math.min(nz, iz + 1);
        const iz2a = Math.max(0, iz - 2), iz2b = Math.min(nz, iz + 2);
        const iz5a = Math.max(0, iz - 5), iz5b = Math.min(nz, iz + 5);

        for (let ix = ixStart; ix <= ixEnd; ix++) {
          const x = minX + ix * dx;
          const ix0 = Math.max(0, ix - 1), ix1 = Math.min(nx, ix + 1);
          const ix2a = Math.max(0, ix - 2), ix2b = Math.min(nx, ix + 2);
          const ix5a = Math.max(0, ix - 5), ix5b = Math.min(nx, ix + 5);

          const idx = iz * stride + ix;
          const y = heights[idx];
          const hL = heights[iz * stride + ix0];
          const hR = heights[iz * stride + ix1];
          const hD = heights[iz0 * stride + ix];
          const hU = heights[iz1 * stride + ix];

          const norm = M.vec3Norm([
            (hL - hR) / ((ix1 - ix0) * dx),
            1.0,
            (hD - hU) / ((iz1 - iz0) * dz),
          ]);

          const avg1 = (hL + hR + hD + hU) * 0.25;
          const avg2 = (
            heights[iz * stride + ix2a] + heights[iz * stride + ix2b] +
            heights[iz2a * stride + ix] + heights[iz2b * stride + ix]
          ) * 0.25;
          const avg5 = (
            heights[iz * stride + ix5a] + heights[iz * stride + ix5b] +
            heights[iz5a * stride + ix] + heights[iz5b * stride + ix]
          ) * 0.25;
          const lap = (y - avg1) * 0.42 + (y - avg2) * 0.36 + (y - avg5) * 0.22;
          const ridgeConvexity = M.clamp(0.5 + lap * 0.048, 0, 1);

          const eVal = erosionMap[idx];
          const erosionSignal = M.clamp(0.5 + eVal * 0.11, 0, 1);
          const gullyDark = M.clamp(-eVal * 0.06, 0, 0.26);
          const cavityAO = M.clamp(0.46 + ridgeConvexity * 0.44 + M.smoothstep(0, 220, y) * 0.14 - gullyDark, 0.28, 1.0);

          verts[vi++] = x; verts[vi++] = y; verts[vi++] = z;
          verts[vi++] = norm[0]; verts[vi++] = norm[1]; verts[vi++] = norm[2];
          verts[vi++] = ridgeConvexity; verts[vi++] = erosionSignal; verts[vi++] = cavityAO;
        }
      }

      let ii = 0;
      for (let iz = 0; iz < cNz; iz++) {
        for (let ix = 0; ix < cNx; ix++) {
          const a = iz * cStride + ix;
          const b = a + 1;
          const c = a + cStride;
          const d = c + 1;
          indices[ii++] = a; indices[ii++] = c; indices[ii++] = b;
          indices[ii++] = b; indices[ii++] = c; indices[ii++] = d;
        }
      }
      return { vertices: verts, indices, indexCount: indices.length };
    }

    return {
      chunks: [
        buildChunk(0, midX, 0, midZ),
        buildChunk(midX, nx, 0, midZ),
        buildChunk(0, midX, midZ, nz),
        buildChunk(midX, nx, midZ, nz),
      ],
    };
  }

  // 1:1 exact terrain-aligned bathymetry water mesh split into 2 Uint16 chunks (eliminates coastal clipping triangles!).
  function buildWaterMesh() {
    const hf = ensureHeightfield();
    const { nx, nz, stride, dx, dz, heights, minX, minZ, maxX, maxZ } = hf;
    const midX = nx >> 1;

    function cliffHeightAround(ix, iz) {
      let maxH = 0;
      const rad = 7;
      for (let dzOff = -rad; dzOff <= rad; dzOff += rad) {
        const jz = Math.min(nz, Math.max(0, iz + dzOff));
        for (let dxOff = -rad; dxOff <= rad; dxOff += rad) {
          const jx = Math.min(nx, Math.max(0, ix + dxOff));
          const h = heights[jz * stride + jx];
          if (h > maxH) maxH = h;
        }
      }
      return M.clamp(maxH / 180, 0, 1);
    }

    function buildWaterChunk(ixStart, ixEnd, includeSkirt) {
      const cNx = ixEnd - ixStart;
      const remap = new Int32Array((cNx + 1) * (nz + 1));
      remap.fill(-1);
      const vList = [];
      const idxList = [];

      function getVert(ix, iz) {
        const key = iz * (cNx + 1) + (ix - ixStart);
        let id = remap[key];
        if (id >= 0) return id;
        id = vList.length / 5;
        remap[key] = id;
        const gIdx = iz * stride + ix;
        const x = minX + ix * dx;
        const z = minZ + iz * dz;
        const depth = -heights[gIdx];
        const cliff = cliffHeightAround(ix, iz);
        vList.push(x, 0, z, depth, cliff);
        return id;
      }

      for (let iz = 0; iz < nz; iz++) {
        for (let ix = ixStart; ix < ixEnd; ix++) {
          const g00 = iz * stride + ix;
          const d00 = -heights[g00];
          const d10 = -heights[g00 + 1];
          const d01 = -heights[g00 + stride];
          const d11 = -heights[g00 + stride + 1];
          // Skip quads buried deep inside solid mountain/island interiors.
          if (d00 < -3.5 && d10 < -3.5 && d01 < -3.5 && d11 < -3.5) continue;
          const a = getVert(ix, iz);
          const b = getVert(ix + 1, iz);
          const c = getVert(ix, iz + 1);
          const d = getVert(ix + 1, iz + 1);
          idxList.push(a, c, b, b, c, d);
        }
      }

      if (includeSkirt) {
        const o = vList.length / 5;
        const skirtVerts = [
          -5600, 0, -5600, 52, 0,   5600, 0, -5600, 52, 0,   5600, 0,  5600, 52, 0,  -5600, 0,  5600, 52, 0,
           minX, 0,  minZ, 38, 0,   maxX, 0,  minZ, 38, 0,   maxX, 0,  maxZ, 38, 0,   minX, 0,  maxZ, 38, 0,
        ];
        for (let i = 0; i < skirtVerts.length; i++) vList.push(skirtVerts[i]);
        const i0 = o + 4, i1 = o + 5, i2 = o + 6, i3 = o + 7;
        idxList.push(
          o + 0, i0, o + 1,  o + 1, i0, i1,
          o + 1, i1, o + 2,  o + 2, i1, i2,
          o + 2, i2, o + 3,  o + 3, i2, i3,
          o + 3, i3, o + 0,  o + 0, i3, i0
        );
      }

      return {
        vertices: new Float32Array(vList),
        indices: new Uint16Array(idxList),
        indexCount: idxList.length,
      };
    }

    return {
      chunks: [
        buildWaterChunk(0, midX, false),
        buildWaterChunk(midX, nx, true),
      ],
    };
  }

  // 4-tier jagged serrated Alpine Cordilleras (high-resolution domain-warped arêtes & cirques — ZERO smooth cones!).
  function buildFarMountainsMesh() {
    const data = [];
    const rings = [
      { rInner: 1620, rOuter: 2380, baseH: 260, peakAmp: 360, segs: 280, rows: 16, seed: 1.4 },
      { rInner: 2240, rOuter: 3180, baseH: 370, peakAmp: 460, segs: 288, rows: 16, seed: 4.9 },
      { rInner: 3020, rOuter: 4140, baseH: 470, peakAmp: 560, segs: 288, rows: 14, seed: 8.3 },
      { rInner: 3920, rOuter: 5280, baseH: 580, peakAmp: 660, segs: 264, rows: 12, seed: 12.1 },
    ];
    const sunAz = Math.atan2(CFG.SUN_DIR[2], CFG.SUN_DIR[0]);
    const cx = -120, cz = -80;

    function pushV(p, n, conv, erosionSig, ao) {
      data.push(p[0], p[1], p[2], n[0], n[1], n[2], conv, erosionSig, ao);
    }

    for (let ri = 0; ri < rings.length; ri++) {
      const cfg = rings[ri];
      const rows = cfg.rows;
      const segs = cfg.segs;
      const grid = [];

      function sampleFarH(ang, u) {
        // Warped undulating ridge spine position prevents monotonous symmetric roof-line slopes.
        const crestU = 0.44 +
          (fbm2(Math.cos(ang) * 2.1 + cfg.seed, Math.sin(ang) * 2.1 - cfg.seed, 2) - 0.5) * 0.26;
        const distCrest = Math.abs(u - crestU) / Math.max(crestU, 1 - crestU);
        const profile = Math.pow(M.clamp(1 - distCrest, 0, 1), 1.48) *
          M.smoothstep(0.0, 0.14, u) * (1 - M.smoothstep(0.86, 1.0, u));
        const r = M.lerp(cfg.rInner, cfg.rOuter, u);
        const x = cx + Math.cos(ang) * r;
        const z = cz + Math.sin(ang) * r;

        // Open golden sunset valley pass aligned to SUN_DIR so low beams pour cleanly across the fjord bay.
        const dSun = Math.atan2(Math.sin(ang - sunAz), Math.cos(ang - sunAz));
        const absSun = Math.abs(dSun);
        const sunsetPass = 0.34 + 0.66 * M.smoothstep(0.06, 0.30, absSun);

        // Multi-scale domain-warped rotated ridged multifractal creates authentic jagged alpine peaks & serrated spurs!
        const wx = (fbm2(x * 0.0007 + cfg.seed, z * 0.0007 - cfg.seed, 3) - 0.5) * 380;
        const wz = (fbm2(x * 0.0007 - cfg.seed, z * 0.0007 + cfg.seed, 3) - 0.5) * 380;
        const rMain  = ridgeFbm((x + wx) * 0.00125 + cfg.seed, (z + wz) * 0.00125 - cfg.seed, 5);
        const rSpur  = ridgeFbm((x - wz * 0.4) * 0.0036 - cfg.seed, (z + wx * 0.4) * 0.0036 + cfg.seed * 0.7, 4);
        const rCrag  = ridgeFbm(x * 0.0095 + cfg.seed * 1.4, z * 0.0095 - cfg.seed, 3);
        const rNotch = fbm2(x * 0.0019 + cfg.seed * 2.1, z * 0.0019 - cfg.seed, 3);

        // Carve irregular glacial cols & sharp asymmetric jagged alpine summits (zero bulbous cones!).
        const massifMask = M.smoothstep(0.18, 0.80, rNotch);
        const serrated = Math.pow(M.clamp(rMain * 0.52 + rSpur * 0.48, 0, 1.65), 1.38);
        const jaggedTeeth = Math.pow(M.clamp(rCrag, 0, 1.3), 1.45) * 0.52;
        const rawPeak = cfg.baseH * 0.16 + (serrated * (0.58 + massifMask * 0.66) + jaggedTeeth) * cfg.peakAmp;
        const h = -28 + profile * rawPeak * sunsetPass;
        return { x, y: h, z };
      }

      for (let j = 0; j <= rows; j++) {
        const u = j / rows;
        const rowArr = [];
        for (let i = 0; i <= segs; i++) {
          const ang = (i / segs) * Math.PI * 2;
          rowArr.push(sampleFarH(ang, u));
        }
        grid.push(rowArr);
      }

      const norms = [];
      const convs = [];
      for (let j = 0; j <= rows; j++) {
        const nRow = [];
        const cRow = [];
        const j0 = Math.max(0, j - 1);
        const j1 = Math.min(rows, j + 1);
        for (let i = 0; i <= segs; i++) {
          const i0 = (i - 1 + segs) % segs;
          const i1 = (i + 1) % segs;
          const p = grid[j][i];
          const pL = grid[j][i0], pR = grid[j][i1];
          const pD = grid[j0][i], pU = grid[j1][i];
          const tAng = [pR.x - pL.x, pR.y - pL.y, pR.z - pL.z];
          const tRad = [pU.x - pD.x, pU.y - pD.y, pU.z - pD.z];
          let n = M.vec3Norm(M.vec3Cross(tRad, tAng));
          if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
          const avgY = (pL.y + pR.y + pD.y + pU.y) * 0.25;
          const conv = M.clamp(0.5 + (p.y - avgY) * 0.030 + (Math.abs(j - rows * 0.45) < 1.3 ? 0.14 : 0), 0.12, 0.98);
          nRow.push(n);
          cRow.push(conv);
        }
        norms.push(nRow);
        convs.push(cRow);
      }

      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < segs; i++) {
          const a = grid[j][i], b = grid[j][i + 1];
          const c = grid[j + 1][i], d = grid[j + 1][i + 1];
          const na = norms[j][i], nb = norms[j][i + 1], nc = norms[j + 1][i], nd = norms[j + 1][i + 1];
          const ca = convs[j][i], cb = convs[j][i + 1], cc = convs[j + 1][i], cd = convs[j + 1][i + 1];
          const ea = M.clamp(0.5 - (0.52 - ca) * 0.72, 0.16, 0.84);
          const eb = M.clamp(0.5 - (0.52 - cb) * 0.72, 0.16, 0.84);
          const ec = M.clamp(0.5 - (0.52 - cc) * 0.72, 0.16, 0.84);
          const ed = M.clamp(0.5 - (0.52 - cd) * 0.72, 0.16, 0.84);
          const aoA = M.clamp(0.46 + ca * 0.50, 0.36, 1.0);
          const aoB = M.clamp(0.46 + cb * 0.50, 0.36, 1.0);
          const aoC = M.clamp(0.46 + cc * 0.50, 0.36, 1.0);
          const aoD = M.clamp(0.46 + cd * 0.50, 0.36, 1.0);

          pushV([a.x, a.y, a.z], na, ca, ea, aoA);
          pushV([c.x, c.y, c.z], nc, cc, ec, aoC);
          pushV([b.x, b.y, b.z], nb, cb, eb, aoB);

          pushV([b.x, b.y, b.z], nb, cb, eb, aoB);
          pushV([c.x, c.y, c.z], nc, cc, ec, aoC);
          pushV([d.x, d.y, d.z], nd, cd, ed, aoD);
        }
      }
    }

    return { vertices: new Float32Array(data), vertexCount: data.length / 9 };
  }

  function createMeshBuilder() {
    const data = [];
    function pushTri(a, b, c, col) {
      const ab = M.vec3Sub(b, a);
      const ac = M.vec3Sub(c, a);
      const n = M.vec3Norm(M.vec3Cross(ab, ac));
      data.push(
        a[0], a[1], a[2], n[0], n[1], n[2], col[0], col[1], col[2],
        b[0], b[1], b[2], n[0], n[1], n[2], col[0], col[1], col[2],
        c[0], c[1], c[2], n[0], n[1], n[2], col[0], col[1], col[2]
      );
    }
    function pushQuad(a, b, c, d, col) {
      pushTri(a, b, c, col);
      pushTri(a, c, d, col);
    }
    function pushBox(center, right, up, forward, hx, hy, hz, col, topCol) {
      const tc = topCol || col;
      function pt(sx, sy, sz) {
        return [
          center[0] + right[0] * sx * hx + up[0] * sy * hy + forward[0] * sz * hz,
          center[1] + right[1] * sx * hx + up[1] * sy * hy + forward[1] * sz * hz,
          center[2] + right[2] * sx * hx + up[2] * sy * hy + forward[2] * sz * hz,
        ];
      }
      const p000 = pt(-1, -1, -1), p100 = pt(1, -1, -1), p110 = pt(1, 1, -1), p010 = pt(-1, 1, -1);
      const p001 = pt(-1, -1, 1),  p101 = pt(1, -1, 1),  p111 = pt(1, 1, 1),  p011 = pt(-1, 1, 1);
      pushQuad(p010, p110, p111, p011, tc);
      pushQuad(p001, p101, p100, p000, col);
      pushQuad(p001, p101, p111, p011, col);
      pushQuad(p100, p000, p010, p110, col);
      pushQuad(p101, p100, p110, p111, col);
      pushQuad(p000, p001, p011, p010, col);
    }
    return {
      pushTri,
      pushQuad,
      pushBox,
      build: function () {
        return { vertices: new Float32Array(data), vertexCount: data.length / 9 };
      },
    };
  }

  // RWY 07 asphalt deck, markings, weathered hangars, control tower, stanchion lamps, and light halo positions.
  function buildRunwayComplex() {
    const r = CFG.RUNWAY;
    const solid = createMeshBuilder();
    const tarmac = createMeshBuilder();
    const emissive = createMeshBuilder();
    const up = [0, 1, 0];

    function addStrip(a0, a1, c0, c1, yOff, col, builder) {
      const b = builder || tarmac;
      const p0 = runwayLocalToWorld(a0, c0, yOff);
      const p1 = runwayLocalToWorld(a1, c0, yOff);
      const p2 = runwayLocalToWorld(a1, c1, yOff);
      const p3 = runwayLocalToWorld(a0, c1, yOff);
      b.pushQuad(p0, p3, p2, p1, col);
    }

    const halfL = r.length * 0.5;
    const halfW = r.width * 0.5;

    // Graded gravel embankment, concrete shoulder, dark asphalt deck, apron taxiway (shaded by procedural asphalt shader).
    addStrip(-halfL - 22, halfL + 22, -halfW - 12, halfW + 12, 0.08, [0.28, 0.29, 0.28], tarmac);
    addStrip(-halfL - 10, halfL + 10, -halfW - 5.5, halfW + 5.5, 0.15, [0.34, 0.35, 0.36], tarmac);
    addStrip(-halfL, halfL, -halfW, halfW, 0.24, [0.16, 0.17, 0.19], tarmac);
    addStrip(-115, 145, halfW, halfW + 48, 0.22, [0.25, 0.26, 0.29], tarmac);

    const white = [0.89, 0.90, 0.92];
    const yellow = [0.92, 0.74, 0.24];
    addStrip(-halfL + 4, halfL - 4, -halfW + 1.2, -halfW + 2.2, 0.30, white, tarmac);
    addStrip(-halfL + 4, halfL - 4, halfW - 2.2, halfW - 1.2, 0.30, white, tarmac);

    // Threshold piano keys at both ends.
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const c = i * 4.5;
      addStrip(-halfL + 8, -halfL + 32, c - 1.3, c + 1.3, 0.32, white, tarmac);
      addStrip(halfL - 32, halfL - 8, c - 1.3, c + 1.3, 0.32, white, tarmac);
    }

    // Touchdown aiming point blocks & darkened rubber tire skid zone.
    addStrip(-halfL + 70, -halfL + 165, -9.8, 9.8, 0.27, [0.10, 0.105, 0.12], tarmac);
    addStrip(-halfL + 78, -halfL + 112, -10.5, -5.8, 0.32, white, tarmac);
    addStrip(-halfL + 78, -halfL + 112, 5.8, 10.5, 0.32, white, tarmac);

    // Painted "07" digits near threshold.
    const numA = -halfL + 44;
    addStrip(numA, numA + 15, -8.8, -7.1, 0.32, white, tarmac);
    addStrip(numA, numA + 15, -3.4, -1.7, 0.32, white, tarmac);
    addStrip(numA, numA + 2.1, -8.8, -1.7, 0.32, white, tarmac);
    addStrip(numA + 12.9, numA + 15, -8.8, -1.7, 0.32, white, tarmac);
    addStrip(numA + 12.9, numA + 15, 1.8, 8.9, 0.32, white, tarmac);
    addStrip(numA, numA + 15, 7.0, 8.9, 0.32, white, tarmac);

    // Dashed centerline.
    for (let a = -halfL + 68; a < halfL - 48; a += 30) {
      addStrip(a, a + 15, -0.7, 0.7, 0.31, white, tarmac);
    }

    // Yellow apron lead-in line.
    addStrip(-10, 45, halfW - 1, halfW + 32, 0.28, yellow, tarmac);

    // Control Tower on South-East apron (grounded concrete plinth, shaft, dark reflective cab, snow-dusted roof).
    const towerBase = runwayLocalToWorld(35, halfW + 34, 0.2);
    solid.pushBox([towerBase[0], towerBase[1] + 0.8, towerBase[2]], r.right, up, r.dir, 6.2, 0.8, 6.2, [0.25, 0.27, 0.31]);
    solid.pushBox([towerBase[0], towerBase[1] + 9.4, towerBase[2]], r.right, up, r.dir, 4.6, 8.6, 4.6, [0.54, 0.57, 0.62], [0.36, 0.40, 0.46]);
    solid.pushBox([towerBase[0], towerBase[1] + 18.2, towerBase[2]], r.right, up, r.dir, 6.1, 0.85, 6.1, [0.28, 0.32, 0.38]);
    solid.pushBox([towerBase[0], towerBase[1] + 20.7, towerBase[2]], r.right, up, r.dir, 6.4, 2.0, 6.4, [0.12, 0.22, 0.32], [0.20, 0.26, 0.34]);
    emissive.pushBox([towerBase[0], towerBase[1] + 20.1, towerBase[2]], r.right, up, r.dir, 6.52, 0.26, 6.52, [0.98, 0.74, 0.38]);
    solid.pushBox([towerBase[0], towerBase[1] + 23.4, towerBase[2]], r.right, up, r.dir, 7.6, 0.65, 7.6, [0.22, 0.26, 0.32], [0.78, 0.82, 0.88]);
    emissive.pushBox([towerBase[0], towerBase[1] + 25.4, towerBase[2]], r.right, up, r.dir, 0.34, 0.55, 0.34, [1.0, 0.24, 0.16]);

    // Twin alpine hangars beside apron (concrete plinth, steel walls, snow-dusted pitched roof, recessed doors).
    const hangarOffsets = [-46, 98];
    for (let i = 0; i < hangarOffsets.length; i++) {
      const hPos = runwayLocalToWorld(hangarOffsets[i], halfW + 40, 0.2);
      solid.pushBox([hPos[0], hPos[1] + 0.9, hPos[2]], r.right, up, r.dir, 14.2, 0.9, 19.8, [0.26, 0.28, 0.32]);
      solid.pushBox([hPos[0], hPos[1] + 5.6, hPos[2]], r.right, up, r.dir, 13.4, 4.7, 19.0, [0.48, 0.52, 0.58], [0.22, 0.26, 0.32]);
      solid.pushBox([hPos[0], hPos[1] + 10.9, hPos[2]], r.right, up, r.dir, 14.3, 0.7, 19.9, [0.18, 0.22, 0.28], [0.76, 0.80, 0.86]);
      solid.pushBox([hPos[0], hPos[1] + 12.0, hPos[2]], r.right, up, r.dir, 9.0, 0.6, 18.8, [0.22, 0.26, 0.34], [0.80, 0.84, 0.90]);
      solid.pushBox([hPos[0] - r.right[0] * 13.5, hPos[1] + 3.5, hPos[2] - r.right[2] * 13.5], r.right, up, r.dir, 0.20, 3.1, 12.2, [0.15, 0.18, 0.24]);
      emissive.pushBox([hPos[0] - r.right[0] * 13.7, hPos[1] + 6.7, hPos[2] - r.right[2] * 13.7], r.right, up, r.dir, 0.16, 0.34, 11.6, [0.98, 0.74, 0.36]);
    }

    // Collect world light positions for additive radial optical halos in renderer.
    const lightHalos = [];

    // Grounded runway edge lamp stanchions + compact crisp bulbs + halo anchors.
    for (let a = -halfL + 12; a <= halfL - 12; a += 44) {
      const isEnd = a > halfL - 130;
      const col = isEnd ? [1.0, 0.72, 0.24] : [1.0, 0.94, 0.78];
      for (const side of [-1, 1]) {
        const c = side * (halfW + 1.8);
        const post = runwayLocalToWorld(a, c, 0.42);
        const bulb = runwayLocalToWorld(a, c, 0.76);
        solid.pushBox(post, r.right, up, r.dir, 0.14, 0.34, 0.14, [0.16, 0.18, 0.22]);
        emissive.pushBox(bulb, r.right, up, r.dir, 0.18, 0.18, 0.18, col);
        lightHalos.push({ pos: bulb, col, size: 2.6 });
      }
    }

    // Compact green threshold lamps across RWY 07 entry.
    for (let c = -halfW + 4; c <= halfW - 4; c += 7.5) {
      const post = runwayLocalToWorld(-halfL - 1.2, c, 0.35);
      const bulb = runwayLocalToWorld(-halfL - 1.2, c, 0.62);
      solid.pushBox(post, r.right, up, r.dir, 0.12, 0.26, 0.12, [0.16, 0.18, 0.22]);
      emissive.pushBox(bulb, r.right, up, r.dir, 0.18, 0.16, 0.18, [0.24, 0.94, 0.52]);
      lightHalos.push({ pos: bulb, col: [0.24, 1.0, 0.56], size: 2.4 });
    }

    // Approach lead-in light bars over western embankment.
    for (let k = 1; k <= 5; k++) {
      const a = -halfL - k * 26;
      const p = runwayLocalToWorld(a, 0, -k * 0.4 + 0.35);
      emissive.pushBox(p, r.right, up, r.dir, 1.05, 0.20, 0.22, [1.0, 0.88, 0.62]);
      lightHalos.push({ pos: p, col: [1.0, 0.88, 0.60], size: 3.4 });
    }

    // Tower red beacon halo.
    lightHalos.push({ pos: [towerBase[0], towerBase[1] + 25.4, towerBase[2]], col: [1.0, 0.22, 0.14], size: 4.0 });

    // PAPI 4-lamp housings (left of touchdown zone; dynamic Red/White lenses + halos in renderer).
    const papiPositions = [];
    for (let i = 0; i < 4; i++) {
      const hp = runwayLocalToWorld(-halfL + 68, -halfW - 6.5 - i * 3.2, 0.48);
      solid.pushBox(hp, r.right, up, r.dir, 0.72, 0.34, 0.72, [0.15, 0.17, 0.20]);
      papiPositions.push(runwayLocalToWorld(-halfL + 68, -halfW - 6.5 - i * 3.2, 0.76));
    }

    return {
      tarmacMesh: tarmac.build(),
      solidMesh: solid.build(),
      emissiveMesh: emissive.build(),
      papiPositions,
      lightHalos,
    };
  }

  // Deterministic procedural 512x512 RGBA foliage atlas (2x2 alpine tree species, zero cones!).
  function buildFoliageAtlasCanvas() {
    const size = 512;
    const half = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    let seed = 88421;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    function drawTwigCluster(cx, cy, len, dirX, droopY, rgbDark, rgbLight, snowAmt) {
      const steps = 6 + ((rand() * 4) | 0);
      for (let s = 0; s < steps; s++) {
        const t = s / (steps - 1);
        const bx = cx + dirX * len * t + (rand() - 0.5) * 5;
        const by = cy + droopY * t * t * len + (rand() - 0.5) * 4;
        const spread = (1 - t * 0.45) * (9 + rand() * 8);
        const needles = 5 + ((rand() * 4) | 0);
        for (let k = 0; k < needles; k++) {
          const ang = (rand() - 0.5) * 2.5 + (dirX > 0 ? 0.28 : Math.PI - 0.28);
          const nl = spread * (0.55 + rand() * 0.65);
          const nx = bx + Math.cos(ang) * nl;
          const ny = by + Math.sin(ang) * nl + 3.0;
          const shade = t * 0.55 + rand() * 0.45;
          const r = Math.round(M.lerp(rgbDark[0], rgbLight[0], shade));
          const g = Math.round(M.lerp(rgbDark[1], rgbLight[1], shade));
          const b = Math.round(M.lerp(rgbDark[2], rgbLight[2], shade));
          ctx.strokeStyle = `rgb(${r},${g},${b})`;
          ctx.lineWidth = 2.0 + rand() * 2.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(nx, ny);
          ctx.stroke();
        }
        if (snowAmt > 0.05 && rand() < snowAmt) {
          const sr = 3.5 + rand() * 5.0 * (1 - t * 0.35);
          ctx.fillStyle = rand() < 0.35 ? 'rgb(206,216,232)' : 'rgb(234,238,244)';
          ctx.beginPath();
          ctx.ellipse(bx, by - 3.2, sr * 1.35, sr * 0.66, dirX * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    function paintTreeTile(ox, oy, spec) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, half, half);
      ctx.clip();

      const cx = ox + half * 0.5;
      const baseY = oy + half - 6;
      const topY = oy + 14 + rand() * 14;
      const trunkH = baseY - topY;

      const bend = (rand() - 0.5) * 14;
      ctx.strokeStyle = spec.bark;
      ctx.lineWidth = spec.trunkW;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, baseY);
      ctx.quadraticCurveTo(cx + bend, oy + half * 0.55, cx + bend * 0.4, topY + 26);
      ctx.stroke();

      const tiers = spec.tiers;
      for (let i = 0; i < tiers; i++) {
        const u = i / (tiers - 1);
        if (u < spec.bareTrunkRatio) continue;
        // Skip occasional mid-height whorls to create natural wind-carved sky gaps (breaks symmetrical Christmas-tree shape!).
        if (u > 0.25 && u < 0.82 && rand() < spec.gapChance) continue;
        const ty = baseY - u * trunkH * 0.90 - 8 + (rand() - 0.5) * 10;
        const tx = cx + bend * (1 - Math.abs(u - 0.5) * 2) * 0.75;
        const env = Math.pow(1 - u * 0.86, spec.taperPow) * (0.58 + 0.52 * Math.sin(u * Math.PI * 0.92 + 0.35));
        const asymL = 0.42 + rand() * 0.95;
        const asymR = 0.42 + rand() * 0.95;
        const bLen = spec.maxW * env;

        drawTwigCluster(tx - 2, ty, bLen * asymL, -1, spec.droop + rand() * 0.28, spec.dark, spec.light, spec.snow * (0.45 + u * 0.55));
        drawTwigCluster(tx + 2, ty + (rand() - 0.5) * 10, bLen * asymR, 1, spec.droop + rand() * 0.28, spec.dark, spec.light, spec.snow * (0.45 + u * 0.55));
        drawTwigCluster(tx, ty + 3, bLen * 0.46 * (0.5 + rand() * 0.7), rand() < 0.5 ? -0.5 : 0.5, 0.35, spec.dark, spec.mid, spec.snow * 0.65);
      }

      drawTwigCluster(cx + bend * 0.5, topY + 20, 18 + rand() * 10, -0.45, -0.25, spec.mid, spec.light, spec.snow * 0.85);
      drawTwigCluster(cx + bend * 0.5, topY + 22, 16 + rand() * 10,  0.45, -0.25, spec.mid, spec.light, spec.snow * 0.85);
      ctx.restore();
    }

    // 0: Wind-Sculpted Alpine Norway Spruce (lush deep emerald-pine with sunlit tips & organic branch gaps)
    paintTreeTile(0, 0, {
      bark: '#422d20', trunkW: 8, tiers: 19, bareTrunkRatio: 0.14, taperPow: 0.62, maxW: 96, droop: 0.38, gapChance: 0.20,
      dark: [26, 58, 42], mid: [48, 92, 56], light: [88, 134, 72], snow: 0.14,
    });
    // 1: Old-Growth Alpine Scots/Mountain Pine (tall bare reddish trunk, broad asymmetrical wind-blown umbrella crown!)
    paintTreeTile(half, 0, {
      bark: '#68402a', trunkW: 10, tiers: 15, bareTrunkRatio: 0.40, taperPow: 0.28, maxW: 108, droop: 0.16, gapChance: 0.24,
      dark: [32, 66, 44], mid: [58, 102, 58], light: [104, 146, 74], snow: 0.06,
    });
    // 2: Sunlit Golden-Hour Alpine Larch (luminous golden-amber needles catching sunset glow)
    paintTreeTile(0, half, {
      bark: '#523826', trunkW: 8, tiers: 17, bareTrunkRatio: 0.18, taperPow: 0.56, maxW: 94, droop: 0.32, gapChance: 0.22,
      dark: [96, 74, 26], mid: [164, 122, 42], light: [228, 174, 68], snow: 0.05,
    });
    // 3: Snow-Dusted Subalpine Spruce (irregular frost-laden boughs for upper treeline stands)
    paintTreeTile(half, half, {
      bark: '#382a22', trunkW: 8, tiers: 18, bareTrunkRatio: 0.10, taperPow: 0.60, maxW: 98, droop: 0.44, gapChance: 0.18,
      dark: [28, 56, 48], mid: [50, 88, 70], light: [88, 122, 98], snow: 0.72,
    });

    return canvas;
  }

  // Ecological clustered alpha-cutout conifer forest (pos3, norm3, [u, v, tint]) — ZERO cones, ZERO uniform rows!
  function buildForestMesh() {
    const data = [];
    const W = CFG.WORLD;
    let seed = 202612;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    function pushVert(p, n, u, v, tint) {
      data.push(p[0], p[1], p[2], n[0], n[1], n[2], u, v, tint);
    }

    function pushCard(p0, p1, p2, p3, n, u0, v0, u1, v1, tint) {
      pushVert(p0, n, u0, v1, tint);
      pushVert(p1, n, u1, v1, tint);
      pushVert(p2, n, u1, v0, tint);
      pushVert(p0, n, u0, v1, tint);
      pushVert(p2, n, u1, v0, tint);
      pushVert(p3, n, u0, v0, tint);
    }

    let placed = 0;
    const maxTrees = 4600;

    function addOrganicTree(x, y, z, hScale, wScale, tileIdx, tint, yaw, leanX, leanZ) {
      const col = tileIdx & 1;
      const row = (tileIdx >> 1) & 1;
      const u0 = col * 0.5 + 0.01;
      const u1 = col * 0.5 + 0.49;
      const v0 = row * 0.5 + 0.01;
      const v1 = row * 0.5 + 0.49;

      const baseY = y - 1.5;
      const topX = x + leanX * hScale;
      const topY = baseY + hScale;
      const topZ = z + leanZ * hScale;

      for (let k = 0; k < 3; k++) {
        const ang = yaw + k * (Math.PI / 3);
        const dx = Math.cos(ang) * wScale * 0.5;
        const dz = Math.sin(ang) * wScale * 0.5;
        const n = M.vec3Norm([-Math.sin(ang) * 0.72, 0.58, Math.cos(ang) * 0.72]);
        const p0 = [x - dx, baseY, z - dz];
        const p1 = [x + dx, baseY, z + dz];
        const p2 = [topX + dx * 0.92, topY, topZ + dz * 0.92];
        const p3 = [topX - dx * 0.92, topY, topZ - dz * 0.92];
        pushCard(p0, p1, p2, p3, n, u0, v0, u1, v1, tint);
      }

      const midY = baseY + hScale * 0.52;
      const rw = wScale * 0.44;
      const ca = Math.cos(yaw), sa = Math.sin(yaw);
      const q0 = [x + (-ca - sa) * rw, midY - 0.6, z + (-sa + ca) * rw];
      const q1 = [x + ( ca - sa) * rw, midY + 0.5, z + ( sa + ca) * rw];
      const q2 = [x + ( ca + sa) * rw, midY + 0.8, z + ( sa - ca) * rw];
      const q3 = [x + (-ca + sa) * rw, midY - 0.3, z + (-sa - ca) * rw];
      pushCard(q0, q1, q2, q3, [0, 1, 0], u0 + 0.04, v0 + 0.04, u1 - 0.04, v1 - 0.14, tint);

      placed++;
    }

    function tryPlaceStand(cx, cz, baseScaleMin, baseScaleSpan, standSize) {
      if (placed >= maxTrees) return;
      const cy = sampleTerrainHeight(cx, cz);
      if (cy < 3.5 || cy > 78) return;
      const cNorm = sampleTerrainNormal(cx, cz);
      // Strictly keep trees off steep rocky walls & high snowfields!
      if (cNorm[1] < 0.65) return;

      const moisture = fbm2(cx * 0.0046 + 4.1, cz * 0.0046 - 2.3, 3);
      if (moisture < 0.36) return;
      const larchPocket = fbm2(cx * 0.0062 - 3.7, cz * 0.0062 + 5.2, 2);

      for (let k = 0; k < standSize && placed < maxTrees; k++) {
        const edgeFrac = Math.pow(rand(), 0.72);
        const ang = rand() * Math.PI * 2;
        const rad = edgeFrac * (15 + standSize * 4.4);
        const x = cx + Math.cos(ang) * rad;
        const z = cz + Math.sin(ang) * rad;
        const y = sampleTerrainHeight(x, z);
        if (y < 3.6 || y > 82) continue;
        const norm = sampleTerrainNormal(x, z);
        const minNy = y < 52 ? 0.64 : 0.70;
        if (norm[1] < minNy) continue;

        const local = worldToRunwayLocal(x, z);
        if (Math.abs(local.along) < 312 && Math.abs(local.across - 12) < 82) continue;
        if (local.along < -245 && local.along > -690 && Math.abs(local.across) < 64) continue;

        const ageFactor = 1.12 - edgeFrac * 0.45;
        const treelineFade = 1.0 - M.smoothstep(54, 82, y) * 0.45;
        const hScale = (baseScaleMin + rand() * baseScaleSpan) * ageFactor * treelineFade;
        const wScale = hScale * (0.64 + rand() * 0.28);

        let tileIdx = 0;
        if (y > 58 + rand() * 14) {
          tileIdx = 3;
        } else if (larchPocket > 0.54 && rand() < 0.48 && y > 14) {
          tileIdx = 2;
        } else if (rand() < 0.44) {
          tileIdx = 1;
        } else {
          tileIdx = 0;
        }

        const tint = 0.84 + rand() * 0.36;
        const yaw = rand() * Math.PI * 2;
        const leanX = (rand() - 0.5) * 0.11;
        const leanZ = (rand() - 0.5) * 0.11;
        addOrganicTree(x, y, z, hScale, wScale, tileIdx, tint, yaw, leanX, leanZ);
      }
    }

    // Pass 1: Ecological forest stands along canyon foothills, benches & hanging valleys.
    for (let i = 0; i < 2800 && placed < 2900; i++) {
      const x = M.lerp(-1720, 1020, rand());
      const cZ = fjordCenterZ(x);
      const side = rand() < 0.5 ? -1 : 1;
      const offset = 122 + Math.pow(rand(), 1.25) * 560;
      tryPlaceStand(x, cZ + side * offset, 11.5, 11.5, 5 + ((rand() * 6) | 0));
    }

    // Pass 2: Broad alpine valley & bay perimeter stands.
    for (let i = 0; i < 2500 && placed < maxTrees - 200; i++) {
      const x = M.lerp(W.minX + 120, W.maxX - 120, rand());
      const z = M.lerp(W.minZ + 120, W.maxZ - 120, rand());
      tryPlaceStand(x, z, 11.0, 12.0, 4 + ((rand() * 6) | 0));
    }

    // Pass 3: Irregular coastal woodland clumps on the outer rocky bluffs of RWY 07 island (NO uniform rows!).
    const islandGroves = [
      [-190, -78], [-70, -84], [95, -80], [215, -74],
      [-165, 92], [180, 94], [248, 72],
    ];
    for (let g = 0; g < islandGroves.length && placed < maxTrees; g++) {
      const center = runwayLocalToWorld(islandGroves[g][0], islandGroves[g][1], 0);
      const count = 8 + ((rand() * 7) | 0);
      for (let k = 0; k < count && placed < maxTrees; k++) {
        const ang = rand() * Math.PI * 2;
        const rad = Math.pow(rand(), 0.72) * 25;
        const x = center[0] + Math.cos(ang) * rad;
        const z = center[2] + Math.sin(ang) * rad;
        const local = worldToRunwayLocal(x, z);
        if (Math.abs(local.along) < 302 && Math.abs(local.across - 12) < 70) continue;
        const y = sampleTerrainHeight(x, z);
        if (y < 6.5 || y > 17) continue;
        const hScale = 9.0 + rand() * 8.0;
        const tile = rand() < 0.25 ? 2 : (rand() < 0.5 ? 1 : 0);
        addOrganicTree(x, y, z, hScale, hScale * (0.62 + rand() * 0.2), tile, 0.78 + rand() * 0.36, rand() * Math.PI * 2, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.08);
      }
    }

    return { vertices: new Float32Array(data), vertexCount: data.length / 9 };
  }

  // Faceted granite coastal, island-bluff & talus scree boulders (breaks up smooth island shoreline & scree fans).
  function buildBouldersMesh() {
    const mb = createMeshBuilder();
    let seed = 7731;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function pushBoulder(x, y, z, s, snowTop) {
      const rx = s * (0.8 + rand() * 0.55);
      const ry = s * (0.45 + rand() * 0.42);
      const rz = s * (0.8 + rand() * 0.55);
      const shade = 0.72 + rand() * 0.44;
      const col = [0.24 * shade, 0.26 * shade, 0.31 * shade];
      const topCol = [
        M.lerp(0.36 * shade, 0.86, snowTop),
        M.lerp(0.37 * shade, 0.88, snowTop),
        M.lerp(0.41 * shade, 0.92, snowTop),
      ];
      const a0 = [x - rx, y - ry * 0.55, z - rz * 0.78];
      const a1 = [x + rx * 0.88, y - ry * 0.55, z - rz * 0.9];
      const a2 = [x + rx, y - ry * 0.55, z + rz * 0.82];
      const a3 = [x - rx * 0.92, y - ry * 0.55, z + rz];
      const peak = [x + (rand() - 0.5) * rx * 0.42, y + ry * 0.88, z + (rand() - 0.5) * rz * 0.42];
      mb.pushTri(peak, a1, a0, col);
      mb.pushTri(peak, a2, a1, topCol);
      mb.pushTri(peak, a3, a2, col);
      mb.pushTri(peak, a0, a3, topCol);
    }

    let count = 0;
    for (let i = 0; i < 4000 && count < 520; i++) {
      const x = M.lerp(-1720, 1180, rand());
      const z = M.lerp(-1040, 1040, rand());
      const y = sampleTerrainHeight(x, z);
      const isShore = y >= 0.2 && y <= 7.0;
      const isTalus = y > 24 && y < 140 && sampleErosionAt(x, z) > 0.32;
      if (!isShore && !isTalus) continue;
      const local = worldToRunwayLocal(x, z);
      if (Math.abs(local.along) < 305 && Math.abs(local.across - 12) < 76) continue;
      const s = isShore ? (2.4 + rand() * 4.6) : (2.0 + rand() * 3.8);
      pushBoulder(x, y, z, s, y > 72 ? 0.55 : 0.0);
      count++;
    }

    // Coastal basalt rock outcrops around the RWY 07 island rim (breaks up smooth oval island outline, approach kept clear!).
    for (let i = 0; i < 160; i++) {
      const ang = rand() * Math.PI * 2;
      const along = Math.cos(ang) * (332 + (rand() - 0.5) * 32);
      const across = 12 + Math.sin(ang) * (102 + (rand() - 0.5) * 20);
      // Strictly keep western approach centerline clear!
      if (along < -250 && Math.abs(across) < 58) continue;
      const wp = runwayLocalToWorld(along, across, 0);
      const y = sampleTerrainHeight(wp[0], wp[2]);
      if (y < 0.2 || y > 12.2) continue;
      pushBoulder(wp[0], y, wp[2], 3.2 + rand() * 5.2, 0.0);
    }
    return mb.build();
  }

  // 3D volumetric-style distant alpine valley cloud sea + sunlit high alpine cloud banners (pos3, uv2, layerType1).
  function buildCloudLayersMesh() {
    const verts = [];
    function pushLayer(y, size, layerType) {
      const s = size;
      const p0 = [-s, y, -s, 0, 0, layerType];
      const p1 = [ s, y, -s, 1, 0, layerType];
      const p2 = [ s, y,  s, 1, 1, layerType];
      const p3 = [-s, y,  s, 0, 1, layerType];
      verts.push(...p0, ...p2, ...p1, ...p0, ...p3, ...p2);
    }
    pushLayer(82,  4600, 0.0);
    pushLayer(122, 4600, 0.15);
    pushLayer(305, 4800, 1.0);
    pushLayer(380, 4800, 1.2);
    return { vertices: new Float32Array(verts), vertexCount: verts.length / 6 };
  }

  function buildUnitCube(col) {
    const mb = createMeshBuilder();
    mb.pushBox([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], 0.5, 0.5, 0.5, col);
    return mb.build();
  }

  // Ultra-smooth 48-segment sleek holographic target ring (crisp translucent energy ring, zero polygonal chunks!).
  function buildRingMesh() {
    const mb = createMeshBuilder();
    const segs = 48;
    const outerR = 1.0;
    const innerR = 0.948;
    const depth = 0.028;
    const colOuter = [1, 1, 1];
    const colInner = [0.78, 0.98, 1.0];

    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);

      const o0f = [c0 * outerR, s0 * outerR, depth];
      const o1f = [c1 * outerR, s1 * outerR, depth];
      const i0f = [c0 * innerR, s0 * innerR, depth];
      const i1f = [c1 * innerR, s1 * innerR, depth];

      const o0b = [c0 * outerR, s0 * outerR, -depth];
      const o1b = [c1 * outerR, s1 * outerR, -depth];
      const i0b = [c0 * innerR, s0 * innerR, -depth];
      const i1b = [c1 * innerR, s1 * innerR, -depth];

      mb.pushQuad(o0f, o1f, i1f, i0f, colOuter);
      mb.pushQuad(i0b, i1b, o1b, o0b, colOuter);
      mb.pushQuad(o0b, o1b, o1f, o0f, colInner);
      mb.pushQuad(i0f, i1f, i1b, i0b, colInner);
    }

    for (let k = 0; k < 4; k++) {
      const ang = k * Math.PI * 0.5;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const tx = -sa, ty = ca;
      const p0 = [ca * 1.06 - tx * 0.016, sa * 1.06 - ty * 0.016, 0];
      const p1 = [ca * 1.06 + tx * 0.016, sa * 1.06 + ty * 0.016, 0];
      const p2 = [ca * 0.87 + tx * 0.008, sa * 0.87 + ty * 0.008, 0];
      const p3 = [ca * 0.87 - tx * 0.008, sa * 0.87 - ty * 0.008, 0];
      mb.pushQuad(p0, p1, p2, p3, [1, 1, 1]);
    }
    return mb.build();
  }

  global.SKYWARD_TERRAIN = {
    fjordCenterZ,
    sampleTerrainHeight,
    sampleTerrainNormal,
    getWorldMap,
    worldToRunwayLocal,
    runwayLocalToWorld,
    isOnRunway,
    buildTerrainMesh,
    buildWaterMesh,
    buildFarMountainsMesh,
    buildRunwayComplex,
    buildFoliageAtlasCanvas,
    buildForestMesh,
    buildBouldersMesh,
    buildCloudLayersMesh,
    buildRingMesh,
    buildUnitCube,
  };
})(window);
