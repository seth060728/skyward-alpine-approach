// SKYWARD: Alpine Approach — Geologically stratified & eroded alpine terrain, 4-tier layered cordilleras,
// 8-archetype botanical alpine forest, fractured granite boulder clusters, architectural RWY 07 airbase & cloud sea.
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
    let px = x;
    let pz = z;
    for (let i = 0; i < octaves; i++) {
      sum += (gradNoise(px * freq, pz * freq) * 0.72 + 0.5) * amp;
      maxAmp += amp;
      const nx = px * 0.8 - pz * 0.6;
      const nz = px * 0.6 + pz * 0.8;
      px = nx;
      pz = nz;
      freq *= 2.04;
      amp *= 0.5;
    }
    return sum / maxAmp;
  }

  // Rotated-octave ridged multifractal: builds branching knife-edge alpine arêtes & couloir ribs.
  function ridgeFbm(x, z, octaves) {
    let sum = 0;
    let amp = 0.56;
    let freq = 1;
    let weight = 1;
    let px = x;
    let pz = z;
    for (let i = 0; i < octaves; i++) {
      const raw = M.clamp(1 - Math.abs(gradNoise(px * freq, pz * freq) * 1.52), 0, 1);
      const n = raw * raw * weight;
      weight = M.clamp(n * 1.82, 0.14, 1);
      sum += n * amp;
      const nx = px * 0.8 - pz * 0.6;
      const nz = px * 0.6 + pz * 0.8;
      px = nx;
      pz = nz;
      freq *= 2.08;
      amp *= 0.48;
    }
    return sum;
  }

  // Tectonic fault-block displacement: 3 oblique geological fault traces slice across mountain massifs,
  // vertically offsetting rock strata beds & carving crisp diagonal fault scarps (100% matched in TERRAIN_FS!).
  function sampleFaultOffset(x, z) {
    const w1 = gradNoise(x * 0.0018 + 2.1, z * 0.0018 - 1.4) * 145.0;
    const w2 = gradNoise(x * 0.0021 - 3.4, z * 0.0021 + 2.7) * 125.0;
    const d1 = x * 0.78 + z * 0.62 + 310.0 + w1;
    const d2 = x * 0.56 - z * 0.83 - 260.0 + w2;
    const d3 = x * 0.92 - z * 0.39 + 760.0 + w1 * 0.7;
    const f1 = (M.smoothstep(-26.0, 26.0, d1) - 0.5) * 44.0;
    const f2 = (M.smoothstep(-22.0, 22.0, d2) - 0.5) * -38.0;
    const f3 = (M.smoothstep(-30.0, 30.0, d3) - 0.5) * 32.0;
    return f1 + f2 + f3;
  }

  // Non-periodic glacial hanging-valley terraces & steeply tilted fault-displaced rock benches:
  // ONLY 3 wide, asymmetrically tilted structural shelves (16 deg dip + fault-block offset) — ZERO repetitive horizontal cake layers!
  const STRATA_BEDS = [
    { elev:  86.0, halfW: 22.0, shelf: 0.44 },
    { elev: 196.0, halfW: 30.0, shelf: 0.42 },
    { elev: 324.0, halfW: 36.0, shelf: 0.36 },
  ];

  function applyGeologicalTerraces(h, x, z, strength) {
    if (h < 20 || strength <= 0.001) return h;
    const warp = (fbm2(x * 0.0019 + 1.3, z * 0.0019 - 2.1, 3) - 0.5) * 78.0;
    // Strong 14-18 deg tectonic dip angle so strata benches tilt naturally across mountain faces (never dead horizontal!).
    const dip = x * 0.145 - z * 0.112;
    const fault = sampleFaultOffset(x, z);
    const e = h + dip + fault + warp;

    let delta = 0;
    for (let i = 0; i < STRATA_BEDS.length; i++) {
      const b = STRATA_BEDS[i];
      const u = (e - b.elev) / b.halfW;
      if (Math.abs(u) < 2.5) {
        const g = Math.exp(-u * u);
        delta += g * (b.elev - e) * b.shelf;
      }
    }
    // Crisp 3D tectonic fault-scarp block lift displaces adjacent ridge shoulders visibly across the 3 diagonal fault lines!
    const scarpLift = fault * 0.42 * M.smoothstep(34, 115, h);
    return h + (delta + scarpLift) * strength;
  }

  // Glacial alpine horn & arête massif: 3 radiating asymmetric knife-edge ridges + 2 concave carved cirques + snow cornice shoulder.
  function alpineMassif(x, z, px, pz, rx, rz, height, angle, ridgeVal, spurVal) {
    const dx0 = x - px;
    const dz0 = z - pz;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const wx = gradNoise(x * 0.0021 + 1.9, z * 0.0021 - 2.4) * rx * 0.26;
    const wz = gradNoise(x * 0.0021 - 3.3, z * 0.0021 + 1.6) * rz * 0.26;
    const lx = ((dx0 + wx) * ca - (dz0 + wz) * sa) / rx;
    const lz = ((dx0 + wx) * sa + (dz0 + wz) * ca) / rz;
    const d = Math.hypot(lx, lz);
    if (d > 2.35) return 0;

    // 3 radiating asymmetric arête spines (curved primary ridge, diagonal rock buttress, secondary counter-spur) — zero domes/cones!
    const spineMain = Math.exp(-Math.abs(lz + lx * 0.16 * lx) * 2.80) * Math.max(0, 1 - Math.abs(lx) * 0.54);
    const spurA = Math.exp(-Math.abs(lx - lz * 0.62) * 3.25) * Math.max(0, 1 - d * 0.52) * 0.76;
    const spurB = Math.exp(-Math.abs(lx + lz * 0.80 - 0.16) * 3.45) * Math.max(0, 1 - d * 0.56) * 0.58;

    // Deep concave armchair glacial cirque bowls scoop out opposite faces between the arête arms, leaving crisp hanging headwalls!
    const cirqueA = Math.exp(-Math.pow(Math.hypot(lx - 0.34, lz + 0.44) * 2.55, 1.85)) * 0.48;
    const cirqueB = Math.exp(-Math.pow(Math.hypot(lx + 0.42, lz - 0.32) * 2.65, 1.85)) * 0.40;
    // Leeward snow-cornice ridge shoulder adds realistic wind-carved asymmetry along the primary crest.
    const corniceLip = Math.exp(-Math.pow((lz - 0.08) * 5.2, 2.0)) * Math.max(0, 1 - Math.abs(lx) * 0.72) * 0.14;

    const env = Math.pow(Math.max(0, 1 - d / 2.35), 1.48);
    const structure = M.clamp(0.30 + spineMain * 0.82 + Math.max(spurA, spurB) * 0.56 + corniceLip - cirqueA - cirqueB, 0.08, 1.48);
    const detail = 0.58 + ridgeVal * 0.62 + spurVal * 0.28;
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
    if (h < 4.0) return 0;
    const local = worldToRunwayLocal(x, z);
    const rwyClear = Math.max(
      M.smoothstep(345, 430, Math.abs(local.along)),
      M.smoothstep(120, 195, Math.abs(local.across - 12))
    );
    const cZ = fjordCenterZ(x);
    const channelHalfW = x < -200 ? 136 : 178;
    const canyonClear = M.smoothstep(channelHalfW * 0.96, channelHalfW * 1.44, Math.abs(z - cZ));
    return rwyClear * canyonClear * M.smoothstep(4.0, 18.0, h);
  }

  // Analytic macro+meso alpine heightfield before hydraulic/thermal erosion (strictly preserves route & RWY 07).
  function sampleAnalyticHeight(x, z) {
    const r = CFG.RUNWAY;
    const local = worldToRunwayLocal(x, z);

    // 1. Open fjord bay around the runway island & final approach corridor.
    const bayDist = Math.hypot((x - 420) / 770, (z + 250) / 570);
    const inBay = 1 - M.smoothstep(0.68, 1.18, bayDist);

    // 2. Glaciated U-shaped fjord trough with stepped littoral rock benches & hanging side-valleys.
    const cZ = fjordCenterZ(x);
    const distChannel = Math.abs(z - cZ);
    const channelHalfW = x < -200 ? 134 : 176;
    const coveWiggle = (fbm2(x * 0.0044 + 2.3, z * 0.0044 - 1.1, 3) - 0.34) * 74;
    const effDist = Math.max(0, distChannel - Math.max(0, coveWiggle));

    // Parabolic U-valley transition: crisp coastal shelf -> forested moraine terrace -> towering rock-buttress massif.
    const shoreShelf = M.smoothstep(channelHalfW * 0.78, channelHalfW * 1.12, effDist);
    const benchMask  = M.smoothstep(channelHalfW * 0.90, channelHalfW * 1.65, effDist);
    const massifMask = M.smoothstep(channelHalfW * 1.36, channelHalfW * 3.45, effDist);

    // Domain-warped multiplicative ridged multifractal + branching tributary glacial valleys.
    const warpX = (fbm2(x * 0.00145 + 4.2, z * 0.00145 - 2.8, 3) - 0.5) * 340;
    const warpZ = (fbm2(x * 0.00145 - 3.7, z * 0.00145 + 5.1, 3) - 0.5) * 340;
    const baseHills = fbm2((x + warpX * 0.48) * 0.00125 - 1.2, (z + warpZ * 0.48) * 0.00125 + 2.4, 4);
    const nLarge = ridgeFbm((x + warpX) * 0.00162 + 3.1, (z + warpZ) * 0.00162 - 1.7, 5);
    const nSpur  = ridgeFbm((x - warpZ * 0.38) * 0.0048 - 1.9, (z + warpX * 0.38) * 0.0048 + 2.7, 4);
    const nCrag  = (ridgeFbm(x * 0.0118 + 0.6, z * 0.0118 - 0.8, 3) - 0.34) * 42;

    // Hanging tributary U-valleys carve rhythmic glacial amphitheaters & buttress prows along the canyon walls!
    const sideValley = fbm2(x * 0.0033 + 7.1, z * 0.0021 - 3.4, 3);
    const shoulderMod = 0.52 + 0.76 * M.smoothstep(0.20, 0.78, sideValley);

    // Coastal littoral bench + crisp rock-crag buttress detail on lower/mid canyon flanks (eliminates soft clay slopes!).
    const littoralBench = shoreShelf * (14 + fbm2(x * 0.014, z * 0.014, 2) * 10);
    const lowerBench    = benchMask * (26 + baseHills * 40 + nSpur * 38 + nCrag * 0.45);
    const upperMassif   = massifMask * shoulderMod * (94 + nLarge * (242 + baseHills * 172) + nSpur * 96);
    let h = -22 + littoralBench + lowerBench + upperMassif + massifMask * nCrag * 0.85;

    // Sculpted 3-arête glacial massifs framing the fjord canyon and sunset pass (open pass along RWY 07 centerline!).
    const canyonClear = M.smoothstep(channelHalfW * 0.98, channelHalfW * 2.22, effDist);
    const northCathedral = alpineMassif(x, z,  200, -970, 440, 370, 415,  0.46, nLarge, nSpur);
    const twinPeakNorth  = alpineMassif(x, z, 1340, -680, 380, 310, 420, -0.54, nLarge, nSpur);
    const twinPeakSouth  = alpineMassif(x, z, 1370, -140, 360, 300, 365,  0.34, nSpur,  nLarge);
    const seMassif       = alpineMassif(x, z, 1130,  490, 385, 345, 355, -0.45, nSpur,  nLarge);
    const southCanyonPk  = alpineMassif(x, z, -810,  710, 390, 340, 390,  0.52, nLarge, nSpur);
    const northCanyonPk  = alpineMassif(x, z, -910, -155, 350, 310, 355, -0.36, nLarge, nSpur);
    const midNorthSpur   = alpineMassif(x, z, -280, -545, 330, 275, 345,  0.65, nSpur,  nLarge);
    const midSouthSpur   = alpineMassif(x, z, -175,  645, 355, 305, 350, -0.52, nLarge, nSpur);
    h += canyonClear * (
      northCathedral + twinPeakNorth + twinPeakSouth + seMassif +
      southCanyonPk + northCanyonPk + midNorthSpur + midSouthSpur
    );

    // Apply genuine structural geological rock-strata benches & fault-block offsets on mountain flanks!
    if (h > 18 && inBay < 0.72) {
      h = applyGeologicalTerraces(h, x, z, 0.76 * canyonClear * (1 - inBay));
    }

    // Carve open bay waters while keeping outer alpine massifs towering cleanly behind RWY 07.
    h = M.lerp(h, -18, inBay * 0.94);

    // 4. Sculpted Craggy Coastal Basalt Headland for RWY 07 (100% flat runway deck, organic coves & stepped rocky crags — ZERO boxy trapezoid cake-slab!).
    const shoreWarpA = (fbm2(x * 0.010 + 3.1, z * 0.010 - 1.7, 4) - 0.5) * 76;
    const shoreWarpB = (ridgeFbm(x * 0.024 - 2.4, z * 0.024 + 4.3, 3) - 0.44) * 34;
    const coveCarve  = (fbm2(x * 0.022 - 5.1, z * 0.022 + 2.8, 3) - 0.48) * 38;
    const coreMetric = Math.pow(Math.abs(local.along) / 302, 6) + Math.pow(Math.abs(local.across - 12) / 80, 6);
    const coreFlat = 1 - M.smoothstep(0.54, 1.04, coreMetric);

    // Organic indented coastal peninsula (power 2.6 eliminates rectangular trapezoid walls!) with rocky basalt headlands & littoral shoals.
    const outerAlong = (Math.abs(local.along) + shoreWarpA * 0.85 + shoreWarpB * 0.45 + coveCarve * 0.45) / 374;
    const outerAcross = (Math.abs(local.across - 12) + shoreWarpA * 0.65 + shoreWarpB * 0.95 + coveCarve * 0.55) / 138;
    const outerMetric = Math.pow(Math.max(0, outerAlong), 2.6) + Math.pow(Math.max(0, outerAcross), 2.6);
    const outerBlend = 1 - M.smoothstep(0.52, 1.28, outerMetric);
    if (outerBlend > 0.001) {
      const appCenterGuard = local.along < -245 ? M.smoothstep(34, 74, Math.abs(local.across)) : 1.0;
      const cragNoise = (ridgeFbm(x * 0.028 + 1.2, z * 0.028 - 0.9, 3) - 0.38) * 9.5 * (1 - coreFlat) * appCenterGuard;
      // Organic rocky headland terrace: plateau (+14m) -> broken basalt cliff -> rocky littoral shelf (+1.2..4.5m) -> gently shelving shoal into bay!
      const shelfA = M.smoothstep(0.14, 0.46, outerBlend);
      const shelfB = M.smoothstep(0.54, 0.86, outerBlend);
      const bluffH = -1.2 + shelfA * 5.8 + shelfB * (r.elevation - 4.6) + cragNoise * 0.70;
      const targetH = Math.min(bluffH, r.elevation + 2.6 * appCenterGuard);
      h = M.lerp(h, targetH, outerBlend);
      if (coreFlat > 0.001) h = M.lerp(h, r.elevation, coreFlat);
    }

    // Strictly guarantee clear final approach corridor over bay up to western RWY 07 seawall (prevents autopilot clip).
    if (local.along < -290 && local.along > -980 && Math.abs(local.across) < 160) {
      const appFade = (1 - M.smoothstep(75, 160, Math.abs(local.across))) *
        M.smoothstep(-980, -760, local.along) * (1 - M.smoothstep(-340, -290, local.along));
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

    // Pass 1: Dense Hydraulic Droplet Erosion (64,000 droplets incise dendritic branching couloir networks & scree fans!).
    let seed = 20261221;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    const droplets = 64000;
    const maxSteps = 62;
    const inertia = 0.30;
    const capFactor = 5.8;
    const erodeRate = 0.25;
    const depositRate = 0.28;
    const evapRate = 0.019;
    const gravity = 4.2;

    for (let d = 0; d < droplets; d++) {
      let px = 2 + rand() * (nx - 4);
      let pz = 2 + rand() * (nz - 4);
      const startIdx = (pz | 0) * stride + (px | 0);
      if (protect[startIdx] < 0.20 || heights[startIdx] < 20) continue;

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
          const eCore = erode * 0.40;
          const eCard = erode * 0.10;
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

    // Pass 2: Thermal talus relaxation + crest-preserving spike smoothing (7 passes eliminate 1-cell sawtooth needle teeth while keeping sculpted arêtes sharp!).
    const talusThresh = 6.0;
    for (let pass = 0; pass < 7; pass++) {
      for (let iz = 1; iz < nz; iz++) {
        for (let ix = 1; ix < nx; ix++) {
          const idx = iz * stride + ix;
          const pm = protect[idx];
          if (pm < 0.12) continue;
          const h = heights[idx];
          const hL = heights[idx - 1], hR = heights[idx + 1];
          const hD = heights[idx - stride], hU = heights[idx + stride];
          const nbrAvg = (hL + hR + hD + hU) * 0.25;
          const dev = h - nbrAvg;
          if (dev > 2.8) {
            heights[idx] -= (dev - 2.8) * 0.50 * pm;
          } else if (dev < -4.2) {
            heights[idx] += (-dev - 4.2) * 0.30 * pm;
          }
          let maxDiff = 0;
          let lowIdx = -1;
          let diff = h - hL; if (diff > maxDiff) { maxDiff = diff; lowIdx = idx - 1; }
          diff = h - hR; if (diff > maxDiff) { maxDiff = diff; lowIdx = idx + 1; }
          diff = h - hD; if (diff > maxDiff) { maxDiff = diff; lowIdx = idx - stride; }
          diff = h - hU; if (diff > maxDiff) { maxDiff = diff; lowIdx = idx + stride; }
          if (maxDiff > talusThresh && lowIdx >= 0 && protect[lowIdx] > 0.12) {
            const move = (maxDiff - talusThresh) * 0.25 * pm * protect[lowIdx];
            heights[idx] -= move;
            heights[lowIdx] += move;
            erosionMap[lowIdx] += move * 0.92;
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
    const aoRadii = [3, 10, 22];

    for (let iz = 0; iz <= nz; iz++) {
      for (let ix = 0; ix <= nx; ix++) {
        const idx = iz * stride + ix;
        const h0 = Math.max(heights[idx], 0);

        let minClear = 1.0;
        let distM = 11.0;
        for (let step = 0; step < 30; step++) {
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
          const margin = (rayY - sh) / (distM * 0.075 + 4.2);
          if (margin < minClear) {
            minClear = margin;
            if (minClear <= -0.5) break;
          }
          distM += 11.0 + step * 3.5;
        }
        const sunVis = M.smoothstep(-0.30, 0.62, minClear);

        let occSum = 0;
        for (let d = 0; d < 8; d++) {
          let maxSlope = 0;
          for (let ri = 0; ri < 3; ri++) {
            const rad = aoRadii[ri];
            const ax = Math.min(nx, Math.max(0, (ix + aoDirs[d][0] * rad + 0.5) | 0));
            const az = Math.min(nz, Math.max(0, (iz + aoDirs[d][1] * rad + 0.5) | 0));
            const dh = heights[az * stride + ax] - h0;
            if (dh > 0) {
              const sl = dh / (rad * 6.8);
              if (sl > maxSlope) maxSlope = sl;
            }
          }
          occSum += Math.atan(maxSlope * 1.18) / (Math.PI * 0.5);
        }
        const skyAO = M.clamp(1.0 - (occSum / 8.0) * 0.92, 0.22, 1.0);
        const normH = M.clamp((heights[idx] + 30.0) / 620.0, 0.0, 1.0);
        const snowTrap = M.clamp(0.48 - erosionMap[idx] * 0.085 + (1.0 - skyAO) * 0.38, 0.0, 1.0);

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
    const eps = 3.0;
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

  // Build 6 seamless Uint16 terrain chunks (3x2 of 170x190 = 32,661 verts/chunk -> crisp ~6.5m resolution).
  function buildTerrainMesh() {
    const hf = ensureHeightfield();
    const { nx, nz, stride, dx, dz, heights, erosionMap, minX, minZ } = hf;
    const x1 = Math.floor(nx / 3);
    const x2 = Math.floor((nx * 2) / 3);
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
          const lap = (y - avg1) * 0.44 + (y - avg2) * 0.36 + (y - avg5) * 0.20;
          const ridgeConvexity = M.clamp(0.5 + lap * 0.056, 0, 1);

          const eVal = erosionMap[idx];
          const erosionSignal = M.clamp(0.5 + eVal * 0.125, 0, 1);
          const gullyDark = M.clamp(-eVal * 0.068, 0, 0.28);
          const cavityAO = M.clamp(0.45 + ridgeConvexity * 0.45 + M.smoothstep(0, 220, y) * 0.14 - gullyDark, 0.26, 1.0);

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
        buildChunk(0, x1, 0, midZ),
        buildChunk(x1, x2, 0, midZ),
        buildChunk(x2, nx, 0, midZ),
        buildChunk(0, x1, midZ, nz),
        buildChunk(x1, x2, midZ, nz),
        buildChunk(x2, nx, midZ, nz),
      ],
    };
  }

  // 1:1 exact terrain-aligned bathymetry water mesh split into 3x2 Uint16 chunks (zero shoreline clipping triangles!).
  function buildWaterMesh() {
    const hf = ensureHeightfield();
    const { nx, nz, stride, dx, dz, heights, minX, minZ, maxX, maxZ } = hf;
    const x1 = Math.floor(nx / 3);
    const x2 = Math.floor((nx * 2) / 3);
    const midZ = nz >> 1;

    function cliffHeightAround(ix, iz) {
      let maxH = 0;
      const rad = 8;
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

    function buildWaterChunk(ixStart, ixEnd, izStart, izEnd, includeSkirt) {
      const cNx = ixEnd - ixStart;
      const cNz = izEnd - izStart;
      const remap = new Int32Array((cNx + 1) * (cNz + 1));
      remap.fill(-1);
      const vList = [];
      const idxList = [];

      function getVert(ix, iz) {
        const key = (iz - izStart) * (cNx + 1) + (ix - ixStart);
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

      for (let iz = izStart; iz < izEnd; iz++) {
        for (let ix = ixStart; ix < ixEnd; ix++) {
          const g00 = iz * stride + ix;
          const d00 = -heights[g00];
          const d10 = -heights[g00 + 1];
          const d01 = -heights[g00 + stride];
          const d11 = -heights[g00 + stride + 1];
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
        buildWaterChunk(0, x1, 0, midZ, false),
        buildWaterChunk(x1, x2, 0, midZ, false),
        buildWaterChunk(x2, nx, 0, midZ, false),
        buildWaterChunk(0, x1, midZ, nz, false),
        buildWaterChunk(x1, x2, midZ, nz, false),
        buildWaterChunk(x2, nx, midZ, nz, true),
      ],
    };
  }

  // 4-tier staggered Continuous Serrated Alpine Cordilleras (overlapping jagged ridge walls, broad glacial saddles & asymmetric arêtes — ZERO isolated conical pyramids!).
  function buildFarMountainsMesh() {
    const data = [];
    const rings = [
      { rInner: 1650, rOuter: 2380, baseH: 250, peakAmp: 340, segs: 384, rows: 20, seed: 1.7, valleyDip: 0.14, valleyW: 0.30 },
      { rInner: 2320, rOuter: 3320, baseH: 380, peakAmp: 460, segs: 360, rows: 18, seed: 5.3, valleyDip: 0.44, valleyW: 0.19 },
      { rInner: 3220, rOuter: 4380, baseH: 520, peakAmp: 580, segs: 336, rows: 16, seed: 9.1, valleyDip: 0.68, valleyW: 0.13 },
      { rInner: 4220, rOuter: 5520, baseH: 680, peakAmp: 700, segs: 300, rows: 14, seed: 13.4, valleyDip: 0.86, valleyW: 0.08 },
    ];
    const rwyAz = Math.atan2(CFG.RUNWAY.dir[2], CFG.RUNWAY.dir[0]);
    const sunAz = Math.atan2(CFG.SUN_DIR[2], CFG.SUN_DIR[0]);
    const cx = -100, cz = -80;

    function pushV(p, n, conv, erosionSig, ao) {
      data.push(p[0], p[1], p[2], n[0], n[1], n[2], conv, erosionSig, ao);
    }

    for (let ri = 0; ri < rings.length; ri++) {
      const cfg = rings[ri];
      const rows = cfg.rows;
      const segs = cfg.segs;
      const grid = [];

      function sampleFarH(ang, u) {
        const crestU = 0.42 +
          (fbm2(Math.cos(ang) * 3.4 + cfg.seed, Math.sin(ang) * 3.4 - cfg.seed, 3) - 0.5) * 0.36;
        const sideDiff = u - crestU;
        const asym = sideDiff < 0 ? 1.38 : 0.78;
        const distCrest = Math.abs(sideDiff) * asym / Math.max(crestU, 1 - crestU);
        const profile = Math.pow(M.clamp(1 - distCrest, 0, 1), 1.25) *
          M.smoothstep(0.0, 0.12, u) * (1 - M.smoothstep(0.86, 1.0, u));
        const r = M.lerp(cfg.rInner, cfg.rOuter, u);
        const x = cx + Math.cos(ang) * r;
        const z = cz + Math.sin(ang) * r;

        // Tier 1 opens a wide dramatic fjord gateway along RWY 07; Tiers 2, 3, 4 stagger continuously across the sunset horizon with ZERO lone pyramid cones!
        const dSun = Math.abs(Math.atan2(Math.sin(ang - sunAz), Math.cos(ang - sunAz)));
        const dRwy = Math.abs(Math.atan2(Math.sin(ang - rwyAz), Math.cos(ang - rwyAz)));
        const sunPass = Math.max(cfg.valleyDip, 0.28 + ri * 0.16) + (1 - Math.max(cfg.valleyDip, 0.28 + ri * 0.16)) * M.smoothstep(0.05, cfg.valleyW + 0.08, dSun);
        const rwyPass = cfg.valleyDip + (1 - cfg.valleyDip) * M.smoothstep(0.04, cfg.valleyW, dRwy);
        const corridorMod = Math.min(sunPass, rwyPass);

        // Continuous jagged alpine cordillera wall (multi-octave angular skyline serration + lateral buttress spurs + cirque cols!).
        const wx = (fbm2(x * 0.00052 + cfg.seed, z * 0.00052 - cfg.seed, 3) - 0.5) * 520;
        const wz = (fbm2(x * 0.00052 - cfg.seed, z * 0.00052 + cfg.seed, 3) - 0.5) * 520;
        const rBackbone = ridgeFbm((x + wx) * 0.00086 + cfg.seed, (z + wz) * 0.00086 - cfg.seed, 5);
        const rSerrate  = ridgeFbm((x - wz * 0.45) * 0.0028 - cfg.seed, (z + wx * 0.45) * 0.0028 + cfg.seed * 0.7, 5);
        const rCrag     = ridgeFbm(x * 0.0072 + cfg.seed * 1.4, z * 0.0072 - cfg.seed * 0.9, 3);
        const rChain    = fbm2(Math.cos(ang + ri * 0.7) * 4.5 + cfg.seed, Math.sin(ang + ri * 0.7) * 4.5 - cfg.seed, 3);

        // Broad continuous mountain chain shoulders (0.44..1.05) + crisp asymmetric alpine horn crags (kills soft marshmallow cones!).
        const chainWall = 0.44 + 0.64 * M.smoothstep(0.16, 0.84, rChain);
        const ridgeSculpt = M.clamp(0.22 + rBackbone * 0.44 + rSerrate * 0.40 + (rCrag - 0.30) * 0.32, 0.12, 1.46);
        const rawPeak = cfg.baseH * 0.34 + ridgeSculpt * chainWall * cfg.peakAmp;
        let h = -28 + profile * rawPeak * corridorMod;
        if (h > 55 && ri < 2) {
          h = applyGeologicalTerraces(h, x, z, 0.36);
        }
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
          const conv = M.clamp(0.5 + (p.y - avgY) * 0.032 + (Math.abs(j - rows * 0.42) < 1.3 ? 0.14 : 0), 0.12, 0.98);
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
    function pushTriN(a, na, b, nb, c, nc, col) {
      data.push(
        a[0], a[1], a[2], na[0], na[1], na[2], col[0], col[1], col[2],
        b[0], b[1], b[2], nb[0], nb[1], nb[2], col[0], col[1], col[2],
        c[0], c[1], c[2], nc[0], nc[1], nc[2], col[0], col[1], col[2]
      );
    }
    function pushTri(a, b, c, col) {
      const ab = M.vec3Sub(b, a);
      const ac = M.vec3Sub(c, a);
      const n = M.vec3Norm(M.vec3Cross(ab, ac));
      pushTriN(a, n, b, n, c, n, col);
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
    // Tapered vertical polygonal prism (for architectural ATC tower shaft, sloped glass cab, masts, tanks).
    function pushFrustum(baseCenter, right, up, forward, rx0, rz0, y0, rx1, rz1, y1, segs, col, topCol, smooth) {
      const N = segs || 8;
      const r0 = [], r1 = [], n0 = [];
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2 + Math.PI / N;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        r0.push([
          baseCenter[0] + right[0] * ca * rx0 + forward[0] * sa * rz0 + up[0] * y0,
          baseCenter[1] + right[1] * ca * rx0 + forward[1] * sa * rz0 + up[1] * y0,
          baseCenter[2] + right[2] * ca * rx0 + forward[2] * sa * rz0 + up[2] * y0,
        ]);
        r1.push([
          baseCenter[0] + right[0] * ca * rx1 + forward[0] * sa * rz1 + up[0] * y1,
          baseCenter[1] + right[1] * ca * rx1 + forward[1] * sa * rz1 + up[1] * y1,
          baseCenter[2] + right[2] * ca * rx1 + forward[2] * sa * rz1 + up[2] * y1,
        ]);
        const slope = (rx0 - rx1) / Math.max(y1 - y0, 0.1);
        n0.push(M.vec3Norm([
          right[0] * ca + forward[0] * sa + up[0] * slope,
          right[1] * ca + forward[1] * sa + up[1] * slope,
          right[2] * ca + forward[2] * sa + up[2] * slope,
        ]));
      }
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        if (smooth) {
          pushTriN(r0[i], n0[i], r0[j], n0[j], r1[j], n0[j], col);
          pushTriN(r0[i], n0[i], r1[j], n0[j], r1[i], n0[i], col);
        } else {
          pushQuad(r0[i], r0[j], r1[j], r1[i], col);
        }
      }
      if (topCol) {
        const topC = [
          baseCenter[0] + up[0] * y1,
          baseCenter[1] + up[1] * y1,
          baseCenter[2] + up[2] * y1,
        ];
        for (let i = 0; i < N; i++) {
          const j = (i + 1) % N;
          pushTri(topC, r1[i], r1[j], topCol);
        }
      }
    }
    // Horizontal cylinder along forward axis (for aviation fuel storage tanks, windsock cones).
    function pushHorizCyl(center, right, up, forward, r0, r1, len, segs, col) {
      const N = segs || 12;
      const p0 = [], p1 = [], ns = [];
      const hL = len * 0.5;
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const nr = M.vec3Norm([
          right[0] * ca + up[0] * sa,
          right[1] * ca + up[1] * sa,
          right[2] * ca + up[2] * sa,
        ]);
        ns.push(nr);
        p0.push([
          center[0] - forward[0] * hL + nr[0] * r0,
          center[1] - forward[1] * hL + nr[1] * r0,
          center[2] - forward[2] * hL + nr[2] * r0,
        ]);
        p1.push([
          center[0] + forward[0] * hL + nr[0] * r1,
          center[1] + forward[1] * hL + nr[1] * r1,
          center[2] + forward[2] * hL + nr[2] * r1,
        ]);
      }
      const c0 = M.vec3Sub(center, M.vec3Scale(forward, hL));
      const c1 = M.vec3Add(center, M.vec3Scale(forward, hL));
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        pushTriN(p0[i], ns[i], p1[i], ns[i], p1[j], ns[j], col);
        pushTriN(p0[i], ns[i], p1[j], ns[j], p0[j], ns[j], col);
        if (r0 > 0.05) pushTri(c0, p0[j], p0[i], col);
        if (r1 > 0.05) pushTri(c1, p1[i], p1[j], col);
      }
    }
    return {
      pushTri,
      pushTriN,
      pushQuad,
      pushBox,
      pushFrustum,
      pushHorizCyl,
      build: function () {
        return { vertices: new Float32Array(data), vertexCount: data.length / 9 };
      },
    };
  }

  // Architectural RWY 07 Airbase: asphalt deck + blast-pad chevrons + seawall + approach-light trestle pier +
  // tapered glass ATC control tower + trussed gabled hangars (one bay open!) + fuel tanks + windsock + baffled PAPI housings.
  function buildRunwayComplex() {
    const r = CFG.RUNWAY;
    const solid = createMeshBuilder();
    const glass = createMeshBuilder();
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

    // Graded gravel embankment, concrete runway shoulders, weathered asphalt deck, taxiway connector & hangar apron.
    addStrip(-halfL - 28, halfL + 28, -halfW - 14, halfW + 14, 0.06, [0.27, 0.28, 0.27], tarmac);
    addStrip(-halfL - 14, halfL + 14, -halfW - 6.0, halfW + 6.0, 0.14, [0.35, 0.36, 0.37], tarmac);
    addStrip(-halfL, halfL, -halfW, halfW, 0.24, [0.165, 0.172, 0.192], tarmac);
    // Apron concrete ramp + dual angled taxiways joining RWY 07.
    addStrip(-115, 165, halfW, halfW + 58, 0.21, [0.29, 0.30, 0.33], tarmac);
    addStrip(-132, -88, halfW - 2, halfW + 20, 0.22, [0.23, 0.24, 0.27], tarmac);
    addStrip(118, 162, halfW - 2, halfW + 20, 0.22, [0.23, 0.24, 0.27], tarmac);

    const white = [0.88, 0.89, 0.91];
    const yellow = [0.92, 0.72, 0.20];
    // Edge stripes & blast-pad yellow chevrons before threshold.
    addStrip(-halfL + 4, halfL - 4, -halfW + 1.2, -halfW + 2.2, 0.30, white, tarmac);
    addStrip(-halfL + 4, halfL - 4, halfW - 2.2, halfW - 1.2, 0.30, white, tarmac);
    for (let k = 0; k < 2; k++) {
      const ca = -halfL - 18 + k * 9;
      addStrip(ca, ca + 2.2, -halfW + 4, halfW - 4, 0.26, yellow, tarmac);
    }

    // Threshold piano keys at both ends.
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const c = i * 4.5;
      addStrip(-halfL + 8, -halfL + 32, c - 1.3, c + 1.3, 0.32, white, tarmac);
      addStrip(halfL - 32, halfL - 8, c - 1.3, c + 1.3, 0.32, white, tarmac);
    }

    // Touchdown rubber skid zone & aiming point markers.
    addStrip(-halfL + 64, -halfL + 178, -10.2, 10.2, 0.27, [0.095, 0.10, 0.115], tarmac);
    addStrip(-halfL + 78, -halfL + 112, -10.5, -5.8, 0.32, white, tarmac);
    addStrip(-halfL + 78, -halfL + 112, 5.8, 10.5, 0.32, white, tarmac);
    // Secondary touchdown zone bars.
    for (const off of [136, 166]) {
      addStrip(-halfL + off, -halfL + off + 16, -9.2, -7.2, 0.31, white, tarmac);
      addStrip(-halfL + off, -halfL + off + 16, 7.2, 9.2, 0.31, white, tarmac);
    }

    // Painted "07" digits near threshold.
    const numA = -halfL + 44;
    addStrip(numA, numA + 15, -8.8, -7.1, 0.32, white, tarmac);
    addStrip(numA, numA + 15, -3.4, -1.7, 0.32, white, tarmac);
    addStrip(numA, numA + 2.1, -8.8, -1.7, 0.32, white, tarmac);
    addStrip(numA + 12.9, numA + 15, -8.8, -1.7, 0.32, white, tarmac);
    addStrip(numA + 12.9, numA + 15, 1.8, 8.9, 0.32, white, tarmac);
    addStrip(numA, numA + 15, 7.0, 8.9, 0.32, white, tarmac);

    // Dashed centerline & apron yellow taxiway centerlines.
    for (let a = -halfL + 68; a < halfL - 48; a += 30) {
      addStrip(a, a + 15, -0.7, 0.7, 0.31, white, tarmac);
    }
    addStrip(-112, 142, halfW + 14.5, halfW + 15.8, 0.28, yellow, tarmac);
    addStrip(-112, -108, halfW - 1, halfW + 15.8, 0.28, yellow, tarmac);
    addStrip(138, 142, halfW - 1, halfW + 15.8, 0.28, yellow, tarmac);
    addStrip(-48, -44, halfW + 15, halfW + 30, 0.28, yellow, tarmac);
    addStrip(98, 102, halfW + 15, halfW + 30, 0.28, yellow, tarmac);

    // Engineered Concrete Coastal Seawall & Embankment Retaining Buttresses on Western Approach Headland!
    const seawallCol = [0.36, 0.38, 0.41];
    const seawallDark = [0.24, 0.26, 0.30];
    // Western threshold retaining seawall with buttress piers stepping into the fjord bay.
    const swCenter = runwayLocalToWorld(-halfL - 26, 0, -5.8);
    solid.pushBox(swCenter, r.right, up, r.dir, halfW + 18, 5.9, 3.2, seawallCol, [0.42, 0.43, 0.44]);
    for (let c = -halfW - 14; c <= halfW + 14; c += 11) {
      const butt = runwayLocalToWorld(-halfL - 29.8, c, -6.5);
      solid.pushBox(butt, r.right, up, r.dir, 1.3, 6.2, 1.8, seawallDark, seawallCol);
    }

    // ---- 1. Architectural Tapered Alpine ATC Control Tower (tall sleek octagonal shaft, exterior stair spine, cantilevered catwalk, outward-canted panoramic glass cab, radar bar + radome!) ----
    const towerBase = runwayLocalToWorld(32, halfW + 36, 0.2);
    const concLight = [0.64, 0.65, 0.67];
    const concMid   = [0.47, 0.50, 0.54];
    const steelDark = [0.18, 0.21, 0.26];
    const steelMid  = [0.32, 0.36, 0.42];
    const trimAmber = [0.86, 0.34, 0.12];
    const roofSnow  = [0.80, 0.83, 0.88];
    const cabGlass  = [0.05, 0.13, 0.21];

    // Heavy stepped concrete operations base podium + recessed glazed entry lobby + rooftop HVAC units.
    solid.pushBox([towerBase[0], towerBase[1] + 2.4, towerBase[2]], r.right, up, r.dir, 9.6, 2.4, 10.2, concMid, [0.33, 0.35, 0.39]);
    solid.pushBox([towerBase[0] - r.right[0] * 9.65, towerBase[1] + 2.5, towerBase[2] - r.right[2] * 9.65], r.right, up, r.dir, 0.28, 1.25, 7.2, steelDark);
    glass.pushBox([towerBase[0] - r.right[0] * 9.82, towerBase[1] + 2.5, towerBase[2] - r.right[2] * 9.82], r.right, up, r.dir, 0.12, 0.92, 6.6, cabGlass);
    solid.pushBox([towerBase[0] + r.dir[0] * 6.5, towerBase[1] + 5.4, towerBase[2] + r.dir[2] * 6.5], r.right, up, r.dir, 2.2, 0.65, 1.8, steelMid);

    // Tall sleek tapered 8-sided concrete tower shaft (reaches 22.4m cab sill!) with 4 structural steel pilasters & vertical stairwell rib.
    solid.pushFrustum(towerBase, r.right, up, r.dir, 5.0, 5.0, 4.6, 3.65, 3.65, 21.2, 8, concLight, concMid, false);
    for (let k = 0; k < 4; k++) {
      const ang = k * Math.PI * 0.5 + Math.PI * 0.25;
      const dx = Math.cos(ang) * 4.25, dz = Math.sin(ang) * 4.25;
      const ribC = [
        towerBase[0] + r.right[0] * dx + r.dir[0] * dz,
        towerBase[1] + 12.9,
        towerBase[2] + r.right[2] * dx + r.dir[2] * dz,
      ];
      solid.pushBox(ribC, r.right, up, r.dir, 0.48, 8.3, 0.48, steelDark);
    }
    // Recessed vertical glazed stairwell strip on runway-facing shaft side.
    glass.pushBox([towerBase[0] - r.right[0] * 4.15, towerBase[1] + 13.0, towerBase[2] - r.right[2] * 4.15], r.right, up, r.dir, 0.14, 7.4, 0.72, cabGlass);
    for (let fl = 0; fl < 4; fl++) {
      const fy = towerBase[1] + 7.2 + fl * 3.6;
      solid.pushBox([towerBase[0] - r.right[0] * 4.22, fy, towerBase[2] - r.right[2] * 4.22], r.right, up, r.dir, 0.18, 0.14, 0.86, steelDark);
    }

    // Mechanical equipment collar + cantilevered octagonal observation catwalk deck + perimeter safety railing!
    solid.pushFrustum(towerBase, r.right, up, r.dir, 3.85, 3.85, 21.0, 7.4, 7.4, 23.0, 8, steelDark, concMid, false);
    solid.pushFrustum(towerBase, r.right, up, r.dir, 7.7, 7.7, 23.0, 7.7, 7.7, 23.5, 8, concMid, concLight, false);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const aNext = ((i + 1) / 8) * Math.PI * 2 + Math.PI / 8;
      const px = towerBase[0] + (r.right[0] * Math.cos(ang) + r.dir[0] * Math.sin(ang)) * 7.45;
      const pz = towerBase[2] + (r.right[2] * Math.cos(ang) + r.dir[2] * Math.sin(ang)) * 7.45;
      const nx = towerBase[0] + (r.right[0] * Math.cos(aNext) + r.dir[0] * Math.sin(aNext)) * 7.45;
      const nz = towerBase[2] + (r.right[2] * Math.cos(aNext) + r.dir[2] * Math.sin(aNext)) * 7.45;
      solid.pushBox([px, towerBase[1] + 24.3, pz], r.right, up, r.dir, 0.12, 0.80, 0.12, steelDark);
      const midR = [(px + nx) * 0.5, towerBase[1] + 24.95, (pz + nz) * 0.5];
      solid.pushBox(midR, r.right, up, r.dir, Math.abs(Math.cos(ang) - Math.cos(aNext)) * 3.8 + 0.12, 0.08, Math.abs(Math.sin(ang) - Math.sin(aNext)) * 3.8 + 0.12, steelMid);
    }

    // Outward-sloped authentic ATC panoramic glass cab (tilts outward 18 deg) + glowing ATC console ring + slim mullions!
    glass.pushFrustum(towerBase, r.right, up, r.dir, 5.5, 5.5, 23.5, 6.95, 6.95, 27.2, 8, cabGlass, steelDark, false);
    emissive.pushFrustum(towerBase, r.right, up, r.dir, 4.3, 4.3, 24.0, 4.7, 4.7, 25.4, 8, [0.96, 0.72, 0.36], null, false);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const mx = towerBase[0] + (r.right[0] * Math.cos(ang) + r.dir[0] * Math.sin(ang)) * 6.26;
      const mz = towerBase[2] + (r.right[2] * Math.cos(ang) + r.dir[2] * Math.sin(ang)) * 6.26;
      solid.pushBox([mx, towerBase[1] + 25.35, mz], r.right, up, r.dir, 0.18, 1.90, 0.18, steelDark);
    }

    // Overhanging beveled alpine tower roof + geodesic white radome + rotating primary radar scanner bar + twin comms whip masts!
    solid.pushFrustum(towerBase, r.right, up, r.dir, 8.0, 8.0, 27.2, 6.4, 6.4, 28.2, 8, steelDark, roofSnow, false);
    solid.pushFrustum(towerBase, r.right, up, r.dir, 1.5, 1.5, 28.2, 2.25, 2.25, 29.6, 12, [0.88, 0.90, 0.92], null, true);
    solid.pushFrustum(towerBase, r.right, up, r.dir, 2.25, 2.25, 29.6, 1.30, 1.30, 30.8, 12, [0.90, 0.92, 0.94], [0.92, 0.94, 0.95], true);
    // Airport surface surveillance radar bar on offset pedestal.
    const radPed = [towerBase[0] - r.dir[0] * 3.4, towerBase[1] + 29.2, towerBase[2] - r.dir[2] * 3.4];
    solid.pushBox(radPed, r.right, up, r.dir, 0.32, 1.0, 0.32, steelDark);
    solid.pushBox([radPed[0], radPed[1] + 1.15, radPed[2]], r.right, up, r.dir, 2.6, 0.24, 0.32, [0.88, 0.90, 0.92], trimAmber);
    // Comms antenna mast & red obstruction beacon.
    const antPos = [towerBase[0] + r.dir[0] * 3.9, towerBase[1] + 30.8, towerBase[2] + r.dir[2] * 3.9];
    solid.pushBox(antPos, r.right, up, r.dir, 0.12, 2.7, 0.12, steelDark);
    emissive.pushBox([antPos[0], towerBase[1] + 33.6, antPos[2]], r.right, up, r.dir, 0.24, 0.26, 0.24, [1.0, 0.18, 0.12]);

    // ---- 2. Architectural Twin Alpine Hangars (standing-seam gable roof, steel buttresses, recessed interior truss bay, clerestory windows, apron support vehicles!) ----
    const hangarSpecs = [
      { along: -48, openBay: true },
      { along: 102, openBay: false },
    ];
    for (let i = 0; i < hangarSpecs.length; i++) {
      const hs = hangarSpecs[i];
      const hPos = runwayLocalToWorld(hs.along, halfW + 44, 0.2);
      const hw = 14.0;
      const hl = 20.5;
      const wallH = 9.4;
      const ridgeH = 14.4;

      // Weathered concrete foundation plinth & corrugated steel walls.
      solid.pushBox([hPos[0], hPos[1] + 0.80, hPos[2]], r.right, up, r.dir, hw + 0.75, 0.80, hl + 0.75, concMid);
      solid.pushBox([hPos[0], hPos[1] + 0.80 + wallH * 0.5, hPos[2]], r.right, up, r.dir, hw, wallH * 0.5, hl, [0.46, 0.49, 0.54], steelDark);

      // Exterior structural steel I-beam buttresses along side & end walls.
      for (let pz = -hl + 2; pz <= hl - 2; pz += 6.5) {
        const pR = [hPos[0] + r.right[0] * (hw + 0.38) + r.dir[0] * pz, hPos[1] + 5.3, hPos[2] + r.right[2] * (hw + 0.38) + r.dir[2] * pz];
        solid.pushBox(pR, r.right, up, r.dir, 0.38, 4.7, 0.38, steelDark);
      }
      for (const endS of [-1, 1]) {
        for (let px = -hw + 3.5; px <= hw - 3.5; px += 7.0) {
          const pE = [hPos[0] + r.right[0] * px + r.dir[0] * (endS * (hl + 0.36)), hPos[1] + 5.2, hPos[2] + r.right[2] * px + r.dir[2] * (endS * (hl + 0.36))];
          solid.pushBox(pE, r.right, up, r.dir, 0.36, 4.5, 0.36, steelDark);
        }
        // Glazed mezzanine office window band on end gable walls.
        glass.pushBox([hPos[0] + r.dir[0] * (endS * (hl + 0.14)), hPos[1] + 6.4, hPos[2] + r.dir[2] * (endS * (hl + 0.14))], r.right, up, r.dir, 8.8, 0.95, 0.12, cabGlass);
        emissive.pushBox([hPos[0] + r.dir[0] * (endS * (hl + 0.06)), hPos[1] + 6.4, hPos[2] + r.dir[2] * (endS * (hl + 0.06))], r.right, up, r.dir, 8.2, 0.62, 0.06, [0.94, 0.72, 0.38]);
      }

      // Aviation orange safety fascia band & crisp roof eaves gutter.
      solid.pushBox([hPos[0], hPos[1] + wallH + 0.48, hPos[2]], r.right, up, r.dir, hw + 0.50, 0.40, hl + 0.50, trimAmber);

      function hPt(sx, sy, sz) {
        return [
          hPos[0] + r.right[0] * sx + r.dir[0] * sz,
          hPos[1] + sy,
          hPos[2] + r.right[2] * sx + r.dir[2] * sz,
        ];
      }
      const eaveW = hw + 1.75;
      const eaveL = hl + 1.45;
      const eaveY = wallH + 0.80;
      const roofSlate = [0.34, 0.38, 0.44];
      // Front & rear gable triangular walls + recessed gable vent louver.
      solid.pushTri(hPt(-hw, eaveY, -hl), hPt(hw, eaveY, -hl), hPt(0, ridgeH, -hl), [0.37, 0.40, 0.46]);
      solid.pushTri(hPt(hw, eaveY, hl), hPt(-hw, eaveY, hl), hPt(0, ridgeH, hl), [0.37, 0.40, 0.46]);
      solid.pushBox([hPos[0] - r.dir[0] * (hl + 0.16), hPos[1] + 11.8, hPos[2] - r.dir[2] * (hl + 0.16)], r.right, up, r.dir, 2.2, 0.85, 0.18, steelDark);

      // Sloped standing-seam galvanized steel roof panels (warm slate metal, NOT solid flat blue!) + physical raised seam ribs!
      solid.pushQuad(hPt(-eaveW, eaveY - 0.3, -eaveL), hPt(-eaveW, eaveY - 0.3, eaveL), hPt(0, ridgeH + 0.45, eaveL), hPt(0, ridgeH + 0.45, -eaveL), roofSlate);
      solid.pushQuad(hPt(0, ridgeH + 0.45, -eaveL), hPt(0, ridgeH + 0.45, eaveL), hPt(eaveW, eaveY - 0.3, eaveL), hPt(eaveW, eaveY - 0.3, -eaveL), roofSlate);
      // Physical raised standing-seam roof battens & snow-retention bars along slopes (kills flat solid roof plane!).
      for (let rz = -hl + 1.5; rz <= hl - 1.5; rz += 5.0) {
        const lMid = hPt(-eaveW * 0.5, (eaveY + ridgeH) * 0.5 + 0.18, rz);
        const rMid = hPt( eaveW * 0.5, (eaveY + ridgeH) * 0.5 + 0.18, rz);
        solid.pushBox(lMid, r.right, up, r.dir, eaveW * 0.48, 0.16, 0.16, steelDark);
        solid.pushBox(rMid, r.right, up, r.dir, eaveW * 0.48, 0.16, 0.16, steelDark);
      }
      // Rooftop ridge ventilator monitor + snow cap strip along eaves.
      solid.pushBox([hPos[0], hPos[1] + ridgeH + 0.90, hPos[2]], r.right, up, r.dir, 1.45, 0.68, hl * 0.72, steelDark, roofSnow);

      // Runway-facing multi-panel recessed sliding hangar doors (Hangar 1 open revealing interior steel roof trusses & warm apron glow!).
      const doorX = -(hw + 0.16);
      const doorTop = 7.4;
      solid.pushBox([hPos[0] + r.right[0] * doorX, hPos[1] + doorTop * 0.5 + 0.5, hPos[2] + r.right[2] * doorX], r.right, up, r.dir, 0.22, doorTop * 0.5, 13.8, [0.06, 0.08, 0.11]);
      // Overhead steel door guide track header beam.
      solid.pushBox([hPos[0] + r.right[0] * (doorX - 0.32), hPos[1] + doorTop + 0.65, hPos[2] + r.right[2] * (doorX - 0.32)], r.right, up, r.dir, 0.38, 0.34, 15.2, steelDark);
      if (hs.openBay) {
        for (const s of [-1, 1]) {
          solid.pushBox([hPos[0] + r.right[0] * (doorX - 0.26) + r.dir[0] * (s * 10.6), hPos[1] + 4.1, hPos[2] + r.right[2] * (doorX - 0.26) + r.dir[2] * (s * 10.6)], r.right, up, r.dir, 0.22, 3.45, 3.4, [0.24, 0.28, 0.34]);
        }
        // Warm overhead bay strip lamps & visible structural steel gantry beam inside open hangar.
        emissive.pushBox([hPos[0] + r.right[0] * (doorX - 0.08), hPos[1] + 7.1, hPos[2] + r.right[2] * (doorX - 0.08)], r.right, up, r.dir, 0.14, 0.30, 7.6, [1.0, 0.76, 0.38]);
        solid.pushBox([hPos[0] + r.right[0] * (doorX - 0.04), hPos[1] + 6.4, hPos[2] + r.right[2] * (doorX - 0.04)], r.right, up, r.dir, 0.16, 0.22, 13.4, steelMid);
      } else {
        for (let d = 0; d < 4; d++) {
          const dz = -9.9 + d * 6.6;
          solid.pushBox([hPos[0] + r.right[0] * (doorX - 0.24) + r.dir[0] * dz, hPos[1] + 4.1, hPos[2] + r.right[2] * (doorX - 0.24) + r.dir[2] * dz], r.right, up, r.dir, 0.20, 3.40, 3.02, [0.26, 0.30, 0.36]);
        }
        emissive.pushBox([hPos[0] + r.right[0] * (doorX - 0.20), hPos[1] + 8.2, hPos[2] + r.right[2] * (doorX - 0.20)], r.right, up, r.dir, 0.14, 0.26, 12.6, [0.96, 0.76, 0.42]);
      }
      if (i === 0) {
        const annex = [hPos[0] - r.dir[0] * (hl + 5.2), hPos[1] + 2.8, hPos[2] - r.dir[2] * (hl + 5.2)];
        solid.pushBox(annex, r.right, up, r.dir, 8.6, 2.8, 5.2, concLight, roofSlate);
        glass.pushBox([annex[0] - r.right[0] * 8.68, annex[1] + 0.5, annex[2] - r.right[2] * 8.68], r.right, up, r.dir, 0.12, 0.95, 3.6, cabGlass);
      }
    }

    // Apron ground support equipment (yellow aircraft tug & GPU cart on hangar ramp for authentic human-scale reference!).
    const tugPos = runwayLocalToWorld(-22, halfW + 22, 0.85);
    solid.pushBox(tugPos, r.right, up, r.dir, 1.35, 0.65, 2.4, [0.88, 0.66, 0.14], [0.92, 0.72, 0.18]);
    glass.pushBox([tugPos[0], tugPos[1] + 0.85, tugPos[2] - r.dir[2] * 0.4], r.right, up, r.dir, 1.15, 0.45, 0.9, cabGlass);
    const gpuPos = runwayLocalToWorld(68, halfW + 25, 0.75);
    solid.pushBox(gpuPos, r.right, up, r.dir, 0.95, 0.58, 1.75, [0.86, 0.34, 0.12], steelDark);

    // ---- 3. Aviation Fuel Farm (twin cylindrical white tanks on concrete saddles) & Red/White Windsock ----
    for (let t = 0; t < 2; t++) {
      const fPos = runwayLocalToWorld(152, halfW + 30 + t * 9.5, 2.4);
      solid.pushBox([fPos[0] - r.dir[0] * 4.5, fPos[1] - 1.4, fPos[2] - r.dir[2] * 4.5], r.right, up, r.dir, 2.4, 1.0, 0.7, concMid);
      solid.pushBox([fPos[0] + r.dir[0] * 4.5, fPos[1] - 1.4, fPos[2] + r.dir[2] * 4.5], r.right, up, r.dir, 2.4, 1.0, 0.7, concMid);
      solid.pushHorizCyl(fPos, r.right, up, r.dir, 2.1, 2.1, 13.5, 12, [0.86, 0.88, 0.90]);
      solid.pushHorizCyl(fPos, r.right, up, r.dir, 2.16, 2.16, 1.2, 12, trimAmber);
    }
    // Windsock mast near touchdown zone (left of runway, clear of wings).
    const wsBase = runwayLocalToWorld(-halfL + 122, -halfW - 16.5, 0.2);
    solid.pushBox([wsBase[0], wsBase[1] + 3.8, wsBase[2]], r.right, up, r.dir, 0.14, 3.8, 0.14, [0.76, 0.78, 0.82]);
    for (let s = 0; s < 5; s++) {
      const segCol = (s & 1) === 0 ? [0.94, 0.30, 0.10] : [0.94, 0.94, 0.96];
      const sockC = [wsBase[0] + r.dir[0] * (0.6 + s * 0.72), wsBase[1] + 7.3 - s * 0.08, wsBase[2] + r.dir[2] * (0.6 + s * 0.72)];
      solid.pushHorizCyl(sockC, r.right, up, r.dir, 0.44 - s * 0.05, 0.39 - s * 0.05, 0.74, 8, segCol);
    }

    // ---- 4. Sleek Galvanized Steel Approach-Light Trestle Pier Extending Over Western Fjord Bay! ----
    const lightHalos = [];
    const galvSteel = [0.48, 0.52, 0.58];
    for (let k = 1; k <= 6; k++) {
      const a = -halfL - 26 - k * 24;
      const barY = -k * 0.10 + 0.12;
      const p = runwayLocalToWorld(a, 0, barY);
      const crossHalfW = k === 3 ? 6.4 : 3.0;
      const deckH = r.elevation + barY + 2.0;
      for (const s of [-1, 1]) {
        const pile = runwayLocalToWorld(a, s * Math.min(crossHalfW * 0.70, 3.2), barY - deckH * 0.5);
        solid.pushBox(pile, r.right, up, r.dir, 0.24, deckH * 0.5, 0.24, galvSteel);
      }
      solid.pushBox([p[0], p[1] - 0.32, p[2]], r.right, up, r.dir, crossHalfW + 0.5, 0.18, 0.36, galvSteel, concLight);
      const lampCount = k === 3 ? 5 : 3;
      for (let li = 0; li < lampCount; li++) {
        const frac = lampCount === 1 ? 0 : (li / (lampCount - 1)) * 2 - 1;
        const lp = runwayLocalToWorld(a, frac * crossHalfW * 0.85, barY + 0.16);
        emissive.pushBox(lp, r.right, up, r.dir, 0.22, 0.16, 0.16, [1.0, 0.88, 0.58]);
        lightHalos.push({ pos: lp, col: [1.0, 0.88, 0.58], size: 1.55, seqIdx: li === Math.floor(lampCount * 0.5) ? (7 - k) : 0 });
      }
    }

    // Grounded runway edge lamp stanchions + compact crisp bulbs (brightens cleanly in Aurora Night mode).
    for (let a = -halfL + 12; a <= halfL - 12; a += 40) {
      const isEnd = a > halfL - 130;
      const col = isEnd ? [1.0, 0.68, 0.18] : [1.0, 0.93, 0.74];
      for (const side of [-1, 1]) {
        const c = side * (halfW + 1.8);
        const post = runwayLocalToWorld(a, c, 0.42);
        const bulb = runwayLocalToWorld(a, c, 0.74);
        solid.pushBox(post, r.right, up, r.dir, 0.14, 0.34, 0.14, [0.18, 0.20, 0.24]);
        solid.pushBox(runwayLocalToWorld(a, c, 0.16), r.right, up, r.dir, 0.32, 0.08, 0.32, [0.85, 0.68, 0.18]);
        emissive.pushBox(bulb, r.right, up, r.dir, 0.15, 0.15, 0.15, col);
        lightHalos.push({ pos: bulb, col, size: 1.65 });
      }
    }

    // Embedded RWY 07 centerline inset lights (white -> alternating red/white rollout zone -> red departure bar).
    for (let a = -halfL + 26; a <= halfL - 22; a += 32) {
      const isAlt = a > halfL - 150;
      const isRed = isAlt && ((Math.round((a + halfL) / 32) & 1) === 1);
      const col = isRed ? [1.0, 0.20, 0.14] : [0.96, 0.98, 1.0];
      const lp = runwayLocalToWorld(a, 0, 0.36);
      emissive.pushBox(lp, r.right, up, r.dir, 0.14, 0.06, 0.18, col);
      lightHalos.push({ pos: [lp[0], lp[1] + 0.12, lp[2]], col, size: 1.30, nightOnly: true });
    }
    // Red departure end lights across far end of RWY 07.
    for (let c = -halfW + 4; c <= halfW - 4; c += 7.5) {
      const lp = runwayLocalToWorld(halfL + 1.0, c, 0.56);
      emissive.pushBox(lp, r.right, up, r.dir, 0.16, 0.14, 0.16, [1.0, 0.16, 0.12]);
      lightHalos.push({ pos: lp, col: [1.0, 0.18, 0.12], size: 1.55 });
    }

    // Warm apron floodlights & ATC cab beacon glow (rich night airbase atmosphere!).
    for (const fa of [-48, 32, 102]) {
      const fp = runwayLocalToWorld(fa, halfW + 28, 7.6);
      lightHalos.push({ pos: fp, col: [1.0, 0.80, 0.46], size: 4.8, nightOnly: true });
    }
    lightHalos.push({ pos: [towerBase[0], towerBase[1] + 25.0, towerBase[2]], col: [1.0, 0.78, 0.42], size: 5.5, nightOnly: true });

    // Distance-remaining marker boards along left runway edge (authentic aviation scale cue!).
    for (let k = 1; k <= 3; k++) {
      const a = -halfL + k * 135;
      const sp = runwayLocalToWorld(a, -halfW - 5.2, 0.95);
      solid.pushBox(sp, r.right, up, r.dir, 0.95, 0.72, 0.14, [0.09, 0.10, 0.12]);
      solid.pushBox([sp[0], sp[1] - 0.72, sp[2]], r.right, up, r.dir, 0.10, 0.35, 0.10, steelDark);
    }

    // Compact green threshold lamps across RWY 07 entry.
    for (let c = -halfW + 4; c <= halfW - 4; c += 7.5) {
      const post = runwayLocalToWorld(-halfL - 1.2, c, 0.34);
      const bulb = runwayLocalToWorld(-halfL - 1.2, c, 0.60);
      solid.pushBox(post, r.right, up, r.dir, 0.12, 0.26, 0.12, steelDark);
      emissive.pushBox(bulb, r.right, up, r.dir, 0.16, 0.14, 0.16, [0.18, 0.92, 0.46]);
      lightHalos.push({ pos: bulb, col: [0.20, 0.96, 0.50], size: 1.50 });
    }

    // Tower red beacon halo.
    lightHalos.push({ pos: [antPos[0], towerBase[1] + 33.6, antPos[2]], col: [1.0, 0.22, 0.14], size: 2.8 });

    // Sleek Low-Profile Baffled Matte-Black PAPI 4-Lamp Optical Housings on Frangible Legs (unoccluded front lens so 3D PAPI matches MFD 1:1!).
    const papiPositions = [];
    for (let i = 0; i < 4; i++) {
      const cOff = -halfW - 5.2 - i * 2.45;
      const hp = runwayLocalToWorld(-halfL + 68, cOff, 0.56);
      solid.pushBox(runwayLocalToWorld(-halfL + 68, cOff - 0.32, 0.26), r.right, up, r.dir, 0.06, 0.26, 0.06, steelDark);
      solid.pushBox(runwayLocalToWorld(-halfL + 68, cOff + 0.32, 0.26), r.right, up, r.dir, 0.06, 0.26, 0.06, steelDark);
      solid.pushBox(hp, r.right, up, r.dir, 0.56, 0.24, 0.48, [0.11, 0.12, 0.14], [0.68, 0.52, 0.16]);
      papiPositions.push(runwayLocalToWorld(-halfL + 67.34, cOff, 0.56));
    }

    return {
      tarmacMesh: tarmac.build(),
      solidMesh: solid.build(),
      glassMesh: glass.build(),
      emissiveMesh: emissive.build(),
      papiPositions,
      lightHalos,
    };
  }

  // Deterministic procedural 1024x512 RGBA botanical alpine foliage atlas (4x2 = 8 distinct non-conical tree & shrub species!).
  function buildFoliageAtlasCanvas() {
    const W = 1024;
    const H = 512;
    const tile = 256;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    let seed = 918273;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    function drawFoliageCluster(cx, cy, rx, ry, angle, rgbDark, rgbMid, rgbLight, snowAmt, density) {
      const tufts = density || 18;
      for (let k = 0; k < tufts; k++) {
        const a = rand() * Math.PI * 2;
        const r = Math.pow(rand(), 0.62);
        const lx = Math.cos(a) * rx * r;
        const ly = Math.sin(a) * ry * r;
        const ca = Math.cos(angle), sa = Math.sin(angle);
        const px = cx + lx * ca - ly * sa;
        const py = cy + lx * sa + ly * ca;
        const shade = M.clamp(0.45 - (ly / Math.max(ry, 1)) * 0.42 + (rand() - 0.5) * 0.38, 0, 1);
        const cA = shade < 0.5 ? rgbDark : rgbMid;
        const cB = shade < 0.5 ? rgbMid : rgbLight;
        const t = shade < 0.5 ? shade * 2 : (shade - 0.5) * 2;
        const cr = Math.round(M.lerp(cA[0], cB[0], t));
        const cg = Math.round(M.lerp(cA[1], cB[1], t));
        const cb = Math.round(M.lerp(cA[2], cB[2], t));

        // Irregular organic needle/leaf spray strokes (breaks flat circles & cone edges).
        ctx.strokeStyle = `rgb(${cr},${cg},${cb})`;
        ctx.lineWidth = 2.0 + rand() * 2.6;
        ctx.lineCap = 'round';
        const nl = 5.5 + rand() * 8.5;
        const dirA = angle + (rand() - 0.5) * 2.4;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(dirA) * nl, py + Math.sin(dirA) * nl + 2.2);
        ctx.stroke();

        if (snowAmt > 0.04 && ly < -ry * 0.08 && rand() < snowAmt) {
          const sr = 3.0 + rand() * 4.8;
          ctx.fillStyle = rand() < 0.35 ? 'rgb(198,210,228)' : 'rgb(232,237,245)';
          ctx.beginPath();
          ctx.ellipse(px, py - 2.4, sr * 1.4, sr * 0.62, angle * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    function drawBoughLimb(x0, y0, x1, y1, width, barkCol, rgbDark, rgbMid, rgbLight, snowAmt, clumps) {
      ctx.strokeStyle = barkCol;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      const mx = (x0 + x1) * 0.5 + (rand() - 0.5) * 10;
      const my = (y0 + y1) * 0.5 + 6 + rand() * 8;
      ctx.quadraticCurveTo(mx, my, x1, y1);
      ctx.stroke();

      const steps = clumps || 4;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const bx = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * mx + t * t * x1;
        const by = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * my + t * t * y1;
        const radX = (14 + rand() * 14) * (1.15 - t * 0.35);
        const radY = (9 + rand() * 9) * (1.1 - t * 0.25);
        drawFoliageCluster(bx, by, radX, radY, (x1 > x0 ? 0.22 : -0.22) + (rand() - 0.5) * 0.3, rgbDark, rgbMid, rgbLight, snowAmt, 16);
      }
    }

    function paintTile(col, row, drawFn) {
      const ox = col * tile;
      const oy = row * tile;
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, tile, tile);
      ctx.clip();
      drawFn(ox, oy);
      ctx.restore();
    }

    // Tile 0: Old-Growth Asymmetric Alpine Norway Spruce (ragged broken spire, wind-gaps, drooping dark pine boughs)
    paintTile(0, 0, (ox, oy) => {
      const cx = ox + 128, baseY = oy + 248, topY = oy + 16;
      const bend = -10 + rand() * 20;
      ctx.strokeStyle = '#3d2a1e'; ctx.lineWidth = 10; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx, baseY); ctx.quadraticCurveTo(cx + bend, oy + 135, cx + bend * 0.3, topY + 18); ctx.stroke();
      for (let i = 0; i < 14; i++) {
        const u = 0.14 + (i / 13) * 0.80;
        if (u > 0.30 && u < 0.78 && rand() < 0.24) continue;
        const ty = baseY - u * (baseY - topY);
        const tx = cx + bend * Math.sin(u * Math.PI) * 0.6;
        const span = 88 * Math.pow(1 - u * 0.82, 0.72) * (0.55 + rand() * 0.75);
        const side = (i & 1) === 0 ? -1 : 1;
        drawBoughLimb(tx, ty, tx + side * span, ty + 14 + rand() * 14, 3.6 * (1 - u * 0.5), '#3d2a1e', [20, 46, 36], [38, 76, 48], [72, 114, 62], 0.14 * u, 4);
        if (rand() < 0.68) {
          drawBoughLimb(tx, ty + 5, tx - side * span * (0.45 + rand() * 0.55), ty + 16 + rand() * 12, 3.0 * (1 - u * 0.5), '#3d2a1e', [20, 46, 36], [38, 76, 48], [72, 114, 62], 0.14 * u, 3);
        }
      }
      drawFoliageCluster(cx + bend * 0.3, topY + 16, 18, 20, 0.1, [24, 52, 40], [44, 84, 52], [80, 122, 66], 0.20, 16);
    });

    // Tile 1: Wind-Flagged High-Ridge Spruce (asymmetrical one-sided alpine krummholz-influenced pine)
    paintTile(1, 0, (ox, oy) => {
      const cx = ox + 118, baseY = oy + 248, topY = oy + 24;
      ctx.strokeStyle = '#473124'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - 8, baseY); ctx.quadraticCurveTo(cx + 6, oy + 140, cx + 22, topY + 18); ctx.stroke();
      for (let i = 0; i < 12; i++) {
        const u = 0.18 + (i / 11) * 0.76;
        const ty = baseY - u * (baseY - topY);
        const tx = M.lerp(cx - 8, cx + 22, u);
        // Wind blows left-to-right: long streaming boughs on right, stunted irregular twigs on left.
        const spanR = (42 + (1 - u) * 58) * (0.65 + rand() * 0.55);
        const spanL = (16 + (1 - u) * 34) * (0.4 + rand() * 0.7);
        drawBoughLimb(tx, ty, tx + spanR, ty + 6 + rand() * 12, 3.4, '#473124', [22, 48, 38], [42, 82, 52], [78, 118, 66], 0.18, 4);
        if (rand() < 0.60) {
          drawBoughLimb(tx, ty + 4, tx - spanL, ty + 10 + rand() * 10, 2.6, '#473124', [22, 48, 38], [42, 82, 52], [78, 118, 66], 0.12, 2);
        }
      }
      drawFoliageCluster(cx + 26, topY + 20, 24, 16, 0.25, [24, 52, 40], [46, 86, 56], [84, 124, 70], 0.22, 16);
    });

    // Tile 2: Ancient Scots / Mountain Pine (crooked bare reddish trunk + flat-topped umbrella needle clouds — ZERO cone!)
    paintTile(2, 0, (ox, oy) => {
      const cx = ox + 128, baseY = oy + 248;
      ctx.strokeStyle = '#6d4129'; ctx.lineWidth = 12; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - 6, baseY); ctx.bezierCurveTo(cx - 22, oy + 175, cx + 24, oy + 118, cx + 4, oy + 62); ctx.stroke();
      const branches = [
        [cx - 4, oy + 112, cx - 78, oy + 82],
        [cx + 6, oy + 104, cx + 82, oy + 76],
        [cx + 2, oy + 82,  cx - 56, oy + 46],
        [cx + 4, oy + 76,  cx + 64, oy + 44],
        [cx + 2, oy + 62,  cx - 12, oy + 32],
      ];
      for (const b of branches) {
        drawBoughLimb(b[0], b[1], b[2], b[3], 5.2, '#6d4129', [24, 54, 38], [46, 86, 50], [88, 128, 66], 0.06, 4);
        drawFoliageCluster(b[2], b[3] - 4, 34 + rand() * 12, 18 + rand() * 8, (rand() - 0.5) * 0.25, [24, 54, 38], [48, 88, 52], [92, 132, 68], 0.08, 22);
      }
    });

    // Tile 3: Broad-Crowned Alpine Stone Pine / Cedar (gnarled spreading multi-tiered organic clouds)
    paintTile(3, 0, (ox, oy) => {
      const cx = ox + 128, baseY = oy + 248;
      ctx.strokeStyle = '#4e3628'; ctx.lineWidth = 11; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx, baseY); ctx.quadraticCurveTo(cx - 10, oy + 140, cx + 4, oy + 42); ctx.stroke();
      const pads = [
        [-64, 158, 38, 18], [58, 152, 40, 19], [-52, 114, 42, 20], [54, 108, 42, 19],
        [-38, 72, 36, 18],  [40, 68, 34, 18],  [0, 42, 42, 22],    [-4, 118, 36, 20],
      ];
      for (const p of pads) {
        drawBoughLimb(cx, oy + p[1] + 18, cx + p[0], oy + p[1], 4.2, '#4e3628', [22, 50, 40], [42, 82, 54], [76, 118, 68], 0.14, 3);
        drawFoliageCluster(cx + p[0], oy + p[1], p[2], p[3], (rand() - 0.5) * 0.22, [22, 50, 40], [44, 84, 54], [82, 122, 70], 0.16, 20);
      }
    });

    // Tile 4: Natural Muted Autumn Alpine Larch (warm golden-bronze & olive-ochre, organic feathery sprays — NOT neon mustard!)
    paintTile(0, 1, (ox, oy) => {
      const cx = ox + 128, baseY = oy + 248, topY = oy + 22;
      ctx.strokeStyle = '#533a27'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx, baseY); ctx.quadraticCurveTo(cx + 12, oy + 140, cx - 4, topY + 20); ctx.stroke();
      for (let i = 0; i < 12; i++) {
        const u = 0.22 + (i / 11) * 0.72;
        if (rand() < 0.18) continue;
        const ty = baseY - u * (baseY - topY);
        const tx = cx + Math.sin(u * Math.PI) * 10;
        const spanL = (26 + (1 - u) * 62) * (0.55 + rand() * 0.65);
        const spanR = (26 + (1 - u) * 62) * (0.55 + rand() * 0.65);
        drawBoughLimb(tx, ty, tx - spanL, ty + 10 + rand() * 12, 3.2, '#533a27', [78, 64, 28], [134, 102, 42], [186, 140, 62], 0.04, 3);
        drawBoughLimb(tx, ty + 4, tx + spanR, ty + 10 + rand() * 12, 3.2, '#533a27', [78, 64, 28], [134, 102, 42], [186, 140, 62], 0.04, 3);
      }
      drawFoliageCluster(cx - 4, topY + 24, 24, 20, 0.0, [82, 68, 30], [138, 106, 44], [192, 146, 66], 0.05, 18);
    });

    // Tile 5: Snow-Laden Subalpine Spruce (heavy frost-laden drooping asymmetric limbs for upper treeline)
    paintTile(1, 1, (ox, oy) => {
      const cx = ox + 128, baseY = oy + 248, topY = oy + 18;
      ctx.strokeStyle = '#362820'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx, baseY); ctx.quadraticCurveTo(cx - 8, oy + 135, cx + 4, topY + 18); ctx.stroke();
      for (let i = 0; i < 13; i++) {
        const u = 0.12 + (i / 12) * 0.82;
        if (u > 0.25 && u < 0.78 && rand() < 0.20) continue;
        const ty = baseY - u * (baseY - topY);
        const tx = cx - Math.sin(u * Math.PI) * 8;
        const span = (22 + Math.pow(1 - u * 0.85, 0.75) * 74) * (0.6 + rand() * 0.65);
        drawBoughLimb(tx, ty, tx - span * (0.6 + rand() * 0.5), ty + 18 + rand() * 10, 3.4, '#362820', [22, 44, 42], [40, 74, 62], [74, 106, 92], 0.68, 4);
        drawBoughLimb(tx, ty + 4, tx + span * (0.6 + rand() * 0.5), ty + 18 + rand() * 10, 3.4, '#362820', [22, 44, 42], [40, 74, 62], [74, 106, 92], 0.68, 4);
      }
      drawFoliageCluster(cx + 4, topY + 20, 22, 18, 0.0, [24, 46, 44], [46, 80, 66], [84, 114, 98], 0.78, 18);
    });

    // Tile 6: Alpine Krummholz & Juniper Scrub Bush (low, wide, gnarly wind-swept cushion shrub — anchors shores & runway bluffs!)
    paintTile(2, 1, (ox, oy) => {
      const cx = ox + 128, baseY = oy + 246;
      const stems = [[-62, 154], [-22, 128], [26, 134], [68, 158], [0, 148]];
      for (const s of stems) {
        drawBoughLimb(cx, baseY, cx + s[0], oy + s[1], 4.8, '#4a3425', [24, 52, 34], [48, 86, 46], [86, 120, 58], 0.10, 3);
        drawFoliageCluster(cx + s[0], oy + s[1], 42 + rand() * 14, 28 + rand() * 10, (rand() - 0.5) * 0.3, [24, 52, 34], [52, 90, 48], [94, 128, 62], 0.12, 26);
      }
    });

    // Tile 7: Weathered Alpine Birch / High-Mountain Scrub-Pine (irregular multi-stem open-crowned foliage)
    paintTile(3, 1, (ox, oy) => {
      const cx = ox + 128, baseY = oy + 248;
      ctx.strokeStyle = '#7c766d'; ctx.lineWidth = 6.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - 4, baseY); ctx.quadraticCurveTo(cx - 28, oy + 150, cx - 18, oy + 52); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 4, baseY); ctx.quadraticCurveTo(cx + 26, oy + 155, cx + 24, oy + 62); ctx.stroke();
      const clusters = [[-46, 110, 34, 24], [-18, 66, 38, 26], [38, 102, 36, 24], [24, 62, 34, 24], [2, 92, 32, 24]];
      for (const c of clusters) {
        drawFoliageCluster(cx + c[0], oy + c[1], c[2], c[3], (rand() - 0.5) * 0.4, [38, 64, 34], [74, 106, 48], [122, 146, 68], 0.04, 22);
      }
    });

    return canvas;
  }

  // Ecological clustered alpha-cutout alpine forest & krummholz scrub (4x2 atlas, per-vertex AO, ZERO uniform rows or cones!).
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

    function pushCard(p0, p1, p2, p3, n, u0, v0, u1, v1, tintBot, tintTop) {
      pushVert(p0, n, u0, v1, tintBot);
      pushVert(p1, n, u1, v1, tintBot);
      pushVert(p2, n, u1, v0, tintTop);
      pushVert(p0, n, u0, v1, tintBot);
      pushVert(p2, n, u1, v0, tintTop);
      pushVert(p3, n, u0, v0, tintTop);
    }

    let placed = 0;
    const maxTrees = 5600;

    function addOrganicTree(x, y, z, hScale, wScale, tileIdx, tint, yaw, leanX, leanZ) {
      const col = tileIdx & 3;
      const row = (tileIdx >> 2) & 1;
      const u0 = col * 0.25 + 0.006;
      const u1 = col * 0.25 + 0.244;
      const v0 = row * 0.50 + 0.012;
      const v1 = row * 0.50 + 0.488;

      const baseY = y - 1.4;
      const topX = x + leanX * hScale;
      const topY = baseY + hScale;
      const topZ = z + leanZ * hScale;
      // Grounded vertical AO: darker shaded lower trunk/boughs blending into soil, bright sunlit upper crown.
      const tintBot = tint * 0.66;
      const tintTop = tint * 1.12;

      for (let k = 0; k < 3; k++) {
        const ang = yaw + k * (Math.PI / 3) + (k - 1) * 0.14;
        const dx = Math.cos(ang) * wScale * 0.5;
        const dz = Math.sin(ang) * wScale * 0.5;
        const n = M.vec3Norm([-Math.sin(ang) * 0.68, 0.64, Math.cos(ang) * 0.68]);
        const p0 = [x - dx, baseY, z - dz];
        const p1 = [x + dx, baseY, z + dz];
        const p2 = [topX + dx * 0.94, topY, topZ + dz * 0.94];
        const p3 = [topX - dx * 0.94, topY, topZ - dz * 0.94];
        pushCard(p0, p1, p2, p3, n, u0, v0, u1, v1, tintBot, tintTop);
      }

      // Tilted volumetric upper bough cap breaks cross-card look from airborne chase cameras!
      const midY = baseY + hScale * 0.58;
      const rw = wScale * 0.46;
      const ca = Math.cos(yaw), sa = Math.sin(yaw);
      const q0 = [x + (-ca - sa) * rw, midY - 0.9, z + (-sa + ca) * rw];
      const q1 = [x + ( ca - sa) * rw, midY + 0.7, z + ( sa + ca) * rw];
      const q2 = [x + ( ca + sa) * rw, midY + 1.0, z + ( sa - ca) * rw];
      const q3 = [x + (-ca + sa) * rw, midY - 0.5, z + (-sa - ca) * rw];
      pushCard(q0, q1, q2, q3, [0, 1, 0], u0 + 0.02, v0 + 0.03, u1 - 0.02, v1 - 0.16, tint * 0.96, tint * 1.06);

      placed++;
    }

    function tryPlaceStand(cx, cz, baseScaleMin, baseScaleSpan, standSize) {
      if (placed >= maxTrees) return;
      const cy = sampleTerrainHeight(cx, cz);
      if (cy < 4.0 || cy > 56) return;
      const cNorm = sampleTerrainNormal(cx, cz);
      // Strictly place alpine conifer groves on soil benches & valley slopes — NEVER perched on sheer bare rock cliffs!
      if (cNorm[1] < 0.82) return;

      const moisture = fbm2(cx * 0.0046 + 4.1, cz * 0.0046 - 2.3, 3);
      if (moisture < 0.36) return;
      const larchPocket = fbm2(cx * 0.0062 - 3.7, cz * 0.0062 + 5.2, 2);

      for (let k = 0; k < standSize && placed < maxTrees; k++) {
        const edgeFrac = Math.pow(rand(), 0.72);
        const ang = rand() * Math.PI * 2;
        const rad = edgeFrac * (14 + standSize * 4.2);
        const x = cx + Math.cos(ang) * rad;
        const z = cz + Math.sin(ang) * rad;
        const y = sampleTerrainHeight(x, z);
        if (y < 4.2 || y > 58) continue;
        const norm = sampleTerrainNormal(x, z);
        const minNy = y < 38 ? 0.82 : 0.86;
        if (norm[1] < minNy) continue;
        const hDrop = Math.max(
          Math.abs(sampleTerrainHeight(x + 7, z) - y),
          Math.abs(sampleTerrainHeight(x - 7, z) - y),
          Math.abs(sampleTerrainHeight(x, z + 7) - y),
          Math.abs(sampleTerrainHeight(x, z - 7) - y)
        );
        if (hDrop > 3.2) continue;

        const local = worldToRunwayLocal(x, z);
        // Keep RWY 07 promontory & nearby foreground strictly for true 3D branching trees (ZERO cross-cards up close!).
        if (Math.abs(local.along) < 420 && Math.abs(local.across - 12) < 185) continue;
        if (local.along < -245 && local.along > -690 && Math.abs(local.across) < 66) continue;

        const ageFactor = 1.14 - edgeFrac * 0.48;
        const treelineFade = 1.0 - M.smoothstep(42, 58, y) * 0.48;
        let hScale = (baseScaleMin + rand() * baseScaleSpan) * ageFactor * treelineFade;
        let wScale = hScale * (0.66 + rand() * 0.28);

        let tileIdx = 0;
        if (edgeFrac > 0.82 && rand() < 0.45) {
          tileIdx = 6;
          hScale *= 0.46;
          wScale = hScale * (1.20 + rand() * 0.35);
        } else if (y > 44 + rand() * 8) {
          tileIdx = rand() < 0.72 ? 5 : 1;
        } else if (larchPocket > 0.58 && rand() < 0.26 && y > 16) {
          tileIdx = 4;
        } else {
          const rSp = rand();
          tileIdx = rSp < 0.42 ? 0 : (rSp < 0.68 ? 1 : (rSp < 0.86 ? 2 : 3));
        }

        const tint = 0.82 + rand() * 0.34;
        const yaw = rand() * Math.PI * 2;
        const leanX = (rand() - 0.5) * 0.13;
        const leanZ = (rand() - 0.5) * 0.13;
        addOrganicTree(x, y, z, hScale, wScale, tileIdx, tint, yaw, leanX, leanZ);
      }
    }

    // Pass 1: Ecological stands along canyon foothills, glacial benches & hanging tributary valleys.
    for (let i = 0; i < 3400 && placed < 3650; i++) {
      const x = M.lerp(-1720, 1020, rand());
      const cZ = fjordCenterZ(x);
      const side = rand() < 0.5 ? -1 : 1;
      const offset = 118 + Math.pow(rand(), 1.25) * 560;
      tryPlaceStand(x, cZ + side * offset, 12.2, 13.8, 6 + ((rand() * 6) | 0));
    }

    // Pass 2: Broad alpine valley & bay perimeter stands (distant slopes only; RWY 07 promontory uses true 3D trees).
    for (let i = 0; i < 2900 && placed < maxTrees - 280; i++) {
      const x = M.lerp(W.minX + 120, W.maxX - 120, rand());
      const z = M.lerp(W.minZ + 120, W.maxZ - 120, rand());
      tryPlaceStand(x, z, 11.8, 13.6, 5 + ((rand() * 6) | 0));
    }

    return { vertices: new Float32Array(data), vertexCount: data.length / 9 };
  }

  // Multi-faceted fractured cleaved granite boulders & interlocking talus rock clusters (ZERO 4-sided pyramids!).
  function buildBouldersMesh() {
    const mb = createMeshBuilder();
    let seed = 7731;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    // 27-face cleaved irregular granite polyhedron (9-sided multi-tiered angular outcrop — eliminates chunky 6-sided boulders!).
    function pushCleavedRock(x, y, z, rx, ry, rz, yaw, snowTop, mossTop) {
      const N = 9;
      const ca = Math.cos(yaw), sa = Math.sin(yaw);
      function xf(lx, ly, lz) {
        return [
          x + lx * ca - lz * sa,
          y + ly,
          z + lx * sa + lz * ca,
        ];
      }
      const shade = 0.78 + rand() * 0.32;
      const baseCol = [0.22 * shade, 0.24 * shade, 0.28 * shade];
      const faceCol = [0.30 * shade, 0.32 * shade, 0.36 * shade];
      let topCol = [0.38 * shade, 0.39 * shade, 0.42 * shade];
      if (snowTop > 0.05) {
        topCol = [M.lerp(topCol[0], 0.85, snowTop), M.lerp(topCol[1], 0.87, snowTop), M.lerp(topCol[2], 0.91, snowTop)];
      } else if (mossTop > 0.05) {
        topCol = [M.lerp(topCol[0], 0.21, mossTop), M.lerp(topCol[1], 0.30, mossTop), M.lerp(topCol[2], 0.18, mossTop)];
      }

      const ringBot = [];
      const ringMid = [];
      const ringTop = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + (rand() - 0.5) * 0.20;
        const cr = Math.cos(a), sr = Math.sin(a);
        const radVar = 0.78 + rand() * 0.38;
        const midVar = 0.70 + rand() * 0.34;
        const topVar = 0.32 + rand() * 0.28;
        ringBot.push(xf(cr * rx * radVar, -ry * 0.48, sr * rz * radVar));
        ringMid.push(xf(cr * rx * midVar, ry * (0.18 + rand() * 0.28), sr * rz * midVar));
        ringTop.push(xf(cr * rx * topVar + (rand() - 0.5) * rx * 0.14, ry * (0.68 + rand() * 0.26), sr * rz * topVar + (rand() - 0.5) * rz * 0.14));
      }
      const crown = xf((rand() - 0.5) * rx * 0.20, ry * (0.88 + rand() * 0.18), (rand() - 0.5) * rz * 0.20);

      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        const sideC = (i & 1) === 0 ? baseCol : faceCol;
        mb.pushQuad(ringBot[i], ringBot[j], ringMid[j], ringMid[i], sideC);
        mb.pushQuad(ringMid[i], ringMid[j], ringTop[j], ringTop[i], faceCol);
        mb.pushTri(ringTop[i], ringTop[j], crown, topCol);
      }
    }

    // Place interlocking geological rock cluster (1 anchor monolith + 2-3 companion fractured talus chunks).
    function pushRockCluster(x, y, z, scale, snowTop, mossTop) {
      const yaw = rand() * Math.PI * 2;
      pushCleavedRock(x, y, z, scale * (0.9 + rand() * 0.45), scale * (0.52 + rand() * 0.40), scale * (0.85 + rand() * 0.45), yaw, snowTop, mossTop);
      const companions = 2 + ((rand() * 2) | 0);
      for (let k = 0; k < companions; k++) {
        const a = yaw + (k + 0.5) * 2.1 + (rand() - 0.5) * 0.7;
        const dist = scale * (0.75 + rand() * 0.85);
        const cx = x + Math.cos(a) * dist;
        const cz = z + Math.sin(a) * dist;
        const cy = sampleTerrainHeight(cx, cz);
        const cs = scale * (0.38 + rand() * 0.36);
        pushCleavedRock(cx, cy, cz, cs * (0.9 + rand() * 0.4), cs * (0.48 + rand() * 0.35), cs * (0.9 + rand() * 0.4), rand() * Math.PI * 2, snowTop * 0.8, mossTop * 0.8);
      }
    }

    // 1. Dense fjord canyon shoreline littoral boulders & cliff-base talus fans (anchors canyon walls to water!).
    let clusters = 0;
    for (let i = 0; i < 6500 && clusters < 340; i++) {
      const x = M.lerp(-1720, 1180, rand());
      const z = M.lerp(-1040, 1040, rand());
      const y = sampleTerrainHeight(x, z);
      const isShore = y >= -0.6 && y <= 7.5;
      const isTalus = y > 20 && y < 145 && sampleErosionAt(x, z) > 0.22 && sampleTerrainNormal(x, z)[1] >= 0.62;
      if (!isShore && !isTalus) continue;
      const local = worldToRunwayLocal(x, z);
      if (Math.abs(local.along) < 308 && Math.abs(local.across - 12) < 78) continue;
      const s = isShore ? (3.2 + rand() * 5.0) : (2.6 + rand() * 4.2);
      pushRockCluster(x, y, z, s, y > 74 ? 0.62 : 0.0, isShore && y > 2.2 ? 0.35 : 0.0);
      clusters++;
    }

    // 2. Dense engineered basalt riprap & coastal rock outcrops ringing the RWY 07 promontory shoreline & western seawall flanks!
    for (let i = 0; i < 150; i++) {
      const ang = (i / 150) * Math.PI * 2 + (rand() - 0.5) * 0.04;
      const along = Math.cos(ang) * (324 + (rand() - 0.5) * 28);
      const across = 12 + Math.sin(ang) * (96 + (rand() - 0.5) * 18);
      // Keep approach trestle centerline clear while lining both flanks of the western seawall with bold basalt riprap!
      if (along < -250 && Math.abs(across) < 36) continue;
      const wp = runwayLocalToWorld(along, across, 0);
      const y = sampleTerrainHeight(wp[0], wp[2]);
      if (y < -1.0 || y > 13.0) continue;
      pushRockCluster(wp[0], y, wp[2], 3.4 + rand() * 4.6, 0.0, y > 3.8 ? 0.28 : 0.0);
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
    pushLayer(72,  4600, 0.0);
    pushLayer(114, 4600, 0.22);
    pushLayer(295, 4800, 1.0);
    pushLayer(380, 4800, 1.2);
    return { vertices: new Float32Array(verts), vertexCount: verts.length / 6 };
  }

  // Sculpted 3D multi-puff drifting volumetric clouds (11 floats/vert: center3, corner2, radius, hFrac, tier, seed, driftSpd, alpha).
  // Tier 0 = low valley cloud-sea billows, Tier 1 = mid-altitude cumulus formations, Tier 2 = high alpine cloud banks.
  function buildVolumetricCloudsMesh() {
    const data = [];
    let seed = 88421;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    function pushPuff(cx, cy, cz, radius, hFrac, tier, pSeed, driftSpd, alpha) {
      for (let i = 0; i < 6; i++) {
        data.push(cx, cy, cz, corners[i][0], corners[i][1], radius, hFrac, tier, pSeed, driftSpd, alpha);
      }
    }

    function addCumulusCluster(cx, cy, cz, spanX, spanY, spanZ, puffCount, tier, driftSpd, baseAlpha) {
      for (let i = 0; i < puffCount; i++) {
        const isCrown = i >= Math.floor(puffCount * 0.55);
        const u = (rand() - 0.5) * 2.0;
        const v = (rand() - 0.5) * 2.0;
        const radial = Math.min(1.0, Math.hypot(u, v));
        const px = cx + u * spanX * (isCrown ? 0.55 : 0.92);
        const pz = cz + v * spanZ * (isCrown ? 0.55 : 0.92);
        const hFrac = isCrown
          ? M.clamp(0.55 + (1 - radial * 0.6) * 0.45 + rand() * 0.15, 0.45, 1.0)
          : M.clamp(0.08 + (1 - radial * 0.5) * 0.40 + rand() * 0.12, 0.0, 0.58);
        const py = cy + (hFrac - 0.32) * spanY;
        const rad = (isCrown ? 0.48 : 0.62) * Math.max(spanX, spanZ) * (0.48 + rand() * 0.34);
        pushPuff(px, py, pz, rad, hFrac, tier, rand() * 100.0, driftSpd, baseAlpha * (0.82 + rand() * 0.32));
      }
    }

    // Tier 0: Rich multi-layered valley Cloud Sea billows weaving between fjord canyon walls & snow peaks (prominent in Cloudy!).
    for (let i = 0; i < 56; i++) {
      const x = M.lerp(-1450, 1650, rand());
      const cZ = fjordCenterZ(x);
      const side = (i & 1) === 0 ? -1 : 1;
      const distOff = (i < 30 ? (135 + rand() * 340) : (420 + rand() * 680));
      const z = cZ + side * distOff;
      // Keep RWY 07 immediate approach & runway deck clear so landing visibility stays crystal clear.
      const loc = worldToRunwayLocal(x, z);
      if (Math.abs(loc.along) < 390 && Math.abs(loc.across) < 175) continue;
      const y = 52 + rand() * 58;
      addCumulusCluster(x, y, z, 115 + rand() * 95, 38 + rand() * 26, 95 + rand() * 82, 8, 0.0, 3.4 + rand() * 2.4, 0.86);
    }

    // Tier 1: Mid-altitude sculpted volumetric alpine cumulus formations drifting slowly over the fjord & distant passes.
    const heroClouds = [
      [120, 178, -260, 130, 48, 95],
      [420, 196, -540, 155, 56, 110],
      [-160, 162, -230, 125, 46, 95],
      [980, 215, -490, 185, 62, 130],
      [-760, 184, 410, 135, 50, 100],
      [260, 168, 120, 145, 52, 105],
    ];
    for (let h = 0; h < heroClouds.length; h++) {
      const hc = heroClouds[h];
      addCumulusCluster(hc[0], hc[1], hc[2], hc[3], hc[4], hc[5], 10, 1.0, 4.8 + h * 0.4, 0.92);
    }
    for (let i = 0; i < 38; i++) {
      const x = M.lerp(-2200, 2200, rand());
      const z = M.lerp(-1700, 1700, rand());
      const y = 158 + rand() * 115;
      addCumulusCluster(x, y, z, 145 + rand() * 125, 58 + rand() * 40, 120 + rand() * 100, 9, 1.0, 5.2 + rand() * 3.4, 0.86);
    }

    // Tier 2: High sunlit / moonlit stratocumulus & lenticular ridge banners framing distant peaks.
    for (let i = 0; i < 22; i++) {
      const x = M.lerp(-2600, 2500, rand());
      const z = M.lerp(-2100, 2100, rand());
      const y = 315 + rand() * 115;
      addCumulusCluster(x, y, z, 230 + rand() * 170, 52 + rand() * 34, 140 + rand() * 120, 7, 2.0, 7.5 + rand() * 4.0, 0.72);
    }

    return { vertices: new Float32Array(data), vertexCount: data.length / 11 };
  }

  function buildUnitCube(col) {
    const mb = createMeshBuilder();
    mb.pushBox([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], 0.5, 0.5, 0.5, col);
    return mb.build();
  }

    // Sleek ultra-thin 48-segment holographic target ring (crisp HUD-matched guide without cluttering frame).
  function buildRingMesh() {
    const mb = createMeshBuilder();
    const segs = 48;
    const outerR = 1.0;
    const innerR = 0.985;
    const depth = 0.012;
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
      const p0 = [ca * 1.045 - tx * 0.012, sa * 1.045 - ty * 0.012, 0];
      const p1 = [ca * 1.045 + tx * 0.012, sa * 1.045 + ty * 0.012, 0];
      const p2 = [ca * 0.905 + tx * 0.006, sa * 0.905 + ty * 0.006, 0];
      const p3 = [ca * 0.905 - tx * 0.006, sa * 0.905 - ty * 0.006, 0];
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
    buildVolumetricCloudsMesh,
    buildRingMesh,
    buildUnitCube,
  };
})(window);
