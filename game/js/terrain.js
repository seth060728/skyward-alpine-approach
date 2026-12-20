// SKYWARD: Alpine Approach — Deterministic 4-layer fjord terrain, RWY 07 complex, and pine forest builder.
(function (global) {
  'use strict';

  const CFG = global.SKYWARD_CONFIG;
  const M = global.SKYWARD_MATH;

  // Deterministic 2D hash + value noise for reproducible alpine topography.
  function hash2(ix, iz) {
    const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  function valueNoise(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz);
    const b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1);
    const d = hash2(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }

  function ridgeFbm(x, z, octaves) {
    let sum = 0;
    let amp = 0.54;
    let freq = 1;
    let weight = 1;
    for (let i = 0; i < octaves; i++) {
      const raw = 1 - Math.abs(valueNoise(x * freq, z * freq) * 2 - 1);
      // Sharper ridge power sculpts crisp alpine aretes instead of rounded clay mounds.
      let n = Math.pow(raw, 1.55) * weight;
      weight = M.clamp(n * 1.65, 0.22, 1);
      sum += n * amp;
      freq *= 2.12;
      amp *= 0.47;
    }
    return sum;
  }

  function fbm2(x, z, octaves) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    for (let i = 0; i < octaves; i++) {
      sum += valueNoise(x * freq, z * freq) * amp;
      freq *= 2.07;
      amp *= 0.5;
    }
    return sum;
  }

  // Faceted alpine horn peak (concave pyramidal profile + radiating ridge buttresses, never a Gaussian dome).
  function alpineHorn(x, z, px, pz, rx, rz, height, ridgeVal) {
    const dx = (x - px) / rx;
    const dz = (z - pz) / rz;
    const d = Math.hypot(dx, dz);
    if (d > 2.8) return 0;
    const ang = Math.atan2(dz, dx);
    const ribs = 0.84 + 0.16 * Math.abs(Math.cos(ang * 3.0 + px * 0.01)) + 0.12 * Math.sin(ang * 5.0 - pz * 0.01);
    const falloff = 1 / (1 + Math.pow(d * 1.25, 1.48));
    const edgeCut = 1 - M.smoothstep(1.9, 2.75, d);
    return height * falloff * edgeCut * (0.76 + 0.36 * ridgeVal) * ribs;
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

  // Master heightfield query used by terrain mesh, tree placement, and collision physics.
  function sampleTerrainHeight(x, z) {
    const r = CFG.RUNWAY;
    const local = worldToRunwayLocal(x, z);

    // 1. Open fjord bay around the runway island & final approach corridor.
    const bayDist = Math.hypot((x - 420) / 760, (z + 250) / 560);
    const inBay = 1 - M.smoothstep(0.68, 1.18, bayDist);

    // 2. Basalt fjord canyon channel from west into the bay (preserved clearance + sculpted coastal coves).
    const cZ = fjordCenterZ(x);
    const distChannel = Math.abs(z - cZ);
    const channelHalfW = x < -200 ? 132 : 175;
    // Outward-only cove & headland modulation breaks straight canyon curtains without narrowing flight clearance.
    const coveWiggle = (fbm2(x * 0.0048 + 2.3, z * 0.0048 - 1.1, 3) - 0.34) * 58;
    const effDist = Math.max(0, distChannel - Math.max(0, coveWiggle));
    const canyonMask = M.smoothstep(channelHalfW * 0.74, channelHalfW * 2.52, effDist);

    // 3. Domain-warped sharp ridged alpine topography + eroded gullies + rocky strata steps.
    const warpX = (fbm2(x * 0.0016 + 4.2, z * 0.0016 - 2.8, 2) - 0.5) * 235;
    const warpZ = (fbm2(x * 0.0016 - 3.7, z * 0.0016 + 5.1, 2) - 0.5) * 235;
    const nLarge = ridgeFbm((x + warpX) * 0.0016 + 3.1, (z + warpZ) * 0.0016 - 1.7, 5);
    const nSpur = ridgeFbm(x * 0.0052 - 1.9, z * 0.0052 + 2.7, 3);
    const nCrag = (ridgeFbm(x * 0.0125 + 0.6, z * 0.0125 - 0.8, 2) - 0.34) * 34;

    // Dramatic flanking walls with buttresses, recessed gullies, and coastal pine benches.
    const wallRise = M.smoothstep(channelHalfW * 0.90, channelHalfW * 3.15, effDist);
    const rawSlope = canyonMask * (112 + nLarge * 385 + nSpur * 84);
    const bench = Math.sin(rawSlope * 0.068 + nSpur * 2.6) * 7.5 * M.smoothstep(20, 72, rawSlope);
    let h = -22 + rawSlope + bench + wallRise * nCrag;

    // Sculpt iconic faceted alpine horn peaks framing the canyon, bay, and sunset horizon.
    const northPeak = alpineHorn(x, z, 480, -920, 410, 390, 405, nLarge);
    const eastPeak = alpineHorn(x, z, 1260, -520, 390, 380, 380, nLarge);
    const sePeak = alpineHorn(x, z, 1180, 420, 360, 360, 315, nSpur);
    const westPeak = alpineHorn(x, z, -860, 660, 360, 340, 330, nLarge);
    const northCanyonPeak = alpineHorn(x, z, -920, -60, 320, 310, 315, nLarge);
    const spurPeak = alpineHorn(x, z, -300, -450, 290, 280, 295, nSpur);
    const southSpire = alpineHorn(x, z, -240, 620, 310, 310, 290, nLarge);
    h += canyonMask * (northPeak + eastPeak + sePeak + westPeak + northCanyonPeak + spurPeak + southSpire);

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
      // Include flat island approach overrun & paved shoulders so slight undershoot/offset rolls safely.
      onDeck: local.along >= -halfL - 48 && local.along <= halfL + 36 && Math.abs(local.across) <= halfW + 14,
      onAsphalt: Math.abs(local.along) <= halfL && Math.abs(local.across) <= halfW,
      along: local.along,
      across: local.across,
      distToThreshold: local.along + halfL,
    };
  }

  // Build indexed terrain grid mesh (interleaved pos3, norm3, masks3 = [ridgeConvexity, islandMask, cavityAO]).
  function buildTerrainMesh() {
    const W = CFG.WORLD;
    const nx = W.gridX;
    const nz = W.gridZ;
    const stride = nx + 1;
    const dx = (W.maxX - W.minX) / nx;
    const dz = (W.maxZ - W.minZ) / nz;

    const heights = new Float32Array((nx + 1) * (nz + 1));
    for (let iz = 0; iz <= nz; iz++) {
      const z = M.lerp(W.minZ, W.maxZ, iz / nz);
      for (let ix = 0; ix <= nx; ix++) {
        const x = M.lerp(W.minX, W.maxX, ix / nx);
        heights[iz * stride + ix] = sampleTerrainHeight(x, z);
      }
    }

    const verts = new Float32Array((nx + 1) * (nz + 1) * 9);
    const indices = new Uint32Array(nx * nz * 6);

    let vi = 0;
    for (let iz = 0; iz <= nz; iz++) {
      const z = M.lerp(W.minZ, W.maxZ, iz / nz);
      const iz0 = Math.max(0, iz - 1);
      const iz1 = Math.min(nz, iz + 1);
      const iz2a = Math.max(0, iz - 2);
      const iz2b = Math.min(nz, iz + 2);
      for (let ix = 0; ix <= nx; ix++) {
        const x = M.lerp(W.minX, W.maxX, ix / nx);
        const ix0 = Math.max(0, ix - 1);
        const ix1 = Math.min(nx, ix + 1);
        const ix2a = Math.max(0, ix - 2);
        const ix2b = Math.min(nx, ix + 2);

        const y = heights[iz * stride + ix];
        const hL = heights[iz * stride + ix0];
        const hR = heights[iz * stride + ix1];
        const hD = heights[iz0 * stride + ix];
        const hU = heights[iz1 * stride + ix];

        // Exact central-difference grid normal (preserves crisp alpine ridges & facets).
        const norm = M.vec3Norm([
          (hL - hR) / ((ix1 - ix0) * dx),
          1.0,
          (hD - hU) / ((iz1 - iz0) * dz),
        ]);

        // Multi-ring curvature: >0.5 on sharp exposed ridges/peaks, <0.5 in recessed gullies/canyon hollows.
        const avg1 = (hL + hR + hD + hU) * 0.25;
        const avg2 = (
          heights[iz * stride + ix2a] + heights[iz * stride + ix2b] +
          heights[iz2a * stride + ix] + heights[iz2b * stride + ix]
        ) * 0.25;
        const lap = (y - avg1) * 0.65 + (y - avg2) * 0.35;
        const ridgeConvexity = M.clamp(0.5 + lap * 0.048, 0, 1);

        // Smooth runway island terrace mask so coastal meadow blends cleanly into shoreline rock.
        const local = worldToRunwayLocal(x, z);
        const islandMask = (1 - M.smoothstep(295, 348, Math.abs(local.along))) *
          (1 - M.smoothstep(78, 108, Math.abs(local.across - 12))) *
          M.smoothstep(11.0, 13.4, y) * (1 - M.smoothstep(15.2, 18.0, y));

        // Ambient occlusion: darken concave gullies and low fjord bases, open up high exposed crests.
        const cavityAO = M.clamp(0.62 + ridgeConvexity * 0.36 + M.smoothstep(0, 180, y) * 0.14, 0.38, 1.0);

        verts[vi++] = x; verts[vi++] = y; verts[vi++] = z;
        verts[vi++] = norm[0]; verts[vi++] = norm[1]; verts[vi++] = norm[2];
        verts[vi++] = ridgeConvexity; verts[vi++] = islandMask; verts[vi++] = cavityAO;
      }
    }

    let ii = 0;
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = iz * stride + ix;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices[ii++] = a; indices[ii++] = c; indices[ii++] = b;
        indices[ii++] = b; indices[ii++] = c; indices[ii++] = d;
      }
    }
    return { vertices: verts, indices, indexCount: indices.length };
  }

  // Build bathymetry-encoded fjord water mesh (pos3 + waterDepth1) + outer horizon expanse.
  function buildWaterMesh() {
    const W = CFG.WORLD;
    const nx = 210;
    const nz = 165;
    const stride = nx + 1;
    const gridVertCount = (nx + 1) * (nz + 1);
    const depths = new Float32Array(gridVertCount);

    // 4 outer skirt corners + 4 inner border corners to extend seamlessly to horizon (+-4800m).
    const skirtVerts = [
      -4800, 0, -4800, 48,   4800, 0, -4800, 48,   4800, 0,  4800, 48,  -4800, 0,  4800, 48,
      W.minX, 0, W.minZ, 38, W.maxX, 0, W.minZ, 38, W.maxX, 0, W.maxZ, 38, W.minX, 0, W.maxZ, 38,
    ];
    const verts = new Float32Array(gridVertCount * 4 + skirtVerts.length);
    let vi = 0;
    for (let iz = 0; iz <= nz; iz++) {
      const z = M.lerp(W.minZ, W.maxZ, iz / nz);
      for (let ix = 0; ix <= nx; ix++) {
        const x = M.lerp(W.minX, W.maxX, ix / nx);
        const depth = -sampleTerrainHeight(x, z);
        depths[iz * stride + ix] = depth;
        verts[vi++] = x;
        verts[vi++] = 0;
        verts[vi++] = z;
        verts[vi++] = depth;
      }
    }
    verts.set(skirtVerts, gridVertCount * 4);

    const idxList = [];
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = iz * stride + ix;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        // Skip quads buried deep inside solid mountain interiors to save GPU fillrate.
        if (depths[a] < -12 && depths[b] < -12 && depths[c] < -12 && depths[d] < -12) continue;
        idxList.push(a, c, b, b, c, d);
      }
    }
    // Horizon skirt frame (4 trapezoids connecting playable bounds to +-4800m).
    const o = gridVertCount;
    const i0 = o + 4, i1 = o + 5, i2 = o + 6, i3 = o + 7;
    idxList.push(
      o + 0, i0, o + 1,  o + 1, i0, i1,
      o + 1, i1, o + 2,  o + 2, i1, i2,
      o + 2, i2, o + 3,  o + 3, i2, i3,
      o + 3, i3, o + 0,  o + 0, i3, i0
    );

    return {
      vertices: verts,
      indices: new Uint16Array(idxList),
      indexCount: idxList.length,
    };
  }

  // Build multi-row sculpted distant alpine mountain ranges encircling the fjord (smooth ridges, zero flat pyramids).
  function buildFarMountainsMesh() {
    const data = [];
    const rings = [
      { rInner: 1780, rOuter: 2950, baseH: 300, peakAmp: 330, segs: 128, rows: 6, seed: 1.3 },
      { rInner: 2780, rOuter: 4350, baseH: 430, peakAmp: 420, segs: 140, rows: 6, seed: 5.7 },
    ];
    const sunAz = Math.atan2(CFG.SUN_DIR[2], CFG.SUN_DIR[0]);
    const cx = -180, cz = -60;

    function pushV(p, n, conv, ao) {
      data.push(p[0], p[1], p[2], n[0], n[1], n[2], conv, 0, ao);
    }

    for (let ri = 0; ri < rings.length; ri++) {
      const cfg = rings[ri];
      const rows = cfg.rows;
      const segs = cfg.segs;
      const grid = [];

      function sampleFarH(ang, u) {
        // Radial profile peaks crisply near u = 0.52 with concave alpine slopes down to water on both sides.
        const profile = Math.pow(Math.sin(u * Math.PI), 1.35);
        const r = M.lerp(cfg.rInner, cfg.rOuter, u);
        const x = cx + Math.cos(ang) * r;
        const z = cz + Math.sin(ang) * r;

        // Open a dramatic golden-sunset saddle near the sun azimuth so low sun beams cut between alpine horns.
        const dSun = Math.abs(Math.atan2(Math.sin(ang - sunAz), Math.cos(ang - sunAz)));
        const sunsetPass = 0.44 + 0.56 * M.smoothstep(0.10, 0.46, dSun);

        const rMain = ridgeFbm(x * 0.00105 + cfg.seed, z * 0.00105 - cfg.seed, 5);
        const rSpur = ridgeFbm(x * 0.0029 - cfg.seed, z * 0.0029 + cfg.seed * 0.7, 3);
        const horn = Math.pow(1 - Math.abs(Math.sin(ang * (9 + ri * 4) + rMain * 2.2)), 1.7);
        const h = -24 + profile * (cfg.baseH * 0.42 + (rMain * 0.62 + rSpur * 0.28 + horn * 0.38) * cfg.peakAmp) * sunsetPass;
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

      // Compute smooth vertex normals + ridge convexity across the radial/angular grid.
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
          const conv = M.clamp(0.5 + (p.y - avgY) * 0.022 + (j === Math.round(rows * 0.5) ? 0.18 : 0), 0.12, 0.96);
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
          const aoA = M.clamp(0.52 + ca * 0.45, 0.45, 1.0);
          const aoB = M.clamp(0.52 + cb * 0.45, 0.45, 1.0);
          const aoC = M.clamp(0.52 + cc * 0.45, 0.45, 1.0);
          const aoD = M.clamp(0.52 + cd * 0.45, 0.45, 1.0);

          pushV([a.x, a.y, a.z], na, ca, aoA);
          pushV([c.x, c.y, c.z], nc, cc, aoC);
          pushV([b.x, b.y, b.z], nb, cb, aoB);

          pushV([b.x, b.y, b.z], nb, cb, aoB);
          pushV([c.x, c.y, c.z], nc, cc, aoC);
          pushV([d.x, d.y, d.z], nd, cd, aoD);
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

    // Gravel shoulder + dark asphalt deck + side apron taxiway.
    addStrip(-halfL - 12, halfL + 12, -halfW - 6, halfW + 6, 0.14, [0.30, 0.31, 0.32]);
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

    // Twin alpine hangars beside the apron.
    const hangarOffsets = [-46, 98];
    for (let i = 0; i < hangarOffsets.length; i++) {
      const hPos = runwayLocalToWorld(hangarOffsets[i], halfW + 40, 0.2);
      solid.pushBox([hPos[0], hPos[1] + 6.0, hPos[2]], r.right, up, r.dir, 13.5, 6.0, 19, [0.68, 0.71, 0.76], [0.18, 0.26, 0.38]);
      // Subtle warm hangar bay doorway strip facing the runway.
      emissive.pushBox([hPos[0] - r.right[0] * 13.65, hPos[1] + 4.8, hPos[2] - r.right[2] * 13.65], r.right, up, r.dir, 0.25, 0.55, 11.5, [0.98, 0.76, 0.38]);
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

  // Deterministic 2-tier low-poly conifer pine forest clustered on canyon benches, foothills, and island rim.
  function buildForestMesh() {
    const mb = createMeshBuilder();
    const W = CFG.WORLD;
    let seed = 1337;
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    const trunkCol = [0.24, 0.16, 0.11];
    let placed = 0;
    const maxTrees = 3200;

    function addPine(x, y, z, scale, frost, tone) {
      const r1 = scale * 0.45;
      const r2 = scale * 0.31;
      const darkBase = [0.065 * tone, 0.19 * tone, 0.13 * tone];
      const upperCol = [
        M.lerp(0.15 * tone, 0.78, frost),
        M.lerp(0.35 * tone, 0.83, frost),
        M.lerp(0.18 * tone, 0.89, frost),
      ];

      // Lower spruce skirt (4-sided pyramid).
      const midTop = [x, y + scale * 0.98, z];
      const b0 = [x - r1, y + scale * 0.22, z - r1];
      const b1 = [x + r1, y + scale * 0.22, z - r1];
      const b2 = [x + r1, y + scale * 0.22, z + r1];
      const b3 = [x - r1, y + scale * 0.22, z + r1];
      mb.pushTri(midTop, b1, b0, darkBase);
      mb.pushTri(midTop, b2, b1, darkBase);
      mb.pushTri(midTop, b3, b2, darkBase);
      mb.pushTri(midTop, b0, b3, darkBase);

      // Upper sunlit conifer crown (rotated 45 deg for fuller silhouette).
      const top = [x, y + scale * 1.56, z];
      const u0 = [x, y + scale * 0.72, z - r2 * 1.35];
      const u1 = [x + r2 * 1.35, y + scale * 0.72, z];
      const u2 = [x, y + scale * 0.72, z + r2 * 1.35];
      const u3 = [x - r2 * 1.35, y + scale * 0.72, z];
      mb.pushTri(top, u1, u0, upperCol);
      mb.pushTri(top, u2, u1, upperCol);
      mb.pushTri(top, u3, u2, upperCol);
      mb.pushTri(top, u0, u3, upperCol);

      // Compact trunk base.
      const tr = r1 * 0.18;
      mb.pushQuad(
        [x - tr, y - 1.2, z - tr],
        [x + tr, y - 1.2, z - tr],
        [x + tr, y + scale * 0.30, z - tr],
        [x - tr, y + scale * 0.30, z - tr],
        trunkCol
      );
      placed++;
    }

    function tryPlace(x, z, scaleMin, scaleSpan) {
      if (placed >= maxTrees) return;
      const y = sampleTerrainHeight(x, z);
      if (y < 3.2 || y > 106) return;
      const norm = sampleTerrainNormal(x, z);
      const minNy = y < 58 ? 0.45 : 0.56;
      if (norm[1] < minNy) return;

      // Keep runway deck, apron, and approach corridor strictly clear of trees.
      const local = worldToRunwayLocal(x, z);
      if (Math.abs(local.along) < 305 && Math.abs(local.across - 12) < 76) return;
      if (local.along < -250 && local.along > -680 && Math.abs(local.across) < 55) return;

      // Natural conifer clustering (groves separated by alpine meadows & rocky outcrops).
      const grove = valueNoise(x * 0.011 + 4.1, z * 0.011 - 2.3);
      if (grove < 0.34 && rand() > 0.28) return;

      const scale = scaleMin + rand() * scaleSpan;
      const frost = M.smoothstep(86, 114, y) * (0.28 + rand() * 0.35);
      const tone = 0.72 + rand() * 0.52;
      addPine(x, y, z, scale, frost, tone);
    }

    // Pass 1: Dense pine groves along fjord canyon ledges & coastal slopes (high visual impact along flight route).
    for (let i = 0; i < 5200 && placed < 2050; i++) {
      const x = M.lerp(-1650, 950, rand());
      const cZ = fjordCenterZ(x);
      const side = rand() < 0.5 ? -1 : 1;
      const offset = 115 + Math.pow(rand(), 1.38) * 480;
      tryPlace(x, cZ + side * offset, 7.5, 8.8);
    }

    // Pass 2: Broad alpine valley & bay perimeter forest cover.
    for (let i = 0; i < 4200 && placed < maxTrees; i++) {
      const x = M.lerp(W.minX + 110, W.maxX - 110, rand());
      const z = M.lerp(W.minZ + 110, W.maxZ - 110, rand());
      tryPlace(x, z, 8.0, 9.0);
    }

    // Pass 3: Scenic coastal pines tucked around the outer edge of the runway island (behind hangars & north shore).
    for (let i = 0; i < 180; i++) {
      const along = M.lerp(-280, 290, rand());
      const side = rand() < 0.45 ? -1 : 1;
      const across = side > 0 ? M.lerp(76, 102, rand()) : M.lerp(-78, -56, rand());
      const p = runwayLocalToWorld(along, across, 0);
      const y = sampleTerrainHeight(p[0], p[2]);
      if (y < 6 || y > 16) continue;
      addPine(p[0], y, p[2], 6.2 + rand() * 4.5, 0, 0.85 + rand() * 0.35);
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
