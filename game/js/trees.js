// SKYWARD: Alpine Approach — Original 3D volumetric branching conifer, Scots pine & juniper grove generator (Round 2 refined).
(function (global) {
  'use strict';

  const CFG = global.SKYWARD_CONFIG;
  const M = global.SKYWARD_MATH;
  const TERRAIN = global.SKYWARD_TERRAIN;

  function makeRng(seed0) {
    let s = seed0 >>> 0;
    return function rand() {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Indexed Uint16 chunked mesh builder: 11 floats/vert [pos3, norm3, col3, mat, ao].
  // mat: 0.0 = bark wood, 1.0 = layered conifer needles, 2.0 = branch-tip snow cap.
  function createTreeChunker() {
    const chunks = [];
    let verts = [];
    let indices = [];
    let vCount = 0;

    function flush() {
      if (indices.length === 0) return;
      chunks.push({
        vertices: new Float32Array(verts),
        indices: new Uint16Array(indices),
        vertexCount: vCount,
        indexCount: indices.length,
      });
      verts = [];
      indices = [];
      vCount = 0;
    }

    function ensure(need) {
      if (vCount + need > 60000) flush();
    }

    function addV(px, py, pz, nx, ny, nz, r, g, b, mat, ao) {
      verts.push(px, py, pz, nx, ny, nz, r, g, b, mat, ao);
      return vCount++;
    }

    function addTri(a, b, c) {
      indices.push(a, b, c);
    }

    function addQuad(a, b, c, d) {
      indices.push(a, b, c, a, c, d);
    }

    function addFlatTri(p0, p1, p2, col, mat, ao0, ao1, ao2) {
      const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
      const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
      const n = M.vec3Norm(M.vec3Cross(e1, e2));
      const i0 = addV(p0[0], p0[1], p0[2], n[0], n[1], n[2], col[0], col[1], col[2], mat, ao0);
      const i1 = addV(p1[0], p1[1], p1[2], n[0], n[1], n[2], col[0], col[1], col[2], mat, ao1);
      const i2 = addV(p2[0], p2[1], p2[2], n[0], n[1], n[2], col[0], col[1], col[2], mat, ao2);
      addTri(i0, i1, i2);
    }

    function addTube(p0, p1, r0, r1, sides, c0, c1, ao0, ao1) {
      const axis = M.vec3Sub(p1, p0);
      const len = M.vec3Len(axis);
      if (len < 0.02) return;
      const dir = [axis[0] / len, axis[1] / len, axis[2] / len];
      const ref = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const u = M.vec3Norm(M.vec3Cross(ref, dir));
      const v = M.vec3Cross(dir, u);

      ensure(sides * 2 + 2);
      const base = vCount;
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const nx = u[0] * ca + v[0] * sa;
        const ny = u[1] * ca + v[1] * sa;
        const nz = u[2] * ca + v[2] * sa;
        addV(p0[0] + nx * r0, p0[1] + ny * r0, p0[2] + nz * r0, nx, ny, nz, c0[0], c0[1], c0[2], 0.0, ao0);
        addV(p1[0] + nx * r1, p1[1] + ny * r1, p1[2] + nz * r1, nx, ny, nz, c1[0], c1[1], c1[2], 0.0, ao1);
      }
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        const b0 = base + i * 2;
        const b1 = base + j * 2;
        addQuad(b0, b1, b1 + 1, b0 + 1);
      }
    }

    // Lush sculpted 3D volumetric conifer bough spray with serrated lateral needle shoots & snow-capped outer tips!
    function addBoughSpray(origin, dirX, dirZ, len, wid, thick, droop, cDark, cMid, cTip, snowAmt, aoBase, rand) {
      const rightX = -dirZ;
      const rightZ = dirX;
      const jL = 0.84 + rand() * 0.32;
      const jR = 0.84 + rand() * 0.32;
      const tipDrop = droop * len;
      const tipLift = Math.max(0.10, thick * 0.38);

      function pt(fwd, lat, up) {
        return [
          origin[0] + dirX * fwd + rightX * lat,
          origin[1] + up,
          origin[2] + dirZ * fwd + rightZ * lat,
        ];
      }

      const pBase   = pt(-len * 0.12, 0, thick * 0.18);
      const pMidTop = pt(len * 0.42, (rand() - 0.5) * wid * 0.14, thick * 1.05 - tipDrop * 0.28);
      const pMidBot = pt(len * 0.42, 0, -thick * 0.62 - tipDrop * 0.38);
      const pL1     = pt(len * 0.32, -wid * 0.64 * jL, thick * 0.08 - tipDrop * 0.26);
      const pR1     = pt(len * 0.35,  wid * 0.64 * jR, thick * 0.10 - tipDrop * 0.26);
      const pL2     = pt(len * 0.76, -wid * 0.44 * jR, -tipDrop * 0.70 + thick * 0.06);
      const pR2     = pt(len * 0.78,  wid * 0.44 * jL, -tipDrop * 0.70 + thick * 0.06);
      const pTipTop = pt(len * 0.96, (rand() - 0.5) * wid * 0.12, -tipDrop + tipLift);
      const pTipEnd = pt(len * 1.16, (rand() - 0.5) * wid * 0.10, -tipDrop * 0.88 + tipLift * 0.78);

      ensure(72);
      const aoIn  = M.clamp(aoBase * 0.54, 0.22, 0.86);
      const aoMid = M.clamp(aoBase * 0.86, 0.36, 0.96);
      const aoOut = M.clamp(aoBase * 1.06, 0.48, 1.0);

      // Upper domed volumetric needle fronds.
      addFlatTri(pBase, pL1, pMidTop, cDark, 1.0, aoIn, aoMid, aoMid);
      addFlatTri(pBase, pMidTop, pR1, cDark, 1.0, aoIn, aoMid, aoMid);
      addFlatTri(pL1, pL2, pMidTop, cMid, 1.0, aoMid, aoOut, aoMid);
      addFlatTri(pR1, pMidTop, pR2, cMid, 1.0, aoMid, aoMid, aoOut);
      addFlatTri(pMidTop, pL2, pTipTop, cMid, 1.0, aoMid, aoOut, aoOut);
      addFlatTri(pMidTop, pTipTop, pR2, cMid, 1.0, aoMid, aoOut, aoOut);
      addFlatTri(pL2, pTipEnd, pTipTop, cTip, 1.0, aoOut, aoOut, aoOut);
      addFlatTri(pTipTop, pTipEnd, pR2, cTip, 1.0, aoOut, aoOut, aoOut);

      // Deep shaded lower needle belly for genuine 3D bough thickness from ground/runway level!
      addFlatTri(pBase, pMidBot, pL1, cDark, 1.0, aoIn * 0.68, aoIn * 0.62, aoMid * 0.75);
      addFlatTri(pBase, pR1, pMidBot, cDark, 1.0, aoIn * 0.68, aoMid * 0.75, aoIn * 0.62);
      addFlatTri(pL1, pMidBot, pL2, cDark, 1.0, aoMid * 0.75, aoIn * 0.66, aoMid * 0.78);
      addFlatTri(pR1, pR2, pMidBot, cDark, 1.0, aoMid * 0.75, aoMid * 0.78, aoIn * 0.66);
      addFlatTri(pMidBot, pTipEnd, pL2, cDark, 1.0, aoIn * 0.68, aoOut * 0.78, aoMid * 0.78);
      addFlatTri(pMidBot, pR2, pTipEnd, cDark, 1.0, aoIn * 0.68, aoMid * 0.78, aoOut * 0.78);

      // Crisp sculpted snow cushion resting unevenly on outer upper branch tips!
      if (snowAmt > 0.10) {
        const sLift = 0.07 + snowAmt * 0.18;
        const sCol = [0.87, 0.90, 0.95];
        const sStart = pt(len * (0.44 - snowAmt * 0.18), 0, thick * 1.04 - tipDrop * 0.26 + sLift);
        const sL = pt(len * 0.74, -wid * (0.32 + snowAmt * 0.16), -tipDrop * 0.66 + thick * 0.18 + sLift * 0.72);
        const sR = pt(len * 0.76,  wid * (0.32 + snowAmt * 0.16), -tipDrop * 0.66 + thick * 0.18 + sLift * 0.72);
        const sPeak = pt(len * 0.95, 0, -tipDrop + tipLift + sLift * 1.25);
        const sEnd = pt(len * 1.14, 0, -tipDrop * 0.86 + tipLift * 0.82 + sLift * 0.45);
        addFlatTri(sStart, sL, sPeak, sCol, 2.0, aoMid, aoOut, 1.0);
        addFlatTri(sStart, sPeak, sR, sCol, 2.0, aoMid, 1.0, aoOut);
        addFlatTri(sL, sEnd, sPeak, sCol, 2.0, aoOut, 1.0, 1.0);
        addFlatTri(sPeak, sEnd, sR, sCol, 2.0, 1.0, 1.0, aoOut);
      }
    }

    // Thick, lush, irregular 3D organic needle-tuft dome (used in multi-tuft overlapping clusters — NEVER thin flat discs!).
    function addFoliageCluster(center, rx, ry, rz, yaw, cDark, cMid, cTip, snowAmt, aoBase, rand) {
      const segs = 7;
      const ca = Math.cos(yaw), sa = Math.sin(yaw);
      function xf(lx, ly, lz) {
        return [
          center[0] + lx * ca - lz * sa,
          center[1] + ly,
          center[2] + lx * sa + lz * ca,
        ];
      }

      const ring = [];
      const upper = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2 + (rand() - 0.5) * 0.28;
        const rVar = 0.74 + rand() * 0.48;
        const x = Math.cos(a) * rx * rVar;
        const z = Math.sin(a) * rz * rVar;
        ring.push(xf(x, (rand() - 0.5) * ry * 0.36, z));
        upper.push(xf(x * 0.58, ry * (0.62 + rand() * 0.32), z * 0.58));
      }
      const bot = xf((rand() - 0.5) * rx * 0.16, -ry * 0.62, (rand() - 0.5) * rz * 0.16);
      const top = xf((rand() - 0.5) * rx * 0.20,  ry * (1.02 + rand() * 0.20), (rand() - 0.5) * rz * 0.20);

      ensure(segs * 15 + 24);
      const aoBot = M.clamp(aoBase * 0.48, 0.20, 0.76);
      const aoRim = M.clamp(aoBase * 0.85, 0.40, 0.94);
      const aoTop = M.clamp(aoBase * 1.05, 0.56, 1.0);

      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs;
        addFlatTri(bot, ring[j], ring[i], cDark, 1.0, aoBot, aoRim * 0.80, aoRim * 0.80);
        addFlatTri(ring[i], ring[j], upper[i], cMid, 1.0, aoRim, aoRim, aoTop);
        addFlatTri(ring[j], upper[j], upper[i], cMid, 1.0, aoRim, aoTop, aoTop);
        addFlatTri(upper[i], upper[j], top, cTip, 1.0, aoTop, aoTop, 1.0);

        if ((snowAmt > 0.16 && (i & 1) === 0) || snowAmt > 0.42) {
          const lift = 0.07 + snowAmt * 0.16;
          const u0 = [upper[i][0], upper[i][1] + lift, upper[i][2]];
          const u1 = [upper[j][0], upper[j][1] + lift, upper[j][2]];
          const tp = [top[0], top[1] + lift * 1.28, top[2]];
          addFlatTri(u0, u1, tp, [0.87, 0.90, 0.95], 2.0, aoTop, aoTop, 1.0);
        }
      }
    }

    return {
      flush,
      addTube,
      addBoughSpray,
      addFoliageCluster,
      build() {
        flush();
        return chunks;
      },
    };
  }

  function sampleGrounded(x, z, footR) {
    const hC = TERRAIN.sampleTerrainHeight(x, z);
    const h1 = TERRAIN.sampleTerrainHeight(x + footR, z);
    const h2 = TERRAIN.sampleTerrainHeight(x - footR, z);
    const h3 = TERRAIN.sampleTerrainHeight(x, z + footR);
    const h4 = TERRAIN.sampleTerrainHeight(x, z - footR);
    const minH = Math.min(hC, h1, h2, h3, h4);
    const maxH = Math.max(hC, h1, h2, h3, h4);
    const ny = TERRAIN.sampleTerrainNormal(x, z)[1];
    return { y: hC, minH, drop: maxH - minH, ny };
  }

  // Keep RWY 07 tarmac, shoulders, approach corridor, PAPI, windsock, apron, ATC tower, hangars & fuel farm clear.
  function isClearOfAirbase(x, z) {
    const loc = TERRAIN.worldToRunwayLocal(x, z);
    if (Math.abs(loc.along) < 292 && Math.abs(loc.across) < 31) return false;
    if (loc.along > -142 && loc.along < 182 && loc.across > 18 && loc.across < 104) return false;
    if (loc.along < -250 && loc.along > -700 && Math.abs(loc.across) < 56) return false;
    // Keep windsock & PAPI lamps clear while allowing lush groves just beyond them!
    if (loc.along > -220 && loc.along < -130 && loc.across < -18 && loc.across > -42) return false;
    return true;
  }

  function buildTreesMesh() {
    const chunker = createTreeChunker();
    const rand = makeRng(20261221);

    // Rich desaturated boreal alpine palettes (deep forest spruce, blue-green fir, warm highland pine — ZERO plastic green!).
    const PALETTES = {
      spruce: {
        bark0: [0.22, 0.16, 0.12], bark1: [0.30, 0.22, 0.16],
        dark: [0.08, 0.15, 0.12], mid: [0.14, 0.24, 0.17], tip: [0.22, 0.34, 0.22],
      },
      pine: {
        bark0: [0.26, 0.17, 0.12], bark1: [0.44, 0.27, 0.17],
        dark: [0.09, 0.16, 0.12], mid: [0.16, 0.27, 0.17], tip: [0.24, 0.36, 0.21],
      },
      blueSpruce: {
        bark0: [0.21, 0.17, 0.14], bark1: [0.29, 0.23, 0.19],
        dark: [0.09, 0.16, 0.16], mid: [0.15, 0.26, 0.24], tip: [0.24, 0.36, 0.32],
      },
      larch: {
        bark0: [0.25, 0.18, 0.13], bark1: [0.34, 0.24, 0.17],
        dark: [0.26, 0.21, 0.10], mid: [0.43, 0.33, 0.15], tip: [0.56, 0.44, 0.20],
      },
    };

    function varyCol(c, scale) {
      return [
        M.clamp(c[0] * scale, 0.03, 0.96),
        M.clamp(c[1] * scale, 0.03, 0.96),
        M.clamp(c[2] * scale, 0.03, 0.96),
      ];
    }

    // 1. Lush Multi-Tier Branching Alpine Spruce (deep overlapping drooping bough skirts + woody limbs + snow-capped tips!).
    function addAlpineSpruce(x, baseY, z, height, snowFactor, isHero, palName) {
      const pal = PALETTES[palName] || PALETTES.spruce;
      const shade = 0.86 + rand() * 0.28;
      const cDark = varyCol(pal.dark, shade);
      const cMid  = varyCol(pal.mid, shade);
      const cTip  = varyCol(pal.tip, shade);

      const trunkSides = isHero ? 6 : 5;
      const rBase = height * (0.042 + rand() * 0.011);
      const leanX = (rand() - 0.5) * height * 0.08;
      const leanZ = (rand() - 0.5) * height * 0.08;
      const bendX = (rand() - 0.5) * height * 0.06;
      const bendZ = (rand() - 0.5) * height * 0.06;

      function trunkPt(u) {
        const s = Math.sin(u * Math.PI);
        return [
          x + leanX * u + bendX * s,
          baseY - 1.5 + u * (height + 1.1),
          z + leanZ * u + bendZ * s,
        ];
      }

      for (let s = 0; s < 4; s++) {
        const u0 = s / 4, u1 = (s + 1) / 4;
        const r0 = s === 0 ? rBase * 1.48 : rBase * Math.pow(1 - u0 * 0.88, 1.05);
        const r1 = rBase * Math.pow(1 - u1 * 0.88, 1.05);
        chunker.addTube(trunkPt(u0), trunkPt(u1), r0, Math.max(0.08, r1), trunkSides, pal.bark0, pal.bark1, 0.42 + u0 * 0.38, 0.42 + u1 * 0.38);
      }

      if (isHero) {
        for (let r = 0; r < 3; r++) {
          const ra = (r / 3) * Math.PI * 2 + rand() * 0.9;
          const pTop = [x + Math.cos(ra) * rBase * 0.65, baseY + 0.58, z + Math.sin(ra) * rBase * 0.65];
          const pOut = [x + Math.cos(ra) * rBase * 2.55, baseY - 0.95, z + Math.sin(ra) * rBase * 2.55];
          chunker.addTube(pTop, pOut, rBase * 0.46, rBase * 0.16, 4, pal.bark0, pal.bark0, 0.36, 0.28);
        }
        for (let d = 0; d < 2; d++) {
          const da = rand() * Math.PI * 2;
          const pS = trunkPt(0.14 + d * 0.05);
          const pE = [pS[0] + Math.cos(da) * height * 0.13, pS[1] - 0.28, pS[2] + Math.sin(da) * height * 0.13];
          chunker.addTube(pS, pE, rBase * 0.22, 0.04, 4, pal.bark0, pal.bark1, 0.38, 0.50);
        }
      }

      // 8-9 dense irregular staggered bough tiers for hero spruce (organic layered silhouette, zero cone look!).
      const tiers = isHero ? (8 + ((rand() * 2) | 0)) : 5;
      let azOffset = rand() * Math.PI * 2;
      for (let t = 0; t < tiers; t++) {
        const frac = t / Math.max(tiers - 1, 1);
        const u = 0.20 + frac * 0.74;
        const origin = trunkPt(u);
        // Organic irregular bell-and-tuft silhouette (NOT linear triangle cone!).
        const crownProfile = Math.pow(1 - frac * 0.78, 0.68) * (0.78 + Math.sin(frac * Math.PI * 1.1) * 0.28);
        const boughCount = isHero
          ? Math.max(4, Math.round(6.4 - frac * 2.2))
          : Math.max(3, Math.round(4.4 - frac * 1.4));
        const tierAo = 0.54 + frac * 0.46;
        const tierSnow = M.clamp(snowFactor * (0.14 + Math.pow(frac, 1.35) * 0.98), 0, 1.0);
        azOffset += 2.39996;

        for (let b = 0; b < boughCount; b++) {
          if (t > 0 && t < tiers - 1 && rand() < 0.12) continue;
          const ang = azOffset + (b / boughCount) * Math.PI * 2 + (rand() - 0.5) * 0.38;
          const dx = Math.cos(ang), dz = Math.sin(ang);
          const span = height * 0.34 * crownProfile * (0.72 + rand() * 0.56);
          const droop = M.lerp(0.30, 0.05, frac) + (rand() - 0.5) * 0.08;

          const limbEnd = [
            origin[0] + dx * span * 0.82,
            origin[1] - span * droop * 0.74 + (frac > 0.72 ? span * 0.12 : 0),
            origin[2] + dz * span * 0.82,
          ];
          if (isHero || t < 3) {
            chunker.addTube(origin, limbEnd, rBase * (0.28 - frac * 0.14), 0.05, 4, pal.bark0, pal.bark1, tierAo * 0.66, tierAo * 0.86);
          }

          const padLen = span * (0.72 + rand() * 0.22);
          const padWid = span * (0.68 + rand() * 0.24);
          const padThk = M.clamp(span * 0.30, 0.42, 1.45);
          const padOrig = [
            origin[0] + dx * span * 0.22,
            origin[1] - span * droop * 0.16,
            origin[2] + dz * span * 0.22,
          ];
          chunker.addBoughSpray(padOrig, dx, dz, padLen, padWid, padThk, droop, cDark, cMid, cTip, tierSnow, tierAo, rand);

          if (isHero && frac < 0.80) {
            for (const side of [-1, 1]) {
              const sAng = ang + side * (0.44 + rand() * 0.24);
              const sdx = Math.cos(sAng), sdz = Math.sin(sAng);
              const subOrig = [
                origin[0] + dx * span * 0.44,
                origin[1] - span * droop * 0.32 + 0.12,
                origin[2] + dz * span * 0.44,
              ];
              chunker.addBoughSpray(subOrig, sdx, sdz, span * 0.54, span * 0.48, padThk * 0.86, droop * 0.84, cDark, cMid, cTip, tierSnow * 0.92, tierAo * 0.94, rand);
            }
          }
        }
      }

      // Asymmetric organic multi-tuft leader crown (zero geometric cone tip!).
      const topPt = trunkPt(0.95);
      chunker.addFoliageCluster(topPt, height * 0.11, height * 0.12, height * 0.11, rand() * Math.PI, cDark, cMid, cTip, M.clamp(snowFactor * 1.05, 0, 1), 0.94, rand);
      chunker.addFoliageCluster([topPt[0] + leanX * 0.10, topPt[1] + height * 0.08, topPt[2] + leanZ * 0.10], height * 0.075, height * 0.095, height * 0.075, rand() * Math.PI, cMid, cMid, cTip, M.clamp(snowFactor * 1.15, 0, 1), 1.0, rand);
    }

    // 2. Sculpted Windswept Coastal Scots Pine (crooked reddish bark trunk, gnarled limbs + thick multi-tuft volumetric foliage clouds!).
    function addScotsPine(x, baseY, z, height, snowFactor, isHero) {
      const pal = PALETTES.pine;
      const shade = 0.86 + rand() * 0.28;
      const cDark = varyCol(pal.dark, shade);
      const cMid  = varyCol(pal.mid, shade);
      const cTip  = varyCol(pal.tip, shade);

      const rBase = height * (0.050 + rand() * 0.013);
      const windA = rand() * Math.PI * 2;
      const wx = Math.cos(windA) * height * 0.18;
      const wz = Math.sin(windA) * height * 0.18;
      const k1 = [x - wx * 0.24, baseY - 1.5, z - wz * 0.24];
      const k2 = [x + wx * 0.08, baseY + height * 0.34, z + wz * 0.08];
      const k3 = [x + wx * 0.40, baseY + height * 0.64, z + wz * 0.40];
      const k4 = [x + wx * 0.54, baseY + height * 0.86, z + wz * 0.54];

      const sides = isHero ? 6 : 5;
      chunker.addTube(k1, k2, rBase * 1.44, rBase * 0.88, sides, pal.bark0, pal.bark1, 0.42, 0.62);
      chunker.addTube(k2, k3, rBase * 0.88, rBase * 0.60, sides, pal.bark1, pal.bark1, 0.62, 0.78);
      chunker.addTube(k3, k4, rBase * 0.60, rBase * 0.32, sides, pal.bark1, pal.bark1, 0.78, 0.90);

      // 5-6 gnarled spreading structural limbs carrying overlapping multi-tuft volumetric needle domes (NOT flat pancakes!).
      const limbCount = isHero ? 6 : 4;
      for (let i = 0; i < limbCount; i++) {
        const ang = windA + (i / limbCount) * Math.PI * 2 + (rand() - 0.5) * 0.52;
        const dx = Math.cos(ang), dz = Math.sin(ang);
        const startPt = i < 2 ? k2 : (i < 4 ? k3 : k4);
        const reach = height * (0.26 + rand() * 0.18);
        const rise = height * (0.10 + rand() * 0.14);
        const elbow = [
          startPt[0] + dx * reach * 0.54,
          startPt[1] + rise * 0.48,
          startPt[2] + dz * reach * 0.54,
        ];
        const tip = [
          startPt[0] + dx * reach,
          startPt[1] + rise,
          startPt[2] + dz * reach,
        ];
        chunker.addTube(startPt, elbow, rBase * 0.40, rBase * 0.22, 5, pal.bark1, pal.bark1, 0.68, 0.82);
        chunker.addTube(elbow, tip, rBase * 0.22, rBase * 0.10, 4, pal.bark1, pal.bark1, 0.82, 0.92);

        const radX = height * (0.15 + rand() * 0.06);
        const radY = height * (0.12 + rand() * 0.05); // Deep sculpted rounded volume!
        chunker.addFoliageCluster([tip[0], tip[1] + radY * 0.35, tip[2]], radX, radY, radX * (0.85 + rand() * 0.28), ang, cDark, cMid, cTip, snowFactor * 0.72, 0.86, rand);
        if (isHero) {
          // 2 staggered companion tufts around each branch end create a lush organic cumulus-like pine crown!
          for (const side of [-1, 1]) {
            const sa = ang + side * (0.65 + rand() * 0.35);
            const ox = tip[0] + Math.cos(sa) * radX * 0.68;
            const oz = tip[2] + Math.sin(sa) * radX * 0.68;
            const oy = tip[1] + radY * (0.10 + rand() * 0.38);
            chunker.addFoliageCluster([ox, oy, oz], radX * 0.74, radY * 0.82, radX * 0.72, sa, cDark, cMid, cTip, snowFactor * 0.62, 0.80, rand);
          }
        }
      }
      // Lush multi-tuft upper crown canopy capping the crooked trunk.
      chunker.addFoliageCluster([k4[0], k4[1] + height * 0.14, k4[2]], height * 0.20, height * 0.15, height * 0.19, rand() * Math.PI, cDark, cMid, cTip, snowFactor * 0.86, 0.94, rand);
      chunker.addFoliageCluster([k4[0] + wx * 0.22, k4[1] + height * 0.20, k4[2] + wz * 0.22], height * 0.14, height * 0.12, height * 0.14, rand() * Math.PI, cMid, cMid, cTip, snowFactor * 0.92, 0.98, rand);
    }

    // 3. Low Alpine Juniper / Krummholz Cushion Shrub anchoring rocky bluffs & grove edges.
    function addJuniperShrub(x, baseY, z, scale, snowFactor) {
      const pal = PALETTES.spruce;
      const shade = 0.85 + rand() * 0.30;
      const cDark = varyCol(pal.dark, shade);
      const cMid  = varyCol(pal.mid, shade * 1.05);
      const cTip  = varyCol(pal.tip, shade * 1.08);
      const puffs = 3 + ((rand() * 2) | 0);
      for (let i = 0; i < puffs; i++) {
        const a = (i / puffs) * Math.PI * 2 + rand() * 0.8;
        const dist = i === 0 ? 0 : scale * (0.34 + rand() * 0.32);
        const px = x + Math.cos(a) * dist;
        const pz = z + Math.sin(a) * dist;
        const py = TERRAIN.sampleTerrainHeight(px, pz) + scale * (0.20 + rand() * 0.14);
        chunker.addFoliageCluster([px, py, pz], scale * (0.52 + rand() * 0.24), scale * (0.34 + rand() * 0.16), scale * (0.48 + rand() * 0.24), a, cDark, cMid, cTip, snowFactor * 0.56, 0.72, rand);
      }
    }

    let placedCount = 0;
    const placedPos = [];

    function tooClose(x, z, minSep) {
      const r2 = minSep * minSep;
      for (let i = placedPos.length - 1; i >= Math.max(0, placedPos.length - 56); i--) {
        const dx = placedPos[i][0] - x;
        const dz = placedPos[i][1] - z;
        if (dx * dx + dz * dz < r2) return true;
      }
      return false;
    }

    function placeGrove(cx, cz, radius, treeCount, isHero, snowBias, allowLarch) {
      for (let i = 0; i < treeCount; i++) {
        const edgeFrac = Math.pow(rand(), 0.74);
        const ang = rand() * Math.PI * 2;
        const r = edgeFrac * radius;
        const x = cx + Math.cos(ang) * r;
        const z = cz + Math.sin(ang) * r;

        if (!isClearOfAirbase(x, z)) continue;
        const isShrub = edgeFrac > 0.76 && rand() < 0.44;
        const minSep = isShrub ? 3.0 : (isHero ? 5.2 : 6.6);
        if (tooClose(x, z, minSep)) continue;

        const g = sampleGrounded(x, z, isShrub ? 1.8 : 2.8);
        if (g.y < 4.5 || g.y > 70) continue;
        // Strict slope grounding so NO lone tree ever perches awkwardly on steep canyon ledges!
        if (g.ny < (isHero ? 0.78 : 0.85) || g.drop > (isHero ? 3.2 : 2.6)) continue;

        const snowFactor = M.clamp(snowBias + M.smoothstep(16, 58, g.y) * 0.55 + (rand() - 0.30) * 0.20, 0.18, 0.96);
        placedPos.push([x, z]);
        placedCount++;

        if (isShrub) {
          addJuniperShrub(x, g.minH, z, 2.3 + rand() * 1.9, snowFactor);
          continue;
        }

        const ageScale = M.lerp(1.28, 0.52, edgeFrac) * (0.82 + rand() * 0.36);
        const h = M.clamp((isHero ? 13.4 : 14.8) * ageScale, 5.8, 22.5);
        const spRoll = rand();
        if (spRoll < 0.28) {
          addScotsPine(x, g.minH, z, h * 0.88, snowFactor, isHero);
        } else if (allowLarch && spRoll > 0.90) {
          addAlpineSpruce(x, g.minH, z, h * 0.92, snowFactor * 0.45, isHero, 'larch');
        } else {
          addAlpineSpruce(x, g.minH, z, h, snowFactor, isHero, spRoll < 0.64 ? 'spruce' : 'blueSpruce');
        }
      }
    }

    // ---- PASS 1: HERO CLOSE-UP GROVES ALONG RWY 07 PROMONTORY (rich foreground right along north & south runway verges!) ----
    const rwyGroves = [
      // Close foreground north-flank groves (clearly visible right beside landed jet in Screenshot 04!)
      { along: -235, across: -46, rad: 20, cnt: 10, snow: 0.42 },
      { along: -156, across: -50, rad: 22, cnt: 12, snow: 0.44 },
      { along: -82,  across: -42, rad: 18, cnt: 11, snow: 0.46 },
      { along: -22,  across: -44, rad: 19, cnt: 12, snow: 0.48 },
      { along: 46,   across: -44, rad: 20, cnt: 12, snow: 0.48 },
      { along: 118,  across: -46, rad: 22, cnt: 12, snow: 0.46 },
      { along: 204,  across: -48, rad: 22, cnt: 11, snow: 0.44 },
      // Departure-end coastal overlook groves framing distant peaks past RWY 07!
      { along: 298,  across: -40, rad: 22, cnt: 10, snow: 0.46 },
      { along: 304,  across: 46,  rad: 22, cnt: 10, snow: 0.44 },
      // South flank groves (safely clear of hangars/apron/fuel farm)
      { along: -220, across: 52,  rad: 20, cnt: 10, snow: 0.40 },
      { along: -168, across: 76,  rad: 22, cnt: 9,  snow: 0.42 },
      { along: 205,  across: 62,  rad: 22, cnt: 11, snow: 0.44 },
      { along: 262,  across: 50,  rad: 20, cnt: 9,  snow: 0.42 },
    ];
    for (let i = 0; i < rwyGroves.length; i++) {
      const g = rwyGroves[i];
      const wp = TERRAIN.runwayLocalToWorld(g.along, g.across, 0);
      placeGrove(wp[0], wp[2], g.rad, g.cnt, true, g.snow, true);
    }

    // ---- PASS 2: MID-RANGE 3D VOLUMETRIC GROVES ON CANYON BENCHES & SHORELINES ----
    for (let i = 0; i < 64; i++) {
      const x = M.lerp(-1480, 520, rand());
      const cZ = TERRAIN.fjordCenterZ(x);
      const side = (i & 1) === 0 ? -1 : 1;
      const off = 116 + Math.pow(rand(), 1.15) * 280;
      placeGrove(x, cZ + side * off, 25 + rand() * 14, 5 + ((rand() * 4) | 0), false, 0.36, true);
    }

    return { chunks: chunker.build(), treeCount: placedCount };
  }

  global.SKYWARD_TREES = { buildTreesMesh };
})(window);
