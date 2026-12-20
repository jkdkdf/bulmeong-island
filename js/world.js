/* 불멍섬 · 세계 (지형, 하늘, 호수, 계곡, 폭포, 다리, 부두, 알프스) */
(function () {
  'use strict';
  const BI = window.BI, U = BI.U;
  const W = (BI.World = {});

  // ── 좌표 상수 ───────────────────────────────────────────────
  const R = 17.0;
  W.ISLAND_R = R;
  W.CAMP = { x: 0, z: 0, y: 2.3 };
  W.CABIN = { x: -8.6, z: -4.0, y: 2.55, rot: 1.13 };
  W.TENT = { x: 6.0, z: -1.8, y: 2.2, rot: -0.55 };
  W.HAMMOCK = { x: -9.8, z: 5.2, y: 1.6 };
  W.DOCK = { x: 0, z0: 12.6, z1: 21.8, half: 0.95, y: 1.02 };
  W.FISH_SPOT = { x: 0.0, z: 24.6 };
  W.BOTTLE = { x: 4.9, z: 17.2 };
  W.SPAWN = { x: 0, z: 5.6 };

  // 계곡물 중심선 [x, z, 물바닥높이, 반폭]
  W.STREAM = [
    [7.30, -8.20, 5.02, 0.80],
    [7.85, -6.55, 4.86, 0.86],
    [8.15, -5.45, 2.48, 0.95],
    [9.20, -3.60, 2.26, 0.95],
    [10.40, -1.20, 1.86, 1.00],
    [11.70, 0.90, 1.36, 1.10],
    [13.20, 2.90, 0.78, 1.20],
    [15.30, 4.10, 0.30, 1.30],
    [17.60, 4.70, -0.35, 1.40]
  ];

  // 아치 다리 (계곡 횡단)
  W.BRIDGE = { cx: 10.9, cz: -0.1, ux: 0.850, uz: -0.526, vx: 0.526, vz: 0.850, half: 2.55, halfW: 0.68, arch: 0.66 };
  (function () {
    const b = W.BRIDGE;
    b.hA = 1.9; b.hB = 1.3; // terrainHeight 정의 후 아래에서 실제값으로 갱신
  })();

  function streamQuery(x, z) {
    const S = W.STREAM;
    let best = { d: 1e9, idx: 0, bed: 0, half: 1, t: 0 };
    for (let i = 0; i < S.length - 1; i++) {
      const a = S[i], b = S[i + 1];
      const vx = b[0] - a[0], vz = b[1] - a[1];
      const L2 = vx * vx + vz * vz;
      let t = ((x - a[0]) * vx + (z - a[1]) * vz) / L2;
      t = U.clamp(t, 0, 1);
      const px = a[0] + vx * t, pz = a[1] + vz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < best.d) {
        best = { d: d, idx: i, bed: U.lerp(a[2], b[2], t), half: U.lerp(a[3], b[3], t), t: t };
      }
    }
    return best;
  }
  W.streamQuery = streamQuery;

  function flatten(h, x, z, cx, cz, r0, r1, target) {
    const d = Math.hypot(x - cx, z - cz);
    const k = 1 - U.smoothstep(r0, r1, d);
    return U.lerp(h, target, k);
  }

  W.terrainHeight = function (x, z) {
    const r = Math.hypot(x, z);
    const t = Math.max(0, 1 - (r / R) * (r / R));
    let h = Math.pow(t, 0.72) * 2.35;

    // 알프스 바위 언덕(동북) + 서쪽 작은 언덕
    const hillMask = 1 - U.smoothstep(13.2, 17.2, r);
    h += 3.7 * Math.exp(-(((x - 6.9) * (x - 6.9) + (z + 8.4) * (z + 8.4)) / (2 * 2.75 * 2.75))) * hillMask;
    h += 1.15 * Math.exp(-(((x + 9.6) * (x + 9.6) + (z + 5.4) * (z + 5.4)) / (2 * 2.4 * 2.4))) * hillMask;
    h += (U.fbm2(x * 0.13 + 4.2, z * 0.13 + 1.7) - 0.5) * 1.0 * U.smoothstep(0.08, 0.45, t);

    // 모닥불 공터 평탄화
    const clr = 1 - U.smoothstep(3.3, 6.8, r);
    h = U.lerp(h, 2.3, clr * 0.9);

    // 오두막 · 텐트 · 해먹 터
    h = flatten(h, x, z, W.CABIN.x, W.CABIN.z, 2.4, 3.1, W.CABIN.y);
    h = flatten(h, x, z, W.TENT.x, W.TENT.z, 1.5, 2.4, W.TENT.y);
    h = flatten(h, x, z, W.HAMMOCK.x, W.HAMMOCK.z, 1.5, 2.5, W.HAMMOCK.y);

    // 계곡 협곡
    const s = streamQuery(x, z);
    const bankW = 2.0;
    if (s.d < s.half + bankW) {
      if (s.d < s.half) h = Math.min(h, s.bed - 0.02);
      else {
        const k = U.smoothstep(s.half, s.half + bankW, s.d);
        h = U.lerp(s.bed + (s.d - s.half) * 0.32, h, k);
      }
    }

    // 해변 사장 + 물속 사면
    if (r > 13.0) {
      const k = U.smoothstep(13.0, 16.2, r);
      const sand = 0.17 + (U.fbm2(x * 0.45 + 9.1, z * 0.45 + 3.3) - 0.5) * 0.09;
      let hb = U.lerp(h, sand, k);
      if (r > 16.2) hb = sand - (r - 16.2) * 0.95;
      // 개울 하구가 모래에 막히지 않게
      if (s.d < s.half + 0.15 && s.idx >= 4) {
        hb = Math.min(hb, U.lerp(s.bed - 0.06, hb, U.smoothstep(s.half * 0.6, s.half + 0.15, s.d)));
      }
      h = hb;
    }
    return h;
  };

  // 다리 끝 높이 실측
  (function () {
    const b = W.BRIDGE;
    b.hA = W.terrainHeight(b.cx - b.ux * b.half, b.cz - b.uz * b.half);
    b.hB = W.terrainHeight(b.cx + b.ux * b.half, b.cz + b.uz * b.half);
  })();

  W.bridgeLocal = function (x, z) {
    const b = W.BRIDGE;
    const dx = x - b.cx, dz = z - b.cz;
    return { u: dx * b.ux + dz * b.uz, v: dx * b.vx + dz * b.vz };
  };
  W.bridgeDeckY = function (u) {
    const b = W.BRIDGE;
    const k = U.clamp((u + b.half) / (2 * b.half), 0, 1);
    return U.lerp(b.hA, b.hB, k) + 0.06 + b.arch * Math.cos((u / b.half) * Math.PI * 0.5);
  };

  // 최종 지면 높이 (다리·부두 포함)
  W.groundHeight = function (x, z) {
    const b = W.BRIDGE;
    const bl = W.bridgeLocal(x, z);
    if (Math.abs(bl.u) <= b.half + 0.05 && Math.abs(bl.v) <= b.halfW) return W.bridgeDeckY(bl.u);
    const d = W.DOCK;
    if (Math.abs(x - d.x) <= d.half && z >= d.z0 - 0.4 && z <= d.z1 + 0.1) {
      const ramp = U.smoothstep(d.z0 - 0.4, d.z0 + 0.6, z);
      return U.lerp(W.terrainHeight(x, z), d.y, ramp);
    }
    return W.terrainHeight(x, z);
  };

  W.canStand = function (x, z) {
    const b = W.BRIDGE;
    const bl = W.bridgeLocal(x, z);
    if (Math.abs(bl.u) <= b.half && Math.abs(bl.v) <= b.halfW - 0.05) return true;
    const d = W.DOCK;
    if (Math.abs(x - d.x) <= d.half - 0.08 && z >= d.z0 - 0.2 && z <= d.z1 - 0.15) return true;
    const r = Math.hypot(x, z);
    if (r > 16.05) return false;
    const h = W.terrainHeight(x, z);
    return h > 0.2;
  };

  // 길 (지형 색칠용)
  const PATHS = [
    [[0, 5.2], [0, 7.5], [0, 10.2], [0, 13.0]],
    [[-0.3, 7.4], [-3.6, 5.4], [-6.0, 1.8], [-7.0, -1.4], [-7.4, -2.6]],
    [[1.2, 9.2], [3.4, 10.4], [5.2, 11.6]]
  ];
  function pathDist(x, z) {
    let best = 9;
    for (const path of PATHS) {
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i], b = path[i + 1];
        const vx = b[0] - a[0], vz = b[1] - a[1];
        const L2 = vx * vx + vz * vz;
        let t = ((x - a[0]) * vx + (z - a[1]) * vz) / L2;
        t = U.clamp(t, 0, 1);
        const d = Math.hypot(x - (a[0] + vx * t), z - (a[1] + vz * t)) / 0.95;
        if (d < best) best = d;
      }
    }
    return best;
  }
  W.pathDist = pathDist;

  W.distToCamp = function (x, z) { return Math.hypot(x - W.CAMP.x, z - W.CAMP.z); };

  // 텍스처/색 도우미
  function C(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  W.C = C;

  const TEX = (W.TEX = {});
  if (BI.U.glowTexture) {
    TEX.dot = U.dotTexture();
    TEX.smoke = U.smokeTexture();
    TEX.glow = U.glowTexture();
  }

  // ── 하늘 셰이더 ─────────────────────────────────────────────
  const SKY_VERT = `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
    }`;
  const SKY_FRAG = `
    precision highp float;
    uniform vec3 topColor, midColor, horizonColor, sunColor, moonColor, sunDir, moonDir, bandColor, auroraCol;
    uniform float night, sunsetK, time, auroraK;
    varying vec3 vDir;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) { v += noise(p) * a; p *= 2.03; a *= 0.5; }
      return v;
    }
    void main() {
      vec3 d = normalize(vDir);
      float h = d.y;
      vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
      col = mix(col, topColor, smoothstep(0.18, 0.72, h));
      // 지평선 아래
      col = mix(col, horizonColor * 0.72, smoothstep(0.0, -0.15, h));

      // 해 / 노을
      vec3 sdir = normalize(sunDir);
      float sd = max(dot(d, sdir), 0.0);
      float sunVis = 1.0 - night * 0.9;
      col += sunColor * (smoothstep(0.99905, 0.99945, sd) * 5.0 + pow(sd, 480.0) * 1.4 + pow(sd, 28.0) * 0.30 + pow(sd, 4.0) * 0.10) * sunVis;
      col += sunColor * pow(sd, 3.0) * (0.5 * sunsetK) * pow(max(1.0 - h, 0.0), 2.5);

      // 달
      vec3 mdir = normalize(moonDir);
      float md = max(dot(d, mdir), 0.0);
      float disc = smoothstep(0.99958, 0.99986, md);
      // 달 표면 음영 (살짝 크레이터 느낌)
      float crater = 0.82 + 0.18 * fbm(d.xy * 140.0);
      col = mix(col, moonColor * 2.6 * crater, disc * night);
      col += moonColor * (pow(md, 700.0) * 0.6 + pow(md, 36.0) * 0.14 + pow(md, 6.0) * 0.03) * night;

      // 은하수 띠
      vec3 bn = normalize(vec3(0.42, 0.30, -0.86));
      float bandC = dot(d, bn);
      float band = exp(-pow(bandC * 3.6, 2.0)) * smoothstep(0.0, 0.32, h);
      float mw = fbm(d.xz * 5.0 + d.y * 2.4) * (0.55 + 0.7 * fbm(d.xz * 13.0 - d.y * 4.0 + 3.0));
      float dust = smoothstep(0.35, 0.8, mw);
      col += bandColor * band * (0.25 + dust * 1.5) * night * 2.0;

      // 밤 지평선 은은한 빛
      col += vec3(0.018, 0.032, 0.075) * night * exp(-max(h, 0.0) * 8.0);

      // 오로라 커튼 (오로라 가루 사용 중 밤에만)
      if (auroraK > 0.001) {
        float ang = atan(d.z, d.x);
        float wave = sin(ang * 6.0 + time * 0.6) * 0.04 + sin(ang * 13.0 - time * 0.9) * 0.02;
        float curtain = smoothstep(0.10, 0.26, h + wave) * smoothstep(0.70, 0.28, h + wave);
        float rays = 0.45 + 0.55 * noise(vec2(ang * 34.0 + time * 0.35, h * 4.0 - time * 0.5));
        vec3 ac = mix(auroraCol, vec3(0.75, 0.35, 1.0), smoothstep(0.2, 0.7, h));
        col += ac * curtain * rays * auroraK * night * 0.55 * smoothstep(-0.4, 0.2, d.z * 0.6 - abs(d.x) * 0.2 + 0.2);
      }
      gl_FragColor = vec4(col, 1.0);
    }`;

  const skyUniforms = (W.skyUniforms = {
    topColor: { value: C('#1f63c8') },
    midColor: { value: C('#6db6f2') },
    horizonColor: { value: C('#c9ecff') },
    sunColor: { value: C('#fff3d0') },
    moonColor: { value: C('#dfe9ff') },
    sunDir: { value: new THREE.Vector3(0.45, 0.72, 0.35).normalize() },
    moonDir: { value: new THREE.Vector3(-0.45, 0.22, -0.85).normalize() },
    bandColor: { value: C('#93a8ff') },
    auroraCol: { value: C('#39ffb0') },
    night: { value: 0 },
    sunsetK: { value: 0 },
    time: { value: 0 },
    auroraK: { value: 0 }
  });

  // ── 별 ─────────────────────────────────────────────────────
  let stars, starsMat;
  function buildStars(scene) {
    const N = 1500;
    const rnd = U.rng(4242);
    const pos = new Float32Array(N * 3), size = new Float32Array(N), phase = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      // 위쪽 반구에 고르게
      const u = rnd() * 2 - 1;
      const yy = Math.pow(rnd(), 0.68) * 0.98 + 0.02;
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(Math.max(0, 1 - yy * yy));
      pos[i * 3] = Math.cos(a) * rr * 450;
      pos[i * 3 + 1] = yy * 450;
      pos[i * 3 + 2] = Math.sin(a) * rr * 450;
      size[i] = 1.0 + Math.pow(rnd(), 2.6) * 4.4;
      phase[i] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    starsMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, night: { value: 0 }, pr: { value: 1 } },
      vertexShader: `
        attribute float aSize; attribute float aPhase;
        uniform float time, pr;
        varying float vTw;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.55 + 0.45 * sin(time * (1.0 + aPhase * 2.4) + aPhase * 40.0);
          vTw = tw;
          gl_PointSize = aSize * (0.7 + 0.5 * tw) * pr;
        }`,
      fragmentShader: `
        uniform float night;
        varying float vTw;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          float a = smoothstep(0.5, 0.05, d);
          vec3 col = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.92, 0.82), vTw * 0.5);
          gl_FragColor = vec4(col * (0.7 + vTw * 0.9) * 2.4, a * (0.5 + 0.5 * vTw) * night);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
    });
    stars = new THREE.Points(g, starsMat);
    stars.frustumCulled = false;
    stars.renderOrder = -9;
    scene.add(stars);
    W.stars = stars;
  }

  // ── 구름 ────────────────────────────────────────────────────
  let cloudGroup = null; const cloudSprites = [];
  function buildClouds(scene) {
    cloudGroup = new THREE.Group();
    scene.add(cloudGroup);
    const rnd = U.rng(909);
    const texs = [U.cloudTexture(11), U.cloudTexture(23), U.cloudTexture(37)];
    for (let i = 0; i < 18; i++) {
      const t = texs[i % 3];
      const mat = new THREE.SpriteMaterial({ map: t, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
      mat.color = new THREE.Color(1, 1, 1);
      const sp = new THREE.Sprite(mat);
      const a = (i / 18) * Math.PI * 2 + rnd() * 0.4;
      const dist = 128 + rnd() * 145;
      const y = 22 + rnd() * 32 + (rnd() < 0.25 ? 14 : 0);
      sp.position.set(Math.cos(a) * dist, y, Math.sin(a) * dist);
      const w = 50 + rnd() * 80;
      sp.scale.set(w, w * (0.36 + rnd() * 0.1), 1);
      sp.userData = { a: a, dist: dist, speed: 0.006 + rnd() * 0.008, baseY: y, baseOp: 0.55 + rnd() * 0.35, bob: rnd() * 6.28 };
      cloudGroup.add(sp);
      cloudSprites.push(sp);
    }
    W.clouds = cloudSprites;
  }

  // ── 알프스 산맥 ─────────────────────────────────────────────
  function buildMountainGeo(rad, height, seed, snowLine, colorLow, colorHigh, snow) {
    const g = new THREE.ConeGeometry(rad, height, 16, 9, true);
    g.translate(0, height / 2, 0);
    const rnd = U.rng(seed);
    const p = g.attributes.position;
    const colLow = C(colorLow), colHigh = C(colorHigh), colSnow = C('#f6f9ff');
    const colors = new Float32Array(p.count * 3);
    const cx = rnd() * 10, cz = rnd() * 10;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const yn = y / height;
      const ang = Math.atan2(z, x);
      const rr = Math.hypot(x, z);
      const ridge = 0.78 + 0.36 * U.fbm2(Math.cos(ang) * 1.8 + cx + yn * 1.2, Math.sin(ang) * 1.8 + cz + yn * 0.8);
      const wobble = 1 + 0.10 * Math.sin(ang * 5 + seed) * (1 - yn);
      const nr = rr * ridge * wobble;
      if (rr > 0.001) { x = (x / rr) * nr; z = (z / rr) * nr; }
      // 뾰족한 봉우리 변형
      x += Math.sin(ang * 2.0 + seed) * rad * 0.10 * (1 - yn);
      y += (U.fbm2(x * 0.05 + seed, z * 0.05) - 0.5) * height * 0.10;
      p.setXYZ(i, x, Math.max(0, y), z);
      const c = new THREE.Color();
      if (snow && yn > snowLine + (U.fbm2(ang * 3 + seed, yn * 6) - 0.5) * 0.18) {
        c.copy(colSnow);
      } else {
        c.copy(colLow).lerp(colHigh, U.clamp(yn + (U.fbm2(x * 0.1, z * 0.1) - 0.5) * 0.3, 0, 1));
      }
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }

  function buildMountains(scene) {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true });
    const rnd = U.rng(3131);
    // 앞줄 알프스 산맥 (낮게 펼쳐져 호수 너머로 보임)
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.18 + (rnd() - 0.5) * 0.16;
      const north = Math.max(0, Math.cos(a + Math.PI / 2 - 0.15));
      const D = 148 + rnd() * 44 + north * 14;
      const H = 12.5 + rnd() * 5 + north * 5.5;
      const rad = H * 1.4 + 4 + rnd() * 2;
      const geo = buildMountainGeo(rad, H, 100 + i * 7, 0.47, '#384c70', '#7c93b5', true);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(Math.cos(a) * D, -2.5, Math.sin(a) * D);
      m.rotation.y = rnd() * 6.28;
      group.add(m);
    }
    // 뒷줄 높은 설산 (안개에 은은하게 겹침)
    const nb = 12;
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * Math.PI * 2 + 0.42 + (rnd() - 0.5) * 0.18;
      const north = Math.max(0, Math.cos(a + Math.PI / 2 - 0.2));
      const D = 245 + rnd() * 65 + north * 15;
      const H = 27 + rnd() * 10 + north * 10;
      const rad = H * (1.15 + rnd() * 0.25);
      const geo = buildMountainGeo(rad, H, 300 + i * 9, 0.43, '#4a5f86', '#8aa0bf', true);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(Math.cos(a) * D, -4, Math.sin(a) * D);
      m.rotation.y = rnd() * 6.28;
      group.add(m);
    }
    // 가까운 숲 언덕
    const hillMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
    const near = [
      [-1.15, 104, 7.5, 26], [-2.05, 100, 6, 22], [-0.52, 108, 5.5, 20],
      [0.75, 110, 5.5, 22], [1.75, 106, 5.5, 20], [2.6, 102, 6.5, 22], [-2.85, 106, 5.5, 20], [3.45, 108, 5.5, 20]
    ];
    near.forEach((v, i) => {
      const a = v[0], D = v[1], H = v[2], rad = v[3];
      const geo = buildMountainGeo(rad, H, 500 + i * 11, 0.9, '#1f4a35', '#3f7046', false);
      const m = new THREE.Mesh(geo, hillMat);
      m.position.set(Math.cos(a) * D, -2.0, Math.sin(a) * D);
      m.rotation.y = rnd() * 6.28;
      group.add(m);
    });
    scene.add(group);
    W.mountains = group;
  }

  // ── 호수 ────────────────────────────────────────────────────
  const waterUniforms = (W.waterUniforms = {
    time: { value: 0 },
    deepColor: { value: C('#0f6f83') },
    shallowColor: { value: C('#3fd0c0') },
    horizonColor: { value: C('#bfe8f5') },
    skyTop: { value: C('#3d8ee6') },
    sunDir: { value: new THREE.Vector3(0.45, 0.72, 0.35).normalize() },
    sunColor: { value: C('#fff2cf') },
    specStrength: { value: 1.0 },
    night: { value: 0 }
  });

  const WATER_VERT = `
    uniform float time;
    varying vec3 vWorld;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const WATER_FRAG = `
    precision highp float;
    uniform float time, specStrength, night;
    uniform vec3 deepColor, shallowColor, horizonColor, skyTop, sunDir, sunColor;
    varying vec3 vWorld;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) { v += noise(p) * a; p *= 2.03; a *= 0.5; }
      return v;
    }
    float waveH(vec2 p, float t) {
      float h = fbm(p * 0.15 + vec2(t * 0.05, t * 0.03));
      h += 0.42 * fbm(p * 0.46 + vec2(-t * 0.075, t * 0.06));
      h += 0.055 * sin(p.x * 1.5 + p.y * 2.1 + t * 1.3) * sin(p.y * 1.0 - p.x * 0.6 - t * 0.8);
      return h;
    }
    float shoreRadius(float ang) {
      return 16.95 + 0.55 * sin(ang * 5.0 + 0.7) + 0.32 * sin(ang * 11.0 + 1.3);
    }
    void main() {
      vec2 p = vWorld.xz;
      float r = length(p);
      float ang = atan(p.y, p.x);
      float shore = shoreRadius(ang);

      // 깊이감 색 (가장자리 얕은 에메랄드 → 깊은 청록)
      float depthK = smoothstep(shore - 0.3, shore + 8.5, r);
      vec3 base = mix(shallowColor, deepColor, depthK);
      // 얕은 물결 밝기 얼룩 (에메랄드 반짝)
      float patchN = fbm(p * 0.45 + vec2(time * 0.05, -time * 0.03));
      base += vec3(0.035, 0.13, 0.10) * smoothstep(0.45, 0.85, patchN) * (1.0 - depthK * 0.75);
      base -= deepColor * 0.06 * (1.0 - depthK);

      // 물결 노멀 (부드러운 잔물결)
      float e = 0.55;
      float h0 = waveH(p, time);
      float hx = waveH(p + vec2(e, 0.0), time);
      float hz = waveH(p + vec2(0.0, e), time);
      vec3 N = normalize(vec3(-(hx - h0) * 2.1, 1.0, -(hz - h0) * 2.1));
      vec3 V = normalize(cameraPosition - vWorld);

      float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
      vec3 R = reflect(-V, N);
      vec3 skyRef = mix(horizonColor, skyTop, clamp(R.y, 0.0, 1.0));
      vec3 col = mix(base, skyRef, clamp(0.08 + fres * 0.42, 0.0, 1.0));

      // 태양/달 반사
      vec3 L = normalize(sunDir);
      vec3 H = normalize(L + V);
      float nh = max(dot(N, H), 0.0);
      float spec = pow(nh, 220.0) * 2.6 + pow(nh, 48.0) * 0.28 + pow(nh, 9.0) * 0.05;
      col += sunColor * spec * specStrength;

      // 해안가 물거품 링
      float fn = fbm(p * 1.25 + vec2(time * 0.35, -time * 0.25));
      float ringA = smoothstep(shore + 1.55, shore + 0.15, r) * smoothstep(shore - 0.9, shore - 0.1, r);
      float ringB = smoothstep(shore + 0.42, shore - 0.05, r) * smoothstep(shore - 0.75, shore - 0.15, r);
      float waves = 0.5 + 0.5 * sin(r * 7.0 - time * 1.35 + fn * 6.0);
      float foam = clamp(ringA * (0.22 + 0.7 * waves) * (0.5 + 0.65 * fn) + ringB * 0.7, 0.0, 1.0);
      col = mix(col, vec3(0.93, 0.985, 1.0), foam * 0.78);

      // 먼 호수 → 지평선 안개
      float fogF = 1.0 - exp(-pow(r * 0.0042, 2.0));
      col = mix(col, horizonColor, clamp(fogF, 0.0, 0.88));

      gl_FragColor = vec4(col, 1.0);
    }`;

  function buildWater(scene) {
    const geo = new THREE.PlaneGeometry(900, 900, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({ uniforms: waterUniforms, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0;
    mesh.renderOrder = 2;
    scene.add(mesh);
    W.water = mesh;
  }

  // ── 계곡물 리본 & 폭포 ─────────────────────────────────────
  const streamUniforms = (W.streamUniforms = {
    time: { value: 0 },
    deepColor: { value: C('#2da6a8') },
    lightColor: { value: C('#9af0e2') },
    foamColor: { value: C('#f2ffff') },
    horizonColor: { value: C('#bfe8f5') },
    night: { value: 0 }
  });
  const STREAM_FRAG = `
    precision highp float;
    uniform float time, night;
    uniform vec3 deepColor, lightColor, foamColor;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 3; i++) { v += noise(p) * a; p *= 2.1; a *= 0.5; }
      return v;
    }
    void main() {
      float flow = vUv.y - time * 1.15;
      float n = fbm(vec2(vUv.x * 4.0, flow * 3.2));
      float streak = fbm(vec2(vUv.x * 10.0 + n * 1.5, flow * 7.5));
      vec3 col = mix(deepColor, lightColor, clamp(n * 1.35, 0.0, 1.0));
      col = mix(col, foamColor, smoothstep(0.52, 0.86, streak) * 0.72);
      // 양 가장자리 포말
      float ed = abs(vUv.x - 0.5) * 2.0;
      float edgeFoam = smoothstep(0.72, 0.98, ed) * (0.5 + 0.5 * n);
      col = mix(col, foamColor, edgeFoam * 0.55);
      float alpha = smoothstep(1.0, 0.86, ed);
      col *= mix(0.72, 1.0, 1.0 - night * 0.55);
      gl_FragColor = vec4(col, alpha * 0.93);
    }`;

  const FALL_FRAG = `
    precision highp float;
    uniform float time;
    uniform vec3 deepColor, lightColor, foamColor;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 3; i++) { v += noise(p) * a; p *= 2.1; a *= 0.5; }
      return v;
    }
    void main() {
      vec2 uv = vUv;
      float flow = uv.y * 1.4 - time * 2.6;
      float s1 = fbm(vec2(uv.x * 9.0, flow * 4.0));
      float s2 = fbm(vec2(uv.x * 22.0 + 3.0, flow * 9.0));
      float body = 0.45 + 0.55 * smoothstep(0.25, 0.8, s1 * 0.6 + s2 * 0.6);
      vec3 col = mix(deepColor * 1.2, lightColor, body);
      col = mix(col, foamColor, smoothstep(0.45, 0.8, s2) * 0.85);
      float ed = abs(uv.x - 0.5) * 2.0;
      float a = smoothstep(1.0, 0.78, ed) * (0.72 + 0.28 * s1);
      // 아래로 갈수록 물보라처럼 밝고 불투명
      col = mix(col, foamColor, smoothstep(0.75, 1.0, uv.y) * 0.5);
      gl_FragColor = vec4(col * 1.05, a * 0.96);
    }`;

  function sampleStreamCurve(pts, widths, n) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'catmullrom', 0.35);
    const samples = [];
    let len = 0, prev = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      // 폭 보간
      const f = t * (widths.length - 1);
      const i0 = Math.floor(f), i1 = Math.min(widths.length - 1, i0 + 1);
      const w = U.lerp(widths[i0], widths[i1], f - i0);
      samples.push({ p: p, right: right, w: w, dist: len });
      if (prev) len += p.distanceTo(prev);
      prev = p;
    }
    return { samples: samples, length: len };
  }

  function ribbonGeo(samples) {
    const pos = [], uv = [], idx = [];
    samples.forEach((s, i) => {
      const l = s.p.clone().addScaledVector(s.right, -s.w);
      const r = s.p.clone().addScaledVector(s.right, s.w);
      pos.push(l.x, l.y, l.z, r.x, r.y, r.z);
      const v = s.dist * 0.11;
      uv.push(0, v, 1, v);
      if (i < samples.length - 1) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  let mistPoints, mistData;
  function buildStream(scene) {
    const S = W.STREAM;
    const streamMat = new THREE.ShaderMaterial({
      uniforms: streamUniforms, vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: STREAM_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide
    });
    // 위 샘 연못
    {
      const pts = [[S[0][0] - 0.15, S[0][2] + 0.14, S[0][1]], [S[1][0], S[1][2] + 0.12, S[1][1]], [S[1][0] + 0.06, S[1][2] + 0.3, S[1][1] - 0.15]];
      const sm = sampleStreamCurve(pts, [0.95, 1.05, 1.0], 14);
      const m = new THREE.Mesh(ribbonGeo(sm.samples), streamMat);
      m.renderOrder = 3;
      scene.add(m);
    }
    // 본류
    {
      const pts = [];
      for (let i = 2; i < S.length; i++) pts.push([S[i][0], S[i][2] + 0.14, S[i][1]]);
      const widths = [0.95, 0.95, 1.0, 1.1, 1.2, 1.3, 1.42];
      const sm = sampleStreamCurve(pts, widths, 70);
      const m = new THREE.Mesh(ribbonGeo(sm.samples), streamMat);
      m.renderOrder = 3;
      scene.add(m);
      W.streamMesh = m;
    }
    // 폭포 리본
    {
      const top = S[1], bot = S[2];
      const N_SEG = 14, pos = [], uv = [], idx = [];
      const fx = bot[0] - top[0], fz = bot[1] - top[1];
      const fl = Math.hypot(fx, fz);
      const dx = fx / fl, dz = fz / fl;
      const rx = -dz, rz = dx; // 폭 방향
      const topY = top[2] + 0.13, botY = bot[2] + 0.06;
      let dist = 0, prevC = null;
      for (let i = 0; i <= N_SEG; i++) {
        const t = i / N_SEG;
        const x = U.lerp(top[0], bot[0], t);
        const z = U.lerp(top[1], bot[1], t) + Math.sin(t * Math.PI) * 0.28;
        const y = U.lerp(topY, botY, Math.pow(t, 1.55));
        const w = U.lerp(0.86, 1.06, t);
        const c = new THREE.Vector3(x, y, z);
        if (prevC) dist += c.distanceTo(prevC);
        prevC = c;
        pos.push(x - rx * w, y, z - rz * w, x + rx * w, y, z + rz * w);
        const v = t * 1.0;
        uv.push(0, v, 1, v);
        if (i < N_SEG) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      const fallMat = new THREE.ShaderMaterial({
        uniforms: streamUniforms, vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: FALL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide
      });
      const m = new THREE.Mesh(g, fallMat);
      m.renderOrder = 4;
      scene.add(m);
      W.waterfallMesh = m;
    }
    // 물보라 미스트 파티클
    {
      const N = 70;
      const rnd = U.rng(77);
      const pos = new Float32Array(N * 3), alpha = new Float32Array(N);
      mistData = [];
      for (let i = 0; i < N; i++) {
        mistData.push({ life: rnd() * 2.5, max: 2.2 + rnd() * 1.6, ox: (rnd() - 0.5) * 1.9, oz: (rnd() - 0.5) * 1.3, rise: 0.35 + rnd() * 0.55, swirl: rnd() * 6.28, amp: 0.15 + rnd() * 0.25 });
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
      const mat = new THREE.ShaderMaterial({
        uniforms: { map: { value: TEX.dot }, pr: { value: 1 } },
        vertexShader: `attribute float aAlpha; uniform float pr; varying float vA;
          void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = (90.0 + position.y*14.0) * pr / max(1.0, -mv.z) * 0.9; vA = aAlpha; }`,
        fragmentShader: `uniform sampler2D map; varying float vA;
          void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vec3(0.92,0.97,1.0), t.a * vA); }`,
        transparent: true, depthWrite: false
      });
      mistPoints = new THREE.Points(g, mat);
      mistPoints.frustumCulled = false;
      mistPoints.renderOrder = 6;
      scene.add(mistPoints);
      W.mistBase = { x: (S[1][0] + S[2][0]) / 2, y: S[2][2] + 0.35, z: (S[1][1] + S[2][1]) / 2 + 0.2 };
    }
    // 연못 주변 바위
    const rockMat = new THREE.MeshStandardMaterial({ color: C('#7f8792'), roughness: 0.95, flatShading: true });
    const rr = U.rng(232);
    const rockPos = [
      [7.1, -5.2, 0.75], [9.25, -5.55, 0.85], [7.35, -6.85, 0.55], [9.2, -7.2, 0.7],
      [8.85, -3.9, 0.6], [9.95, -4.25, 0.45], [11.0, -2.2, 0.5], [12.45, -0.35, 0.55],
      [12.9, 1.9, 0.45], [14.5, 3.15, 0.5], [13.85, 4.15, 0.4], [16.2, 5.15, 0.5],
      [6.95, -8.75, 0.95], [7.75, -9.15, 0.8], [6.35, -7.95, 0.7], [8.55, -6.55, 0.6]
    ];
    rockPos.forEach((rp, i) => {
      const g = new THREE.DodecahedronGeometry(rp[2], 0);
      const m = new THREE.Mesh(g, rockMat);
      const gy = W.terrainHeight(rp[0], rp[1]);
      m.position.set(rp[0], gy + rp[2] * 0.35, rp[1]);
      m.scale.set(1 + rr() * 0.5, 0.75 + rr() * 0.4, 1 + rr() * 0.5);
      m.rotation.set(rr() * 3, rr() * 3, rr() * 3);
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
    });
  }

  // ── 섬 지형 ─────────────────────────────────────────────────
  function terrainColorAt(x, z, h, slope) {
    const r = Math.hypot(x, z);
    const s = streamQuery(x, z);
    const n1 = U.fbm2(x * 0.35 + 2.0, z * 0.35 + 5.0);
    const n2 = U.noise2(x * 1.9 + 1.3, z * 1.9 + 7.7);
    const c = new THREE.Color();
    const tmp = new THREE.Color();

    if (h < 0.06) {
      c.copy(C('#507568')).lerp(C('#3a5c53'), U.clamp(-h * 1.4, 0, 1));
      return c;
    }
    const sandEdge = 13.05 + n1 * 0.9;
    if (r > sandEdge && h < 0.66) {
      c.copy(C('#dcc189')).lerp(C('#edd8a8'), n1);
      c.lerp(C('#c2a671'), n2 * 0.28);
      return c;
    }
    if (s.d < s.half + 0.5 && s.bed < 4.95) {
      c.copy(C('#7a8075')).lerp(C('#948973'), n1);
      c.lerp(C('#56655b'), (1 - U.smoothstep(s.half * 0.4, s.half + 0.5, s.d)) * 0.55);
      return c;
    }
    if (slope > 0.92 || h > 4.05 + n1 * 0.5) {
      c.copy(C('#737b89')).lerp(C('#929aa6'), n2);
      c.lerp(C('#5a626f'), U.clamp((slope - 0.9) * 0.5, 0, 0.6));
      return c;
    }
    // 초원 (짙고 풍성한 알프스 초록)
    c.copy(C('#4d9038')).lerp(C('#69ad49'), U.clamp(n1 * 1.15, 0, 1));
    c.lerp(C('#86c157'), U.clamp((n2 - 0.55) * 1.4, 0, 0.45) * U.clamp((h - 1.2) * 0.5, 0, 1));
    c.lerp(C('#3d7c32'), U.clamp((0.45 - n2) * 0.9, 0, 0.35));
    // 언덕 위 약간 바랜 풀
    if (h > 3.3) c.lerp(C('#7d8e54'), U.clamp((h - 3.3) * 0.35, 0, 0.55));
    // 모닥불 공터 흙
    const clrDirt = (1 - U.smoothstep(1.9, 3.8, r)) * (0.6 + 0.4 * n2);
    c.lerp(C('#a5835a'), clrDirt * 0.82);
    // 길
    const pd = pathDist(x, z);
    if (pd < 1 && h > 0.4) c.lerp(C('#b3956a'), (1 - pd) * 0.72);
    // 개울가 젖은 흙
    if (s.d < s.half + 1.5) c.lerp(C('#656b5b'), (1 - U.smoothstep(s.half, s.half + 1.5, s.d)) * 0.4);
    return c;
  }

  function buildIsland(scene) {
    const SIZE = 40, SEG = 168;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const H = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = W.terrainHeight(x, z);
      H[i] = h;
      pos.setY(i, h);
    }
    // 경사 계산은 격자 이웃 사용
    const row = SEG + 1;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const ix = i % row, iz = Math.floor(i / row);
      const ixm = Math.max(0, ix - 1), ixp = Math.min(SEG, ix + 1);
      const izm = Math.max(0, iz - 1), izp = Math.min(SEG, iz + 1);
      const dx = (H[iz * row + ixp] - H[iz * row + ixm]) / (((ixp - ixm) * SIZE) / SEG);
      const dz = (H[izp * row + ix] - H[izm * row + ix]) / (((izp - izm) * SIZE) / SEG);
      const slope = Math.abs(dx) + Math.abs(dz);
      const c = terrainColorAt(x, z, H[i], slope);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    scene.add(mesh);
    W.terrain = mesh;
  }

  // ── 아치형 나무 다리 ────────────────────────────────────────
  function buildBridge(scene) {
    const b = W.BRIDGE;
    const g = new THREE.Group();
    g.position.set(b.cx, 0, b.cz);
    g.rotation.y = Math.atan2(b.vx, b.vz); // local z → v(stream dir), local x → u
    // 확인: rotY θ: (1,0,0)→(cosθ,0,-sinθ). vx=sinθ ⇒ sinθ=vx, cosθ=vz → (vz,0,-vx) = (0.85, -0.526)? vz=0.85, vx=0.526 → (0.85,0,-0.526)=u ✓
    const woodA = new THREE.MeshStandardMaterial({ color: C('#a9794a'), roughness: 0.9 });
    const woodB = new THREE.MeshStandardMaterial({ color: C('#936539'), roughness: 0.9 });
    const woodC = new THREE.MeshStandardMaterial({ color: C('#b98a59'), roughness: 0.9 });
    const woods = [woodA, woodB, woodC];
    // 판자 11장
    const N = 11;
    for (let i = 0; i < N; i++) {
      const u = -b.half + 0.24 + (i / (N - 1)) * (2 * b.half - 0.48);
      const y = W.bridgeDeckY(u);
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, b.halfW * 2 + 0.16), woods[i % 3]);
      plank.position.set(u, y - 0.035, 0);
      plank.rotation.y = (i % 2 ? 0.025 : -0.02);
      plank.castShadow = true; plank.receiveShadow = true;
      g.add(plank);
    }
    // 난간 기둥 + 손잡이
    const postGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.82, 7);
    const postPositions = [];
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k <= 4; k++) {
        const u = -b.half + (k / 4) * (2 * b.half);
        const y = W.bridgeDeckY(u) + 0.36;
        const post = new THREE.Mesh(postGeo, woodB);
        post.position.set(u, y, s * (b.halfW + 0.02));
        post.castShadow = true;
        g.add(post);
        postPositions.push([u, y + 0.42, s * (b.halfW + 0.02)]);
      }
      // 손잡이 튜브
      const topPts = [], midPts = [];
      for (let k = 0; k <= 10; k++) {
        const u = U.lerp(-b.half, b.half, k / 10);
        topPts.push(new THREE.Vector3(u, W.bridgeDeckY(u) + 0.74, s * (b.halfW + 0.02)));
        midPts.push(new THREE.Vector3(u, W.bridgeDeckY(u) + 0.4, s * (b.halfW + 0.02)));
      }
      const topRail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topPts), 22, 0.045, 6, false), woodA);
      topRail.castShadow = true; g.add(topRail);
      const midRail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midPts), 22, 0.035, 6, false), woodB);
      g.add(midRail);
    }
    // 지지 기둥 (다리 밑 → 지형)
    const supGeo = new THREE.CylinderGeometry(0.09, 0.11, 1, 6);
    [[-b.half + 0.1, 0.85], [-b.half + 0.1, -0.85], [b.half - 0.1, 0.85], [b.half - 0.1, -0.85], [0, 1.6]].forEach((sp) => {
      const wx = b.cx + b.ux * sp[0] + b.vx * sp[1];
      const wz = b.cz + b.uz * sp[0] + b.vz * sp[1];
      const gy = W.terrainHeight(wx, wz) - 0.2;
      const topY = W.bridgeDeckY(sp[0]) - 0.05;
      const hgt = Math.max(0.3, topY - gy);
      const m = new THREE.Mesh(supGeo, woodB);
      m.scale.y = hgt;
      // 그룹 로컬 좌표로 배치
      m.position.set(sp[0], gy + hgt / 2, sp[1]);
      m.castShadow = true;
      g.add(m);
    });
    scene.add(g);
    W.bridge = g;
  }

  // ── 부두 ────────────────────────────────────────────────────
  function buildDock(scene) {
    const d = W.DOCK;
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: C('#a47a4f'), roughness: 0.92 });
    const woodD = new THREE.MeshStandardMaterial({ color: C('#84603c'), roughness: 0.92 });
    const woodL = new THREE.MeshStandardMaterial({ color: C('#bd9466'), roughness: 0.92 });
    // 판자
    const n = 19;
    for (let i = 0; i < n; i++) {
      const z = d.z0 + 0.3 + (i / (n - 1)) * (d.z1 - d.z0 - 0.5);
      const plank = new THREE.Mesh(new THREE.BoxGeometry(d.half * 2 + (i % 3 === 0 ? 0.12 : 0), 0.075, 0.43), [wood, woodD, woodL][i % 3]);
      plank.position.set(d.x, d.y - 0.035, z);
      plank.rotation.y = (i % 2 ? 0.015 : -0.012);
      plank.castShadow = true; plank.receiveShadow = true;
      g.add(plank);
    }
    // 지지 말뚝
    const postGeo = new THREE.CylinderGeometry(0.095, 0.11, 1, 8);
    [[-0.98, 14.2], [0.98, 14.2], [-0.98, 17.4], [0.98, 17.4], [-0.98, 20.6], [0.98, 20.6], [-0.95, 21.75], [0.95, 21.75]].forEach((pp) => {
      const m = new THREE.Mesh(postGeo, woodD);
      const topY = 1.55;
      const botY = -0.55;
      m.scale.y = topY - botY;
      m.position.set(pp[0], (topY + botY) / 2, pp[1]);
      m.castShadow = true;
      g.add(m);
    });
    // 난간 (노끈 줄 + 기둥)
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < 4; k++) {
        const z = 15.0 + k * 2.1;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.72, 6), wood);
        post.position.set(s * (d.half - 0.02), d.y + 0.34, z);
        g.add(post);
      }
      const curvePts = [];
      for (let k = 0; k <= 10; k++) {
        const z = U.lerp(14.4, 21.3, k / 10);
        curvePts.push(new THREE.Vector3(s * (d.half - 0.02), d.y + 0.6 - Math.sin((k / 10) * Math.PI) * 0.10, z));
      }
      const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 30, 0.022, 5, false), new THREE.MeshStandardMaterial({ color: C('#d8c79e'), roughness: 1 }));
      g.add(rope);
    }
    // 입구 계단 판자
    const step = new THREE.Mesh(new THREE.BoxGeometry(d.half * 2 + 0.2, 0.09, 0.55), woodD);
    step.position.set(d.x, 1.16, d.z0 - 0.15);
    step.rotation.x = 0.2;
    step.castShadow = true; step.receiveShadow = true;
    g.add(step);
    scene.add(g);
    W.dock = g;
  }

  // ── 전체 빌드 ───────────────────────────────────────────────
  W.build = function (scene) {
    buildIsland(scene);
    buildWater(scene);
    buildStream(scene);
    buildBridge(scene);
    buildDock(scene);
    buildMountains(scene);

    // 하늘 돔
    const skyGeo = new THREE.SphereGeometry(470, 40, 24);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
      side: THREE.BackSide, depthWrite: false, fog: false
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    scene.add(sky);
    W.sky = sky;

    buildStars(scene);
    buildClouds(scene);
  };

  W.update = function (dt, time, camera, phaseParams) {
    waterUniforms.time.value = time;
    streamUniforms.time.value = time;
    skyUniforms.time.value = time;
    starsMat.uniforms.time.value = time;
    starsMat.uniforms.night.value = phaseParams.night;
    if (W.sky) W.sky.position.copy(camera.position);
    if (stars) stars.position.set(camera.position.x, 0, camera.position.z);

    // 구름 천천히 표류
    for (let i = 0; i < cloudSprites.length; i++) {
      const sp = cloudSprites[i], ud = sp.userData;
      ud.a += dt * ud.speed;
      sp.position.set(Math.cos(ud.a) * ud.dist, ud.baseY + Math.sin(time * 0.2 + ud.bob) * 1.6, Math.sin(ud.a) * ud.dist);
      sp.material.color.copy(phaseParams.cloudTint);
      sp.material.opacity = ud.baseOp * phaseParams.cloudOpacity;
    }

    // 물보라 미스트
    if (mistPoints && mistData) {
      const pos = mistPoints.geometry.attributes.position;
      const al = mistPoints.geometry.attributes.aAlpha;
      const mb = W.mistBase;
      for (let i = 0; i < mistData.length; i++) {
        const m = mistData[i];
        m.life += dt;
        if (m.life > m.max) { m.life = 0; }
        const k = m.life / m.max;
        const sw = Math.sin(m.swirl + time * 0.8) * m.amp;
        pos.setXYZ(i, mb.x + m.ox * (0.6 + k * 0.9) + sw, mb.y + k * m.rise * 3.2, mb.z + m.oz * (0.5 + k * 0.8) + Math.cos(m.swirl + time * 0.6) * 0.12);
        al.setX(i, Math.sin(k * Math.PI) * 0.20 * (1 - k * 0.35));
      }
      pos.needsUpdate = true; al.needsUpdate = true;
    }
  };
})();
