/* 불멍섬 · 모닥불 (셰이더 불꽃, 불티, 연기, 오로라 불꽃, 장작 활활) */
(function () {
  'use strict';
  const BI = window.BI, U = BI.U, W = BI.World;
  const F = (BI.Fire = {});

  function C(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  const FLAME_VERT = `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const FLAME_FRAG = `
    precision highp float;
    uniform float uTime, uIntensity, uAurora, uHue, uCore, uSeed;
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
      for (int i = 0; i < 4; i++) { v += noise(p) * a; p *= 2.05; a *= 0.5; }
      return v;
    }
    vec3 warmCol(float k) {
      vec3 c1 = vec3(0.95, 0.07, 0.005);
      vec3 c2 = vec3(1.0, 0.28, 0.02);
      vec3 c3 = vec3(1.0, 0.62, 0.16);
      return mix(mix(c1, c2, smoothstep(0.0, 0.5, k)), c3, smoothstep(0.55, 1.0, k));
    }
    vec3 hsv2rgb(vec3 c) {
      vec3 p = abs(fract(c.xxx + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0);
      return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
    }
    void main() {
      float x = (vUv.x - 0.5) * 2.0;
      float y = vUv.y;
      float t = uTime + uSeed * 17.0;
      // 상승하며 흔들리는 불혀
      float wob = (fbm(vec2(y * 2.4 - t * 1.9, t * 0.35 + uSeed)) - 0.5) * 0.9 * y;
      wob += sin(t * 3.1 + y * 7.5) * 0.075 * y;
      float profile = pow(max(1.0 - y, 0.0), 0.82) * 0.78 + 0.04;
      float nw = 0.5 + 0.72 * fbm(vec2(y * 4.6 - t * 2.4, 1.7 + uSeed));
      float w = profile * nw * (uCore > 0.5 ? 0.72 : 1.0);
      float d = abs(x + wob) / max(w, 0.001);
      float topCut = 0.55 + 0.3 * fbm(vec2(x * 2.2 + t * 0.25 + uSeed, t * 0.55));
      float body = smoothstep(1.02, 0.14, d);
      body *= smoothstep(0.0, 0.06, y) * smoothstep(1.0, topCut, y);
      // 여러 갈래로 찢어지는 불혀
      float tongue = smoothstep(0.22, 0.55, fbm(vec2(vUv.x * 5.0 + uSeed * 3.0, y * 2.2 - t * 1.6)));
      body *= mix(0.4, 1.0, tongue);
      float n2 = fbm(vec2(vUv.x * 4.2 + 1.3 + uSeed, y * 3.6 - t * 2.3));
      float heat = body * (0.5 + 0.7 * n2);
      float alpha = smoothstep(0.07, 0.6, heat) * 0.88;
      if (alpha < 0.004) discard;
      vec3 col = warmCol(clamp(heat * 1.15, 0.0, 1.0));
      // 오로라 불꽃 (에메랄드 · 시안 · 보라 · 마젠타)
      vec3 a1 = hsv2rgb(vec3(fract(uHue), 0.82, 0.92));
      vec3 a2 = hsv2rgb(vec3(fract(uHue + 0.38), 0.86, 0.92));
      vec3 acol = mix(a1, a2, smoothstep(0.08, 0.75, heat)) * (0.46 + 0.36 * heat);
      col = mix(col, acol, uAurora);
      float lum = (uCore > 0.5 ? 0.92 : 0.62) * heat * (0.8 + 0.3 * uIntensity);
      gl_FragColor = vec4(col * lum * mix(1.0, 0.92, uAurora), alpha);
    }`;

  function makeFlameMesh(w, h, seed, core) {
    const geo = new THREE.PlaneGeometry(w, h, 1, 1);
    geo.translate(0, h / 2, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uIntensity: { value: 1 }, uAurora: { value: 0 }, uHue: { value: 0 },
        uCore: { value: core ? 1 : 0 }, uSeed: { value: seed }
      },
      vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 8;
    return m;
  }

  // ── 파티클 (불티 + 불꽃 파편) ───────────────────────────────
  const PMAX = 360;
  const PG = { pos: null, col: null, size: null, data: [], cursor: 0, points: null };
  const SPARK_SHADER_V = `
    attribute float aSize; attribute vec3 aColor;
    uniform float pr;
    varying vec3 vColor;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = aSize * pr * 380.0 / max(1.0, -mv.z);
      vColor = aColor;
    }`;
  const SPARK_SHADER_F = `
    precision highp float;
    uniform sampler2D map;
    varying vec3 vColor;
    void main() {
      vec4 t = texture2D(map, gl_PointCoord);
      gl_FragColor = vec4(vColor, t.a);
    }`;

  function initParticles(scene) {
    const pos = new Float32Array(PMAX * 3), col = new Float32Array(PMAX * 3), size = new Float32Array(PMAX);
    for (let i = 0; i < PMAX; i++) {
      PG.data.push({ active: false, life: 0, max: 1, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, size: 0.05, drag: 0.98, grav: 0, swirl: 0, phase: Math.random() * 6.28, ember: false });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: W.TEX.dot }, pr: { value: 1 } },
      vertexShader: SPARK_SHADER_V, fragmentShader: SPARK_SHADER_F,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 9;
    scene.add(pts);
    PG.points = pts;
    PG.pos = pos; PG.col = col; PG.size = size; PG.mat = mat;
  }

  function spawnParticle(o) {
    const d = PG.data[PG.cursor];
    PG.cursor = (PG.cursor + 1) % PMAX;
    d.active = true; d.life = 0; d.max = o.max; d.x = o.x; d.y = o.y; d.z = o.z;
    d.vx = o.vx; d.vy = o.vy; d.vz = o.vz; d.size = o.size; d.r = o.r; d.g = o.g; d.b = o.b;
    d.drag = o.drag != null ? o.drag : 0.985; d.grav = o.grav || 0; d.swirl = o.swirl || 0; d.ember = !!o.ember;
    d.grow = o.grow || 0;
    return d;
  }

  // ── 반딧불이 (밤에만 반짝) ─────────────────────────────────
  let firefliesMat = null;
  function initFireflies(scene) {
    const N = 46, rnd = U.rng(2024);
    const pos = new Float32Array(N * 3), phase = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = rnd() * Math.PI * 2, rr = 4.5 + Math.sqrt(rnd()) * 10.5;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      pos[i * 3] = x;
      pos[i * 3 + 1] = W.terrainHeight(x, z) + 0.7 + rnd() * 1.9;
      pos[i * 3 + 2] = z;
      phase[i] = rnd() * 6.28;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    firefliesMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, night: { value: 0 }, pr: { value: 1 } },
      vertexShader: `
        attribute float aPhase;
        uniform float time, pr;
        varying float vTw;
        void main() {
          vec3 p = position + vec3(sin(time * 0.55 + aPhase * 5.0) * 0.9, sin(time * 0.8 + aPhase * 3.0) * 0.35, cos(time * 0.45 + aPhase * 4.0) * 0.9);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.5 + 0.5 * sin(time * 2.1 + aPhase * 12.0);
          vTw = tw;
          gl_PointSize = pr * (5.0 + 5.0 * tw) * clamp(13.0 / max(4.0, -mv.z), 0.55, 1.9);
        }`,
      fragmentShader: `
        uniform float night;
        varying float vTw;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          float a = smoothstep(0.5, 0.05, d);
          a *= a;
          gl_FragColor = vec4(vec3(1.15, 1.25, 0.35) * (0.55 + 0.8 * vTw), a * (0.35 + 0.55 * vTw) * night);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
    });
    const pts = new THREE.Points(g, firefliesMat);
    pts.frustumCulled = false;
    pts.renderOrder = 7;
    scene.add(pts);
  }

  // ── 상태 ───────────────────────────────────────────────────
  const state = (F.state = {
    flare: 0,        // 장작 투척 후 활활 (0..1)
    auroraTimer: 0,  // 오로라 가루 남은 시간(초)
    auroraK: 0,
    hue: 0.38,
    intensity: 1,
    emberAcc: 0,
    smokeAcc: 0,
  });

  let flameOuter, flameCore, flameSide, glowSprite, light, emberMat;
  let fireGroup, gy = 2.3;
  const smokePool = [];
  const auroraSprites = [];
  const AURORA_SMOKE = [];

  function initFire(scene) {
    gy = W.terrainHeight(0, 0);
    W.CAMP.y = gy;
    fireGroup = new THREE.Group();
    fireGroup.position.set(0, gy, 0);
    scene.add(fireGroup);

    // 돌 링
    const stoneMat = new THREE.MeshStandardMaterial({ color: C('#7c838d'), roughness: 0.95, flatShading: true });
    const stoneTones = ['#6b727d', '#7b828c', '#5e6570', '#858b95'];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.27 + (i % 3) * 0.035, 0), new THREE.MeshStandardMaterial({ color: C(stoneTones[i % 4]), roughness: 0.95, flatShading: true }));
      st.position.set(Math.cos(a) * 0.98, 0.11 + (i % 2) * 0.03, Math.sin(a) * 0.98);
      st.scale.set(1.05 + (i % 2) * 0.15, 0.78, 1 + ((i + 1) % 2) * 0.12);
      st.rotation.set(i * 1.3, i * 2.1, i * 0.7);
      st.castShadow = true; st.receiveShadow = true;
      fireGroup.add(st);
    }
    // 재 바닥
    const ash = new THREE.Mesh(new THREE.CircleGeometry(0.86, 20), new THREE.MeshStandardMaterial({ color: C('#2d2824'), roughness: 1 }));
    ash.rotation.x = -Math.PI / 2; ash.position.y = 0.02; ash.receiveShadow = true;
    fireGroup.add(ash);

    // 장작
    const logMat = new THREE.MeshStandardMaterial({ color: C('#4a3322'), roughness: 1 });
    const charMat = new THREE.MeshStandardMaterial({ color: C('#241a14'), roughness: 1 });
    const logDefs = [
      [0.0, 0.16, 0.0, 0.4, 0.06, 1.15], [0.0, 0.17, 0.0, 0.4 + 2.1, -0.05, 1.1], [0.05, 0.2, 0.0, 0.4 + 4.2, 0.1, 1.05],
      [0.05, 0.42, 0.0, 0.9, 0.55, 1.0], [-0.05, 0.42, 0.0, 0.9 + 2.4, -0.6, 1.0]
    ];
    logDefs.forEach((l, i) => {
      const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, l[5], 7), i > 2 ? charMat : logMat);
      lg.position.set(l[0], l[1], l[2]);
      lg.rotation.set(l[4], l[3], Math.PI / 2 + (i > 2 ? 0 : 0));
      lg.rotation.z = Math.PI / 2;
      lg.rotation.y = l[3];
      lg.rotation.x = i > 2 ? 0.2 : 0.04;
      lg.rotation.order = 'YXZ';
      lg.castShadow = true;
      fireGroup.add(lg);
    });
    // 숯불 덩이 (이글거림)
    emberMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.55, 0.12) });
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, rr = 0.12 + (i % 3) * 0.14;
      const e = new THREE.Mesh(new THREE.DodecahedronGeometry(0.09 + (i % 2) * 0.03, 0), emberMat);
      e.position.set(Math.cos(a) * rr, 0.12 + (i % 2) * 0.06, Math.sin(a) * rr);
      e.rotation.set(i, i * 1.7, i * 0.3);
      fireGroup.add(e);
    }

    // 불꽃 빌보드 3장 (겹쳐서 입체감)
    flameOuter = makeFlameMesh(1.7, 2.15, 0.13, false);
    flameOuter.position.y = 0.12;
    fireGroup.add(flameOuter);
    flameSide = makeFlameMesh(1.3, 1.7, 0.71, false);
    flameSide.position.y = 0.12;
    fireGroup.add(flameSide);
    flameCore = makeFlameMesh(0.88, 1.28, 0.42, true);
    flameCore.position.y = 0.14;
    fireGroup.add(flameCore);

    // 불 주변 글로우 스프라이트
    const gtex = W.TEX.glow || U.glowTexture();
    const gmat = new THREE.SpriteMaterial({ map: gtex, color: new THREE.Color(1.0, 0.42, 0.12), transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    glowSprite = new THREE.Sprite(gmat);
    glowSprite.scale.set(3.1, 3.1, 1);
    glowSprite.position.set(0, 0.85, 0);
    fireGroup.add(glowSprite);

    // 불빛 (PointLight)
    light = new THREE.PointLight(C('#ff9a4d'), 2.0, 15, 1.6);
    light.position.set(0, gy + 1.05, 0);
    scene.add(light);
    F.light = light;

    initParticles(scene);
    initFireflies(scene);

    // 연기 스프라이트 풀
    const stex = W.TEX.smoke || U.smokeTexture();
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.SpriteMaterial({ map: stex, color: new THREE.Color(0.42, 0.42, 0.44), transparent: true, opacity: 0, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      scene.add(sp);
      smokePool.push({ sp: sp, active: false, life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 0.5, s1: 2, op: 0.12, dark: false, sway: Math.random() * 6.28 });
    }

    // 오로라 반짝이 (불 주위를 도는 빛망울)
    for (let i = 0; i < 10; i++) {
      const m = new THREE.SpriteMaterial({ map: gtex, color: new THREE.Color(0.4, 1.0, 0.8), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      const sp = new THREE.Sprite(m);
      sp.scale.set(0.8, 0.8, 1);
      sp.visible = false;
      scene.add(sp);
      auroraSprites.push(sp);
    }
  }

  function spawnSmoke(o) {
    for (let i = 0; i < smokePool.length; i++) {
      const s = smokePool[i];
      if (s.active) continue;
      s.active = true; s.life = 0; s.max = o.max; s.x = o.x; s.y = o.y; s.z = o.z;
      s.vx = o.vx; s.vy = o.vy; s.vz = o.vz; s.s0 = o.s0; s.s1 = o.s1; s.op = o.op;
      s.dark = !!o.dark;
      s.sp.visible = true;
      s.sp.material.color.setRGB(o.r, o.g, o.b);
      s.sp.position.set(o.x, o.y, o.z);
      return s;
    }
    return null;
  }
  F.spawnSmoke = spawnSmoke;

  // 장작 투척 착탄!
  F.addLog = function () {
    state.flare = 1;
    F.burst({
      count: 46, x: 0, y: gy + 0.3, z: 0,
      vMin: 1.6, vMax: 5.2, up: 2.6, spread: 1.0, life: 0.7,
      size: 0.085, warm: true
    });
    // 검은 연기 살짝 + 불티가 활활
    spawnSmoke({ x: 0, y: gy + 2.2, z: 0, vx: 0.2, vy: 1.2, vz: 0.1, max: 2.2, s0: 0.9, s1: 2.8, op: 0.14, r: 0.32, g: 0.3, b: 0.3, dark: true });
  };

  // 오로라 가루
  F.addAurora = function () {
    state.auroraTimer = 12;
    F.burst({
      count: 60, x: 0, y: gy + 1.1, z: 0,
      vMin: 0.4, vMax: 2.4, up: 1.8, spread: 1.8, life: 1.3,
      size: 0.10, aurora: true, grav: -0.25
    });
  };

  // 파티클 폭발
  F.burst = function (o) {
    const count = o.count || 24;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (o.vMin || 0.5) + Math.random() * ((o.vMax || 2.5) - (o.vMin || 0.5));
      const outK = (o.spread != null ? o.spread : 0.8) * (0.3 + Math.random() * 0.7);
      const vy = (o.up || 1.5) * (0.35 + Math.random() * 1.0);
      let r, g, b;
      if (o.aurora) {
        const hue = Math.random();
        const c = new THREE.Color().setHSL(hue < 0.5 ? 0.42 + hue * 0.35 : 0.7 + (hue - 0.5) * 0.35, 0.85, 0.62).convertSRGBToLinear();
        r = c.r * 2.2; g = c.g * 2.2; b = c.b * 2.2;
      } else {
        r = 2.4; g = 0.75 + Math.random() * 0.9; b = 0.15 + Math.random() * 0.2;
      }
      spawnParticle({
        x: (o.x || 0) + Math.cos(a) * 0.18 * Math.random(), y: (o.y || gy + 0.3) + Math.random() * 0.3, z: (o.z || 0) + Math.sin(a) * 0.18 * Math.random(),
        vx: Math.cos(a) * sp * outK + (o.windX || 0), vy: vy, vz: Math.sin(a) * sp * outK + (o.windZ || 0),
        max: (o.life || 1.0) * (0.6 + Math.random() * 0.8), size: (o.size || 0.07) * (0.6 + Math.random() * 0.9),
        r: r, g: g, b: b, drag: 0.975, grav: o.grav != null ? o.grav : 2.0
      });
    }
  };

  F.update = function (dt, time, camera, phaseParams) {
    if (firefliesMat) {
      firefliesMat.uniforms.time.value = time;
      firefliesMat.uniforms.night.value = phaseParams.night;
      firefliesMat.uniforms.pr.value = Math.min(window.devicePixelRatio || 1, 1.75);
    }
    // 상태 갱신
    state.flare = Math.max(0, state.flare - dt / 9.0);
    if (state.auroraTimer > 0) state.auroraTimer = Math.max(0, state.auroraTimer - dt);
    const auroraTarget = state.auroraTimer > 0 ? 1 : 0;
    state.auroraK = U.damp(state.auroraK, auroraTarget, 3.0, dt);
    state.hue = (state.hue + dt * 0.11) % 1;
    const flareEase = state.flare * state.flare * (3 - 2 * state.flare);
    const intensity = 1 + flareEase * 1.95; // 최대 ~3배
    state.intensity = intensity;

    // 불꽃 셰이더
    const kA = state.auroraK, hue = state.hue;
    [flameOuter, flameSide, flameCore].forEach((m) => {
      const u = m.material.uniforms;
      u.uTime.value = time;
      u.uIntensity.value = intensity;
      u.uAurora.value = kA;
      u.uHue.value = hue;
    });
    // 빌보드 (Y축 회전)
    const dx = camera.position.x - 0, dz = camera.position.z - 0;
    const yaw = Math.atan2(dx, dz);
    flameOuter.rotation.y = yaw;
    flameCore.rotation.y = yaw;
    flameSide.rotation.y = yaw + 0.9;
    // 크기 (활활)
    const sy = 0.9 + flareEase * 0.5 + Math.sin(time * 11) * 0.035 + kA * 0.08;
    const sx = 0.95 + flareEase * 0.28 + Math.sin(time * 8.3) * 0.03;
    flameOuter.scale.set(sx, sy, 1);
    flameSide.scale.set(sx * 0.9, sy * 0.92, 1);
    flameCore.scale.set(0.95 + flareEase * 0.22, 0.95 + flareEase * 0.4 + Math.sin(time * 13) * 0.04, 1);

    // 글로우
    const glowCol = new THREE.Color(1.0, 0.42, 0.12);
    if (kA > 0.01) {
      const ac = new THREE.Color().setHSL(0.42 + 0.38 * Math.sin(time * 2.2) * 0.5 + 0.12, 0.85, 0.55).convertSRGBToLinear();
      glowCol.lerp(ac, kA);
    }
    glowSprite.material.color.copy(glowCol);
    glowSprite.material.opacity = (0.1 + 0.18 * phaseParams.night + flareEase * 0.15) * (1 + kA * 0.3);
    glowSprite.scale.setScalar(3.0 + flareEase * 1.7 + Math.sin(time * 9) * 0.12);

    // 불빛
    const flick = 1 + Math.sin(time * 13.1) * 0.085 + Math.sin(time * 7.3 + 1.1) * 0.06 + Math.sin(time * 21.7) * 0.03;
    light.intensity = phaseParams.fireLightBase * intensity * flick;
    if (kA > 0.01) {
      const lc = new THREE.Color().setHSL(0.42 + 0.35 * Math.sin(time * 1.7) * 0.5 + 0.1, 0.85, 0.6).convertSRGBToLinear();
      light.color.copy(C('#ff9a4d')).lerp(lc, kA);
    } else {
      light.color.copy(C('#ff9a4d'));
    }
    // 숯불 이글거림
    const em = 0.75 + 0.25 * Math.sin(time * 6.2) + flareEase * 0.5;
    if (kA > 0.01) emberMat.color.setRGB(0.4 * em, 2.0 * em, 1.6 * em).lerp(new THREE.Color(1.8 * em, 0.7 * em, 0.15 * em), 1 - kA);
    else emberMat.color.setRGB(1.7 * em, 0.52 * em, 0.1 * em);

    // 불티 지속 생성
    state.emberAcc += dt * (26 + flareEase * 60 + kA * 20);
    while (state.emberAcc >= 1) {
      state.emberAcc -= 1;
      let r, g, b;
      if (kA > 0.3 && Math.random() < kA) {
        const c = new THREE.Color().setHSL(Math.random() < 0.5 ? 0.40 + Math.random() * 0.2 : 0.70 + Math.random() * 0.2, 0.9, 0.6).convertSRGBToLinear();
        r = c.r * 2.0; g = c.g * 2.0; b = c.b * 2.0;
      } else {
        const hot = Math.random();
        r = 2.6; g = 0.7 + hot * 1.0; b = 0.15 + hot * 0.35;
      }
      spawnParticle({
        x: (Math.random() - 0.5) * 0.65, y: gy + 0.35 + Math.random() * 0.5, z: (Math.random() - 0.5) * 0.65,
        vx: (Math.random() - 0.5) * 0.55 + 0.25, vy: 1.1 + Math.random() * 1.6 * (1 + flareEase), vz: (Math.random() - 0.5) * 0.55 + 0.1,
        max: 1.1 + Math.random() * 1.5, size: 0.035 + Math.random() * 0.045,
        r: r, g: g, b: b, drag: 0.988, grav: -0.25, ember: true, swirl: 0.5 + Math.random() * 0.8, phase: Math.random() * 6.28
      });
    }

    // 연기 지속 생성
    state.smokeAcc += dt * (1.0 + flareEase * 1.4);
    while (state.smokeAcc >= 1) {
      state.smokeAcc -= 1;
      spawnSmoke({
        x: (Math.random() - 0.5) * 0.4, y: gy + 2.0 + Math.random() * 0.5, z: (Math.random() - 0.5) * 0.4,
        vx: 0.22 + Math.random() * 0.1, vy: 0.55 + Math.random() * 0.35, vz: 0.08,
        max: 3.2 + Math.random() * 1.4, s0: 0.5, s1: 2.3, op: 0.085,
        r: 0.46, g: 0.46, b: 0.5
      });
    }

    // 파티클 업데이트
    const pos = PG.pos, col = PG.col, size = PG.size;
    for (let i = 0; i < PMAX; i++) {
      const d = PG.data[i];
      if (!d.active) { size[i] = 0; pos[i * 3 + 1] = -100; continue; }
      d.life += dt;
      if (d.life >= d.max) { d.active = false; size[i] = 0; pos[i * 3 + 1] = -100; continue; }
      const k = d.life / d.max;
      if (d.swirl) {
        d.vx += Math.sin(time * d.swirl + d.phase) * 0.5 * dt;
        d.vz += Math.cos(time * d.swirl * 0.8 + d.phase) * 0.5 * dt;
      }
      d.vy -= d.grav * dt;
      d.vx *= Math.pow(d.drag, dt * 60);
      d.vz *= Math.pow(d.drag, dt * 60);
      if (d.ember) d.vy *= Math.pow(0.992, dt * 60);
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      pos[i * 3] = d.x; pos[i * 3 + 1] = d.y; pos[i * 3 + 2] = d.z;
      const fade = Math.sin(Math.min(1, k * 1.15) * Math.PI);
      col[i * 3] = d.r * fade; col[i * 3 + 1] = d.g * fade; col[i * 3 + 2] = d.b * fade;
      size[i] = d.size * (0.6 + (1 - k) * 0.6) * (0.4 + fade * 0.6);
    }
    PG.points.geometry.attributes.position.needsUpdate = true;
    PG.points.geometry.attributes.aColor.needsUpdate = true;
    PG.points.geometry.attributes.aSize.needsUpdate = true;

    // 연기 업데이트
    for (let i = 0; i < smokePool.length; i++) {
      const s = smokePool[i];
      if (!s.active) continue;
      s.life += dt;
      const k = s.life / s.max;
      if (k >= 1) { s.active = false; s.sp.visible = false; continue; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.vx += Math.sin(time * 0.8 + s.sway) * 0.12 * dt;
      s.sp.position.set(s.x, s.y, s.z);
      const sc = U.lerp(s.s0, s.s1, Math.pow(k, 0.7));
      s.sp.scale.set(sc, sc * 0.95, 1);
      const fadeIn = Math.min(1, k * 4);
      s.sp.material.opacity = s.op * fadeIn * (1 - k) * (s.dark ? 1.5 : 1);
    }

    // 오로라 망울
    for (let i = 0; i < auroraSprites.length; i++) {
      const sp = auroraSprites[i];
      if (kA < 0.02) { sp.visible = false; continue; }
      sp.visible = true;
      const k = i / auroraSprites.length;
      const a = time * (0.7 + (i % 3) * 0.25) + k * Math.PI * 2;
      const rr = 0.9 + Math.sin(time * 1.5 + i) * 0.35 + (i % 2) * 0.5;
      sp.position.set(Math.cos(a) * rr, gy + 0.7 + Math.sin(time * 2.1 + i * 1.3) * 0.7 + (i % 3) * 0.55, Math.sin(a) * rr);
      sp.material.color.setHSL(0.42 + ((k * 0.55 + time * 0.08) % 0.55), 0.85, 0.62).convertSRGBToLinear().multiplyScalar(2.2);
      sp.material.opacity = kA * (0.55 + 0.35 * Math.sin(time * 3 + i));
      sp.scale.setScalar(0.55 + 0.25 * Math.sin(time * 2.2 + i));
    }
  };

  F.build = initFire;
})();
