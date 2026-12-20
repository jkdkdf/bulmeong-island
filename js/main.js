/* 불멍섬 · 앱 진입점 (렌더러, 포스트프로세싱, 시간대 전환, 메인 루프) */
(function () {
  'use strict';
  const BI = window.BI, U = BI.U, W = BI.World, P = BI.Props, F = BI.Fire, G = BI.Game;

  function C(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  // 시간대 키프레임 (낮 → 노을 → 밤)
  const KEYS = {
    day: {
      skyTop: '#1a5cc4', skyMid: '#5fa9ee', skyHorizon: '#c4e6fb', sunColor: '#fff3d2',
      visSunDir: [0.46, 0.74, 0.46], lightDir: [0.46, 0.80, 0.42], lightColor: '#fff0d0', lightIntensity: 1.48,
      hemiSky: '#b5dcff', hemiGround: '#3b6431', hemiIntensity: 0.56,
      fogColor: '#c3e2f0', fogDensity: 0.0030, exposure: 0.95,
      waterDeep: '#086a80', waterShallow: '#42dcc8', waterHorizon: '#bfe3f7', waterSkyTop: '#3d93e8', waterSpec: 1.0,
      streamDeep: '#1f989e', streamLight: '#84e8da',
      cloudTint: '#ffffff', cloudOpacity: 0.86, night: 0, sunsetK: 0, lanternK: 0, fireLightBase: 0.62, bloom: 0.34
    },
    sunset: {
      skyTop: '#33448e', skyMid: '#ef8a68', skyHorizon: '#ffd8a3', sunColor: '#ffb066',
      visSunDir: [-0.82, 0.10, -0.28], lightDir: [-0.82, 0.30, -0.28], lightColor: '#ffb678', lightIntensity: 1.3,
      hemiSky: '#ffd0ae', hemiGround: '#5c4a39', hemiIntensity: 0.66,
      fogColor: '#f3bc98', fogDensity: 0.0038, exposure: 1.05,
      waterDeep: '#2e5f7a', waterShallow: '#74c6b9', waterHorizon: '#ffcf9e', waterSkyTop: '#8a70a8', waterSpec: 1.25,
      streamDeep: '#3a7f92', streamLight: '#efc9a8',
      cloudTint: '#ffc6a3', cloudOpacity: 0.92, night: 0, sunsetK: 1, lanternK: 0.4, fireLightBase: 1.05, bloom: 0.46
    },
    night: {
      skyTop: '#050a20', skyMid: '#0c1a3d', skyHorizon: '#1b2d58', sunColor: '#dfe9ff',
      visSunDir: [-0.50, -0.32, 0.60], lightDir: [-0.42, 0.52, -0.74], lightColor: '#9eb9ff', lightIntensity: 0.42,
      hemiSky: '#35498c', hemiGround: '#0b1322', hemiIntensity: 0.34,
      fogColor: '#0a1428', fogDensity: 0.0037, exposure: 1.07,
      waterDeep: '#081f3a', waterShallow: '#10485e', waterHorizon: '#16264c', waterSkyTop: '#080f26', waterSpec: 0.9,
      streamDeep: '#10384e', streamLight: '#3b8aa0',
      cloudTint: '#2c3c6a', cloudOpacity: 0.32, night: 1, sunsetK: 0, lanternK: 1, fireLightBase: 1.85, bloom: 0.58
    }
  };
  const ORDER = ['day', 'sunset', 'night'];
  const COLOR_KEYS = ['skyTop', 'skyMid', 'skyHorizon', 'sunColor', 'lightColor', 'hemiSky', 'hemiGround', 'fogColor',
    'waterDeep', 'waterShallow', 'waterHorizon', 'waterSkyTop', 'streamDeep', 'streamLight', 'cloudTint'];
  const NUM_KEYS = ['lightIntensity', 'hemiIntensity', 'fogDensity', 'exposure', 'waterSpec', 'cloudOpacity', 'night', 'sunsetK', 'lanternK', 'fireLightBase', 'bloom'];
  const VEC_KEYS = ['visSunDir', 'lightDir'];
  // 미리 선형 색으로 변환
  const KP = {};
  ORDER.forEach((k) => {
    const o = KEYS[k], out = {};
    COLOR_KEYS.forEach((ck) => out[ck] = C(o[ck]));
    NUM_KEYS.forEach((nk) => out[nk] = o[nk]);
    VEC_KEYS.forEach((vk) => out[vk] = new THREE.Vector3(o[vk][0], o[vk][1], o[vk][2]).normalize());
    KP[k] = out;
  });

  const params = (BI.App = {
    params: {
      night: 0, sunsetK: 0, lanternK: 0, fireLightBase: 0.62, cloudTint: new THREE.Color(1, 1, 1), cloudOpacity: 0.86
    },
    phaseCur: 0, phaseGoal: 0, phaseKey: 'day', ready: false
  });
  const P0 = params.params;

  let renderer, scene, camera, composer, bloomPass, hemi, sun;
  let phaseTimer = 0;

  function samplePhase(p) {
    p = ((p % 3) + 3) % 3;
    let a, b, t;
    if (p < 1) { a = KP.day; b = KP.sunset; t = p; }
    else if (p < 2) { a = KP.sunset; b = KP.night; t = p - 1; }
    else { a = KP.night; b = KP.day; t = p - 2; }
    const out = {};
    COLOR_KEYS.forEach((k) => {
      out[k] = (out[k] || new THREE.Color()).copy(a[k]).lerp(b[k], t);
    });
    NUM_KEYS.forEach((k) => { out[k] = U.lerp(a[k], b[k], t); });
    VEC_KEYS.forEach((k) => { out[k] = new THREE.Vector3().copy(a[k]).lerp(b[k], t).normalize(); });
    return out;
  }

  let curSample = null;
  function applyPhase() {
    curSample = samplePhase(params.phaseCur);
    const s = curSample;
    // 하늘
    const su = W.skyUniforms;
    su.topColor.value.copy(s.skyTop);
    su.midColor.value.copy(s.skyMid);
    su.horizonColor.value.copy(s.skyHorizon);
    su.sunColor.value.copy(s.sunColor);
    su.sunDir.value.copy(s.visSunDir);
    su.night.value = s.night;
    su.sunsetK.value = s.sunsetK;
    // 물
    const wu = W.waterUniforms;
    wu.deepColor.value.copy(s.waterDeep);
    wu.shallowColor.value.copy(s.waterShallow);
    wu.horizonColor.value.copy(s.waterHorizon);
    wu.skyTop.value.copy(s.waterSkyTop);
    wu.sunDir.value.copy(s.visSunDir);
    wu.sunColor.value.copy(s.sunColor);
    wu.specStrength.value = s.waterSpec;
    wu.night.value = s.night;
    // 계곡물
    const stu = W.streamUniforms;
    stu.deepColor.value.copy(s.streamDeep);
    stu.lightColor.value.copy(s.streamLight);
    stu.night.value = s.night;
    // 안개 / 노출 / 블룸
    scene.fog.color.copy(s.fogColor);
    scene.fog.density = s.fogDensity;
    renderer.toneMappingExposure = s.exposure;
    if (bloomPass) bloomPass.strength = s.bloom;
    // 조명
    hemi.color.copy(s.hemiSky);
    hemi.groundColor.copy(s.hemiGround);
    hemi.intensity = s.hemiIntensity;
    sun.color.copy(s.lightColor);
    sun.intensity = s.lightIntensity;
    sun.position.copy(s.lightDir).multiplyScalar(75);
    sun.target.position.set(0, 2, 0);
    sun.target.updateMatrixWorld();
    // 파라미터 (다른 시스템용)
    P0.night = s.night; P0.sunsetK = s.sunsetK; P0.lanternK = s.lanternK;
    P0.fireLightBase = s.fireLightBase;
    P0.cloudTint.copy(s.cloudTint); P0.cloudOpacity = s.cloudOpacity;
    // 밤 소품 (랜턴 · 줄전구 · 창문)
    P.applyNight(s.lanternK, P0);
  }

  params.cycleTime = function () {
    params.phaseGoal += 1;
    params.phaseKey = ORDER[((params.phaseGoal % 3) + 3) % 3];
    if (BI.UI) {
      BI.UI.setTimeLabel(params.phaseKey);
      BI.UI.toast(params.phaseKey === 'sunset' ? '🌅 노을이 물들기 시작해요' : params.phaseKey === 'night' ? '🌙 밤이 찾아왔어요 — 은하수와 모닥불을 즐겨요' : '☀️ 맑은 알프스 아침이에요', 2200);
    }
    if (BI.Audio && BI.Audio.sfx) BI.Audio.sfx.click();
  };
  params.setPhase = function (idx, instant) {
    params.phaseGoal = Math.max(params.phaseGoal, 0) + 0; // 기준
    // 현재 목표 기준 순환 이동
    while (((params.phaseGoal % 3) + 3) % 3 !== idx) params.phaseGoal += 1;
    params.phaseKey = ORDER[idx];
    if (instant) { params.phaseCur = params.phaseGoal; if (scene) applyPhase(); }
    if (BI.UI) BI.UI.setTimeLabel(params.phaseKey);
  };

  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (composer) composer.setSize(w, h);
  }

  function init() {
    const canvas = document.getElementById('scene');
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
    const pr = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(pr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xcfe8f2, 0.0033);
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.08, 1500);
    camera.position.set(0, 8, 19);
    scene.add(camera);

    // 조명
    hemi = new THREE.HemisphereLight(C('#b5dcff'), C('#3b6431'), 0.56);
    scene.add(hemi);
    sun = new THREE.DirectionalLight(C('#fff0d0'), 1.48);
    sun.position.set(32, 56, 30);
    sun.castShadow = true;
    const big = window.innerWidth > 700 && (window.devicePixelRatio || 1) <= 1.5;
    sun.shadow.mapSize.set(big ? 2048 : 1024, big ? 2048 : 1024);
    sun.shadow.camera.left = -24; sun.shadow.camera.right = 24;
    sun.shadow.camera.top = 24; sun.shadow.camera.bottom = -24;
    sun.shadow.camera.near = 10; sun.shadow.camera.far = 180;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    scene.add(sun);
    scene.add(sun.target);

    // 포스트프로세싱
    composer = new THREE.EffectComposer(renderer);
    composer.addPass(new THREE.RenderPass(scene, camera));
    bloomPass = new THREE.UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.34, 0.6, 0.82);
    composer.addPass(bloomPass);
    const gamma = new THREE.ShaderPass(THREE.GammaCorrectionShader);
    gamma.renderToScreen = true;
    composer.addPass(gamma);

    // 세계 구축
    W.build(scene);
    P.build(scene);
    F.build(scene);
    BI.UI.init();
    G.init(scene, camera, renderer);

    params.renderer = renderer; params.composer = composer; params.scene = scene; params.camera = camera;
    window.addEventListener('resize', onResize);
    applyPhase();
    BI.UI.setTimeLabel('day');

    window.__ERRORS__ = window.__ERRORS__ || [];
    window.addEventListener('error', (e) => { window.__ERRORS__.push(String(e.message || e)); });

    // 메인 루프
    const clock = new THREE.Clock();
    let time = 0, frames = 0;
    let started = false;
    function frame() {
      requestAnimationFrame(frame);
      const dt = Math.min(0.34, clock.getDelta());
      time += dt;

      // 시간대 전환
      if (Math.abs(params.phaseCur - params.phaseGoal) > 0.0005) {
        params.phaseCur = U.damp(params.phaseCur, params.phaseGoal, 1.9, dt);
        if (Math.abs(params.phaseCur - params.phaseGoal) < 0.001) params.phaseCur = params.phaseGoal;
        applyPhase();
      }

      G.update(dt, time);
      W.update(dt, time, camera, P0);
      F.update(dt, time, camera, P0);
      P.update(dt, time);
      W.skyUniforms.auroraK.value = F.state.auroraK;
      W.skyUniforms.auroraCol.value.setHSL(0.42 + Math.sin(time * 0.5) * 0.08, 0.85, 0.6).convertSRGBToLinear();
      if (BI.UI) BI.UI.update(dt, camera);

      composer.render();
      frames++;

      if (!started && frames >= 2) {
        started = true;
        params.ready = true;
        window.__READY__ = true;
        const ld = document.getElementById('loading');
        if (ld) {
          ld.classList.add('hide');
          setTimeout(() => { ld.style.display = 'none'; }, 700);
        }
        setTimeout(() => { if (BI.UI) BI.UI.hideHint(); }, 12000);
      }
    }
    frame();
  }

  window.addEventListener('DOMContentLoaded', function () {
    try {
      init();
    } catch (err) {
      const t = document.querySelector('#loading .ld-t');
      if (t) t.textContent = '불을 피우지 못했어요: ' + (err && err.message ? err.message : err);
      window.__INIT_ERROR__ = String(err && err.stack || err);
      window.__ERRORS__ = window.__ERRORS__ || [];
      window.__ERRORS__.push(String(err));
      throw err;
    }
  });
})();
