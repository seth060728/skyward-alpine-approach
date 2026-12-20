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
    let amp = 0.55;
    let freq = 1;
    let weight = 1;
    for (let i = 0; i < octaves; i++) {
      let n = 1 - Math.abs(valueNoise(x * freq, z * freq) * 2 - 1);
      n = n * n * weight;
      weight = M.clamp(n * 1.4, 0.25, 1);
      sum += n * amp;
      freq *= 2.08;
      amp *= 0.48;
    }
    return sum;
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

    // 2. Gentle basalt canyon channel from west into the bay.
    const cZ = fjordCenterZ(x);
    const distChannel = Math.abs(z - cZ);
    const channelHalfW = x < -200 ? 132 : 175;
    const canyonMask = M.smoothstep(channelHalfW * 0.72, channelHalfW * 2.55, distChannel);

    // 3. Layered alpine ridge topography.
    const nLarge = ridgeFbm(x * 0.00145 + 3.1, z * 0.00145 - 1.7, 4);
    const nDetail = valueNoise(x * 0.0085, z * 0.0085) * 22;

    // Dramatic flanking walls along the canyon + soaring peaks further out.
    const wallRise = M.smoothstep(channelHalfW * 0.85, channelHalfW * 3.4, distChannel);
    let h = -22 + canyonMask * (118 + nLarge * 345) + wallRise * nDetail;

    // Sculpt iconic distant snow peaks framing the canyon & sunset horizon (always masked out of fjord water!).
    const northPeak = Math.exp(-((x - 480) * (x - 480) + (z + 920) * (z + 920)) / 155000) * 355;
    const eastPeak = Math.exp(-((x - 1280) * (x - 1280) + (z + 520) * (z + 520)) / 145000) * 330;
    const westPeak = Math.exp(-((x + 860) * (x + 860) + (z - 640) * (z - 640)) / 120000) * 290;
    const northCanyonPeak = Math.exp(-((x + 920) * (x + 920) + (z + 40) * (z + 40)) / 95000) * 285;
    const spurPeak = Math.exp(-((x + 300) * (x + 300) + (z + 430) * (z + 430)) / 78000) * 265;
    h += canyonMask * (northPeak + eastPeak + westPeak + northCanyonPeak + spurPeak);

    // Carve open bay waters while keeping outer ring of alpine peaks intact.
    h = M.lerp(h, -18, inBay * 0.94);

    // Clear the final approach corridor over the bay toward RWY 07.
    if (local.along < -275 && local.along > -980 && Math.abs(local.across) < 160) {
      const appFade = (1 - M.smoothstep(75, 160, Math.abs(local.across))) *
        M.smoothstep(-980, -760, local.along) * (1 - M.smoothstep(-320, -275, local.along));
      h = M.lerp(h, -16, appFade);
    }

    // 4. Coastal runway terrace island (flat plateau at y = 14m with rocky shoreline drop).
    const islandX = Math.abs(local.along) / 345;
    const islandZ = Math.abs(local.across - 12) / 108;
    const islandMetric = Math.pow(islandX, 4) + Math.pow(islandZ, 4);
    const islandBlend = 1 - M.smoothstep(0.62, 1.38, islandMetric);
    const terraceRipple = (1 - M.smoothstep(0.55, 0.95, islandMetric)) * 0;
    if (islandBlend > 0.001) {
      const targetH = r.elevation + terraceRipple;
      h = M.lerp(h, targetH, islandBlend);
    }

    return h;
  }

  function sampleTerrainNormal(x, z) {
    const eps = 6.0;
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

  // Vertex color classification for 4-layer alpine palette (beach/terrace, conifer green, basalt cliff, alpine snow).
  function terrainColor(h, ny, x, z) {
    const n = valueNoise(x * 0.025, z * 0.025);
    if (h < 2.2) {
      // Bright coastal pebble & surf shoreline
      return [0.56, 0.54, 0.49];
    }
    const local = worldToRunwayLocal(x, z);
    const onIsland = Math.abs(local.along) < 340 && Math.abs(local.across - 12) < 105 && h > 11 && h < 16.5;
    if (onIsland) {
      // Coastal meadow terrace around runway
      return [0.23 + n * 0.06, 0.36 + n * 0.07, 0.22 + n * 0.05];
    }
    if (h > 122 + n * 22 && ny > 0.56) {
      // Sunlit alpine snow ridge & high glaciers
      const s = 0.91 + n * 0.08;
      return [s, s * 0.98, Math.min(1, s * 1.05)];
    }
    if (ny < 0.72) {
      // Sculpted alpine basalt cliff with subtle snow-dusted upper ledges
      const rock = 0.28 + n * 0.12;
      const snowDust = M.smoothstep(105, 190, h) * 0.45;
      return [
        M.lerp(rock * 0.96, 0.88, snowDust),
        M.lerp(rock * 0.98, 0.89, snowDust),
        M.lerp(rock * 1.14, 0.96, snowDust),
      ];
    }
    if (h > 84 + n * 16) {
      // High rock & snow transition scree
      const t = M.smoothstep(84, 132, h);
      return [
        M.lerp(0.30, 0.92, t),
        M.lerp(0.34, 0.91, t),
        M.lerp(0.40, 0.96, t),
      ];
    }
    // Conifer-covered fjord slopes
    return [0.15 + n * 0.06, 0.30 + n * 0.08, 0.21 + n * 0.05];
  }

  // Build indexed terrain grid mesh (interleaved pos3, norm3, col3).
  function buildTerrainMesh() {
    const W = CFG.WORLD;
    const nx = W.gridX;
    const nz = W.gridZ;
    const verts = new Float32Array((nx + 1) * (nz + 1) * 9);
    const indices = new Uint32Array(nx * nz * 6);

    let vi = 0;
    for (let iz = 0; iz <= nz; iz++) {
      const z = M.lerp(W.minZ, W.maxZ, iz / nz);
      for (let ix = 0; ix <= nx; ix++) {
        const x = M.lerp(W.minX, W.maxX, ix / nx);
        const y = sampleTerrainHeight(x, z);
        const norm = sampleTerrainNormal(x, z);
        const col = terrainColor(y, norm[1], x, z);
        verts[vi++] = x; verts[vi++] = y; verts[vi++] = z;
        verts[vi++] = norm[0]; verts[vi++] = norm[1]; verts[vi++] = norm[2];
        verts[vi++] = col[0]; verts[vi++] = col[1]; verts[vi++] = col[2];
      }
    }

    let ii = 0;
    const stride = nx + 1;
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

  // Deterministic low-poly conifer pine forest on coastal slopes and canyon ledges.
  function buildForestMesh() {
    const mb = createMeshBuilder();
    const W = CFG.WORLD;
    let seed = 1337;
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    const trunkCol = [0.28, 0.19, 0.13];
    for (let i = 0; i < 1100; i++) {
      const x = M.lerp(W.minX + 120, W.maxX - 120, rand());
      const z = M.lerp(W.minZ + 120, W.maxZ - 120, rand());
      const y = sampleTerrainHeight(x, z);
      if (y < 6 || y > 118) continue;
      const norm = sampleTerrainNormal(x, z);
      if (norm[1] < 0.78) continue;

      // Keep runway island deck & apron completely clear.
      const local = worldToRunwayLocal(x, z);
      if (Math.abs(local.along) < 310 && Math.abs(local.across - 12) < 92) continue;

      const scale = 6.5 + rand() * 7.5;
      const r = scale * 0.44;
      const shade = 0.78 + rand() * 0.36;
      const leafCol = [0.09 * shade, 0.24 * shade, 0.15 * shade];

      // 4-sided low-poly conifer pyramid + trunk base (fast, crisp alpine silhouette).
      const top = [x, y + scale * 1.45, z];
      const b0 = [x - r, y + scale * 0.25, z - r];
      const b1 = [x + r, y + scale * 0.25, z - r];
      const b2 = [x + r, y + scale * 0.25, z + r];
      const b3 = [x - r, y + scale * 0.25, z + r];
      mb.pushTri(top, b1, b0, leafCol);
      mb.pushTri(top, b2, b1, leafCol);
      mb.pushTri(top, b3, b2, leafCol);
      mb.pushTri(top, b0, b3, leafCol);

      const tr = r * 0.22;
      mb.pushQuad(
        [x - tr, y - 1, z - tr],
        [x + tr, y - 1, z - tr],
        [x + tr, y + scale * 0.3, z - tr],
        [x - tr, y + scale * 0.3, z - tr],
        trunkCol
      );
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
    buildRunwayComplex,
    buildForestMesh,
    buildRingMesh,
    buildUnitCube,
  };
})(window);
