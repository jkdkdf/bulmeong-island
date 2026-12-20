/* 불멍섬 · 소품 (숲, 풀꽃, 오두막, 텐트, 해먹, 줄전구, 랜턴, 유리병, 나룻배) */
(function () {
  'use strict';
  const BI = window.BI, U = BI.U, W = BI.World;
  const P = (BI.Props = {});

  function C(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  function std(hex, opts) {
    return new THREE.MeshStandardMaterial(Object.assign({ color: C(hex), roughness: 0.9, metalness: 0 }, opts || {}));
  }
  function M(hex, opts) { return std(hex, opts); }

  P.windTime = { value: 0 };

  function addWind(mat, opts) {
    const amp = opts.amp, freq = opts.freq, y0 = opts.y0, y1 = opts.y1;
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uTime = P.windTime;
      shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 iPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float bendK = smoothstep(${y0.toFixed(3)}, ${y1.toFixed(3)}, position.y);
          float sw = sin(uTime * ${freq.toFixed(2)} + iPos.x * 0.65 + iPos.z * 0.45) * ${amp.toFixed(3)}
                   + sin(uTime * ${(freq * 2.1).toFixed(2)} + iPos.x * 1.4 + iPos.z * 0.9) * ${(amp * 0.35).toFixed(3)};
          transformed.x += sw * bendK;
          transformed.z += sw * 0.55 * bendK;
        #endif`
      );
    };
    mat.customProgramCacheKey = function () { return 'wind-' + amp + '-' + freq + '-' + y0 + '-' + y1; };
    return mat;
  }

  // 밤에 켜지는 소재/조명 레지스트리
  const nightE = [];   // {mat, day:{color,emissive,intensity}, night:{...}}
  const nightLights = []; // {light, baseIntensity, flicker}
  const bulbGroups = []; // {mat, day:Color, night:Color}
  const glowSprites = []; // {sprite, base}
  P.nightE = nightE; P.nightLights = nightLights; P.bulbGroups = bulbGroups;

  function addEmissive(mat, day, night) {
    nightE.push({ mat: mat, day: day, night: night });
    return mat;
  }

  // ── 나무 (전나무 · 소나무) ─────────────────────────────────
  const placements = [];
  function clearOfProps(x, z, opts) {
    opts = opts || {};
    const pad = opts.pad || 0;
    if (Math.hypot(x, z) < (opts.campR || 6.4) + pad) return false;
    if (Math.hypot(x - W.CABIN.x, z - W.CABIN.z) < 3.4 + pad) return false;
    if (Math.hypot(x - W.TENT.x, z - W.TENT.z) < 2.5 + pad) return false;
    if (Math.hypot(x - W.HAMMOCK.x, z - W.HAMMOCK.z) < 2.9 + pad) return false;
    if (Math.abs(x) < 1.9 + pad && z > 10.5) return false; // 부두 길
    const bl = W.bridgeLocal(x, z);
    if (Math.abs(bl.u) < W.BRIDGE.half + 0.9 + pad && Math.abs(bl.v) < 2.0 + pad) return false;
    const s = W.streamQuery(x, z);
    if (s.d < s.half + 1.35 + pad) return false;
    if (W.pathDist(x, z) < 1.15 + pad * 0.3) return false;
    return true;
  }

  function buildForest(scene) {
    const rnd = U.rng(1234);
    const firs = [];
    // 언덕 주변은 빽빽하게, 해안 둘레에도 솔숲
    let guard = 0;
    while (firs.length < 40 && guard++ < 5000) {
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * 15.3;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (rr < 8.0) continue;
      // 남쪽 시야 통로(기본 카메라 방향)는 숲을 비워 둔다
      if (z > 4.0 && x > -6.8 && x < 9.4) continue;
      const h = W.terrainHeight(x, z);
      if (h < 0.42 || h > 4.6) continue;
      if (!clearOfProps(x, z, { pad: 0.25, campR: 7.2 })) continue;
      // 너무 가까운 나무끼리 간격
      let ok = true;
      for (const f of firs) { if (Math.hypot(f.x - x, f.z - z) < 1.85) { ok = false; break; } }
      if (!ok) continue;
      firs.push({ x: x, z: z, y: h, s: 0.62 + rnd() * 0.52, rot: rnd() * 6.28, tone: rnd() });
    }
    P.firs = firs;

    const N = firs.length;
    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.22, 1.5, 6);
    trunkGeo.translate(0, 0.75, 0);
    const trunkMat = std('#6f4b2c', { roughness: 1 });
    const trunkIM = new THREE.InstancedMesh(trunkGeo, trunkMat, N);
    const tiers = [
      { r: 1.26, h: 1.65, y: 1.82, c: '#1d5637' },
      { r: 1.02, h: 1.45, y: 2.7, c: '#236140' },
      { r: 0.76, h: 1.3, y: 3.5, c: '#2a6f47' },
      { r: 0.5, h: 1.15, y: 4.2, c: '#357c51' }
    ];
    const tierIMs = tiers.map((t) => {
      const g = new THREE.ConeGeometry(t.r, t.h, 8);
      g.translate(0, t.y, 0);
      const m = new THREE.InstancedMesh(g, std('#ffffff', { roughness: 0.95, flatShading: true }), N);
      m.castShadow = true; m.receiveShadow = false;
      m.frustumCulled = false;
      return m;
    });
    trunkIM.castShadow = true; trunkIM.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    firs.forEach((f, i) => {
      dummy.position.set(f.x, f.y - 0.08, f.z);
      dummy.rotation.set(0, f.rot, 0);
      dummy.scale.set(f.s, f.s * (0.92 + f.tone * 0.22), f.s);
      dummy.updateMatrix();
      trunkIM.setMatrixAt(i, dummy.matrix);
      tiers.forEach((t, ti) => {
        tierIMs[ti].setMatrixAt(i, dummy.matrix);
        const base = C(t.c);
        const light = 0.84 + f.tone * 0.34;
        col.copy(base).multiplyScalar(light);
        // 인스턴스 색은 선형
        tierIMs[ti].setColorAt(i, col);
      });
    });
    trunkIM.instanceMatrix.needsUpdate = true;
    tierIMs.forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; scene.add(m); });
    scene.add(trunkIM);

    // ── 소나무 (둥근 잎 뭉치) ──
    const pines = [];
    const pineSpots = [
      [-11.8, -2.2], [-13.0, 1.4], [-4.8, -8.6], [0.6, -9.4],
      [-13.4, -6.2], [10.4, -8.0], [-2.6, -11.2], [4.6, -10.6], [-12.2, 3.8]
    ];
    pineSpots.forEach((sp) => {
      let x = sp[0] + (rnd() - 0.5) * 0.8, z = sp[1] + (rnd() - 0.5) * 0.8;
      const h = W.terrainHeight(x, z);
      if (h < 0.35) return;
      if (!clearOfProps(x, z, { pad: 0.1, campR: 5.6 })) return;
      pines.push({ x: x, z: z, y: h, s: 0.72 + rnd() * 0.32, rot: rnd() * 6.28 });
    });
    // 해먹 뒤편 소나무 두 그루
    [[-12.4, 7.0], [-7.6, 3.9]].forEach((sp) => {
      const h = W.terrainHeight(sp[0], sp[1]);
      pines.push({ x: sp[0], z: sp[1], y: h, s: 0.86, rot: rnd() * 6.28, keep: true });
    });
    P.pines = pines;
    const PN = pines.length;
    const pTrunk = new THREE.CylinderGeometry(0.12, 0.2, 2.3, 6);
    pTrunk.translate(0, 1.15, 0);
    const pTrunkIM = new THREE.InstancedMesh(pTrunk, std('#7a5636', { roughness: 1 }), PN);
    pTrunkIM.castShadow = true; pTrunkIM.frustumCulled = false;
    const blobGeo = new THREE.IcosahedronGeometry(1, 1);
    const blobs = [
      { x: 0.1, y: 2.6, z: 0.0, sx: 1.16, sy: 0.66, sz: 1.08, c: '#2b6b45' },
      { x: -0.72, y: 2.25, z: 0.22, sx: 0.82, sy: 0.56, sz: 0.78, c: '#26603e' },
      { x: 0.68, y: 2.2, z: -0.26, sx: 0.78, sy: 0.52, sz: 0.74, c: '#327a4e' }
    ];
    const blobIMs = blobs.map((b) => {
      const m = new THREE.InstancedMesh(blobGeo, std('#ffffff', { roughness: 0.95, flatShading: true }), PN);
      m.castShadow = true; m.frustumCulled = false;
      return m;
    });
    pines.forEach((p, i) => {
      dummy.position.set(p.x, p.y - 0.05, p.z);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.set(p.s, p.s, p.s);
      dummy.updateMatrix();
      pTrunkIM.setMatrixAt(i, dummy.matrix);
      blobs.forEach((b, bi) => {
        const mtx = new THREE.Matrix4();
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.rot, 0));
        const pos = new THREE.Vector3(b.x * p.s, b.y * p.s, b.z * p.s).applyQuaternion(q).add(new THREE.Vector3(p.x, p.y, p.z));
        const sc = new THREE.Vector3(b.sx * p.s, b.sy * p.s, b.sz * p.s);
        mtx.compose(pos, q, sc);
        blobIMs[bi].setMatrixAt(i, mtx);
        blobIMs[bi].setColorAt(i, C(b.c));
      });
    });
    pTrunkIM.instanceMatrix.needsUpdate = true;
    blobIMs.forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; scene.add(m); });
    scene.add(pTrunkIM);
  }

  // ── 풀 · 들꽃 · 갈대 · 바위 ───────────────────────────────
  function makeGrassGeo() {
    const geos = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4 * i;
      const h = 0.34 + (i % 3) * 0.1;
      const w = 0.045;
      const dx = Math.cos(a), dz = Math.sin(a);
      const px = -dz * w, pz = dx * w; // blade width dir
      const tipx = dx * 0.14, tipz = dz * 0.14;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([
        -px, 0, -pz, px, 0, pz, -px * 0.5 + tipx, h, -pz * 0.5 + tipz,
        px, 0, pz, px * 0.5 + tipx, h, pz * 0.5 + tipz, -px * 0.5 + tipx, h, -pz * 0.5 + tipz
      ], 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0.6, 0.8, 0, 0.6, 0.8, 0, 0.9, 0.4, 0, 0.6, 0.8, 0, 0.9, 0.4, 0, 0.9, 0.4], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1], 2));
      geos.push(g);
    }
    const merged = U.mergeGeometries(geos);
    merged.computeVertexNormals();
    return merged;
  }

  function buildMeadow(scene) {
    const rnd = U.rng(555);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    // 풀숲
    const grassGeo = makeGrassGeo();
    const grassMat = addWind(std('#ffffff', { roughness: 1, side: THREE.DoubleSide }), { amp: 0.10, freq: 1.9, y0: 0.0, y1: 0.45 });
    const GR = 1050;
    const grassIM = new THREE.InstancedMesh(grassGeo, grassMat, GR);
    grassIM.frustumCulled = false; grassIM.receiveShadow = true;
    const grassTones = ['#37762c', '#458633', '#54973b', '#62a444', '#3e7f31'];
    let gc = 0, guard = 0;
    while (gc < GR && guard++ < 20000) {
      const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 15.0;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (rr < 3.15) continue;
      const h = W.terrainHeight(x, z);
      if (h < 0.42 || h > 3.9) continue;
      if (!clearOfProps(x, z, { campR: 3.1, pad: -0.15 })) continue;
      if (Math.hypot(x - W.CABIN.x, z - W.CABIN.z) < 2.2 || Math.hypot(x - W.TENT.x, z - W.TENT.z) < 1.7) continue;
      // 남쪽 카메라 통로 앞쪽은 짧게 드물게
      if (z > 8.5 && Math.abs(x) < 4) { if (rnd() < 0.5) continue; }
      const s = 0.58 + rnd() * 0.58;
      dummy.position.set(x, h - 0.03, z);
      dummy.rotation.set(0, rnd() * 6.28, 0);
      dummy.scale.set(s, s * (0.8 + rnd() * 0.5), s);
      dummy.updateMatrix();
      grassIM.setMatrixAt(gc, dummy.matrix);
      col.copy(C(grassTones[Math.floor(rnd() * grassTones.length)])).multiplyScalar(0.85 + rnd() * 0.35);
      grassIM.setColorAt(gc, col);
      gc++;
    }
    grassIM.count = gc;
    grassIM.instanceMatrix.needsUpdate = true;
    if (grassIM.instanceColor) grassIM.instanceColor.needsUpdate = true;
    scene.add(grassIM);

    // 들꽃
    const FN = 170;
    const stemGeo = new THREE.BoxGeometry(0.024, 0.34, 0.024);
    stemGeo.translate(0, 0.17, 0);
    const headGeo = new THREE.IcosahedronGeometry(0.075, 0);
    headGeo.translate(0, 0.36, 0);
    const stemMat = addWind(std('#4e8e3e', { roughness: 1 }), { amp: 0.09, freq: 2.0, y0: 0.05, y1: 0.36 });
    const headMat = addWind(std('#ffffff', { roughness: 0.8, flatShading: true }), { amp: 0.09, freq: 2.0, y0: 0.05, y1: 0.36 });
    const stemIM = new THREE.InstancedMesh(stemGeo, stemMat, FN);
    const headIM = new THREE.InstancedMesh(headGeo, headMat, FN);
    stemIM.frustumCulled = false; headIM.frustumCulled = false;
    const flowerCols = ['#ffffff', '#ffe066', '#ff9ec4', '#c9a7ff', '#8fd3ff', '#ff7b6b', '#fff1a8'];
    let fc = 0; guard = 0;
    while (fc < FN && guard++ < 8000) {
      const a = rnd() * Math.PI * 2, rr = 4.0 + Math.sqrt(rnd()) * 10.4;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const h = W.terrainHeight(x, z);
      if (h < 0.5 || h > 3.7) continue;
      if (!clearOfProps(x, z, { campR: 4.1, pad: -0.1 })) continue;
      const s = 0.62 + rnd() * 0.45;
      dummy.position.set(x, h, z);
      dummy.rotation.set((rnd() - 0.5) * 0.15, rnd() * 6.28, (rnd() - 0.5) * 0.15);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      stemIM.setMatrixAt(fc, dummy.matrix);
      headIM.setMatrixAt(fc, dummy.matrix);
      headIM.setColorAt(fc, C(flowerCols[Math.floor(rnd() * flowerCols.length)]));
      fc++;
    }
    stemIM.count = fc; headIM.count = fc;
    stemIM.instanceMatrix.needsUpdate = true; headIM.instanceMatrix.needsUpdate = true;
    if (headIM.instanceColor) headIM.instanceColor.needsUpdate = true;
    scene.add(stemIM); scene.add(headIM);

    // 갈대 (물가)
    const RN = 130;
    const reedGeo = new THREE.BoxGeometry(0.032, 1.35, 0.032);
    reedGeo.translate(0, 0.675, 0);
    const reedMat = addWind(std('#ffffff', { roughness: 1, side: THREE.DoubleSide }), { amp: 0.16, freq: 1.5, y0: 0.1, y1: 1.35 });
    const reedIM = new THREE.InstancedMesh(reedGeo, reedMat, RN);
    reedIM.frustumCulled = false;
    const catGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.28, 6);
    catGeo.translate(0, 1.2, 0);
    const catMat = addWind(std('#6b4b2a', { roughness: 1 }), { amp: 0.16, freq: 1.5, y0: 0.1, y1: 1.35 });
    const catIM = new THREE.InstancedMesh(catGeo, catMat, 46);
    catIM.frustumCulled = false;
    const reedTones = ['#8aa15f', '#a8a268', '#778f56', '#b9a56c'];
    let rc = 0, cc = 0; guard = 0;
    while (rc < RN && guard++ < 12000) {
      const a = rnd() * Math.PI * 2, rr = 13.6 + rnd() * 2.5;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const h = W.terrainHeight(x, z);
      if (h < 0.1 || h > 0.52) continue;
      if (Math.abs(x) < 1.8 && z > 11) continue; // 부두 입구
      if (W.streamQuery(x, z).d < 1.4) continue;
      const s = 0.7 + rnd() * 0.75;
      dummy.position.set(x, h - 0.05, z);
      dummy.rotation.set((rnd() - 0.5) * 0.22, rnd() * 6.28, (rnd() - 0.5) * 0.22);
      dummy.scale.set(s, s * (0.75 + rnd() * 0.55), s);
      dummy.updateMatrix();
      reedIM.setMatrixAt(rc, dummy.matrix);
      reedIM.setColorAt(rc, C(reedTones[Math.floor(rnd() * reedTones.length)]));
      if (rnd() < 0.36 && cc < 46) { catIM.setMatrixAt(cc, dummy.matrix); cc++; }
      rc++;
    }
    reedIM.count = rc; catIM.count = cc;
    reedIM.instanceMatrix.needsUpdate = true; catIM.instanceMatrix.needsUpdate = true;
    if (reedIM.instanceColor) reedIM.instanceColor.needsUpdate = true;
    scene.add(reedIM); scene.add(catIM);

    // 나비 (낮에만 꽃밭을 훨훨)
    P.butterflies = [];
    const bcols = ['#ffd166', '#ff9ec4', '#8fd3ff', '#ffffff', '#ffb347', '#c9a7ff', '#7fe3c4'];
    for (let i = 0; i < 12; i++) {
      const a = rnd() * Math.PI * 2, rr = 5.2 + rnd() * 8.8;
      const ax = Math.cos(a) * rr, az = Math.sin(a) * rr;
      const hb = W.terrainHeight(ax, az);
      if (hb < 0.6 || hb > 3.6) continue;
      const g = new THREE.Group();
      const wmat = new THREE.MeshStandardMaterial({ color: C(bcols[i % bcols.length]), roughness: 0.8, side: THREE.DoubleSide, emissive: C(bcols[i % bcols.length]), emissiveIntensity: 0.12 });
      const wgl = new THREE.PlaneGeometry(0.2, 0.13); wgl.translate(-0.1, 0, 0);
      const wgr = new THREE.PlaneGeometry(0.2, 0.13); wgr.translate(0.1, 0, 0);
      const wingL = new THREE.Group(); wingL.add(new THREE.Mesh(wgl, wmat));
      const wingR = new THREE.Group(); wingR.add(new THREE.Mesh(wgr, wmat));
      g.add(wingL, wingR);
      g.userData = { ax: ax, az: az, rad: 0.7 + rnd() * 1.2, sp: 0.45 + rnd() * 0.55, ph: rnd() * 6.28, baseY: hb + 0.65 + rnd() * 0.55, wingL: wingL, wingR: wingR };
      scene.add(g);
      P.butterflies.push(g);
    }

    // 바위 scatter
    const SKN = 46;
    const rockGeo = new THREE.IcosahedronGeometry(0.45, 0);
    const rockMat = std('#ffffff', { roughness: 0.95, flatShading: true });
    const rockIM = new THREE.InstancedMesh(rockGeo, rockMat, SKN);
    rockIM.castShadow = true; rockIM.receiveShadow = true; rockIM.frustumCulled = false;
    const rockTones = ['#7d8590', '#8e95a0', '#6d7580', '#9aa1ab'];
    let kc = 0; guard = 0;
    while (kc < SKN && guard++ < 4000) {
      const a = rnd() * Math.PI * 2, rr = 4.6 + Math.sqrt(rnd()) * 11.2;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (W.terrainHeight(x, z) < 0.26) continue;
      if (!clearOfProps(x, z, { campR: 4.4, pad: -0.35 })) continue;
      if (W.distToCamp(x, z) < 4.2) continue;
      if (Math.hypot(x - W.CABIN.x, z - W.CABIN.z) < 2.2 || Math.hypot(x - W.TENT.x, z - W.TENT.z) < 1.8) continue;
      if (Math.hypot(x - W.HAMMOCK.x, z - W.HAMMOCK.z) < 2.2) continue;
      const s = 0.35 + rnd() * 0.9;
      dummy.position.set(x, W.terrainHeight(x, z) + s * 0.12, z);
      dummy.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      dummy.scale.set(s * (0.8 + rnd() * 0.5), s * (0.55 + rnd() * 0.4), s * (0.8 + rnd() * 0.4));
      dummy.updateMatrix();
      rockIM.setMatrixAt(kc, dummy.matrix);
      rockIM.setColorAt(kc, C(rockTones[Math.floor(rnd() * rockTones.length)]));
      kc++;
    }
    rockIM.count = kc;
    rockIM.instanceMatrix.needsUpdate = true;
    if (rockIM.instanceColor) rockIM.instanceColor.needsUpdate = true;
    scene.add(rockIM);
  }

  // ── 통나무 오두막 ──────────────────────────────────────────
  let cabinGroup = null;
  function buildCabin(scene) {
    const g = new THREE.Group();
    g.position.set(W.CABIN.x, W.CABIN.y, W.CABIN.z);
    g.rotation.y = W.CABIN.rot;
    const logA = M('#a8794a'), logB = M('#96683c'), logC = M('#b98b5b'), dark = M('#4b3421');
    const stone = M('#7e8087', { flatShading: true });
    const roofMat = M('#7c5a3c'), roofMoss = M('#5f7d4e');
    // 기단
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.4, 2.9), stone);
    base.position.y = 0.2; base.castShadow = true; base.receiveShadow = true; g.add(base);
    // 내부 (어두운 통)
    const core = new THREE.Mesh(new THREE.BoxGeometry(2.95, 1.9, 2.15), dark);
    core.position.y = 1.35; g.add(core);
    // 통나무 벽 (앞뒤: x 방향 5단, 옆: z 방향 5단)
    for (let i = 0; i < 5; i++) {
      const y = 0.72 + i * 0.36;
      [-1, 1].forEach((s, si) => {
        const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 3.55, 8), (i + si) % 2 ? logA : logB);
        lg.rotation.z = Math.PI / 2;
        lg.position.set(0, y, s * 1.16);
        lg.castShadow = true; g.add(lg);
      });
      [-1, 1].forEach((s, si) => {
        const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 2.55, 8), (i + si) % 2 ? logB : logC);
        lg.rotation.x = Math.PI / 2;
        lg.position.set(s * 1.58, y, 0);
        lg.castShadow = true; g.add(lg);
      });
    }
    // 모서리 기둥
    [[-1.62, -1.2], [1.62, -1.2], [-1.62, 1.2], [1.62, 1.2]].forEach((c) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 2.05, 8), logB);
      p.position.set(c[0], 1.35, c[1]); p.castShadow = true; g.add(p);
    });
    // 박공삼각벽 (앞뒤)
    const tri = new THREE.Shape();
    tri.moveTo(-1.62, 0); tri.lineTo(1.62, 0); tri.lineTo(0, 1.15); tri.closePath();
    const triGeo = new THREE.ShapeGeometry(tri);
    [-1, 1].forEach((s) => {
      const m = new THREE.Mesh(triGeo, M('#8a6038'));
      m.position.set(0, 2.22, s * 1.16);
      if (s < 0) m.rotation.y = Math.PI;
      g.add(m);
    });
    // 지붕 두 판 (박공)
    [-1, 1].forEach((s) => {
      const slope = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.16, 1.95), roofMat);
      slope.position.set(0, 2.78, s * 0.72);
      slope.rotation.x = s * 0.655;
      slope.castShadow = true; slope.receiveShadow = true;
      g.add(slope);
      // 이끼 낀 부분
      const moss = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 1.2), roofMoss);
      moss.position.set(-0.9, 2.89, s * 0.66);
      moss.rotation.x = s * 0.655;
      g.add(moss);
    });
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 4.2, 7), logB);
    ridge.rotation.z = Math.PI / 2; ridge.position.set(0, 3.38, 0); ridge.castShadow = true; g.add(ridge);

    // 문 (앞 +z)
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.22, 0.1), M('#6b4525'));
    door.position.set(0.55, 1.12, 1.29); g.add(door);
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.34, 0.06), M('#553620'));
    doorFrame.position.set(0.55, 1.14, 1.26); g.add(doorFrame);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), M('#e8c46a', { metalness: 0.6, roughness: 0.3 }));
    knob.position.set(0.28, 1.1, 1.36); g.add(knob);

    // 창문 (앞 왼쪽 + 옆면) — 밤에 따뜻하게 켜짐
    function makeWindow(x, y, z, rotY, w, h) {
      const wg = new THREE.Group();
      wg.position.set(x, y, z); wg.rotation.y = rotY;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.08), M('#5c3d23'));
      wg.add(frame);
      const glassMat = std('#8fc4dc', { roughness: 0.25 });
      glassMat.emissive = new THREE.Color(0, 0, 0);
      addEmissive(glassMat,
        { color: C('#8fc4dc'), emissive: new THREE.Color(0, 0, 0), intensity: 1 },
        { color: C('#ffdf9e'), emissive: C('#ffb54a'), intensity: 1.6 });
      const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), glassMat);
      glass.position.z = 0.03; wg.add(glass);
      // 창틀 십자
      const vbar = new THREE.Mesh(new THREE.BoxGeometry(0.045, h, 0.07), M('#5c3d23'));
      vbar.position.z = 0.06; wg.add(vbar);
      const hbar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, 0.07), M('#5c3d23'));
      hbar.position.z = 0.06; wg.add(hbar);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.26, 0.07, 0.2), M('#8a6038'));
      sill.position.set(0, -h / 2 - 0.09, 0.07); wg.add(sill);
      g.add(wg);
      return wg;
    }
    makeWindow(-0.75, 1.62, 1.29, 0, 0.6, 0.52);
    makeWindow(1.67, 1.62, -0.25, Math.PI / 2, 0.55, 0.5);
    // 창가 꽃상자
    const boxM = M('#8a5c35');
    const fbox = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.16, 0.2), boxM);
    fbox.position.set(-0.75, 1.22, 1.42); g.add(fbox);
    const fcols = ['#ff7b8a', '#ffd166', '#ff9ec4', '#ffffff', '#ffb347'];
    for (let i = 0; i < 5; i++) {
      const fl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), std(fcols[i], { roughness: 0.8, flatShading: true }));
      fl.position.set(-1.05 + i * 0.15, 1.36 + (i % 2) * 0.04, 1.43 + (i % 2 ? 0.02 : -0.02));
      g.add(fl);
    }

    // 굴뚝
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.44, 1.35, 0.44), M('#858890', { flatShading: true }));
    chim.position.set(-0.95, 3.35, -0.35); chim.castShadow = true; g.add(chim);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.56), M('#6f727a'));
    cap.position.set(-0.95, 4.05, -0.35); g.add(cap);
    P.chimneyTop = new THREE.Vector3(-0.95, 4.15, -0.35).applyAxisAngle(new THREE.Vector3(0, 1, 0), W.CABIN.rot).add(new THREE.Vector3(W.CABIN.x, W.CABIN.y, W.CABIN.z));

    // 현관 발판 & 벤치
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.55), M('#b08a5c'));
    step2.position.set(0.35, 0.3, 1.75); step2.castShadow = true; step2.receiveShadow = true; g.add(step2);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.09, 0.32), M('#b08252'));
    bench.position.set(-1.25, 0.78, 1.62); bench.castShadow = true; g.add(bench);
    [[-1.62, 1.55], [-0.88, 1.55], [-1.62, 1.74], [-0.88, 1.74]].forEach((bp) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.07), M('#7a5533'));
      leg.position.set(bp[0], 0.53, bp[1]); g.add(leg);
    });
    // 장작 더미 (오두막 옆)
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3 - r; c++) {
        const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.75, 7), (r + c) % 2 ? logA : logC);
        lg.rotation.x = Math.PI / 2;
        lg.position.set(-1.95 + (c - (2 - r) / 2) * 0.2, 0.4 + r * 0.17, 1.2);
        lg.castShadow = true; g.add(lg);
      }
    }
    // 현관 랜턴 걸이 (실제 랜턴은 makeLantern)
    scene.add(g);
    cabinGroup = g;
    P.cabin = g;
  }

  // ── 캠핑 텐트 ──────────────────────────────────────────────
  function buildTent(scene) {
    const g = new THREE.Group();
    g.position.set(W.TENT.x, W.TENT.y, W.TENT.z);
    g.rotation.y = W.TENT.rot;
    const canvas = M('#eadfc4', { roughness: 0.95, side: THREE.DoubleSide });
    const canvasO = M('#e58b4b', { roughness: 0.95, side: THREE.DoubleSide });
    const wood = M('#8a633c');
    // 바닥 매트
    const mat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.05, 2.9), M('#c9bb9c'));
    mat.position.y = 0.03; mat.receiveShadow = true; g.add(mat);
    // 양쪽 경사면 (지붕 ridge along z)
    const halfW = 1.18, ridgeH = 1.72, len = 2.75;
    const slopeLen = Math.hypot(halfW, ridgeH);
    const ang = Math.atan2(halfW, ridgeH);
    [-1, 1].forEach((s) => {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.055, len), canvas);
      panel.position.set(s * halfW / 2, ridgeH / 2, 0);
      panel.rotation.z = s * ang;
      panel.castShadow = true; panel.receiveShadow = true;
      g.add(panel);
      // 주황 포인트 밴드
      const band = new THREE.Mesh(new THREE.BoxGeometry(slopeLen * 0.32, 0.065, len + 0.02), canvasO);
      band.position.set(s * halfW / 2, ridgeH / 2 + 0.005, 0);
      band.rotation.z = s * ang;
      g.add(band);
    });
    // 안쪽 어두운 면
    [-1, 1].forEach((s) => {
      const inner = new THREE.Mesh(new THREE.BoxGeometry(slopeLen * 0.92, 0.04, len * 0.92), M('#7c6248'));
      inner.position.set(s * halfW / 2 * 0.93, ridgeH / 2 - 0.03, 0);
      inner.rotation.z = s * ang;
      g.add(inner);
    });
    // 앞뒷면 삼각
    const tri = new THREE.Shape();
    tri.moveTo(-halfW, 0); tri.lineTo(halfW, 0); tri.lineTo(0, ridgeH); tri.closePath();
    const back = new THREE.Mesh(new THREE.ShapeGeometry(tri), canvas);
    back.position.set(0, 0.02, -len / 2 + 0.02); g.add(back);
    // 앞면: 열린 문 (어두운 안 + 따뜻한 불빛)
    const doorShape = new THREE.Shape();
    doorShape.moveTo(-0.5, 0); doorShape.lineTo(0.5, 0); doorShape.lineTo(0.28, 1.25); doorShape.lineTo(0, 1.45); doorShape.lineTo(-0.28, 1.25); doorShape.closePath();
    const glowMat = std('#3a2a1c', { roughness: 1, side: THREE.DoubleSide });
    glowMat.emissive = new THREE.Color(0, 0, 0);
    addEmissive(glowMat,
      { color: C('#3a2a1c'), emissive: new THREE.Color(0, 0, 0), intensity: 1 },
      { color: C('#c96a2e'), emissive: C('#ff9b3d'), intensity: 0.85 });
    const inner = new THREE.Mesh(new THREE.ShapeGeometry(doorShape), glowMat);
    inner.position.set(0, 0.03, len / 2 - 0.02);
    g.add(inner);
    // 문 양쪽 플랩
    [-1, 1].forEach((s) => {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.035, 1.55), canvas);
      flap.position.set(s * 0.72, 0.62, len / 2 + 0.25);
      flap.rotation.z = s * -0.72;
      flap.rotation.y = s * 0.12;
      flap.castShadow = true;
      g.add(flap);
    });
    // 용마루 막대 + 줄
    const ridgePole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len + 0.5, 6), wood);
    ridgePole.rotation.x = Math.PI / 2; ridgePole.position.set(0, ridgeH + 0.02, 0); g.add(ridgePole);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach((c) => {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.9, 4), M('#d8c79e'));
      const top = new THREE.Vector3(0, ridgeH, c[1] * (len / 2));
      const bot = new THREE.Vector3(c[0] * 1.9, 0.05, c[1] * (len / 2 + 1.0));
      const mid = top.clone().add(bot).multiplyScalar(0.5);
      rope.position.copy(mid);
      const dir = bot.clone().sub(top);
      rope.scale.y = dir.length() / 1.9;
      rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      g.add(rope);
      const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.25, 5), wood);
      stake.position.set(bot.x, 0.1, bot.z); g.add(stake);
    });
    scene.add(g);
    P.tent = g;
  }

  // ── 해먹 ───────────────────────────────────────────────────
  let hammockCloth = null;
  P.hammockCenter = new THREE.Vector3(W.HAMMOCK.x, W.HAMMOCK.y + 0.78, W.HAMMOCK.z);
  function buildHammock(scene) {
    const cx = W.HAMMOCK.x, cz = W.HAMMOCK.z, gy = W.HAMMOCK.y;
    const g = new THREE.Group();
    g.position.set(cx, gy, cz);
    const wood = M('#8e643d'), ropeM = M('#d8c79e');
    const HALF = 1.72; // 기둥 반간격
    [-1, 1].forEach((s) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 1.7, 8), wood);
      post.position.set(s * HALF, 0.85, 0); post.castShadow = true; g.add(post);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), wood);
      top.position.set(s * HALF, 1.72, 0); g.add(top);
      // 기둥 받침 돌
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), M('#858c96', { flatShading: true }));
      st.position.set(s * HALF, 0.06, 0); st.scale.y = 0.6; g.add(st);
    });
    // 천 매쉬
    const NX = 22, NV = 6;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= NX; i++) {
      const u = (i / NX) * 2 - 1; // -1..1
      const x = u * 1.5;
      const centerY = 1.5 - 0.86 * Math.pow(Math.cos(u * Math.PI / 2), 1.25);
      const halfW = 0.54 * (1 - 0.5 * u * u);
      for (let j = 0; j <= NV; j++) {
        const v = (j / NV) * 2 - 1;
        const z = v * halfW;
        const y = centerY - 0.13 * v * v;
        pos.push(x, y, z);
        uv.push(j / NV, i / NX);
        if (i < NX && j < NV) {
          const a = i * (NV + 1) + j;
          const b = a + NV + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    cg.setIndex(idx);
    cg.computeVertexNormals();
    const tex = U.hammockTexture();
    tex.encoding = THREE.sRGBEncoding;
    const cmat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, side: THREE.DoubleSide });
    const cloth = new THREE.Mesh(cg, cmat);
    cloth.castShadow = true;
    g.add(cloth);
    hammockCloth = cloth;
    // 밧줄
    [-1, 1].forEach((s) => {
      [1, -1].forEach((zs) => {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 5), ropeM);
        rope.position.set(s * 1.56, 1.56, zs * 0.25);
        rope.rotation.z = s * -0.5;
        g.add(rope);
      });
    });
    // 베개
    const pillow = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), M('#f5efe0'));
    pillow.scale.set(1.3, 0.55, 1.9);
    pillow.position.set(-1.02, 1.02, 0);
    pillow.rotation.z = 0.28;
    pillow.castShadow = true;
    g.add(pillow);
    // 옆 테이블 + 책
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.08, 10), wood);
    stool.position.set(0.7, 0.46, 0.95); g.add(stool);
    const stoolLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.45, 6), wood);
    stoolLeg.position.set(0.7, 0.24, 0.95); g.add(stoolLeg);
    const book = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.36), M('#5e86c2'));
    book.position.set(0.66, 0.53, 0.95); book.rotation.y = 0.4; g.add(book);
    scene.add(g);
    P.hammock = g;
    P.hammockCloth = cloth;
  }

  // ── 우체통 · 표지판 · 돌담 ────────────────────────────────
  function buildSmallProps(scene) {
    // 우체통
    {
      const x = -2.7, z = 8.5;
      const g = new THREE.Group();
      g.position.set(x, W.terrainHeight(x, z), z);
      g.rotation.y = 0.25;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 1.05, 7), M('#8b6238'));
      post.position.y = 0.52; post.castShadow = true; g.add(post);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.27, 0.56), M('#d9584a', { roughness: 0.6 }));
      body.position.set(0, 1.16, 0); body.castShadow = true; g.add(body);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.56, 10, 1, false, 0, Math.PI), M('#c94a3f', { roughness: 0.6 }));
      lid.rotation.z = Math.PI / 2; lid.rotation.y = Math.PI / 2;
      lid.position.set(0, 1.295, 0); lid.scale.set(1, 1, 0.75); g.add(lid);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.02), M('#3a2a20'));
      slot.position.set(0, 1.17, 0.285); g.add(slot);
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.2), M('#f1e3c2'));
      flag.position.set(0.2, 1.24, 0.12); g.add(flag);
      const flagTop = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.12), M('#e8b84a'));
      flagTop.position.set(0.2, 1.29, 0.2); g.add(flagTop);
      scene.add(g);
      P.mailbox = g;
    }
    // 나무 표지판
    {
      const x = 3.0, z = 11.1;
      const g = new THREE.Group();
      g.position.set(x, W.terrainHeight(x, z), z);
      g.rotation.y = -0.12;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 1.9, 7), M('#8b6238'));
      post.position.y = 0.95; post.castShadow = true; g.add(post);
      function board(y, lines, rot, offsetX) {
        const tex = U.signTexture(lines);
        tex.encoding = THREE.sRGBEncoding;
        const mats = [M('#a67848'), M('#a67848'), M('#a67848'), M('#a67848'), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), M('#8a6038')];
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.42, 0.055), mats);
        b.position.set(offsetX || 0, y, 0.09);
        b.rotation.y = rot;
        b.castShadow = true;
        b.rotation.z = (lines.length ? -0.03 : 0);
        g.add(b);
      }
      board(1.62, ['부두 ↓'], 0.22, 0.1);
      board(1.16, ['계곡 ↗'], -0.16, -0.06);
      scene.add(g);
      P.sign = g;
    }
    // 돌담 (모닥불 서쪽 가장자리)
    {
      const rnd = U.rng(808);
      const mat = M('#8c929c', { flatShading: true });
      const pts = [[-4.4, 1.5], [-5.1, 2.2], [-5.9, 2.8], [-6.6, 3.5], [-6.9, 4.4], [-7.1, 5.3]];
      pts.forEach((p, i) => {
        const gy = W.terrainHeight(p[0], p[1]);
        for (let k = 0; k < 2; k++) {
          const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34 + rnd() * 0.12, 0), mat);
          st.position.set(p[0] + (k ? 0.36 : 0) + (rnd() - 0.5) * 0.1, gy + 0.2 + (k ? 0.12 : 0), p[1] + (rnd() - 0.5) * 0.16);
          st.scale.set(1 + rnd() * 0.3, 0.72 + rnd() * 0.2, 1 + rnd() * 0.3);
          st.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
          st.castShadow = true; st.receiveShadow = true;
          scene.add(st);
        }
      });
    }
  }

  // ── 줄전구 & 랜턴 ─────────────────────────────────────────
  function makeLantern(scene, x, z, opts) {
    opts = opts || {};
    const baseY = opts.baseY != null ? opts.baseY : W.terrainHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, baseY, z);
    g.rotation.y = opts.rot || 0;
    const wood = M('#7c5835');
    const H = opts.postH || 1.85;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, H, 7), wood);
    post.position.y = H / 2; post.castShadow = true; g.add(post);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.42), wood);
    arm.position.set(0, H - 0.05, 0.18); g.add(arm);
    // 등
    const lx = 0, ly = H - 0.34, lz = 0.36;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.12, 6), M('#4b3a2a'));
    cap.position.set(lx, ly + 0.19, lz); g.add(cap);
    const glassMat = std('#cfe0e6', { roughness: 0.3 });
    glassMat.emissive = new THREE.Color(0, 0, 0);
    addEmissive(glassMat,
      { color: C('#cfe0e6'), emissive: new THREE.Color(0, 0, 0), intensity: 1 },
      { color: C('#ffe0a0'), emissive: C('#ffab45'), intensity: 2.4 });
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.26, 0.19), glassMat);
    lamp.position.set(lx, ly, lz); g.add(lamp);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.22), M('#4b3a2a'));
    base.position.set(lx, ly - 0.15, lz); g.add(base);
    // 은은한 글로우 스프라이트
    const glowTex = W.TEX.glow || U.glowTexture();
    const gmat = new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(1.0, 0.62, 0.28), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const spr = new THREE.Sprite(gmat);
    spr.scale.set(1.5, 1.5, 1);
    spr.position.set(lx, ly, lz);
    g.add(spr);
    glowSprites.push({ sprite: spr, base: 1.0 });
    if (opts.light !== false) {
      const pl = new THREE.PointLight(C('#ffb066'), 0, 9.5, 1.2);
      pl.position.set(lx, ly, lz);
      g.add(pl);
      nightLights.push({ light: pl, base: opts.lightIntensity || 0.95, flicker: 0.05 + Math.random() * 0.04, phase: Math.random() * 10 });
    }
    scene.add(g);
    return g;
  }

  function buildLights(scene) {
    // 기둥 3개
    const poles = [];
    const polePos = [[4.5, -3.5], [5.0, 3.4], [-3.4, 6.0]];
    const wood = M('#7c5835');
    polePos.forEach((p) => {
      const gy = W.terrainHeight(p[0], p[1]);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 2.85, 7), wood);
      pole.position.set(p[0], gy + 1.42, p[1]); pole.castShadow = true; scene.add(pole);
      const hook = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.3), wood);
      hook.position.set(p[0], gy + 2.8, p[1]); scene.add(hook);
      poles.push(new THREE.Vector3(p[0], gy + 2.82, p[1]));
    });
    const cornerL = new THREE.Vector3(-7.35, W.CABIN.y + 2.95, -2.85);
    const cornerR = new THREE.Vector3(-6.2, W.CABIN.y + 2.95, -3.85);
    const strands = [
      [cornerL, poles[0], 14],
      [poles[0], poles[1], 12],
      [poles[1], poles[2], 12],
      [poles[2], cornerL, 16]
    ];
    // 전선 튜브
    const wireMat = new THREE.MeshStandardMaterial({ color: C('#3a2d20'), roughness: 0.8 });
    const totalBulbs = strands.reduce((s, v) => s + v[2], 0);
    const bulbGeo = new THREE.SphereGeometry(0.075, 8, 6);
    bulbGeo.scale(1, 1.25, 1);
    const warmMat = new THREE.MeshBasicMaterial({ color: C('#e8d9b6') });
    const colorMats = [
      new THREE.MeshBasicMaterial({ color: C('#ff8f6b') }),
      new THREE.MeshBasicMaterial({ color: C('#7fe3c4') }),
      new THREE.MeshBasicMaterial({ color: C('#8fc7ff') }),
      new THREE.MeshBasicMaterial({ color: C('#ffd166') })
    ];
    const mats = [warmMat].concat(colorMats);
    const bulbIMs = mats.map((m) => {
      const im = new THREE.InstancedMesh(bulbGeo, m, totalBulbs);
      im.frustumCulled = false;
      im.count = 0;
      scene.add(im);
      return im;
    });
    // 밤 색상 등록 (값 > 1 로 블룸 유도)
    bulbGroups.push({ mat: warmMat, day: C('#e8d9b6').multiplyScalar(0.9), night: new THREE.Color(2.4, 1.85, 0.95) });
    bulbGroups.push({ mat: colorMats[0], day: C('#ff8f6b').multiplyScalar(0.85), night: new THREE.Color(2.5, 0.95, 0.65) });
    bulbGroups.push({ mat: colorMats[1], day: C('#7fe3c4').multiplyScalar(0.85), night: new THREE.Color(0.65, 2.3, 1.75) });
    bulbGroups.push({ mat: colorMats[2], day: C('#8fc7ff').multiplyScalar(0.85), night: new THREE.Color(0.75, 1.6, 2.5) });
    bulbGroups.push({ mat: colorMats[3], day: C('#ffd166').multiplyScalar(0.85), night: new THREE.Color(2.5, 1.9, 0.7) });

    const dummy = new THREE.Object3D();
    const counts = mats.map(() => 0);
    let bulbIdx = 0;
    strands.forEach((st, si) => {
      const A = st[0], B = st[1], N = st[2];
      const sag = 0.42 + (si % 2) * 0.1;
      const pts = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const p = A.clone().lerp(B, t);
        p.y -= sag * Math.sin(t * Math.PI);
        pts.push(p);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.013, 4, false), wireMat);
      scene.add(wire);
      for (let i = 0; i < N; i++) {
        const t = (i + 0.5) / N;
        const p = curve.getPoint(t);
        p.y -= 0.075;
        dummy.position.copy(p);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        let mi = 0;
        if (bulbIdx % 5 === 0) mi = 1 + (bulbIdx / 5 | 0) % 4;
        const im = bulbIMs[mi];
        im.setMatrixAt(counts[mi], dummy.matrix);
        counts[mi]++;
        bulbIdx++;
      }
    });
    bulbIMs.forEach((im, i) => { im.count = counts[i]; im.instanceMatrix.needsUpdate = true; });

    // 랜턴들
    makeLantern(scene, -6.35, -2.25, { rot: 0.7, lightIntensity: 0.95, postH: 1.95, baseY: W.terrainHeight(-6.35, -2.25) });
    makeLantern(scene, 4.0, -1.15, { rot: -0.6, lightIntensity: 0.85, postH: 1.8 });
    makeLantern(scene, -0.84, 21.55, { rot: 0.0, lightIntensity: 0.85, postH: 1.8, baseY: W.DOCK.y });
    makeLantern(scene, -8.55, 6.85, { rot: 0.9, light: false, postH: 1.55 });
    P.lanternPolePositions = [[-6.35, -2.25], [4.0, -1.15], [-0.84, 21.55], [-8.55, 6.85]];
  }

  // ── 유리병 편지 · 나룻배 · 수련잎 ─────────────────────────
  let bottleGroup = null, bottleParts = [], rippleMats = [], bottleGlow = null;
  function buildLakeProps(scene) {
    const bx = W.BOTTLE.x, bz = W.BOTTLE.z;
    const g = new THREE.Group();
    g.position.set(bx, 0.1, bz);
    const glass = new THREE.MeshStandardMaterial({ color: C('#7fe0d0'), roughness: 0.15, metalness: 0.15, transparent: true, opacity: 0.55, emissive: C('#0a4038'), emissiveIntensity: 0.7 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.42, 10), glass);
    const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.14, 10), glass);
    shoulder.position.y = 0.28;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.16, 8), glass);
    neck.position.y = 0.42;
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.09, 8), M('#b98a52'));
    cork.position.y = 0.53;
    const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.28, 7), M('#f5e8c8', { emissive: C('#5a4a2a'), emissiveIntensity: 0.35 }));
    paper.position.y = 0.0; paper.rotation.z = 0.18;
    const holder = new THREE.Group();
    holder.add(body, shoulder, neck, cork, paper);
    holder.rotation.z = Math.PI / 2 - 0.15;
    holder.rotation.y = 0.4;
    holder.position.y = 0.05;
    g.add(holder);
    // 반짝 글로우
    const glowTex = W.TEX.glow || U.glowTexture();
    const gm = new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(0.55, 1.0, 0.85), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    bottleGlow = new THREE.Sprite(gm);
    bottleGlow.scale.set(1.6, 1.6, 1);
    bottleGlow.position.y = 0.1;
    g.add(bottleGlow);
    // 물결 링
    for (let i = 0; i < 2; i++) {
      const rm = new THREE.MeshBasicMaterial({ color: C('#d8fff4'), transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 28), rm);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.015;
      g.add(ring);
      rippleMats.push({ mesh: ring, mat: rm, phase: i * 0.5 });
    }
    scene.add(g);
    bottleGroup = g;
    P.bottle = g;
    P.bottleHit = [body, shoulder, neck, holder];

    // 나룻배
    {
      const boat = new THREE.Group();
      const hullGeo = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
      const hull = new THREE.Mesh(hullGeo, M('#a4713f', { side: THREE.DoubleSide }));
      hull.scale.set(1.85, 0.62, 0.72);
      hull.position.y = 0.42;
      boat.add(hull);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 6, 28), M('#8a5c32'));
      rim.rotation.x = Math.PI / 2; rim.scale.set(1.85, 0.72, 1); rim.position.y = 0.44; boat.add(rim);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 1.15), M('#b98a59'));
      bench.position.set(0.25, 0.32, 0); boat.add(bench);
      const bench2 = bench.clone(); bench2.position.x = -0.55; boat.add(bench2);
      const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 6), M('#c49a63'));
      oar.rotation.z = Math.PI / 2 - 0.25; oar.rotation.y = 0.4; oar.position.set(0.1, 0.52, 0.2); boat.add(oar);
      boat.position.set(2.75, 0.02, 19.5);
      boat.rotation.y = 0.5;
      boat.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      scene.add(boat);
      P.boat = boat;
    }
    // 수련잎 + 연꽃
    {
      const pads = [[3.4, 18.6, 0.5], [4.3, 19.2, 0.38], [2.5, 19.1, 0.34], [-5.4, 17.7, 0.46], [-6.4, 17.9, 0.36], [-4.6, 18.3, 0.3], [7.9, 16.5, 0.44], [8.6, 17.0, 0.34], [-8.2, 15.9, 0.4]];
      const padMat = M('#4f9b57', { roughness: 0.8 });
      const lotusMat = M('#ffa8c8', { roughness: 0.8 });
      const lotusCore = M('#ffe27a');
      pads.forEach((p, i) => {
        const pad = new THREE.Mesh(new THREE.CircleGeometry(p[2], 14), padMat);
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(p[0], 0.035 + (i % 3) * 0.004, p[1]);
        scene.add(pad);
        if (i % 4 === 0) {
          const fl = new THREE.Group();
          for (let k = 0; k < 6; k++) {
            const petal = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 5), lotusMat);
            const a = (k / 6) * Math.PI * 2;
            petal.position.set(Math.cos(a) * 0.08, 0.11, Math.sin(a) * 0.08);
            petal.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
            fl.add(petal);
          }
          const core = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), lotusCore);
          core.position.y = 0.12; fl.add(core);
          fl.position.set(p[0], 0.05, p[1]);
          scene.add(fl);
        }
      });
    }
    // 부두 위 나무 상자 + 양동이
    {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 0.52), M('#b48753'));
      crate.position.set(0.52, W.DOCK.y + 0.21, 15.4); crate.rotation.y = 0.2; crate.castShadow = true; scene.add(crate);
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.15, 0.32, 10), M('#7f8a94'));
      bucket.position.set(-0.58, W.DOCK.y + 0.16, 15.3); bucket.castShadow = true; scene.add(bucket);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.02, 5, 12), M('#5f6a74'));
      rim.rotation.x = Math.PI / 2; rim.position.set(-0.58, W.DOCK.y + 0.32, 15.3); scene.add(rim);
    }
  }

  // ── 굴뚝 연기 ─────────────────────────────────────────────
  const chimneySmoke = [];
  let smokeTimer = 0;
  function buildChimneySmoke(scene) {
    const tex = W.TEX.smoke || U.smokeTexture();
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(0.86, 0.86, 0.88), transparent: true, opacity: 0, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.userData = { life: i * 0.9, max: 6.2 + Math.random() * 1.5, ox: Math.random() * 0.4 - 0.2 };
      sp.visible = false;
      scene.add(sp);
      chimneySmoke.push(sp);
    }
  }

  // ── 빌드 ───────────────────────────────────────────────────
  P.build = function (scene) {
    buildForest(scene);
    buildMeadow(scene);
    buildCabin(scene);
    buildTent(scene);
    buildHammock(scene);
    buildSmallProps(scene);
    buildLights(scene);
    buildLakeProps(scene);
    buildChimneySmoke(scene);
  };

  // 밤(랜턴) 계수 적용: lanternK 0..1
  P.applyNight = function (lanternK, phaseParams) {
    for (let i = 0; i < nightE.length; i++) {
      const e = nightE[i];
      e.mat.color.copy(e.day.color).lerp(e.night.color, lanternK);
      e.mat.emissive.copy(e.day.emissive).lerp(e.night.emissive, lanternK);
      e.mat.emissiveIntensity = U.lerp(e.day.intensity, e.night.intensity, lanternK);
    }
    for (let i = 0; i < nightLights.length; i++) {
      const nl = nightLights[i];
      nl.light.intensity = nl.base * lanternK;
    }
    for (let i = 0; i < bulbGroups.length; i++) {
      const b = bulbGroups[i];
      b.mat.color.copy(b.day).lerp(b.night, lanternK);
    }
    for (let i = 0; i < glowSprites.length; i++) {
      glowSprites[i].sprite.material.opacity = 0.85 * lanternK;
    }
  };

  P.update = function (dt, time) {
    P.windTime.value = time;
    // 랜턴 미세한 흔들림
    for (let i = 0; i < nightLights.length; i++) {
      const nl = nightLights[i];
      if (nl.light.intensity > 0.001) nl.light.intensity *= 1 + Math.sin(time * 5 + nl.phase) * nl.flicker * 0.08;
    }
    // 유리병 해수면 부유
    if (bottleGroup) {
      bottleGroup.position.y = 0.08 + Math.sin(time * 1.35) * 0.035;
      bottleGroup.rotation.z = Math.sin(time * 1.1) * 0.07;
      bottleGroup.rotation.y += dt * 0.12;
      bottleGlow.material.opacity = 0.34 + 0.22 * Math.sin(time * 2.0);
      rippleMats.forEach((r) => {
        const k = ((time * 0.45 + r.phase) % 1);
        r.mesh.scale.setScalar(1 + k * 2.4);
        r.mat.opacity = (1 - k) * 0.5;
      });
    }
    if (P.boat) {
      P.boat.position.y = 0.02 + Math.sin(time * 1.1 + 1.4) * 0.035;
      P.boat.rotation.z = Math.sin(time * 0.9) * 0.035;
      P.boat.rotation.x = Math.sin(time * 0.7 + 0.5) * 0.025;
    }
    if (hammockCloth) {
      hammockCloth.rotation.x = Math.sin(time * 0.8) * 0.025;
      hammockCloth.position.y = Math.sin(time * 0.8 + 0.5) * 0.012;
    }
    // 나비
    if (P.butterflies) {
      const night = BI.App && BI.App.params ? BI.App.params.night : 0;
      const dayVis = night < 0.55;
      for (let i = 0; i < P.butterflies.length; i++) {
        const g = P.butterflies[i], ud = g.userData;
        g.visible = dayVis;
        if (!dayVis) continue;
        const t = time * ud.sp + ud.ph;
        g.position.set(ud.ax + Math.cos(t) * ud.rad, ud.baseY + Math.sin(time * 2.2 + ud.ph) * 0.22, ud.az + Math.sin(t * 0.85 + ud.ph) * ud.rad * 0.8);
        g.rotation.y = -t + 0.4;
        g.rotation.x = -Math.PI / 2;
        const flap = Math.sin(time * 21 + ud.ph) * 0.85 + 0.35;
        ud.wingL.rotation.z = flap;
        ud.wingR.rotation.z = -flap;
      }
    }
    // 굴뚝 연기
    smokeTimer -= dt;
    if (smokeTimer <= 0) {
      smokeTimer = 0.85;
      for (let i = 0; i < chimneySmoke.length; i++) {
        const sp = chimneySmoke[i];
        if (!sp.visible) {
          sp.visible = true;
          sp.userData.life = 0;
          sp.position.copy(P.chimneyTop);
          break;
        }
      }
    }
    for (let i = 0; i < chimneySmoke.length; i++) {
      const sp = chimneySmoke[i];
      if (!sp.visible) continue;
      const ud = sp.userData;
      ud.life += dt;
      const k = ud.life / ud.max;
      if (k >= 1) { sp.visible = false; sp.material.opacity = 0; continue; }
      sp.position.set(P.chimneyTop.x + ud.ox + Math.sin(ud.life * 0.8 + i) * 0.35 + k * 0.9, P.chimneyTop.y + k * 3.6, P.chimneyTop.z + k * 1.1);
      const s = 0.5 + k * 1.7;
      sp.scale.set(s, s * 0.9, 1);
      sp.material.opacity = Math.sin(Math.min(1, k * 1.3) * Math.PI) * 0.32 * (1 - k * 0.4);
    }
  };
})();
