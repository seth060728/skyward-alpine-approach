// SKYWARD: Alpine Approach — Deterministic 4-layer fjord terrain, RWY 07 complex, and pine forest builder.
(function (global) {
  'use strict';

  const CFG = global.SKYWARD_CONFIG;
  const M = global.SKYWARD_MATH;

  // Deterministic 2D gradient noise (8-direction isotropic gradients + quintic Hermite curve).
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

  // Normalized [0, 1] isotropic FBM for base hills, moisture, and domain warping.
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

  // Sharp ridged multifractal (weighted octaves carve crisp alpine arêtes and jagged spurs).
  function ridgeFbm(x, z, octaves) {
    let sum = 0;
    let amp = 0.56;
    let freq = 1;
    let weight = 1;
    for (let i = 0; i < octaves; i++) {
      const raw = M.clamp(1 - Math.abs(gradNoise(x * freq, z * freq) * 1.48), 0, 1);
      let n = raw * raw * weight;
      weight = M.clamp(n * 1.75, 0.18, 1);
      sum += n * amp;
      freq *= 2.08;
      amp *= 0.48;
    }
    return sum;
  }

  // Faceted alpine horn peak (sharp linear-cusp pyramid + radiating arête ribs + glacial cirques, never a rounded dome).
  function alpineHorn(x, z, px, pz, rx, rz, height, ridgeVal) {
    const dx = (x - px) / rx;
    const dz = (z - pz) / rz;
    const d = Math.hypot(dx, dz);
    if (d > 2.35) return 0;
    const ang = Math.atan2(dz, dx);
    // Sharp pyramidal arête buttresses separated by deep concave cirques.
    const rib3 = Math.pow(Math.abs(Math.cos(ang * 1.5 + px * 0.007)), 0.55);
    const rib5 = Math.pow(Math.abs(Math.sin(ang * 2.5 - pz * 0.009)), 0.65);
    const ribs = 0.64 + 0.30 * rib3 + 0.18 * rib5;
    // Linear cusp at d=0 produces a crisp Matterhorn summit peak instead of a rounded bell/dome.
    const falloff = Math.pow(Math.max(0, 1 - d / 2.35), 1.95);
    return height * falloff * (0.68 + 0.54 * ridgeVal) * ribs;
  }

  // Fjord channel centerline Z as a smooth function of X (flows naturally into RWY 07).
  function fjordCenterZ(x) {
    return -0.37 * x - 94 + Math.sin(x * 0.0020 + 0.4) * 20;
  }

  // Transform world (x, z) into RWY 07 local coords: along (-L/2..+L/2) and across (-W/2..+W/2).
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

  // Protection mask [0..1]: 0 on runway island, final approach, and canyon water channel; 1 on mountain flanks.
  function computeErosionMask(x, z, h) {
    if (h < 5.0) return 0;
    const local = worldToRunwayLocal(x, z);
    const rwyClear = Math.max(
      M.smoothstep(345, 430, Math.abs(local.along)),
      M.smoothstep(115, 195, Math.abs(local.across - 12))
    );
    const cZ = fjordCenterZ(x);
    const channelHalfW = x < -200 ? 136 : 178;
    const canyonClear = M.smoothstep(channelHalfW * 0.96, channelHalfW * 1.48, Math.abs(z - cZ));
    return rwyClear * canyonClear * M.smoothstep(5.0, 22.0, h);
  }

  // Analytic base heightfield before hydraulic gully erosion (preserves exact canyon, bay, and RWY 07 geometry).
  function sampleAnalyticHeight(x, z) {
    const r = CFG.RUNWAY;
    const local = worldToRunwayLocal(x, z);

    // 1. Open fjord bay around the runway island & final approach corridor.
    const bayDist = Math.hypot((x - 420) / 760, (z + 250) / 560);
    const inBay = 1 - M.smoothstep(0.68, 1.18, bayDist);

    // 2. Basalt fjord canyon channel from west into the bay (preserved clearance + rugged coastal headlands).
    const cZ = fjordCenterZ(x);
    const distChannel = Math.abs(z - cZ);
    const channelHalfW = x < -200 ? 132 : 175;
    const coveWiggle = (fbm2(x * 0.0044 + 2.3, z * 0.0044 - 1.1, 3) - 0.36) * 64;
    const effDist = Math.max(0, distChannel - Math.max(0, coveWiggle));
    const canyonMask = M.smoothstep(channelHalfW * 0.74, channelHalfW * 2.48, effDist);

    // 3. Multiplicative ridged multifractal + domain warping + jagged high-frequency crag ribs.
    const warpX = (fbm2(x * 0.0017 + 4.2, z * 0.0017 - 2.8, 3) - 0.5) * 260;
    const warpZ = (fbm2(x * 0.0017 - 3.7, z * 0.0017 + 5.1, 3) - 0.5) * 260;
    const baseHills = fbm2((x + warpX * 0.45) * 0.0013 - 1.2, (z + warpZ * 0.45) * 0.0013 + 2.4, 4);
    const nLarge = ridgeFbm((x + warpX) * 0.00165 + 3.1, (z + warpZ) * 0.00165 - 1.7, 5);
    const nSpur = ridgeFbm((x - warpZ * 0.3) * 0.0048 - 1.9, (z + warpX * 0.3) * 0.0048 + 2.7, 4);
    const nCrag = (ridgeFbm(x * 0.0115 + 0.6, z * 0.0115 - 0.8, 3) - 0.30) * 38;

    // Multiplicative alpine composition: steep tectonic massifs with sharp crests and recessed valleys.
    const wallRise = M.smoothstep(channelHalfW * 0.88, channelHalfW * 2.95, effDist);
    const rawSlope = canyonMask * (78 + baseHills * 108 + nLarge * (255 + baseHills * 225) + nSpur * 96);
    let h = -22 + rawSlope + wallRise * nCrag;

    // Sculpt iconic jagged twin-spire alpine horns framing the canyon, bay, and sunset horizon behind RWY 07.
    const northPeak = alpineHorn(x, z, 480, -920, 410, 390, 445, nLarge);
    const eastSpireA = alpineHorn(x, z, 1290, -640, 330, 310, 440, nLarge);
    const eastSpireB = alpineHorn(x, z, 1340, -330, 310, 290, 385, nSpur);
    const sePeak = alpineHorn(x, z, 1180, 420, 350, 340, 355, nSpur);
    const westPeak = alpineHorn(x, z, -860, 660, 350, 330, 360, nLarge);
    const northCanyonPeak = alpineHorn(x, z, -920, -60, 310, 300, 345, nLarge);
    const spurPeak = alpineHorn(x, z, -300, -450, 285, 275, 325, nSpur);
    const southSpire = alpineHorn(x, z, -240, 620, 305, 300, 320, nLarge);
    h += canyonMask * (northPeak + eastSpireA + eastSpireB + sePeak + westPeak + northCanyonPeak + spurPeak + southSpire);

    // Carve open bay waters while keeping outer ring of alpine peaks intact.
    h = M.lerp(h, -18, inBay * 0.94);

    // Clear the final approach corridor over the bay toward RWY 07.
    if (local.along < -275 && local.along > -980 && Math.abs(local.across) < 160) {
      const appFade = (1 - M.smoothstep(75, 160, Math.abs(local.across))) *
        M.smoothstep(-980, -760, local.along) * (1 - M.smoothstep(-320, -275, local.along));
      h = M.lerp(h, -16, appFade);
    }

    // 4. Coastal runway terrace island (flat plateau at y = 14m with rugged rocky shoreline drop).
    const islandX = Math.abs(local.along) / 345;
    const islandZ = Math.abs(local.across - 12) / 108;
    const islandMetric = Math.pow(islandX, 4) + Math.pow(islandZ, 4);
    const islandBlend = 1 - M.smoothstep(0.62, 1.38, islandMetric);
    if (islandBlend > 0.001) {
      h = M.lerp(h, r.elevation, islandBlend);
    }

    return h;
  }

  // Cached eroded Float32Array heightmap shared by terrain mesh, water bathymetry, forest, and flight physics.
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

    // Pass 1: CPU hydraulic droplet erosion (carves branching V-shaped alpine couloirs & deposits talus fans).
    let seed = 20261220;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    const droplets = 18000;
    const maxSteps = 44;
    const inertia = 0.34;
    const capFactor = 4.6;
    const erodeRate = 0.21;
    const depositRate = 0.26;
    const evapRate = 0.024;
    const gravity = 3.8;

    for (let d = 0; d < droplets; d++) {
      let px = 2 + rand() * (nx - 4);
      let pz = 2 + rand() * (nz - 4);
      const startIdx = (pz | 0) * stride + (px | 0);
      if (protect[startIdx] < 0.25 || heights[startIdx] < 24) continue;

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
          // Broad 9-tap Gaussian erosion brush carves organic branching V-couloirs without corduroy pleating.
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

    // Pass 2: Thermal talus relaxation softens 1-cell vertical spikes and builds scree aprons below steep cliffs.
    const talusThresh = 11.2;
    for (let pass = 0; pass < 3; pass++) {
      for (let iz = 1; iz < nz; iz++) {
        for (let ix = 1; ix < nx; ix++) {
          const idx = iz * stride + ix;
          const pm = protect[idx];
          if (pm < 0.15) continue;
          const h = heights[idx];
          let maxDiff = 0;
          let lowIdx = -1;
          let diff = h - heights[idx - 1]; if (diff > maxDiff) { maxDiff = diff; lowIdx = idx - 1; }
          diff = h - heights[idx + 1]; if (diff > maxDiff) { maxDiff = diff; lowIdx = idx + 1; }
          diff = h - heights[idx - stride]; if (diff > maxDiff) { maxDiff = diff; lowIdx = idx - stride; }
          diff = h - heights[idx + stride]; if (diff > maxDiff) { maxDiff = diff; lowIdx = idx + stride; }
          if (maxDiff > talusThresh && lowIdx >= 0 && protect[lowIdx] > 0.15) {
            const move = (maxDiff - talusThresh) * 0.22 * pm * protect[lowIdx];
            heights[idx] -= move;
            heights[lowIdx] += move;
            erosionMap[lowIdx] += move * 0.85;
          }
        }
      }
    }

    heightfieldCache = {
      minX: W.minX, maxX: W.maxX, minZ: W.minZ, maxZ: W.maxZ,
      nx, nz, stride, dx, dz, heights, erosionMap,
    };
    return heightfieldCache;
  }

  // Master heightfield query (bilinear lookup from cached eroded heightmap -> exact match across mesh/water/physics).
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
    const eps = 3.5;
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
      // Include flat island approach overrun & paved shoulders so slight undershoot/offset rolls safely.
      onDeck: local.along >= -halfL - 48 && local.along <= halfL + 36 && Math.abs(local.across) <= halfW + 14,
      onAsphalt: Math.abs(local.along) <= halfL && Math.abs(local.across) <= halfW,
      along: local.along,
      across: local.across,
      distToThreshold: local.along + halfL,
    };
  }

  // Build 2 seamless Uint16 terrain chunks (pos3, norm3, masks3 = [ridgeConvexity, erosionSignal, cavityAO]).
  function buildTerrainMesh() {
    const hf = ensureHeightfield();
    const { nx, nz, stride, dx, dz, heights, erosionMap, minX, minZ } = hf;
    const midX = nx >> 1;

    function buildChunk(ixStart, ixEnd) {
      const cNx = ixEnd - ixStart;
      const cStride = cNx + 1;
      const verts = new Float32Array((cNx + 1) * (nz + 1) * 9);
      const indices = new Uint16Array(cNx * nz * 6);

      let vi = 0;
      for (let iz = 0; iz <= nz; iz++) {
        const z = minZ + iz * dz;
        const iz0 = Math.max(0, iz - 1), iz1 = Math.min(nz, iz + 1);
        const iz2a = Math.max(0, iz - 2), iz2b = Math.min(nz, iz + 2);
        const iz4a = Math.max(0, iz - 4), iz4b = Math.min(nz, iz + 4);

        for (let ix = ixStart; ix <= ixEnd; ix++) {
          const x = minX + ix * dx;
          const ix0 = Math.max(0, ix - 1), ix1 = Math.min(nx, ix + 1);
          const ix2a = Math.max(0, ix - 2), ix2b = Math.min(nx, ix + 2);
          const ix4a = Math.max(0, ix - 4), ix4b = Math.min(nx, ix + 4);

          const idx = iz * stride + ix;
          const y = heights[idx];
          const hL = heights[iz * stride + ix0];
          const hR = heights[iz * stride + ix1];
          const hD = heights[iz0 * stride + ix];
          const hU = heights[iz1 * stride + ix];

          // Exact central-difference grid normal preserves sharp eroded ridges and couloirs.
          const norm = M.vec3Norm([
            (hL - hR) / ((ix1 - ix0) * dx),
            1.0,
            (hD - hU) / ((iz1 - iz0) * dz),
          ]);

          // 3-ring multi-scale curvature: crisp exposed arêtes (>0.55) vs recessed gullies (<0.45).
          const avg1 = (hL + hR + hD + hU) * 0.25;
          const avg2 = (
            heights[iz * stride + ix2a] + heights[iz * stride + ix2b] +
            heights[iz2a * stride + ix] + heights[iz2b * stride + ix]
          ) * 0.25;
          const avg4 = (
            heights[iz * stride + ix4a] + heights[iz * stride + ix4b] +
            heights[iz4a * stride + ix] + heights[iz4b * stride + ix]
          ) * 0.25;
          const lap = (y - avg1) * 0.45 + (y - avg2) * 0.35 + (y - avg4) * 0.20;
          const ridgeConvexity = M.clamp(0.5 + lap * 0.044, 0, 1);

          // Signed erosion signal: <0.45 carved bedrock gully/couloir, >0.55 deposited scree/talus fan.
          const eVal = erosionMap[idx];
          const erosionSignal = M.clamp(0.5 + eVal * 0.095, 0, 1);

          // Crevice & horizon AO: deepens recessed eroded couloirs and valley bases while opening high crests.
          const gullyDark = M.clamp(-eVal * 0.07, 0, 0.30);
          const cavityAO = M.clamp(0.42 + ridgeConvexity * 0.50 + M.smoothstep(0, 200, y) * 0.14 - gullyDark, 0.24, 1.0);

          verts[vi++] = x; verts[vi++] = y; verts[vi++] = z;
          verts[vi++] = norm[0]; verts[vi++] = norm[1]; verts[vi++] = norm[2];
          verts[vi++] = ridgeConvexity; verts[vi++] = erosionSignal; verts[vi++] = cavityAO;
        }
      }

      let ii = 0;
      for (let iz = 0; iz < nz; iz++) {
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

    return { chunks: [buildChunk(0, midX), buildChunk(midX, nx)] };
  }

  // Build terrain-aligned bathymetry water mesh (pos3 + waterDepth1 + cliffProximity1) + outer horizon expanse.
  function buildWaterMesh() {
    const hf = ensureHeightfield();
    const { nx, nz, stride, dx, dz, heights, minX, minZ, maxX, maxZ } = hf;

    // Sparse compaction over the exact terrain grid keeps shoreline depth 1:1 aligned while staying <65K Uint16 verts.
    const remap = new Int32Array((nx + 1) * (nz + 1));
    remap.fill(-1);
    const vList = [];
    const idxList = [];

    function cliffHeightAround(ix, iz) {
      let maxH = 0;
      const rad = 5;
      for (let dzOff = -rad; dzOff <= rad; dzOff += rad) {
        const jz = Math.min(nz, Math.max(0, iz + dzOff));
        for (let dxOff = -rad; dxOff <= rad; dxOff += rad) {
          const jx = Math.min(nx, Math.max(0, ix + dxOff));
          const h = heights[jz * stride + jx];
          if (h > maxH) maxH = h;
        }
      }
      return M.clamp(maxH / 160, 0, 1);
    }

    function getVert(ix, iz) {
      const gIdx = iz * stride + ix;
      let id = remap[gIdx];
      if (id >= 0) return id;
      id = vList.length / 5;
      remap[gIdx] = id;
      const x = minX + ix * dx;
      const z = minZ + iz * dz;
      const depth = -heights[gIdx];
      const cliff = cliffHeightAround(ix, iz);
      vList.push(x, 0, z, depth, cliff);
      return id;
    }

    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const g00 = iz * stride + ix;
        const d00 = -heights[g00];
        const d10 = -heights[g00 + 1];
        const d01 = -heights[g00 + stride];
        const d11 = -heights[g00 + stride + 1];
        // Skip quads buried deep inside solid mountain interiors.
        if (d00 < -6 && d10 < -6 && d01 < -6 && d11 < -6) continue;
        const a = getVert(ix, iz);
        const b = getVert(ix + 1, iz);
        const c = getVert(ix, iz + 1);
        const d = getVert(ix + 1, iz + 1);
        idxList.push(a, c, b, b, c, d);
      }
    }

    // Horizon skirt frame (4 trapezoids extending seamlessly from world bounds to +-4800m).
    const o = vList.length / 5;
    const skirtVerts = [
      -4800, 0, -4800, 48, 0,   4800, 0, -4800, 48, 0,   4800, 0,  4800, 48, 0,  -4800, 0,  4800, 48, 0,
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

    return {
      vertices: new Float32Array(vList),
      indices: new Uint16Array(idxList),
      indexCount: idxList.length,
    };
  }

  // Build serrated multi-row distant alpine ranges encircling the fjord (jagged arêtes & cirques, no soft cones).
  function buildFarMountainsMesh() {
    const data = [];
    const rings = [
      { rInner: 1760, rOuter: 3000, baseH: 330, peakAmp: 380, segs: 192, rows: 14, seed: 1.3 },
      { rInner: 2760, rOuter: 4400, baseH: 470, peakAmp: 460, segs: 204, rows: 14, seed: 5.7 },
    ];
    const sunAz = Math.atan2(CFG.SUN_DIR[2], CFG.SUN_DIR[0]);
    const cx = -180, cz = -60;

    function pushV(p, n, conv, erosionSig, ao) {
      data.push(p[0], p[1], p[2], n[0], n[1], n[2], conv, erosionSig, ao);
    }

    for (let ri = 0; ri < rings.length; ri++) {
      const cfg = rings[ri];
      const rows = cfg.rows;
      const segs = cfg.segs;
      const grid = [];

      function sampleFarH(ang, u) {
        // Sharp linear-cusp ridge profile peaks cleanly near u = 0.46 with concave alpine glacial flanks.
        const distCrest = Math.abs(u - 0.46) / 0.54;
        const profile = Math.pow(M.clamp(1 - distCrest, 0, 1), 1.82) * M.smoothstep(0.0, 0.12, u) * (1 - M.smoothstep(0.88, 1.0, u));
        const r = M.lerp(cfg.rInner, cfg.rOuter, u);
        const x = cx + Math.cos(ang) * r;
        const z = cz + Math.sin(ang) * r;

        // Open a dramatic golden-sunset pass near the sun azimuth so low beams cut between alpine horns.
        const dSun = Math.abs(Math.atan2(Math.sin(ang - sunAz), Math.cos(ang - sunAz)));
        const sunsetPass = 0.40 + 0.60 * M.smoothstep(0.08, 0.42, dSun);

        const wx = (fbm2(x * 0.0008 + cfg.seed, z * 0.0008 - cfg.seed, 2) - 0.5) * 300;
        const wz = (fbm2(x * 0.0008 - cfg.seed, z * 0.0008 + cfg.seed, 2) - 0.5) * 300;
        const rMain = ridgeFbm((x + wx) * 0.00125 + cfg.seed, (z + wz) * 0.00125 - cfg.seed, 5);
        const rSpur = ridgeFbm(x * 0.0036 - cfg.seed, z * 0.0036 + cfg.seed * 0.7, 4);
        const rCrag = ridgeFbm(x * 0.0085 + cfg.seed * 1.4, z * 0.0085 - cfg.seed, 3);
        const hornTeeth = Math.pow(1 - Math.abs(Math.sin(ang * (14 + ri * 5) + rMain * 3.1)), 2.2);
        const serrated = Math.pow(M.clamp(rMain * 0.58 + rSpur * 0.42, 0, 1.5), 1.45);
        const h = -26 + profile * (cfg.baseH * 0.22 + (serrated * 0.88 + rCrag * 0.30 + hornTeeth * 0.42) * cfg.peakAmp) * sunsetPass;
        return { x, y: h, z, crag: rCrag };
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
          const conv = M.clamp(0.5 + (p.y - avgY) * 0.032 + (Math.abs(j - rows * 0.48) < 1.2 ? 0.16 : 0), 0.10, 0.98);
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
          const ea = M.clamp(0.5 - (0.52 - ca) * 0.75, 0.15, 0.85);
          const eb = M.clamp(0.5 - (0.52 - cb) * 0.75, 0.15, 0.85);
          const ec = M.clamp(0.5 - (0.52 - cc) * 0.75, 0.15, 0.85);
          const ed = M.clamp(0.5 - (0.52 - cd) * 0.75, 0.15, 0.85);
          const aoA = M.clamp(0.42 + ca * 0.56, 0.34, 1.0);
          const aoB = M.clamp(0.42 + cb * 0.56, 0.34, 1.0);
          const aoC = M.clamp(0.42 + cc * 0.56, 0.34, 1.0);
          const aoD = M.clamp(0.42 + cd * 0.56, 0.34, 1.0);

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

  // Geometry push helper for non-indexed flat/lit triangles (pos3, norm3, col3).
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
      pushQuad(p010, p110, p111, p011, tc);   // top
      pushQuad(p001, p101, p100, p000, col);  // bottom
      pushQuad(p001, p101, p111, p011, col);  // front
      pushQuad(p100, p000, p010, p110, col);  // back
      pushQuad(p101, p100, p110, p111, col);  // right
      pushQuad(p000, p001, p011, p010, col);  // left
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

  // Build RWY 07 asphalt surface, painted markings ("07", zebra bars, centerline), hangars, and control tower.
  function buildRunwayComplex() {
    const r = CFG.RUNWAY;
    const solid = createMeshBuilder();
    const emissive = createMeshBuilder();
    const up = [0, 1, 0];

    function addStrip(a0, a1, c0, c1, yOff, col, builder) {
      const b = builder || solid;
      const p0 = runwayLocalToWorld(a0, c0, yOff);
      const p1 = runwayLocalToWorld(a1, c0, yOff);
      const p2 = runwayLocalToWorld(a1, c1, yOff);
      const p3 = runwayLocalToWorld(a0, c1, yOff);
      b.pushQuad(p0, p3, p2, p1, col);
    }

    const halfL = r.length * 0.5;
    const halfW = r.width * 0.5;

    // Tapered gravel shoulder + dark asphalt deck + weathered concrete apron taxiway.
    addStrip(-halfL - 18, halfL + 18, -halfW - 10, halfW + 10, 0.08, [0.22, 0.24, 0.22]);
    addStrip(-halfL - 10, halfL + 10, -halfW - 5, halfW + 5, 0.15, [0.29, 0.30, 0.31]);
    addStrip(-halfL, halfL, -halfW, halfW, 0.24, [0.14, 0.15, 0.17]);
    addStrip(-110, 140, halfW, halfW + 46, 0.22, [0.22, 0.23, 0.26]);

    // White runway side border lines.
    const white = [0.95, 0.96, 0.98];
    const yellow = [0.96, 0.78, 0.22];
    addStrip(-halfL + 4, halfL - 4, -halfW + 1.2, -halfW + 2.3, 0.30, white);
    addStrip(-halfL + 4, halfL - 4, halfW - 2.3, halfW - 1.2, 0.30, white);

    // Threshold piano keys (zebra stripes) at both ends.
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const c = i * 4.5;
      addStrip(-halfL + 8, -halfL + 34, c - 1.35, c + 1.35, 0.32, white);
      addStrip(halfL - 34, halfL - 8, c - 1.35, c + 1.35, 0.32, white);
    }

    // Touchdown aiming point blocks (RWY 07 end).
    addStrip(-halfL + 78, -halfL + 114, -10.5, -5.8, 0.32, white);
    addStrip(-halfL + 78, -halfL + 114, 5.8, 10.5, 0.32, white);

    // Painted "07" digits near threshold (composed from crisp rectangular bars).
    const numA = -halfL + 46;
    // Digit '0' (left of centerline)
    addStrip(numA, numA + 16, -9.0, -7.2, 0.32, white);
    addStrip(numA, numA + 16, -3.4, -1.6, 0.32, white);
    addStrip(numA, numA + 2.2, -9.0, -1.6, 0.32, white);
    addStrip(numA + 13.8, numA + 16, -9.0, -1.6, 0.32, white);
    // Digit '7' (right of centerline)
    addStrip(numA + 13.8, numA + 16, 1.8, 9.2, 0.32, white);
    addStrip(numA, numA + 16, 7.2, 9.2, 0.32, white);

    // Dashed centerline.
    for (let a = -halfL + 70; a < halfL - 48; a += 30) {
      addStrip(a, a + 16, -0.75, 0.75, 0.31, white);
    }

    // Yellow apron lead-in line.
    addStrip(-10, 45, halfW - 1, halfW + 32, 0.28, yellow);

    // Control Tower on South-East apron (sculpted concrete shaft, dark reflective tinted cab, amber interior band).
    const towerBase = runwayLocalToWorld(35, halfW + 34, 0.2);
    solid.pushBox([towerBase[0], towerBase[1] + 9, towerBase[2]], r.right, up, r.dir, 4.8, 9, 4.8, [0.58, 0.61, 0.66], [0.36, 0.40, 0.46]);
    solid.pushBox([towerBase[0], towerBase[1] + 18.2, towerBase[2]], r.right, up, r.dir, 6.2, 0.9, 6.2, [0.32, 0.36, 0.44]);
    // Dark tinted aviation glass cab + subtle warm interior desk glow.
    solid.pushBox([towerBase[0], towerBase[1] + 20.8, towerBase[2]], r.right, up, r.dir, 6.6, 2.2, 6.6, [0.14, 0.26, 0.36], [0.22, 0.28, 0.36]);
    emissive.pushBox([towerBase[0], towerBase[1] + 20.2, towerBase[2]], r.right, up, r.dir, 6.72, 0.35, 6.72, [1.0, 0.78, 0.42]);
    // Tower roof & rotating red beacon.
    solid.pushBox([towerBase[0], towerBase[1] + 23.6, towerBase[2]], r.right, up, r.dir, 7.6, 0.75, 7.6, [0.24, 0.28, 0.36]);
    emissive.pushBox([towerBase[0], towerBase[1] + 26.0, towerBase[2]], r.right, up, r.dir, 0.45, 0.8, 0.45, [1.0, 0.26, 0.18]);

    // Twin alpine hangars beside the apron (foundation plinth, recessed steel bay doors, ribbed dark roof, cornice).
    const hangarOffsets = [-46, 98];
    for (let i = 0; i < hangarOffsets.length; i++) {
      const hPos = runwayLocalToWorld(hangarOffsets[i], halfW + 40, 0.2);
      // Concrete plinth & corrugated steel body
      solid.pushBox([hPos[0], hPos[1] + 1.0, hPos[2]], r.right, up, r.dir, 14.0, 1.0, 19.6, [0.32, 0.35, 0.39]);
      solid.pushBox([hPos[0], hPos[1] + 5.8, hPos[2]], r.right, up, r.dir, 13.5, 4.8, 19.0, [0.52, 0.56, 0.62], [0.20, 0.26, 0.36]);
      // Stepped dark slate-steel roof cap + ridge beam
      solid.pushBox([hPos[0], hPos[1] + 11.1, hPos[2]], r.right, up, r.dir, 14.2, 0.75, 19.8, [0.18, 0.23, 0.32], [0.22, 0.28, 0.38]);
      solid.pushBox([hPos[0], hPos[1] + 12.2, hPos[2]], r.right, up, r.dir, 9.2, 0.65, 18.8, [0.24, 0.30, 0.40]);
      // Recessed dark steel sliding hangar bay doors facing runway
      solid.pushBox([hPos[0] - r.right[0] * 13.55, hPos[1] + 3.6, hPos[2] - r.right[2] * 13.55], r.right, up, r.dir, 0.22, 3.2, 12.5, [0.16, 0.20, 0.26]);
      // Warm interior doorway light strip + upper side window band
      emissive.pushBox([hPos[0] - r.right[0] * 13.75, hPos[1] + 6.9, hPos[2] - r.right[2] * 13.75], r.right, up, r.dir, 0.20, 0.42, 12.0, [1.0, 0.76, 0.38]);
      emissive.pushBox([hPos[0] - r.right[0] * 13.75, hPos[1] + 1.1, hPos[2] - r.right[2] * 13.75], r.right, up, r.dir, 0.18, 0.28, 11.6, [0.95, 0.68, 0.32]);
    }

    // Compact runway edge lights along both edges.
    for (let a = -halfL + 12; a <= halfL - 12; a += 44) {
      const isEnd = a > halfL - 130;
      const col = isEnd ? [1.0, 0.72, 0.22] : [1.0, 0.95, 0.80];
      const pL = runwayLocalToWorld(a, -halfW - 1.5, 0.65);
      const pR = runwayLocalToWorld(a, halfW + 1.5, 0.65);
      emissive.pushBox(pL, r.right, up, r.dir, 0.38, 0.38, 0.38, col);
      emissive.pushBox(pR, r.right, up, r.dir, 0.38, 0.38, 0.38, col);
    }

    // Crisp compact green threshold lamps across RWY 07 entry (no stretched bars).
    for (let c = -halfW + 4; c <= halfW - 4; c += 7.5) {
      const p = runwayLocalToWorld(-halfL - 1.2, c, 0.55);
      emissive.pushBox(p, r.right, up, r.dir, 0.34, 0.34, 0.34, [0.28, 0.96, 0.56]);
    }

    // Compact approach lead-in lights extending over the shoreline before RWY 07.
    for (let k = 1; k <= 5; k++) {
      const a = -halfL - k * 26;
      const p = runwayLocalToWorld(a, 0, -k * 0.4 + 0.4);
      emissive.pushBox(p, r.right, up, r.dir, 1.5, 0.34, 0.36, [1.0, 0.90, 0.66]);
    }

    // PAPI 4-lamp coordinates (left side of touchdown zone; dynamically lit Red/White in renderer).
    const papiPositions = [];
    for (let i = 0; i < 4; i++) {
      papiPositions.push(runwayLocalToWorld(-halfL + 68, -halfW - 6.5 - i * 3.2, 0.85));
    }

    return {
      solidMesh: solid.build(),
      emissiveMesh: emissive.build(),
      papiPositions,
    };
  }

  // Deterministic moisture-clustered boreal pine groves + faceted coastal/talus boulders (scale cues).
  function buildForestMesh() {
    const mb = createMeshBuilder();
    const W = CFG.WORLD;
    let seed = 1337;
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    let placed = 0;
    const maxTrees = 4200;

    function addPine(x, y, z, scale, frost, tone, warmth) {
      const r0 = scale * 0.48;
      const r1 = scale * 0.36;
      const r2 = scale * 0.22;
      const shadowSkirt = [0.032 * tone, 0.085 * tone, 0.068 * tone];
      const midLayer = [
        (0.065 + warmth * 0.045) * tone,
        (0.185 + warmth * 0.05) * tone,
        (0.115 - warmth * 0.02) * tone,
      ];
      const upperCol = [
        M.lerp((0.12 + warmth * 0.07) * tone, 0.80, frost),
        M.lerp((0.29 + warmth * 0.06) * tone, 0.85, frost),
        M.lerp((0.14 - warmth * 0.02) * tone, 0.90, frost),
      ];

      // Grounding basal spruce skirt sinks 1.6m into slope so trees never float on hillside benches.
      const baseTop = [x, y + scale * 0.72, z];
      const s0 = [x - r0, y - 1.6, z - r0];
      const s1 = [x + r0, y - 1.6, z - r0];
      const s2 = [x + r0, y - 1.6, z + r0];
      const s3 = [x - r0, y - 1.6, z + r0];
      mb.pushTri(baseTop, s1, s0, shadowSkirt);
      mb.pushTri(baseTop, s2, s1, shadowSkirt);
      mb.pushTri(baseTop, s3, s2, shadowSkirt);
      mb.pushTri(baseTop, s0, s3, shadowSkirt);

      // Mid canopy tier (rotated 45 deg for rich conifer silhouette).
      const midTop = [x, y + scale * 1.24, z];
      const m0 = [x, y + scale * 0.44, z - r1 * 1.38];
      const m1 = [x + r1 * 1.38, y + scale * 0.44, z];
      const m2 = [x, y + scale * 0.44, z + r1 * 1.38];
      const m3 = [x - r1 * 1.38, y + scale * 0.44, z];
      mb.pushTri(midTop, m1, m0, midLayer);
      mb.pushTri(midTop, m2, m1, midLayer);
      mb.pushTri(midTop, m3, m2, midLayer);
      mb.pushTri(midTop, m0, m3, midLayer);

      // Sunlit upper spire crown.
      const top = [x, y + scale * 1.68, z];
      const u0 = [x - r2, y + scale * 0.96, z - r2];
      const u1 = [x + r2, y + scale * 0.96, z - r2];
      const u2 = [x + r2, y + scale * 0.96, z + r2];
      const u3 = [x - r2, y + scale * 0.96, z + r2];
      mb.pushTri(top, u1, u0, upperCol);
      mb.pushTri(top, u2, u1, upperCol);
      mb.pushTri(top, u3, u2, upperCol);
      mb.pushTri(top, u0, u3, upperCol);
      placed++;
    }

    // Faceted granite boulder / outcrop (deformed 6-face rock prism grounded into talus & shores).
    function addBoulder(x, y, z, rx, ry, rz, shade) {
      const col = [0.23 * shade, 0.25 * shade, 0.30 * shade];
      const topCol = [0.33 * shade, 0.34 * shade, 0.38 * shade];
      const a0 = [x - rx, y - ry * 0.55, z - rz * 0.75];
      const a1 = [x + rx * 0.85, y - ry * 0.55, z - rz * 0.9];
      const a2 = [x + rx, y - ry * 0.55, z + rz * 0.8];
      const a3 = [x - rx * 0.9, y - ry * 0.55, z + rz];
      const peak = [x + (rand() - 0.5) * rx * 0.45, y + ry * 0.85, z + (rand() - 0.5) * rz * 0.45];
      mb.pushTri(peak, a1, a0, col);
      mb.pushTri(peak, a2, a1, topCol);
      mb.pushTri(peak, a3, a2, col);
      mb.pushTri(peak, a0, a3, topCol);
    }

    function tryPlaceGrove(cx, cz, scaleMin, scaleSpan, clusterSize) {
      if (placed >= maxTrees) return;
      const cy = sampleTerrainHeight(cx, cz);
      if (cy < 3.6 || cy > 96) return;
      const cNorm = sampleTerrainNormal(cx, cz);
      // Keep pines off sheer vertical cliff faces while populating natural canyon benches & foothills.
      if (cNorm[1] < 0.54) return;

      // Moisture + grove noise creates natural dense woodland clusters separated by clearings & rock ribs.
      const moisture = fbm2(cx * 0.0055 + 4.1, cz * 0.0055 - 2.3, 3);
      if (moisture < 0.36) return;

      for (let k = 0; k < clusterSize && placed < maxTrees; k++) {
        const ang = rand() * Math.PI * 2;
        const rad = Math.pow(rand(), 0.72) * (15 + clusterSize * 4.2);
        const x = cx + Math.cos(ang) * rad;
        const z = cz + Math.sin(ang) * rad;
        const y = sampleTerrainHeight(x, z);
        if (y < 3.4 || y > 98) continue;
        const norm = sampleTerrainNormal(x, z);
        const minNy = y < 56 ? 0.53 : 0.60;
        if (norm[1] < minNy) continue;

        // Keep runway deck, apron, and approach corridor strictly clear of trees.
        const local = worldToRunwayLocal(x, z);
        if (Math.abs(local.along) < 312 && Math.abs(local.across - 12) < 82) continue;
        if (local.along < -245 && local.along > -690 && Math.abs(local.across) < 62) continue;

        // Trees shrink naturally toward the alpine treeline (y = 66..98m) with frost-dusted tips.
        const treelineFade = 1 - M.smoothstep(64, 100, y) * 0.45;
        const scale = (scaleMin + rand() * scaleSpan) * treelineFade;
        const frost = M.smoothstep(68, 96, y) * (0.30 + rand() * 0.42);
        const tone = 0.68 + rand() * 0.56;
        const warmth = rand();
        addPine(x, y, z, scale, frost, tone, warmth);
      }
    }

    // Pass 1: Dense multi-tree conifer groves along fjord canyon ledges & coastal foothill benches.
    for (let i = 0; i < 2800 && placed < 2600; i++) {
      const x = M.lerp(-1680, 980, rand());
      const cZ = fjordCenterZ(x);
      const side = rand() < 0.5 ? -1 : 1;
      const offset = 118 + Math.pow(rand(), 1.32) * 510;
      tryPlaceGrove(x, cZ + side * offset, 7.2, 8.8, 4 + ((rand() * 5) | 0));
    }

    // Pass 2: Broad alpine valley & bay perimeter forest groves.
    for (let i = 0; i < 2400 && placed < maxTrees - 240; i++) {
      const x = M.lerp(W.minX + 120, W.maxX - 120, rand());
      const z = M.lerp(W.minZ + 120, W.maxZ - 120, rand());
      tryPlaceGrove(x, z, 7.4, 9.0, 3 + ((rand() * 5) | 0));
    }

    // Pass 3: Scenic coastal pines clustered behind hangars & along the rocky north rim of the runway island.
    for (let i = 0; i < 190 && placed < maxTrees; i++) {
      const along = M.lerp(-275, 285, rand());
      const side = rand() < 0.42 ? -1 : 1;
      const across = side > 0 ? M.lerp(78, 102, rand()) : M.lerp(-80, -58, rand());
      const p = runwayLocalToWorld(along, across, 0);
      const y = sampleTerrainHeight(p[0], p[2]);
      if (y < 6 || y > 16) continue;
      addPine(p[0], y, p[2], 6.4 + rand() * 4.8, 0, 0.80 + rand() * 0.42, rand());
    }

    // Pass 4: Faceted coastal & talus granite boulders along shores, scree fans, and island ledges.
    let boulders = 0;
    for (let i = 0; i < 3200 && boulders < 420; i++) {
      const x = M.lerp(-1720, 1180, rand());
      const z = M.lerp(-1040, 1040, rand());
      const y = sampleTerrainHeight(x, z);
      const isShore = y >= 0.3 && y <= 6.5;
      const isTalus = y > 22 && y < 125 && sampleErosionAt(x, z) > 0.35;
      if (!isShore && !isTalus) continue;
      const local = worldToRunwayLocal(x, z);
      if (Math.abs(local.along) < 305 && Math.abs(local.across - 12) < 76) continue;
      const s = isShore ? (2.2 + rand() * 4.2) : (1.8 + rand() * 3.4);
      addBoulder(x, y, z, s * (0.8 + rand() * 0.5), s * (0.48 + rand() * 0.42), s * (0.8 + rand() * 0.5), 0.72 + rand() * 0.48);
      boulders++;
    }

    return mb.build();
  }

  // Build reusable unit cube for dynamic PAPI lights & beacon cubes.
  function buildUnitCube(col) {
    const mb = createMeshBuilder();
    mb.pushBox([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], 0.5, 0.5, 0.5, col);
    return mb.build();
  }

  // Build reusable holographic target ring mesh (dual octadecagon torus + 4 directional chevron brackets).
  function buildRingMesh() {
    const mb = createMeshBuilder();
    const segs = 28;
    const outerR = 1.0;
    const innerR = 0.87;
    const depth = 0.08;
    const colOuter = [1, 1, 1];
    const colInner = [0.85, 0.98, 1.0];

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

    // 4 cardinal glowing target brackets pointing inward.
    for (let k = 0; k < 4; k++) {
      const ang = k * Math.PI * 0.5;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const tx = -sa, ty = ca;
      const p0 = [ca * 1.18 - tx * 0.06, sa * 1.18 - ty * 0.06, 0];
      const p1 = [ca * 1.18 + tx * 0.06, sa * 1.18 + ty * 0.06, 0];
      const p2 = [ca * 0.72 + tx * 0.03, sa * 0.72 + ty * 0.03, 0];
      const p3 = [ca * 0.72 - tx * 0.03, sa * 0.72 - ty * 0.03, 0];
      mb.pushQuad(p0, p1, p2, p3, [1, 1, 1]);
    }
    return mb.build();
  }

  global.SKYWARD_TERRAIN = {
    fjordCenterZ,
    sampleTerrainHeight,
    sampleTerrainNormal,
    worldToRunwayLocal,
    runwayLocalToWorld,
    isOnRunway,
    buildTerrainMesh,
    buildWaterMesh,
    buildFarMountainsMesh,
    buildRunwayComplex,
    buildForestMesh,
    buildRingMesh,
    buildUnitCube,
  };
})(window);
