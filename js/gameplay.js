/* 불멍섬 · 게임플레이 (이동, 시점, 굽기, 장작, 오로라, 낚시, 해먹, 계곡, 병편지, NPC) */
(function () {
  'use strict';
  const BI = window.BI, U = BI.U, W = BI.World, P = BI.Props, F = BI.Fire, CH = BI.Characters;
  const G = (BI.Game = {});
  const UI = () => BI.UI;

  const SAVE_KEY = 'bulmeong-island-v1';
  const ROAST = {
    potato: { label: '고구마', emoji: '🍠', time: 11.0 },
    marsh: { label: '마시멜로', emoji: '🍡', time: 7.0 },
    pork: { label: '삼겹살', emoji: '🥓', time: 9.0 }
  };
  G.ROAST = ROAST;

  const FISH_TABLE = [
    { id: 'trout', name: '송어', emoji: '🐟', weight: 30, size: [22, 48], desc: '맑은 계곡물의 은빛 송어' },
    { id: 'yamame', name: '산천어', emoji: '🐠', weight: 22, size: [16, 34], desc: '알록달록 무늬의 산천어' },
    { id: 'rainbow', name: '무지개송어', emoji: '🌈', weight: 14, size: [30, 62], desc: '몸에 무지개가 흐르는 송어' },
    { id: 'catfish', name: '메기', emoji: '🐡', weight: 12, size: [35, 80], desc: '수염 달린 턱시도 메기' },
    { id: 'gold', name: '황금송어', emoji: '✨', weight: 4, size: [40, 70], desc: '아주 가끔 보이는 전설의 금빛 송어' },
    { id: 'carp', name: '월척 잉어', emoji: '🎏', weight: 6, size: [52, 96], desc: '호수 깊은 곳의 힘센 잉어' },
    { id: 'boot', name: '낡은 장화', emoji: '🥾', weight: 12, size: [0, 0], desc: '누군가의 잊힌 한 짝…' }
  ];
  G.FISH_TABLE = FISH_TABLE;

  const state = (G.state = {
    stats: { perfect: 0, caught: {}, totalCaught: 0, lettersRead: 0 },
    view: 'third',
    roast: null,        // {type, p, t}
    eating: 0,
    throwing: null,     // {t, released}
    sprinkling: null,   // {t, emitted}
    fishing: null,      // {phase, t, wait, bobber, ...}
    pendingFish: false,
    nap: false,
    pendingNap: false,
    valley: false,
    valleyK: 0,
    timeKey: 0,
    sound: false,
    busyLock: 0,
  });

  const player = (G.player = {
    rig: null, pos: new THREE.Vector3(W.SPAWN.x, 0, W.SPAWN.z), facing: Math.PI,
    speed: 0, moveDir: new THREE.Vector2(0, -1),
    dest: null, yaw: 0.42, thirdPitch: 0.30, firstPitch: -0.12, dist: 11.4, distTarget: 11.4,
    joy: { active: false, x: 0, y: 0 },
    keys: {},
    camTarget: new THREE.Vector3(), shake: 0,
    stepAcc: 0,
  });

  let scene = null, camera = null, renderer = null, canvas = null;
  let vm = null, vmHandL = null, vmHandR = null, vmSkewer = null, vmLog = null, vmRod = null, vmRodTip = null, vmFoods = {}, vmTipWorld = new THREE.Vector3();
  let ripples = [];
  let projectiles = [];
  let bobber = null, fishLine = null, fishMesh = null;
  let npcs = [];
  let obstacles = [];
  let startTime = 0;
  let currentTime = 0;
  const raycaster = new THREE.Raycaster();
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
  const pointerState = { active: new Map(), pinchDist: 0 };

  // ── 저장 ────────────────────────────────────────────────────
  function loadStats() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (o && typeof o === 'object') {
        state.stats.perfect = o.perfect | 0;
        state.stats.caught = o.caught && typeof o.caught === 'object' ? o.caught : {};
        state.stats.totalCaught = o.totalCaught | 0;
        state.stats.lettersRead = o.lettersRead | 0;
      }
    } catch (e) { /* 저장 불가 환경 무시 */ }
    return null;
  }
  function saveStats() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state.stats)); } catch (e) { }
  }

  // ── 장애물 ─────────────────────────────────────────────────
  function buildObstacles() {
    obstacles = [];
    obstacles.push({ x: 0, z: 0, r: 1.42 }); // 모닥불
    obstacles.push({ x: W.CABIN.x, z: W.CABIN.z, r: 2.25 });
    obstacles.push({ x: W.TENT.x, z: W.TENT.z, r: 1.55 });
    obstacles.push({ x: W.HAMMOCK.x - 1.72, z: W.HAMMOCK.z, r: 0.24 });
    obstacles.push({ x: W.HAMMOCK.x + 1.72, z: W.HAMMOCK.z, r: 0.24 });
    obstacles.push({ x: -2.7, z: 8.5, r: 0.24 });
    obstacles.push({ x: 3.0, z: 11.1, r: 0.24 });
    (P.lanternPolePositions || []).forEach((p) => { if (p[1] < 22) obstacles.push({ x: p[0], z: p[1], r: 0.2 }); });
    (P.firs || []).forEach((f) => obstacles.push({ x: f.x, z: f.z, r: 0.42 * f.s }));
    (P.pines || []).forEach((p) => obstacles.push({ x: p.x, z: p.z, r: 0.4 * p.s }));
  }
  function canStandAt(x, z, ignoreFire) {
    if (!W.canStand(x, z)) return false;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (ignoreFire && i === 0) continue;
      const dx = x - o.x, dz = z - o.z;
      const rr = o.r + 0.28;
      if (dx * dx + dz * dz < rr * rr) return false;
    }
    return true;
  }
  G.canStandAt = canStandAt;

  // ── 1인칭 뷰모델 ───────────────────────────────────────────
  function buildViewModel() {
    vm = new THREE.Group();
    vm.visible = false;
    camera.add(vm);

    function makeHand(skin, shirt, cuff) {
      const g = new THREE.Group();
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.066, 14, 12), new THREE.MeshStandardMaterial({ color: new THREE.Color(skin).convertSRGBToLinear(), roughness: 0.75 }));
      hand.scale.set(0.95, 0.85, 1.2);
      g.add(hand);
      const slGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.4, 12);
      slGeo.translate(0, 0.215, 0);
      slGeo.rotateX(2.42);
      const sleeve = new THREE.Mesh(slGeo, new THREE.MeshStandardMaterial({ color: new THREE.Color(shirt).convertSRGBToLinear(), roughness: 0.85 }));
      g.add(sleeve);
      const cuffM = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.022, 8, 14), new THREE.MeshStandardMaterial({ color: new THREE.Color(cuff).convertSRGBToLinear(), roughness: 0.85 }));
      cuffM.position.set(0, -0.048, 0.042); cuffM.rotation.x = 0.85; g.add(cuffM);
      return g;
    }
    vmHandL = makeHand('#f6c9a1', '#4f9f7a', '#3d8262');
    vmHandR = makeHand('#f6c9a1', '#4f9f7a', '#3d8262');
    vm.add(vmHandL, vmHandR);

    // 꼬치 (손에서 앞쪽 -Z 로 뻗음)
    vmSkewer = new THREE.Group();
    const stickG = new THREE.CylinderGeometry(0.012, 0.016, 1.05, 6);
    stickG.rotateX(Math.PI / 2);
    const stick = new THREE.Mesh(stickG, new THREE.MeshStandardMaterial({ color: new THREE.Color('#ddb97e').convertSRGBToLinear(), roughness: 0.8 }));
    stick.position.z = -0.42;
    vmSkewer.add(stick);
    ['potato', 'marsh', 'pork'].forEach((type) => {
      const f = CH.makeFood(type);
      f.group.rotation.x = Math.PI / 2;
      f.group.position.z = -0.74;
      f.group.scale.setScalar(0.78);
      f.group.visible = false;
      vmSkewer.add(f.group);
      vmFoods[type] = f;
    });
    vmSkewer.visible = false;
    vmHandR.add(vmSkewer);

    // 통나무
    vmLog = new THREE.Group();
    const lgG = new THREE.CylinderGeometry(0.085, 0.095, 0.6, 9);
    lgG.rotateX(Math.PI / 2);
    const lgM = new THREE.Mesh(lgG, new THREE.MeshStandardMaterial({ color: new THREE.Color('#8a5a34').convertSRGBToLinear(), roughness: 0.95 }));
    lgM.position.z = -0.25;
    vmLog.add(lgM);
    const lgEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 9).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: new THREE.Color('#d6b077').convertSRGBToLinear() }));
    lgEnd.position.z = -0.555; vmLog.add(lgEnd);
    vmLog.visible = false;
    vmHandR.add(vmLog);

    // 낚싯대
    vmRod = new THREE.Group();
    const rodG = new THREE.CylinderGeometry(0.006, 0.024, 1.95, 6);
    rodG.rotateX(Math.PI / 2);
    const rodM = new THREE.Mesh(rodG, new THREE.MeshStandardMaterial({ color: new THREE.Color('#6b4a2e').convertSRGBToLinear(), roughness: 0.6 }));
    rodM.position.z = -0.82;
    vmRod.add(rodM);
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 10), new THREE.MeshStandardMaterial({ color: new THREE.Color('#cfcfd6').convertSRGBToLinear(), metalness: 0.5, roughness: 0.35 }));
    reel.position.set(0.06, -0.05, -0.1); reel.rotation.z = Math.PI / 2; vmRod.add(reel);
    vmRodTip = new THREE.Object3D();
    vmRodTip.position.set(0, 0, -1.8);
    vmRod.add(vmRodTip);
    vmRod.visible = false;
    vmHandR.add(vmRod);

    // 1인칭 손 조명 (은은)
    const vmLight = new THREE.PointLight(new THREE.Color('#ffe2b8').convertSRGBToLinear(), 0.35, 4.5, 1.4);
    vmLight.position.set(0.1, 0.1, -0.3);
    camera.add(vmLight);
    G.vmLight = vmLight;
  }

  function vmSetSkewer(type) {
    ['potato', 'marsh', 'pork'].forEach((t) => { if (vmFoods[t]) vmFoods[t].group.visible = (t === type); });
  }
  function vmTintFood(p) {
    const type = state.roast ? state.roast.type : (state.vmFoodType || 'potato');
    if (vmFoods[type]) CH.tintFood(vmFoods[type], p);
  }

  // ── 카메라 ─────────────────────────────────────────────────
  const valley = { pos: new THREE.Vector3(14.0, 5.0, 6.2), look: new THREE.Vector3(8.0, 3.4, -5.6) };
  const napCam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  G.valleyCam = valley;

  function updateCamera(dt, time) {
    const eye = 1.5;
    // 낚시 중이면 3인칭 카메라가 호수 쪽을 바라보게 부드럽게 정렬
    if (state.fishing && state.view === 'third' && !state.valley && !state.nap) {
      // 낚시 중에는 섬 쪽(등 뒤)에서 호수와 찌를 바라보게 정렬
      player.yaw = U.dampAngle(player.yaw, Math.PI - 0.28, 2.8, dt);
      player.thirdPitch = U.damp(player.thirdPitch, 0.15, 2.5, dt);
    }
    let nx, ny, nz, lx, ly, lz; // normal cam pos & look target
    if (state.view === 'first') {
      const bob = Math.sin(player.rig.phase * 2) * 0.032 * player.rig.moveBlend;
      nx = player.pos.x; ny = player.pos.y + eye + bob; nz = player.pos.z;
      const cp = Math.cos(player.firstPitch), sp = Math.sin(player.firstPitch);
      lx = nx - Math.sin(player.yaw) * cp; ly = ny + sp; lz = nz - Math.cos(player.yaw) * cp;
    } else {
      player.camTarget.x = U.damp(player.camTarget.x, player.pos.x, 9, dt);
      player.camTarget.y = U.damp(player.camTarget.y, player.pos.y + 1.35, 9, dt);
      player.camTarget.z = U.damp(player.camTarget.z, player.pos.z, 9, dt);
      if (player.distTarget == null) player.distTarget = player.dist;
      player.dist = U.damp(player.dist, player.distTarget, 8, dt);
      const cp = Math.cos(player.thirdPitch), sp = Math.sin(player.thirdPitch);
      nx = player.camTarget.x + Math.sin(player.yaw) * cp * player.dist;
      ny = player.camTarget.y + sp * player.dist;
      nz = player.camTarget.z + Math.cos(player.yaw) * cp * player.dist;
      const gh = W.groundHeight(nx, nz);
      if (ny < gh + 0.6) ny = gh + 0.6;
      if (ny < 0.45) ny = 0.45;
      lx = player.camTarget.x; ly = player.camTarget.y + 0.1; lz = player.camTarget.z;
    }

    // 계곡 힐링 시점
    if (state.valley) state.valleyK = U.damp(state.valleyK, 1, 2.6, dt);
    else state.valleyK = U.damp(state.valleyK, 0, 5, dt);
    if (state.valleyK > 0.001) {
      const k = state.valleyK * state.valleyK * (3 - 2 * state.valleyK);
      const vx = valley.pos.x + Math.sin(time * 0.22) * 0.55, vy = valley.pos.y + Math.sin(time * 0.3) * 0.12, vz = valley.pos.z + Math.cos(time * 0.19) * 0.35;
      nx = U.lerp(nx, vx, k); ny = U.lerp(ny, vy, k); nz = U.lerp(nz, vz, k);
      lx = U.lerp(lx, valley.look.x, k); ly = U.lerp(ly, valley.look.y, k); lz = U.lerp(lz, valley.look.z, k);
    }
    // 해먹 낮잠 시점
    if (state.nap) {
      state.napK = U.damp(state.napK || 0, 1, 2.4, dt);
      const k = state.napK;
      const hx = W.HAMMOCK.x, hz = W.HAMMOCK.z;
      const px = hx + 2.6 + Math.sin(time * 0.25) * 0.35, py = W.HAMMOCK.y + 2.15 + Math.sin(time * 0.4) * 0.08, pz = hz + 4.4 + Math.cos(time * 0.21) * 0.3;
      nx = U.lerp(nx, px, k); ny = U.lerp(ny, py, k); nz = U.lerp(nz, pz, k);
      lx = U.lerp(lx, hx, k); ly = U.lerp(ly, W.HAMMOCK.y + 1.15, k); lz = U.lerp(lz, hz, k);
    } else {
      state.napK = U.damp(state.napK || 0, 0, 5, dt);
    }

    // 카메라 흔들림
    if (player.shake > 0.001) {
      player.shake = U.damp(player.shake, 0, 6, dt);
      nx += (Math.random() - 0.5) * player.shake * 0.35;
      ny += (Math.random() - 0.5) * player.shake * 0.25;
    }
    camera.position.set(nx, ny, nz);
    camera.lookAt(lx, ly, lz);
  }

  // ── 조이스틱 / 키보드 / 포인터 ──────────────────────────────
  G.setJoystick = function (x, y, active) {
    player.joy.x = x; player.joy.y = y; player.joy.active = !!active;
    if (active && (Math.abs(x) > 0.15 || Math.abs(y) > 0.15)) player.dest = null;
  };

  function setupPointer() {
    const el = canvas;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      el.setPointerCapture && el.setPointerCapture(e.pointerId);
      pointerState.active.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false, button: e.button });
      if (pointerState.active.size === 2) {
        const pts = Array.from(pointerState.active.values());
        pointerState.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    });
    el.addEventListener('pointermove', (e) => {
      const p = pointerState.active.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 7) p.moved = true;
      if (pointerState.active.size >= 2) {
        const pts = Array.from(pointerState.active.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pointerState.pinchDist > 0 && d > 0) {
          player.distTarget = U.clamp((player.distTarget || player.dist) * (pointerState.pinchDist / d), 5.0, 16.0);
        }
        pointerState.pinchDist = d;
        return;
      }
      if (state.valley || state.nap) return;
      if (p.moved) {
        player.yaw -= dx * 0.0048;
        if (state.view === 'first') player.firstPitch = U.clamp(player.firstPitch - dy * 0.0042, -1.05, 0.95);
        else player.thirdPitch = U.clamp(player.thirdPitch - dy * 0.0040, 0.06, 1.22);
      }
    });
    const end = (e) => {
      const p = pointerState.active.get(e.pointerId);
      if (!p) return;
      pointerState.active.delete(e.pointerId);
      if (pointerState.active.size < 2) pointerState.pinchDist = 0;
      if (!p.moved && performance.now() - p.t < 1200 && pointerState.active.size === 0) {
        handleTap(e.clientX, e.clientY);
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (state.view === 'third') player.distTarget = U.clamp((player.distTarget || player.dist) + e.deltaY * 0.008, 5.0, 16.0);
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      player.keys[e.code] = true;
      if (e.code === 'KeyV') G.toggleView();
      if (e.code === 'Space') { e.preventDefault(); if (state.roast) G.takeSkewer(); }
    });
    window.addEventListener('keyup', (e) => { player.keys[e.code] = false; });
  }

  function handleTap(cx, cy) {
    if (state.valley || state.nap) return;
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    // 1) 유리병 (시야에 병이 있으면 열기)
    if (P.bottleHit && raycaster.intersectObjects(P.bottleHit, true).length) {
      G.openLetter();
      return;
    }
    // 2) NPC
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      const hit = raycaster.intersectObject(n.rig.root, true);
      if (hit.length && hit[0].distance < 30) {
        n.rig.setAction('wave', 1.65);
        UI().bubble(new THREE.Vector3(n.pos.x, n.y + 2.15, n.pos.z), i % 2 ? '👋' : '❤️', 'emote', 1.4);
        return;
      }
    }
    // 3) 해먹
    if (P.hammockCloth && raycaster.intersectObject(P.hammockCloth).length) {
      G.toggleNap();
      return;
    }
    if (state.view === 'first') return;
    // 4) 땅 탭 이동
    let point = null;
    const th = raycaster.intersectObject(W.terrain);
    if (th.length) point = th[0].point;
    else {
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05);
      const p2 = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(plane, p2)) point = p2;
    }
    if (!point) return;
    let tx = point.x, tz = point.z;
    if (!canStandAt(tx, tz, false)) {
      // 플레이어 쪽으로 당겨서 설 수 있는 지점 찾기
      let found = false;
      for (let k = 0.9; k >= 0.08; k -= 0.07) {
        const cx2 = U.lerp(player.pos.x, tx, k), cz2 = U.lerp(player.pos.z, tz, k);
        if (canStandAt(cx2, cz2, false)) { tx = cx2; tz = cz2; found = true; break; }
      }
      if (!found) return;
    }
    if (Math.hypot(tx - player.pos.x, tz - player.pos.z) < 0.45) return;
    if (state.roast || state.fishing || state.throwing || state.sprinkling) return;
    player.dest = { x: tx, z: tz };
    spawnRipple(tx, W.groundHeight(tx, tz) + 0.06, tz, 1.0);
  }

  // ── 파동 링 ────────────────────────────────────────────────
  function spawnRipple(x, y, z, scale) {
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.4, 1.0), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.46, 32), mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, y + i * 0.01, z);
      scene.add(ring);
      ripples.push({ mesh: ring, mat: mat, life: -i * 0.16, max: 0.9 + i * 0.15, scale: scale || 1 });
    }
  }
  G.spawnRipple = spawnRipple;

  // ── 소품 투척 궤적 ─────────────────────────────────────────
  function createProjectile(kind, from, to, dur) {
    const g = new THREE.Group();
    let mesh;
    if (kind === 'log') {
      const geo = new THREE.CylinderGeometry(0.1, 0.1, 0.6, 8);
      mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: new THREE.Color('#8a5a34').convertSRGBToLinear(), roughness: 1 }));
      mesh.castShadow = true;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 8), new THREE.MeshStandardMaterial({ color: new THREE.Color('#d6b077').convertSRGBToLinear() }));
      cap.position.y = 0.3; mesh.add(cap);
      g.add(mesh);
    } else if (kind === 'spark') {
      const geo = new THREE.SphereGeometry(0.09, 8, 6);
      mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.6, 1.9) }));
      g.add(mesh);
    }
    g.position.copy(from);
    scene.add(g);
    projectiles.push({ group: g, mesh: mesh, kind: kind, from: from.clone(), to: to.clone(), t: 0, dur: dur, h: kind === 'log' ? 1.5 : 0.6, done: false });
  }

  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i];
      pr.t += dt;
      const k = Math.min(1, pr.t / pr.dur);
      const p = tmpV.copy(pr.from).lerp(pr.to, k);
      p.y += Math.sin(k * Math.PI) * pr.h;
      pr.group.position.copy(p);
      pr.group.rotation.x += dt * 9; pr.group.rotation.z += dt * 4;
      if (k >= 1) {
        scene.remove(pr.group);
        projectiles.splice(i, 1);
        if (pr.kind === 'log') {
          F.addLog();
          BI.Audio.sfx.flare();
          player.shake = Math.max(player.shake, 0.35);
          UI().toast('🪵 장작 투척! 불이 활활 타오릅니다 🔥', 2200);
        } else if (pr.kind === 'spark') {
          Fire_safeAccept();
        }
      }
    }
  }
  function Fire_safeAccept() { F.addAurora(); }

  // ── 플레이어 행동 ───────────────────────────────────────────
  function isBusy() {
    return !!(state.roast || state.fishing || state.throwing || state.sprinkling || state.valley || state.nap);
  }
  G.isBusy = isBusy;

  G.toggleView = function () {
    if (state.valley || state.nap) return;
    state.view = state.view === 'third' ? 'first' : 'third';
    if (state.view === 'first') {
      player.yaw = player.yaw; // 유지
      player.firstPitch = -0.1;
    } else {
      player.thirdPitch = 0.4;
    }
    player.rig.root.visible = state.view === 'third';
    vm.visible = state.view === 'first';
    UI().setViewLabel(state.view);
    BI.Audio.sfx.click();
    UI().toast(state.view === 'first' ? '👁️ 1인칭 시점 — 내 손으로 직접 불멍!' : '🎥 3인칭 시점 — 친구들과 함께', 1600);
  };
  G.setView = function (mode) {
    if (state.view !== mode) G.toggleView();
  };

  G.startRoast = function (type) {
    if (!ROAST[type]) type = 'potato';
    if (state.valley || state.nap) return;
    if (state.roast) { UI().toast('이미 무언가 굽고 있어요! 🍢', 1500); return; }
    if (state.fishing || state.throwing || state.sprinkling) return;
    if (W.distToCamp(player.pos.x, player.pos.z) > 6.8) {
      UI().toast('🔥 모닥불 가까이에서 구워요!', 1700);
      // 자동으로 불가까이로
      moveNear(0, 3.1);
      return;
    }
    player.dest = null;
    state.roast = { type: type, p: 0, t: 0 };
    state.vmFoodType = type;
    player.rig.setSkewer(type);
    player.rig.setFoodProgress(0);
    player.rig.showProp('skewer');
    player.rig.setAction('roast', Infinity);
    vmSetSkewer(type); vmTintFood(0);
    vmSkewer.visible = true;
    BI.Audio.sfx.whoosh();
    faceFire();
    UI().setRoastPanel(true, type);
  };

  function faceFire() {
    const dx = W.CAMP.x - player.pos.x, dz = W.CAMP.z - player.pos.z;
    player.faceTarget = Math.atan2(dx, dz);
    if (state.view === 'first') { player.yaw = player.faceTarget + Math.PI; }
  }
  function moveNear(tx, tz) {
    if (!canStandAt(tx, tz, false)) return;
    player.dest = { x: tx, z: tz };
    spawnRipple(tx, W.groundHeight(tx, tz) + 0.06, tz, 0.8);
  }

  G.takeSkewer = function () {
    if (!state.roast) return;
    const p = state.roast.p;
    const type = state.roast.type;
    state.roast = null;
    let outcome;
    if (p < 70) outcome = 'under';
    else if (p <= 90) outcome = 'perfect';
    else if (p <= 100) outcome = 'over';
    else outcome = 'burnt';
    finishRoast(outcome, type, p, player.rig, false);
  };

  function finishRoast(outcome, type, p, rig, isNPC, npc) {
    const info = ROAST[type];
    rig.clearAction('roast');
    if (outcome === 'perfect') {
      rig.setAction('eat', 1.95);
      rig.setFoodProgress(Math.min(92, p));
      setTimeout(() => { if (!state.roast) rig.showProp(null); }, 1300);
      if (!isNPC) {
        state.eating = 1.9;
        state.vmEating = 1.9;
        state.stats.perfect++;
        saveStats();
        UI().updateStats(state.stats);
        UI().toast(`😋 완벽 구이! ${info.emoji} ${info.label} 성공!`, 2400);
        BI.Audio.sfx.chime();
        F.burst({ count: 16, x: 0, y: W.CAMP.y + 1.0, z: 0, vMin: 0.6, vMax: 2.2, up: 2.0, spread: 1.2, life: 0.8, size: 0.07 });
        UI().bubble(rig.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.55, 0)), '😋', 'emote', 2.0);
      }
    } else if (outcome === 'under') {
      rig.showProp(null);
      rig.setAction('shrug', 1.5);
      if (!isNPC) {
        UI().toast(`🤔 아직 설익었어요… ${info.emoji} ${info.label} (${Math.round(p)}%)`, 2400);
        BI.Audio.sfx.undercooked();
      }
    } else {
      // over / burnt
      rig.showProp(null);
      rig.setAction('startle', 1.45);
      // 검은 연기 + 불티
      const hw = rig.head.getWorldPosition(new THREE.Vector3());
      for (let i = 0; i < 7; i++) {
        F.spawnSmoke({ x: hw.x + (Math.random() - 0.5) * 0.4, y: hw.y - 0.2 + Math.random() * 0.4, z: hw.z + (Math.random() - 0.5) * 0.4, vx: (Math.random() - 0.5) * 0.5, vy: 0.8 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 0.5, max: 2.0 + Math.random(), s0: 0.45, s1: 1.9, op: 0.34, r: 0.16, g: 0.15, b: 0.15, dark: true });
      }
      F.burst({ count: 14, x: 0, y: W.CAMP.y + 0.8, z: 0, vMin: 0.4, vMax: 1.6, up: 1.6, spread: 1.0, life: 0.7, size: 0.06 });
      if (!isNPC) {
        UI().toast(outcome === 'burnt' ? `🖤 앗, 탔어요… ${info.emoji} ${info.label}` : `😣 살짝 탔어요… ${info.emoji} ${info.label}`, 2400);
        BI.Audio.sfx.burnt();
        UI().bubble(rig.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.55, 0)), outcome === 'burnt' ? '💦' : '😣', 'emote', 2.0);
      }
    }
    if (!isNPC) {
      UI().setRoastPanel(false);
      if (state.view === 'first') {
        // 1인칭: 먹기 모션 동안 꼬치가 입으로, 이후 사라짐
        state.vmEating = outcome === 'perfect' ? 1.6 : 0.0;
        state.vmEatOutcome = outcome;
      }
    }
  }
  G._npcFinishRoast = finishRoast;

  G.throwLog = function () {
    if (state.valley || state.nap) return;
    if (state.roast || state.fishing || state.throwing || state.sprinkling) return;
    if (W.distToCamp(player.pos.x, player.pos.z) > 7.5) {
      UI().toast('🪵 모닥불 가까이에서 장작을 던져요!', 1700);
      moveNear(0.9, 3.2);
      return;
    }
    player.dest = null;
    faceFire();
    state.throwing = { t: 0, released: false };
    player.rig.showProp('log');
    player.rig.setAction('throwLog', 1.5);
    BI.Audio.sfx.whoosh();
  };

  G.sprinkleAurora = function () {
    if (state.valley || state.nap) return;
    if (state.roast || state.fishing || state.throwing || state.sprinkling) return;
    if (W.distToCamp(player.pos.x, player.pos.z) > 8.5) {
      UI().toast('✨ 모닥불 가까이에서 가루를 뿌려요!', 1700);
      moveNear(-0.9, 3.2);
      return;
    }
    player.dest = null;
    faceFire();
    state.sprinkling = { t: 0, emitted: false };
    player.rig.showProp(null);
    player.rig.setAction('sprinkle', 1.95);
  };

  // ── 낚시 ───────────────────────────────────────────────────
  function ensureFishingObjs() {
    if (bobber) return;
    const g = new THREE.Group();
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: new THREE.Color('#e0473c').convertSRGBToLinear(), roughness: 0.5, emissive: new THREE.Color('#5a120c'), emissiveIntensity: 0.8 }));
    const bot = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: new THREE.Color('#f6f2e8').convertSRGBToLinear(), roughness: 0.5 }));
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 5), new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffd166').convertSRGBToLinear(), emissive: new THREE.Color('#6b4a00') }));
    stem.position.y = 0.14; const tipBall = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffd166').convertSRGBToLinear(), emissive: new THREE.Color('#8a5a00'), emissiveIntensity: 2 }));
    tipBall.position.y = 0.24; g.add(tipBall);
    g.scale.setScalar(1.25);
    g.add(top, bot, stem);
    g.visible = false;
    scene.add(g);
    bobber = g;
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    fishLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: new THREE.Color('#f5f5f0'), transparent: true, opacity: 0.85 }));
    fishLine.frustumCulled = false;
    fishLine.visible = false;
    scene.add(fishLine);
    // 잡은 물고기 (점프 모션용)
    fishMesh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshStandardMaterial({ color: new THREE.Color('#7fb7d9').convertSRGBToLinear(), roughness: 0.4, metalness: 0.3 }));
    body.scale.set(2.0, 0.8, 0.6);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.2, 4), new THREE.MeshStandardMaterial({ color: new THREE.Color('#5c97bd').convertSRGBToLinear() }));
    tail.rotation.z = Math.PI / 2; tail.position.x = -0.38; tail.scale.set(1, 0.5, 0.4);
    fishMesh.add(body, tail);
    fishMesh.visible = false;
    scene.add(fishMesh);
  }

  function dockSpotOk() {
    return Math.abs(player.pos.x - W.DOCK.x) < 1.15 && player.pos.z > W.DOCK.z0 + 1.0 && player.pos.z < W.DOCK.z1;
  }

  G.startFishing = function () {
    if (state.valley || state.nap) return;
    if (state.fishing) {
      const f = state.fishing;
      if (f.phase === 'bite') { pullFish(); return; }
      if (f.phase === 'result') { endFishing(false); return; }
      if (f.phase === 'cast' || f.phase === 'wait') { endFishing(true); return; }
      return;
    }
    if (state.roast || state.throwing || state.sprinkling) return;
    ensureFishingObjs();
    if (!dockSpotOk()) {
      state.pendingFish = true;
      player.dest = { x: 0.0, z: 20.7 };
      spawnRipple(0, W.groundHeight(0, 20.7) + 0.06, 20.7, 0.9);
      UI().toast('🎣 부두 끝으로 걸어갑니다…', 1700);
      return;
    }
    startCast();
  };

  function startCast() {
    ensureFishingObjs();
    state.pendingFish = false;
    player.dest = null;
    // 부두 끝 자리로 정렬
    player.pos.x = U.damp(player.pos.x, W.DOCK.x, 1, 1); // 즉시
    player.pos.x = 0.0; player.pos.z = 20.55;
    player.facing = 0.0;
    if (state.view === 'first') player.yaw = 0; // 정면(호수 +z? first-person forward = (-sin yaw, -cos yaw) → yaw=π 가 +z 봄)
    if (state.view === 'first') player.yaw = Math.PI;
    state.fishing = { phase: 'cast', t: 0, wait: 0, biteT: 0, fish: null, bobberFrom: new THREE.Vector3(), bobberTo: new THREE.Vector3(W.FISH_SPOT.x, 0.085, W.FISH_SPOT.z), castRelease: false, resultT: 0 };
    if (state.view === 'third') player.distTarget = Math.max(player.distTarget || player.dist, 8.8);
    player.rig.showProp('rod');
    player.rig.setAction('fishCast', 1.1);
    BI.Audio.sfx.cast();
    UI().setFishButton('거두기', true);
  }

  function castRelease() {
    const f = state.fishing;
    if (!f || f.castRelease) return;
    f.castRelease = true;
    f.phase = 'wait';
    f.t = 0;
    f.wait = 1.5 + Math.random() * 2.6;
    f.bobberFrom.copy(getRodTipWorld());
    bobber.visible = true;
    fishLine.visible = true;
    player.rig.setAction('fishHold', Infinity);
    BI.Audio.sfx.splash();
  }

  function updateFishing(dt, time) {
    const f = state.fishing;
    if (!f) { if (bobber) { bobber.visible = false; fishLine.visible = false; } return; }
    f.t += dt;
    if (f.phase === 'cast') {
      if (f.t >= 0.64) {
        // 낚싯바늘이 날아가는 구간 (0.55s) — 편하게 wait 상태에서 0.55s 낙하로 처리
        castRelease();
        f.t = -0.55; // 낙하 시간 동안 음수 → bobber 비행
        bobber.visible = true; fishLine.visible = true;
      }
    }
    if (f.phase === 'wait' && !f.castRelease) {
      // 아직 캐스팅 동작 중
    }
    // bobber 위치
    if (bobber && bobber.visible) {
      if (f.t < 0) {
        const k = 1 + f.t / 0.55; // 0..1
        bobber.position.lerpVectors(f.bobberFrom, f.bobberTo, k);
        bobber.position.y = U.lerp(f.bobberFrom.y, f.bobberTo.y, k) + Math.sin(k * Math.PI) * 0.9;
      } else {
        const dip = f.phase === 'bite' ? Math.sin(time * 18) * 0.05 - 0.035 : Math.sin(time * 2.6) * 0.02;
        bobber.position.set(f.bobberTo.x + (f.phase === 'bite' ? Math.sin(time * 22) * 0.05 : 0), f.bobberTo.y + dip, f.bobberTo.z);
        bobber.rotation.z = f.phase === 'bite' ? Math.sin(time * 20) * 0.3 : Math.sin(time * 2.2) * 0.08;
      }
      // 낚싯줄
      const tip = getRodTipWorld(tmpV2);
      const arr = fishLine.geometry.attributes.position.array;
      arr[0] = tip.x; arr[1] = tip.y; arr[2] = tip.z;
      arr[3] = bobber.position.x; arr[4] = bobber.position.y + 0.05; arr[5] = bobber.position.z;
      fishLine.geometry.attributes.position.needsUpdate = true;
    }
    if (f.phase === 'wait' && f.t >= f.wait) {
      f.phase = 'bite'; f.biteT = 0;
      BI.Audio.sfx.bite();
      UI().bubble(bobber.position.clone().add(new THREE.Vector3(0, 0.75, 0)), '❗', 'bite', 3.6);
      UI().setFishButton('🎣 당기기!', true, true);
      player.rig.setAction('fishHold', Infinity); // 잔떨림
    } else if (f.phase === 'bite') {
      f.biteT += dt;
      if (f.biteT > 3.6) {
        // 놓침
        UI().toast('🐟 아쉽게 놓쳤어요!', 1800);
        BI.Audio.sfx.miss();
        f.phase = 'result'; f.resultT = 0.9;
        bobber.visible = false; fishLine.visible = false;
        player.rig.setAction('shrug', 1.5);
        player.rig.showProp(null);
        UI().setFishButton('낚시', false);
      }
    } else if (f.phase === 'result') {
      f.resultT -= dt;
      if (f.resultT <= 0) endFishing(false);
    } else if (f.phase === 'pull') {
      // 랜딩 연출
      f.pullT += dt;
      if (fishMesh && fishMesh.visible) {
        const k = U.clamp(f.pullT / 0.75, 0, 1);
        const handPos = player.rig.handWorld(tmpV);
        fishMesh.position.lerpVectors(f.pullFrom, tmpV2.set(handPos.x, handPos.y + 0.25, handPos.z), k);
        fishMesh.position.y += Math.sin(k * Math.PI) * 1.15;
        fishMesh.rotation.z = Math.sin(k * 14) * 0.5;
        fishMesh.rotation.y = player.facing + 1.57;
        fishMesh.scale.setScalar(1.1 - k * 0.5);
      }
      if (f.pullT >= 0.95 && !f.landed) {
        f.landed = true;
        fishMesh.visible = false;
        player.rig.setAction('cheer', 2.3);
        player.rig.showProp(null);
        giveCatch(f.fish);
        f.phase = 'result'; f.resultT = 2.0;
        UI().setFishButton('낚시', false);
      }
      if (f.landed) { f.resultT -= dt; if (f.resultT <= 0) endFishing(false); }
    }
  }

  function getRodTipWorld(out) {
    if (state.view === 'first' && vm.visible) {
      vmRodTip.getWorldPosition(out);
      return out;
    }
    return player.rig.rodTipWorld(out);
  }

  function pullFish() {
    const f = state.fishing;
    if (!f || f.phase !== 'bite') return;
    f.phase = 'pull'; f.pullT = 0; f.landed = false;
    f.fish = pickFish();
    BI.Audio.sfx.catch();
    BI.Audio.sfx.splash();
    player.rig.setAction('fishPull', 1.4);
    f.pullFrom = bobber.position.clone();
    bobber.visible = false; fishLine.visible = false;
    if (fishMesh) {
      fishMesh.visible = true;
      // 물고기 색
      let col = '#7fb7d9';
      if (f.fish.id === 'boot') col = '#6b5b4b';
      else if (f.fish.id === 'gold') col = '#ffd166';
      else if (f.fish.id === 'yamame') col = '#e3846f';
      else if (f.fish.id === 'rainbow') col = '#8fd3c7';
      else if (f.fish.id === 'catfish') col = '#7a8a6a';
      else if (f.fish.id === 'carp') col = '#d98a4a';
      fishMesh.children[0].material.color.copy(new THREE.Color(col).convertSRGBToLinear());
      fishMesh.position.copy(f.pullFrom);
      fishMesh.position.y = 0.15;
      fishMesh.scale.setScalar(1.1);
    }
    // 물보라 (물결 링)
    for (let i = 0; i < 3; i++) spawnRipple(f.pullFrom.x, 0.045, f.pullFrom.z, 1.5 + i * 0.45);
  }

  function pickFish() {
    let total = 0;
    FISH_TABLE.forEach((f) => total += f.weight);
    let r = Math.random() * total;
    for (const f of FISH_TABLE) { r -= f.weight; if (r <= 0) return f; }
    return FISH_TABLE[0];
  }

  function giveCatch(fish) {
    const st = state.stats;
    const isNew = !st.caught[fish.id];
    st.caught[fish.id] = (st.caught[fish.id] | 0) + 1;
    st.totalCaught++;
    saveStats();
    UI().updateStats(st);
    let sizeTxt = '';
    if (fish.size[1] > 0) {
      const cm = Math.round(fish.size[0] + Math.random() * (fish.size[1] - fish.size[0]));
      sizeTxt = ` ${cm}cm`;
    }
    const count = Object.keys(st.caught).filter((k) => st.caught[k] > 0).length;
    UI().toast(`${isNew ? '🎉 새 도감! ' : '🎣 '}${fish.emoji} ${fish.name}${sizeTxt} 획득! (도감 ${count}/${FISH_TABLE.length})`, 3000);
    UI().bubble(player.rig.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.6, 0)), isNew ? '🎉' : '😋', 'emote', 2.2);
    if (state.view === 'third') player.rig.showProp(null);
  }

  function endFishing(cancelled) {
    const f = state.fishing;
    if (!f) return;
    if (cancelled) UI().toast('🎣 낚시를 접었어요', 1200);
    state.fishing = null;
    state.pendingFish = false;
    if (bobber) { bobber.visible = false; }
    if (fishLine) fishLine.visible = false;
    if (fishMesh) fishMesh.visible = false;
    player.rig.clearAction();
    player.rig.showProp(null);
    UI().setFishButton('낚시', false);
  }

  // ── 해먹 낮잠 ───────────────────────────────────────────────
  G.toggleNap = function () {
    if (state.valley) return;
    if (state.nap) { wakeUp(); return; }
    if (state.roast || state.fishing || state.throwing || state.sprinkling) return;
    const d = Math.hypot(player.pos.x - W.HAMMOCK.x, player.pos.z - W.HAMMOCK.z);
    if (d > 4.6) {
      state.pendingNap = true;
      moveNear(W.HAMMOCK.x + 1.0, W.HAMMOCK.z + 1.0);
      UI().toast('😴 해먹으로 걸어갑니다…', 1700);
      return;
    }
    enterNap();
  };

  function enterNap() {
    state.pendingNap = false;
    state.nap = true;
    state.napK = 0;
    player.dest = null;
    player.speed = 0;
    player.napPos = player.pos.clone();
    player.napView = state.view;
    if (state.view === 'first') { vm.visible = false; player.rig.root.visible = true; }
    player.rig.clearAction();
    player.rig.showProp(null);
    const gy = W.HAMMOCK.y;
    // 해먹 천 중앙 높이: 로컬 0.64 → 월드 gy + 0.64
    player.rig.root.position.set(W.HAMMOCK.x + 0.74, gy + 0.66 + 0.24, W.HAMMOCK.z + 0.02);
    player.rig.root.rotation.set(0, 0, Math.PI / 2);
    player.rig.setAction('sleep', Infinity);
    BI.Audio.sfx.nap();
    UI().setNapBar(true);
    state.zzzT = 0;
  }

  function wakeUp() {
    state.nap = false;
    player.rig.clearAction();
    player.rig.root.rotation.set(0, player.facing, 0);
    const back = player.napPos || new THREE.Vector3(W.HAMMOCK.x + 1.0, 0, W.HAMMOCK.z + 1.1);
    player.pos.set(back.x, W.groundHeight(back.x, back.z), back.z);
    player.rig.root.position.set(player.pos.x, player.pos.y, player.pos.z);
    player.rig.root.visible = true;
    if (state.view === 'first') { vm.visible = true; }
    BI.Audio.sfx.wake();
    UI().setNapBar(false);
    UI().toast('☀️ 푹 잤다! 상쾌하다', 1800);
  }

  // ── 계곡 보기 ───────────────────────────────────────────────
  G.toggleValley = function () {
    if (state.nap) return;
    if (state.valley) {
      state.valley = false;
      UI().setValleyBar(false);
      UI().toast('🌄 불멍섬으로 돌아왔어요', 1600);
      return;
    }
    if (state.roast || state.fishing || state.throwing || state.sprinkling) return;
    state.valley = true;
    state.valleyK = 0;
    player.dest = null;
    player.speed = 0;
    vm.visible = false;
    UI().setValleyBar(true);
    UI().toast('🏞️ 계곡 힐링 시점 — 폭포와 물소리에 빠져보세요', 2200);
  };

  // ── 편지 ────────────────────────────────────────────────────
  G.openLetter = function () {
    state.stats.lettersRead++;
    saveStats();
    BI.Audio.sfx.letter();
    UI().openLetter();
  };

  // ── NPC ─────────────────────────────────────────────────────
  const NPC_DEFS = [
    { id: 'rube', name: '루비', hat: 'beanie', accent: '#d9433f', shirt: '#36548c', shirtDark: '#2a416f', pants: '#4a4a55', hair: '#4a2e20', skin: '#f9d2ad', home: { x: -5.0, z: -0.8 }, seat: { x: -2.15, z: -1.55 }, seatFace: 2.8, firstPlan: 'roast', startWalk: true, emoji: '🧣' },
    { id: 'haneul', name: '하늘', hat: 'cap', accent: '#6fc0ff', shirt: '#f2f2ee', shirtDark: '#d9d9d2', pants: '#6d8fb0', hair: '#2b2420', skin: '#f3c39a', home: { x: 2.6, z: 12.4 }, seat: { x: 1.55, z: 2.2 }, seatFace: 3.1, firstPlan: 'log', startWalk: false, timer: 4.5, emoji: '🧢' },
    { id: 'norang', name: '노랑', hat: 'hood', accent: '#f4c73f', shirt: '#f2c33d', shirtDark: '#d9a726', pants: '#7a5a3f', hair: '#513421', skin: '#f7cca4', home: { x: 6.6, z: 1.6 }, seat: { x: 2.2, z: -1.65 }, seatFace: -2.5, firstPlan: 'aurora', startWalk: false, timer: 9.0, emoji: '💛' }
  ];

  function buildNPCs() {
    npcs = [];
    NPC_DEFS.forEach((d, i) => {
      const rig = CH.create({ id: d.id, name: d.name, hat: d.hat, skin: d.skin, shirt: d.shirt, shirtDark: d.shirtDark, pants: d.pants, hair: d.hair, accent: d.accent });
      scene.add(rig.root);
      const gy = W.groundHeight(d.home.x, d.home.z);
      rig.root.position.set(d.home.x, gy, d.home.z);
      const npc = {
        id: d.id, name: d.name, emoji: d.emoji, rig: rig,
        pos: new THREE.Vector3(d.home.x, 0, d.home.z), y: gy,
        facing: Math.atan2(W.CAMP.x - d.home.x, W.CAMP.z - d.home.z),
        home: d.home, seat: d.seat, seatFace: d.seatFace,
        state: 'idle', timer: d.timer != null ? d.timer : 1.5, planQueue: [d.firstPlan], plan: null, planT: 0, roastP: 0, roastTarget: 0, roastType: 'potato', released: false, emitted: false,
        speed: 0, idleEmote: 0
      };
      if (d.startWalk) { npc.state = 'walkToFire'; npc.speed = 2.6; }
      npcs.push(npc);
    });
  }

  function npcWalk(npc, dest, dt, spd) {
    const dx = dest.x - npc.pos.x, dz = dest.z - npc.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.12) { npc.speed = U.damp(npc.speed, 0, 12, dt); return true; }
    const step = Math.min(dist, spd * dt);
    const nx = npc.pos.x + dx / dist * step, nz = npc.pos.z + dz / dist * step;
    if (canStandAt(nx, nz, true)) { npc.pos.x = nx; npc.pos.z = nz; }
    else {
      // 살짝 우회
      const side = Math.sin(npc.pos.x * 3.1 + npc.pos.z) > 0 ? 1 : -1;
      const px = npc.pos.x + (-dz / dist) * side * step, pz = npc.pos.z + (dx / dist) * side * step;
      if (canStandAt(px, pz, true)) { npc.pos.x = px; npc.pos.z = pz; }
    }
    npc.faceTarget = Math.atan2(dx, dz);
    npc.speed = U.damp(npc.speed, spd, 8, dt);
    return false;
  }

  function npcStartPlan(npc) {
    const plan = npc.planQueue.length ? npc.planQueue.shift() : (['roast', 'roast', 'log', 'aurora'][Math.floor(Math.random() * 4)]);
    npc.plan = plan;
    npc.planT = 0;
    npc.released = false; npc.emitted = false;
    const rig = npc.rig;
    const face = Math.atan2(W.CAMP.x - npc.pos.x, W.CAMP.z - npc.pos.z);
    npc.faceTarget = face;
    npc.facing = U.dampAngle(npc.facing, face, 8, 1);
    if (plan === 'roast') {
      const type = ['potato', 'marsh', 'pork'][Math.floor(Math.random() * 3)];
      npc.roastType = type; npc.roastP = 0;
      const burn = Math.random() < 0.28;
      const total = ROAST[type].time;
      npc.roastTarget = burn ? 103 + Math.random() * 6 : 76 + Math.random() * 13;
      npc.roastDur = total * npc.roastTarget / 100;
      rig.setSkewer(type); rig.setFoodProgress(0); rig.showProp('skewer');
      rig.setAction('roast', Infinity);
    } else if (plan === 'log') {
      rig.showProp('log');
      rig.setAction('throwLog', 1.5);
      BI.Audio.sfx.whoosh();
    } else if (plan === 'aurora') {
      rig.showProp(null);
      rig.setAction('sprinkle', 1.95);
    }
  }

  function npcEmote(npc, pos, text, dur) {
    UI().bubble(new THREE.Vector3(pos.x, npc.y + 2.25, pos.z), text, 'emote', dur || 1.8);
  }

  function updateNPCs(dt, time) {
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i], rig = npc.rig;
      let moveSpeed = 0;
      if (npc.state === 'idle') {
        npc.speed = U.damp(npc.speed, 0, 10, dt);
        npc.timer -= dt;
        if (Math.random() < dt * 0.08 && !rig.action) rig.setAction('wave', 1.65);
        if (npc.timer <= 0) {
          npc.state = 'walkToFire';
          UI().bubble(new THREE.Vector3(npc.pos.x, npc.y + 2.2, npc.pos.z), npc.planQueue[0] === 'log' ? '🪵' : npc.planQueue[0] === 'aurora' ? '✨' : '🍢', 'emote', 1.5);
        }
      } else if (npc.state === 'walkToFire') {
        const arrived = npcWalk(npc, npc.seat, dt, 2.5);
        moveSpeed = npc.speed;
        if (arrived) {
          npc.state = 'atFire';
          npc.faceTarget = npc.seatFace;
          npcStartPlan(npc);
        }
      } else if (npc.state === 'atFire') {
        npc.speed = U.damp(npc.speed, 0, 10, dt);
        npc.faceTarget = Math.atan2(W.CAMP.x - npc.pos.x, W.CAMP.z - npc.pos.z);
        if (npc.plan === 'roast') {
          npc.roastP = Math.min(115, npc.roastP + dt / ROAST[npc.roastType].time * 100);
          rig.setFoodProgress(npc.roastP);
          if (npc.roastP >= npc.roastTarget + (npc.roastTarget > 100 ? 8 : 0)) {
            const perfect = npc.roastTarget <= 90;
            finishRoast(perfect ? 'perfect' : 'burnt', npc.roastType, npc.roastP, rig, true, npc);
            npcEmote(npc, npc.pos, perfect ? '😋' : '🖤', 2.2);
            if (perfect) rig.setAction('clap', 1.85);
            // 주변 친구들 반응
            for (let j = 0; j < npcs.length; j++) {
              if (j === i) continue;
              const o = npcs[j];
              const d2 = Math.hypot(o.pos.x - npc.pos.x, o.pos.z - npc.pos.z);
              if (d2 < 9) {
                const txt = perfect ? '👏' : 'ㅋㅋㅋ';
                setTimeout(() => { if (npcs[j]) UI().bubble(new THREE.Vector3(o.pos.x, o.y + 2.25, o.pos.z), txt, 'emote', 2.0); }, 300 + Math.random() * 500);
              }
            }
            npc.plan = 'done'; npc.planT = 0;
          }
        } else if (npc.plan === 'log') {
          npc.planT += dt;
          const at = rig.action ? rig.action.t : 9;
          if (!npc.released && at >= 0.72) {
            npc.released = true;
            rig.showProp(null);
            const from = rig.handWorld(new THREE.Vector3());
            createProjectile('log', from, new THREE.Vector3(0, W.CAMP.y + 0.45, 0), 0.6);
          }
          if (npc.planT > 2.4) { npc.plan = 'done'; npc.planT = 0; }
        } else if (npc.plan === 'aurora') {
          npc.planT += dt;
          const at = rig.action ? rig.action.t : 9;
          if (!npc.emitted && at >= 0.42) {
            npc.emitted = true;
            F.addAurora();
            F.burst({ count: 40, x: 0, y: W.CAMP.y + 1.4, z: 0, vMin: 0.5, vMax: 2.6, up: 2.0, spread: 1.7, life: 1.3, size: 0.1, aurora: true, grav: -0.2 });
            BI.Audio.sfx.sparkle();
            npcEmote(npc, npc.pos, '✨', 1.8);
            // 다른 친구도 오로라 감탄
            for (let j = 0; j < npcs.length; j++) {
              if (j === i) continue;
              const o = npcs[j];
              setTimeout(() => { if (npcs[j]) UI().bubble(new THREE.Vector3(o.pos.x, o.y + 2.25, o.pos.z), '😮', 'emote', 1.8); }, 500);
            }
            UI().toast('✨ ' + npc.name + '가 오로라 가루를 뿌렸어요 — 신비로운 불꽃!', 2200);
          }
          if (npc.planT > 2.6) { npc.plan = 'done'; npc.planT = 0; }
        } else if (npc.plan === 'done') {
          npc.planT += dt;
          if (npc.planT > 1.5) {
            npc.state = 'walkHome';
            rig.clearAction();
            rig.showProp(null);
          }
        }
      } else if (npc.state === 'walkHome') {
        const arrived = npcWalk(npc, npc.home, dt, 2.4);
        moveSpeed = npc.speed;
        if (arrived) {
          npc.state = 'idle';
          npc.timer = 8 + Math.random() * 8;
          npc.faceTarget = Math.atan2(W.CAMP.x - npc.pos.x, W.CAMP.z - npc.pos.z);
        }
      }
      // 위치/방향 적용
      npc.y = U.damp(npc.y, W.groundHeight(npc.pos.x, npc.pos.z), 12, dt);
      rig.root.position.set(npc.pos.x, npc.y, npc.pos.z);
      if (npc.faceTarget != null) npc.facing = U.dampAngle(npc.facing, npc.faceTarget, 8, dt);
      rig.root.rotation.y = npc.facing;
      rig.update(dt, time, { speed: moveSpeed });
      // 카메라 바로 앞을 막지 않도록 아주 가까우면 숨김
      const dcx = npc.pos.x - camera.position.x, dcz = npc.pos.z - camera.position.z;
      const dcy = npc.y + 1 - camera.position.y;
      rig.root.visible = (dcx * dcx + dcz * dcz + dcy * dcy) > 1.3;
    }
  }

  // ── 메인 업데이트 ───────────────────────────────────────────
  function updatePlayer(dt, time) {
    const p = player;
    // 입력
    let ix = 0, iy = 0;
    if (p.joy.active) { ix = p.joy.x; iy = p.joy.y; }
    const k = p.keys;
    if (k['KeyW'] || k['ArrowUp']) iy += 1;
    if (k['KeyS'] || k['ArrowDown']) iy -= 1;
    if (k['KeyA'] || k['ArrowLeft']) ix -= 1;
    if (k['KeyD'] || k['ArrowRight']) ix += 1;
    const inputLen = Math.min(1, Math.hypot(ix, iy));

    const locked = isBusy() || state.busyLock > 0;
    if (locked) { p.dest = null; }

    let moveX = 0, moveZ = 0, wantSpeed = 0;
    if (!locked && inputLen > 0.08) {
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      moveX = fx * iy + rx * ix; moveZ = fz * iy + rz * ix;
      const ml = Math.hypot(moveX, moveZ);
      if (ml > 0.001) { moveX /= ml; moveZ /= ml; }
      wantSpeed = 3.65 * Math.min(1, inputLen);
      p.dest = null;
      p.pendingCancel = true;
    } else if (!locked && p.dest) {
      const dx = p.dest.x - p.pos.x, dz = p.dest.z - p.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.16) { p.dest = null; }
      else {
        moveX = dx / dist; moveZ = dz / dist;
        wantSpeed = 3.65 * (dist < 0.9 ? Math.max(0.35, dist / 0.9) : 1);
      }
    }

    p.speed = U.damp(p.speed, wantSpeed, 9, dt);
    if (p.speed > 0.02 && (moveX !== 0 || moveZ !== 0)) {
      p.moveDir.set(moveX, moveZ);
      const nx = p.pos.x + moveX * p.speed * dt, nz = p.pos.z + moveZ * p.speed * dt;
      const ignFire = false;
      if (canStandAt(nx, nz, ignFire)) { p.pos.x = nx; p.pos.z = nz; }
      else if (canStandAt(nx, p.pos.z, ignFire)) { p.pos.x = nx; }
      else if (canStandAt(p.pos.x, nz, ignFire)) { p.pos.z = nz; }
      else { p.speed *= 0.5; }
      if (state.view === 'third') {
        const tf = Math.atan2(moveX, moveZ);
        p.facing = U.dampAngle(p.facing, tf, 11, dt);
      }
      // 발걸음 소리 대신 작은 파동 (가끔)
      p.stepAcc += p.speed * dt;
      if (p.stepAcc > 1.4) { p.stepAcc = 0; if (state.view === 'third') spawnRipple(p.pos.x, W.groundHeight(p.pos.x, p.pos.z) + 0.04, p.pos.z, 0.32); }
    }
    if (p.faceTarget != null && state.view === 'third' && wantSpeed === 0 && !state.nap) {
      p.facing = U.dampAngle(p.facing, p.faceTarget, 9, dt);
    }

    // 지면 높이
    if (!state.nap) {
      const gy = W.groundHeight(p.pos.x, p.pos.z);
      p.pos.y = U.damp(p.pos.y, gy, 14, dt);
      p.rig.root.position.set(p.pos.x, p.pos.y, p.pos.z);
      p.rig.root.rotation.set(0, p.facing, 0);
    }
    // 도착 트리거 (부두 자동 낚시 / 해먹 자동 낮잠)
    if (state.pendingFish && dockSpotOk() && Math.hypot(p.pos.x - W.DOCK.x, p.pos.z - 20.7) < 0.7) { state.pendingFish = false; startCast(); }
    if (state.pendingNap && Math.hypot(p.pos.x - W.HAMMOCK.x, p.pos.z - W.HAMMOCK.z) < 4.4 && !state.nap) enterNap();

    // 1인칭 시선 yaw (3인칭 카메라는 별도 yaw 유지)
    // (yaw 하나로 공유)

    // 굽기 진행
    if (state.roast) {
      state.roast.t += dt;
      state.roast.p = Math.min(116, state.roast.p + dt / ROAST[state.roast.type].time * 100);
      player.rig.setFoodProgress(state.roast.p);
      if (state.view === 'first') vmTintFood(state.roast.p);
      UI().roastUI(state.roast.type, state.roast.p);
      if (state.roast.p >= 115.5) {
        const type = state.roast.type; const pr = state.roast.p;
        state.roast = null;
        finishRoast('burnt', type, pr, player.rig, false);
      }
    }
    if (state.eating > 0) state.eating -= dt;
    if (state.vmEating > 0) state.vmEating = Math.max(0, state.vmEating - dt);

    // 장작 던지기
    if (state.throwing) {
      state.throwing.t += dt;
      const t = state.throwing.t;
      if (!state.throwing.released && t >= 0.72) {
        state.throwing.released = true;
        player.rig.showProp(null);
        const from = player.rig.handWorld(new THREE.Vector3());
        createProjectile('log', from, new THREE.Vector3(0, W.CAMP.y + 0.45, 0), 0.58);
      }
      if (t >= 1.5) state.throwing = null;
    }
    // 오로라 가루
    if (state.sprinkling) {
      state.sprinkling.t += dt;
      const t = state.sprinkling.t;
      if (!state.sprinkling.emitted && t >= 0.45) {
        state.sprinkling.emitted = true;
        F.addAurora();
        const hw = player.rig.handWorld(new THREE.Vector3());
        F.burst({ count: 70, x: hw.x, y: hw.y, z: hw.z, vMin: 0.5, vMax: 3.0, up: 1.4, spread: 1.4, life: 1.4, size: 0.1, aurora: true, grav: -0.15 });
        F.burst({ count: 50, x: 0, y: W.CAMP.y + 1.2, z: 0, vMin: 0.5, vMax: 2.8, up: 2.2, spread: 1.8, life: 1.4, size: 0.11, aurora: true, grav: -0.25 });
        BI.Audio.sfx.sparkle();
        UI().toast('✨ 오로라 가루! 12초 동안 신비로운 불꽃이 타올라요', 2400);
        UI().bubble(player.rig.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.6, 0)), '✨', 'emote', 1.8);
      }
      if (t >= 1.95) state.sprinkling = null;
    }
    // 1인칭 가루 뿌리기: 발사 위치를 카메라 앞으로 보정하는 파티클도 추가
    if (state.sprinkling && state.sprinkling.emitted && state.view === 'first' && Math.random() < dt * 28) {
      const dir = new THREE.Vector3(-Math.sin(player.yaw) * Math.cos(player.firstPitch), Math.sin(player.firstPitch), -Math.cos(player.yaw) * Math.cos(player.firstPitch));
      const o = camera.position.clone().addScaledVector(dir, 1.5).add(new THREE.Vector3(Math.sin(time * 8) * 0.3, 0.25 + Math.sin(time * 6) * 0.15, 0));
      F.burst({ count: 2, x: o.x, y: o.y, z: o.z, vMin: 0.2, vMax: 1.2, up: 0.6, spread: 1.3, life: 1.1, size: 0.085, aurora: true, grav: -0.1 });
    }

    // 리그 업데이트
    if (!state.nap) {
      p.rig.update(dt, time, { speed: p.speed });
    } else {
      p.rig.update(dt, time, { speed: 0 });
      // 해먹 흔들림 살짝
      p.rig.root.position.y = W.HAMMOCK.y + 0.66 + 0.24 + Math.sin(time * 0.9) * 0.012;
      p.rig.root.rotation.z = Math.PI / 2 + Math.sin(time * 0.9) * 0.02;
      state.zzzT -= dt;
      if (state.zzzT <= 0) {
        state.zzzT = 1.5;
        const headPos = new THREE.Vector3(W.HAMMOCK.x - 0.35 + Math.random() * 0.3, W.HAMMOCK.y + 1.55, W.HAMMOCK.z);
        UI().bubble(headPos, 'Zzz', 'zzz', 2.4);
      }
    }

    // 1인칭 뷰모델 자세
    updateViewModel(dt, time);
  }

  function updateViewModel(dt, time) {
    const show = state.view === 'first' && !state.nap && !state.valley;
    vm.visible = show;
    if (!show) return;
    const p = player;
    const t = time;
    const bobX = Math.sin(p.rig.phase) * 0.022 * p.rig.moveBlend;
    const bobY = Math.abs(Math.cos(p.rig.phase)) * 0.03 * p.rig.moveBlend + Math.sin(t * 1.8) * 0.006;

    // 기본 위치
    let R = { x: 0.37, y: -0.38, z: -0.72, rx: -0.25, ry: -0.2, rz: 0.12 };
    let L = { x: -0.37, y: -0.38, z: -0.72, rx: -0.25, ry: 0.2, rz: -0.12 };
    let lam = 13;

    if (state.roast) {
      const intro = U.smoothstep(0, 0.6, state.roast.t);
      const sway = Math.sin(state.roast.t * 7.5) * 0.02;
      R = {
        x: U.lerp(R.x, 0.06 + sway, intro), y: U.lerp(R.y, -0.09 + Math.sin(state.roast.t * 7.5 + 1) * 0.012, intro), z: U.lerp(R.z, -0.88, intro),
        rx: U.lerp(R.rx, 0.26, intro), ry: U.lerp(R.ry, -0.12, intro), rz: U.lerp(R.rz, -0.1 + sway, intro)
      };
      L = { x: -0.24, y: -0.36, z: -0.74, rx: -0.1, ry: 0.5, rz: -0.3 };
      vmSkewer.visible = true; vmLog.visible = false; vmRod.visible = false;
    } else if (state.vmEating > 0) {
      const k = U.clamp(state.vmEating / 1.6, 0, 1);
      // 입으로 당겼다가 내리기
      R = { x: 0.05, y: -0.26 + Math.sin((1.6 - state.vmEating) * 16) * 0.01, z: -0.56, rx: 0.8, ry: -0.35, rz: 0.15 };
      vmSkewer.visible = k > 0.15 && state.vmEatOutcome === 'perfect';
      if (state.vmEating <= 0.02) vmSkewer.visible = false;
    } else if (state.throwing) {
      const at = state.throwing.t;
      if (at < 0.6) {
        const k = U.smoothstep(0, 0.55, at);
        R = { x: U.lerp(0.37, 0.46, k), y: U.lerp(-0.42, -0.08, k), z: U.lerp(-0.68, -0.52, k), rx: U.lerp(-0.25, -0.9, k), ry: U.lerp(-0.2, -0.5, k), rz: U.lerp(0.12, 0.55, k) };
      } else {
        const k = U.smoothstep(0.58, 0.8, at);
        R = { x: U.lerp(0.46, 0.06, k), y: U.lerp(-0.08, -0.18, k), z: U.lerp(-0.52, -0.98, k), rx: U.lerp(-0.9, 0.3, k), ry: U.lerp(-0.5, -0.1, k), rz: U.lerp(0.55, -0.15, k) };
      }
      vmLog.visible = at < 0.72; vmSkewer.visible = false; vmRod.visible = false;
      lam = 20;
      L = { x: -0.3, y: -0.3, z: -0.7, rx: -0.6, ry: 0.4, rz: -0.4 };
    } else if (state.sprinkling) {
      const k = Math.min(1, state.sprinkling.t / 0.3);
      R = { x: U.lerp(0.34, 0.04, k) + Math.sin(state.sprinkling.t * 8.2) * 0.22 * k, y: -0.05, z: -0.98, rx: -0.42, ry: 0.0, rz: Math.sin(state.sprinkling.t * 8.2) * 0.25 };
      L = { x: -0.3, y: -0.32, z: -0.68, rx: -0.25, ry: 0.45, rz: -0.35 };
      vmSkewer.visible = false; vmLog.visible = false; vmRod.visible = false;
    } else if (state.fishing) {
      const f = state.fishing;
      if (f.phase === 'cast') {
        const at = f.t;
        if (at < 0.45) {
          const k = U.smoothstep(0, 0.42, at);
          R = { x: U.lerp(0.34, 0.46, k), y: U.lerp(-0.42, -0.1, k), z: U.lerp(-0.68, -0.52, k), rx: U.lerp(-0.25, -1.0, k), ry: -0.35, rz: U.lerp(0.1, 0.45, k) };
        } else {
          const k = U.smoothstep(0.44, 0.66, at);
          R = { x: U.lerp(0.46, 0.1, k), y: U.lerp(-0.1, -0.2, k), z: U.lerp(-0.52, -0.96, k), rx: U.lerp(-1.0, 0.25, k), ry: -0.2, rz: U.lerp(0.45, 0.05, k) };
        }
        lam = 18;
      } else if (f.phase === 'pull') {
        const k = U.smoothstep(0, 0.3, f.pullT);
        R = { x: 0.2, y: U.lerp(-0.3, 0.0, k), z: U.lerp(-0.8, -0.65, k), rx: U.lerp(0.3, -0.55, k), ry: -0.22, rz: 0.12 };
        lam = 18;
      } else {
        const bite = f.phase === 'bite' ? Math.sin(time * 24) * 0.02 : 0;
        R = { x: 0.28 + bite, y: -0.3 + Math.sin(time * 1.8) * 0.008, z: -0.8, rx: 0.3, ry: -0.25, rz: 0.16 };
      }
      L = { x: -0.3, y: -0.28, z: -0.72, rx: -0.35, ry: 0.4, rz: -0.2 };
      vmRod.visible = true; vmSkewer.visible = false; vmLog.visible = false;
      const tip = getRodTipWorld(tmpV);
      if (f.state !== 'pull' && f.phase !== 'pull') f.rodTipHint = tip;
    } else {
      vmSkewer.visible = false; vmLog.visible = false; vmRod.visible = false;
    }

    // 손 보간
    const cR = vmHandR.position, cL = vmHandL.position;
    cR.x = U.damp(cR.x, R.x + bobX, lam, dt); cR.y = U.damp(cR.y, R.y + bobY, lam, dt); cR.z = U.damp(cR.z, R.z, lam, dt);
    vmHandR.rotation.x = U.damp(vmHandR.rotation.x, R.rx, lam, dt);
    vmHandR.rotation.y = U.damp(vmHandR.rotation.y, R.ry, lam, dt);
    vmHandR.rotation.z = U.damp(vmHandR.rotation.z, R.rz, lam, dt);
    cL.x = U.damp(cL.x, L.x - bobX, lam, dt); cL.y = U.damp(cL.y, L.y + bobY, lam, dt); cL.z = U.damp(cL.z, L.z, lam, dt);
    vmHandL.rotation.x = U.damp(vmHandL.rotation.x, L.rx, lam, dt);
    vmHandL.rotation.y = U.damp(vmHandL.rotation.y, L.ry, lam, dt);
    vmHandL.rotation.z = U.damp(vmHandL.rotation.z, L.rz, lam, dt);
  }

  // ── 초기화 ──────────────────────────────────────────────────
  G.init = function (scn, cam, rnd) {
    scene = scn; camera = cam; renderer = rnd; canvas = rnd.domElement;
    loadStats();
    buildObstacles();
    buildViewModel();

    // 플레이어 캐릭터
    const rig = CH.create({ id: 'player', name: '나', hat: 'straw', skin: '#f6c9a1', shirt: '#4f9f7a', shirtDark: '#3d8262', pants: '#3f5d7a', shoes: '#6b4a35', hair: '#3a2a1e', accent: '#d2554a' });
    player.rig = rig;
    scene.add(rig.root);
    player.pos.set(W.SPAWN.x, W.groundHeight(W.SPAWN.x, W.SPAWN.z), W.SPAWN.z);
    rig.root.position.copy(player.pos);
    rig.root.rotation.y = player.facing;
    rig.onStep = function () { };

    buildNPCs();
    setupPointer();
    state.napK = 0;

    UI().updateStats(state.stats);
    UI().setViewLabel(state.view);
    UI().setFishButton('낚시', false);

    // 디버그/검증용 API
    window.__GAME__ = {
      state: state, player: player, npcs: npcs, W: W, F: F, P: P,
      G: G, camera: camera, vm: function () { return vm; },
      teleport: function (x, z) { player.pos.set(x, W.groundHeight(x, z), z); player.dest = null; },
      setPhase: function (v, instant) { if (BI.App && BI.App.setPhase) BI.App.setPhase(v, instant !== false); }
    };
  };

  G.update = function (dt, time) {
    currentTime = time;
    if (state.busyLock > 0) state.busyLock -= dt;
    updatePlayer(dt, time);
    updateNPCs(dt, time);
    updateFishing(dt, time);
    updateProjectiles(dt);
    // 파동 링
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.life += dt;
      if (r.life < 0) { r.mesh.visible = false; continue; }
      r.mesh.visible = true;
      const k = r.life / r.max;
      if (k >= 1) { scene.remove(r.mesh); r.mat.dispose(); ripples.splice(i, 1); continue; }
      const sc = (0.35 + k * 2.3) * r.scale;
      r.mesh.scale.setScalar(sc);
      r.mat.opacity = (1 - k) * 0.75 * (r.life < 0.1 ? r.life / 0.1 : 1);
    }
    // 오디오 장면 반영
    BI.Audio.setScene(BI.App ? BI.App.params.night : 0, 1 + F.state.flare * 1.6, state.valley ? 1 : 0.35);
    BI.Audio.update(dt);
    updateCamera(dt, time);
  };
})();
