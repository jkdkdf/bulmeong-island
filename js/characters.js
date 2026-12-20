/* 불멍섬 · 캐릭터 (관절 리깅, 걷기·굽기·던지기·가루·낚시·납작 모션) */
(function () {
  'use strict';
  const BI = window.BI, U = BI.U;
  const CH = (BI.Characters = {});

  function C(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  function mat(hex, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: C(hex), roughness: 0.82, metalness: 0 }, o || {})); }
  function sphere(r, color, sx, sy, sz, seg) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg || 16, seg ? Math.max(8, seg - 4) : 12), typeof color === 'string' ? mat(color) : color);
    if (sx) m.scale.set(sx, sy, sz);
    m.castShadow = true;
    return m;
  }

  // ── 음식 모델 (3인칭 꼬치 & 1인칭 뷰모델 공용) ─────────────
  const FOOD_DEF = {
    potato: { raw: '#b3576b', done: '#dd9a44', burnt: '#2a1d18' },
    marsh: { raw: '#fff6e8', done: '#e3a552', burnt: '#2a211c' },
    pork: { raw: '#f0898f', done: '#b95c2c', burnt: '#241a16' }
  };
  CH.FOOD_DEF = FOOD_DEF;

  CH.makeFood = function (type) {
    const g = new THREE.Group();
    const mats = [];
    function one(hex) {
      const m = new THREE.MeshStandardMaterial({ color: C(hex), roughness: 0.7 });
      mats.push({ m: m, raw: C(FOOD_DEF[type].raw), done: C(FOOD_DEF[type].done), burnt: C(FOOD_DEF[type].burnt) });
      return m;
    }
    if (type === 'potato') {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 9), one('#b3576b'));
      m.scale.set(0.82, 1.45, 0.82);
      m.castShadow = true; g.add(m);
      // 군고구마 갈라진 틈
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.24, 0.02), new THREE.MeshStandardMaterial({ color: C('#ffd98a'), roughness: 0.6 }));
      c1.position.set(0.1, 0.02, 0.09); c1.rotation.z = 0.3; g.add(c1);
    } else if (type === 'marsh') {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.28, 12), one('#fff6e8'));
      m.castShadow = true; g.add(m);
      const capT = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mats[0].m);
      capT.position.y = 0.14; g.add(capT);
      const capB = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mats[0].m);
      capB.position.y = -0.14; g.add(capB);
    } else {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.085), one('#f0898f'));
      m.castShadow = true; g.add(m);
      for (let i = 0; i < 3; i++) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.045, 0.095), new THREE.MeshStandardMaterial({ color: C('#ffe4d2'), roughness: 0.7 }));
        stripe.position.y = -0.1 + i * 0.1; g.add(stripe);
      }
    }
    return { group: g, mats: mats };
  };

  CH.tintFood = function (food, p) {
    // p: 0..115 (%)
    for (let i = 0; i < food.mats.length; i++) {
      const f = food.mats[i];
      if (p <= 100) {
        const k = U.smoothstep(35, 92, p);
        f.m.color.copy(f.raw).lerp(f.done, k);
        f.m.color.lerp(new THREE.Color(0.16, 0.1, 0.07), U.smoothstep(92, 100, p) * 0.35);
      } else {
        const k = U.smoothstep(100, 112, p);
        f.m.color.copy(f.done).lerp(new THREE.Color(0.16, 0.1, 0.07), 0.35).lerp(f.burnt, k);
      }
    }
  };

  // ── 캐릭터 리그 ─────────────────────────────────────────────
  const HATS = ['straw', 'beanie', 'cap', 'hood'];

  function CharacterRig(opts) {
    const o = Object.assign({
      id: 'camper', name: '나', hat: 'straw', skin: '#f6c9a1', shirt: '#4f9f7a', shirtDark: '#3d8262',
      pants: '#3f5d7a', shoes: '#6b4a35', hair: '#3a2a1e', accent: '#d2554a', scale: 0.98
    }, opts || {});
    this.opts = o;
    const root = new THREE.Group();
    this.root = root;
    root.scale.setScalar(o.scale);

    const body = new THREE.Group();
    this.body = body;
    root.add(body);

    // 다리
    const legGeo = new THREE.CylinderGeometry(0.085, 0.105, 0.55, 9);
    legGeo.translate(0, -0.275, 0);
    function makeLeg(sx) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 0.64, 0);
      const leg = new THREE.Mesh(legGeo, mat(o.pants));
      leg.castShadow = true;
      pivot.add(leg);
      const shoe = sphere(0.105, o.shoes, 1.05, 0.72, 1.38, 10);
      shoe.position.set(0, -0.58, 0.045);
      pivot.add(shoe);
      return pivot;
    }
    this.legL = makeLeg(-0.13);
    this.legR = makeLeg(0.13);
    body.add(this.legL, this.legR);

    // 몸통 (둥근 후디)
    const torso = sphere(0.34, o.shirt, 1.02, 1.32, 0.8, 18);
    torso.position.y = 0.99;
    body.add(torso);
    // 배/주머니 포인트
    const pocket = sphere(0.2, o.shirtDark, 1.25, 0.62, 0.55, 12);
    pocket.position.set(0, 0.86, 0.2);
    pocket.castShadow = false;
    body.add(pocket);
    // 목 (스카프/칼라)
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.075, 8, 16), mat(o.accent));
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.3;
    collar.castShadow = true;
    body.add(collar);

    // 팔
    const armGeo = new THREE.CylinderGeometry(0.07, 0.082, 0.44, 9);
    armGeo.translate(0, -0.22, 0);
    function makeArm(sx) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 1.2, 0);
      const sleeve = new THREE.Mesh(armGeo, mat(o.shirt));
      sleeve.castShadow = true;
      pivot.add(sleeve);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.026, 6, 12), mat(o.shirtDark));
      cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.42; pivot.add(cuff);
      const hand = sphere(0.088, o.skin, 1, 1, 1, 12);
      hand.position.y = -0.5;
      pivot.add(hand);
      return pivot;
    }
    this.armL = makeArm(-0.33);
    this.armR = makeArm(0.33);
    this.armL.rotation.z = 0.14;
    this.armR.rotation.z = -0.14;
    body.add(this.armL, this.armR);

    // 손에 쥐는 소품
    const handR = new THREE.Group();
    handR.position.set(0, -0.5, 0.02);
    this.armR.add(handR);
    this.handR = handR;

    // 꼬치
    const skewerGroup = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 1.0, 6), mat('#ddb97e'));
    stick.position.y = -0.38; stick.castShadow = true;
    skewerGroup.add(stick);
    this.skewerFoods = {};
    ['potato', 'marsh', 'pork'].forEach((type) => {
      const f = CH.makeFood(type);
      f.group.position.y = -0.7;
      f.group.visible = false;
      skewerGroup.add(f.group);
      this.skewerFoods[type] = f;
    });
    skewerGroup.visible = false;
    handR.add(skewerGroup);
    this.skewerGroup = skewerGroup;

    // 장작 (손에 쥔 통나무)
    const logGroup = new THREE.Group();
    const logMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.58, 8), mat('#8a5a34'));
    logMesh.position.y = 0.02; logMesh.castShadow = true;
    logGroup.add(logMesh);
    const logEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 8), mat('#d6b077'));
    logEnd.position.y = 0.31; logGroup.add(logEnd);
    const logEnd2 = logEnd.clone(); logEnd2.position.y = -0.27; logGroup.add(logEnd2);
    const logBand = new THREE.Mesh(new THREE.CylinderGeometry(0.104, 0.104, 0.06, 8), mat('#6b4426'));
    logBand.position.y = 0.1; logGroup.add(logBand);
    logGroup.visible = false;
    handR.add(logGroup);
    this.logGroup = logGroup;

    // 낚싯대
    const rodGroup = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 2.0, 6), mat('#6b4a2e'));
    rod.position.y = -0.9; rod.castShadow = true;
    rodGroup.add(rod);
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 10), mat('#c9c9cf', { metalness: 0.5, roughness: 0.4 }));
    reel.rotation.z = Math.PI / 2; reel.position.set(0.06, -0.28, 0.02); rodGroup.add(reel);
    const rodTip = new THREE.Object3D();
    rodTip.position.set(0, -1.9, 0);
    rodGroup.add(rodTip);
    this.rodTip = rodTip;
    rodGroup.visible = false;
    handR.add(rodGroup);
    this.rodGroup = rodGroup;

    // 머리
    const head = new THREE.Group();
    head.position.set(0, 1.42, 0);
    this.head = head;
    const skull = sphere(0.31, o.skin, 1, 0.96, 0.95, 18);
    skull.position.y = 0.17;
    head.add(skull);
    // 머리카락 (뒤/옆)
    const hair = sphere(0.325, o.hair, 1.02, 0.9, 0.98, 16);
    hair.position.set(0, 0.26, -0.055);
    head.add(hair);
    // 앞머리 (앞은 약간만)
    const fringe = sphere(0.3, o.hair, 0.95, 0.5, 0.5, 14);
    fringe.position.set(0, 0.37, 0.16);
    head.add(fringe);
    // 얼굴: 눈, 볼터치, 입
    const eyeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.02, 0.02, 0.03), roughness: 0.4 });
    this.eyes = [];
    [-1, 1].forEach((s) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), eyeMat);
      eye.position.set(s * 0.108, 0.19, 0.272);
      eye.scale.set(0.85, 1.15, 0.6);
      head.add(eye);
      this.eyes.push(eye);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2, 2.2) }));
      glint.position.set(s * 0.108 + 0.018, 0.215, 0.3);
      head.add(glint);
      const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.055, 12), new THREE.MeshBasicMaterial({ color: C('#ff9c9c'), transparent: true, opacity: 0.62, depthWrite: false }));
      cheek.position.set(s * 0.185, 0.085, 0.258);
      cheek.rotation.y = s * 0.55;
      head.add(cheek);
    });
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 5, 10, Math.PI), eyeMat);
    mouth.position.set(0, 0.085, 0.295);
    mouth.rotation.z = Math.PI;
    head.add(mouth);

    // 모자
    const hat = new THREE.Group();
    hat.position.set(0, 0.38, 0);
    if (o.hat === 'straw') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.58, 0.045, 20), mat('#e2bd6c'));
      brim.position.y = 0.03; brim.castShadow = true; hat.add(brim);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.26, 16), mat('#ecd28c'));
      crown.position.y = 0.17; crown.castShadow = true; hat.add(crown);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.325, 0.075, 16), mat(o.accent));
      band.position.y = 0.085; hat.add(band);
      hat.rotation.z = 0.04; hat.rotation.x = -0.04;
    } else if (o.hat === 'beanie') {
      const dome = sphere(0.345, o.accent, 1, 0.84, 1, 16);
      dome.position.y = 0.34; hat.add(dome);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.355, 0.15, 18), mat('#b83430'));
      rim.position.y = 0.3; rim.castShadow = true; hat.add(rim);
      const pom = sphere(0.095, '#f4efe4', 1, 1, 1, 10);
      pom.position.y = 0.63; hat.add(pom);
    } else if (o.hat === 'cap') {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.335, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(o.accent));
      dome.position.set(0, 0.32, 0); dome.scale.set(1, 0.92, 1.04); dome.castShadow = true; hat.add(dome);
      const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.035, 14, 1, false, -0.95, 1.9), mat('#4fa8e8'));
      visor.position.set(0, 0.335, 0.25); visor.rotation.x = 0.12; visor.scale.set(1, 1, 1.05); visor.castShadow = true; hat.add(visor);
      const btn = sphere(0.05, '#e9f5ff', 1, 1, 1, 8);
      btn.position.y = 0.64; hat.add(btn);
    } else { // hood
      const hood = sphere(0.37, o.accent, 1.06, 1.02, 0.95, 18);
      hood.position.set(0, 0.24, -0.075);
      hat.add(hood);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.055, 8, 18), mat('#e3b430'));
      rim.position.set(0, 0.2, 0.1); rim.rotation.x = 0.12; hat.add(rim);
      // 오리 꼬리? 설정: 후드 고리
      const strapL = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.2, 5), mat('#fff0c2'));
      strapL.position.set(-0.09, -0.06, 0.3); strapL.rotation.x = 0.3; hat.add(strapL);
      const strapR = strapL.clone(); strapR.position.x = 0.09; hat.add(strapR);
    }
    head.add(hat);
    this.hat = hat;
    body.add(head);

    // 애니메이션 상태
    this.phase = Math.random() * 6.28;
    this.timeOff = Math.random() * 10;
    this.moveBlend = 0;
    this.action = null;
    this.cur = { armLx: 0, armLz: 0.14, armRx: 0, armRz: -0.14, legLx: 0, legRx: 0, bodyY: 0, bodyRx: 0, bodyRy: 0, bodyRz: 0, headRx: 0, headRy: 0, headRz: 0, bodyS: 1 };
    this.foodType = 'potato';
    this.skewerGroup.visible = false;
    this.logGroup.visible = false;
    this.rodGroup.visible = false;
    this.onStep = null;
    this._stepSign = 1;
  }

  CharacterRig.prototype.setAction = function (name, dur, data) {
    this.action = { name: name, t: 0, dur: dur == null ? Infinity : dur, data: data || {} };
  };
  CharacterRig.prototype.clearAction = function (name) {
    if (!this.action) return;
    if (name && this.action.name !== name) return;
    this.action = null;
  };
  CharacterRig.prototype.showProp = function (name) {
    this.skewerGroup.visible = name === 'skewer';
    this.logGroup.visible = name === 'log';
    this.rodGroup.visible = name === 'rod';
  };
  CharacterRig.prototype.setSkewer = function (type) {
    this.foodType = type;
    ['potato', 'marsh', 'pork'].forEach((t) => { this.skewerFoods[t].group.visible = (t === type); });
  };
  CharacterRig.prototype.setFoodProgress = function (p) {
    const f = this.skewerFoods[this.foodType];
    if (f) CH.tintFood(f, p);
  };
  CharacterRig.prototype.handWorld = function (out) {
    return this.handR.getWorldPosition(out || new THREE.Vector3());
  };
  CharacterRig.prototype.rodTipWorld = function (out) {
    return this.rodTip.getWorldPosition(out || new THREE.Vector3());
  };

  // 한 프레임 포즈 계산
  CharacterRig.prototype.update = function (dt, time, move) {
    const speed = move && move.speed || 0;
    const moving = speed > 0.15;
    this.moveBlend = U.damp(this.moveBlend, moving ? 1 : 0, 9, dt);
    const wb = this.moveBlend;
    if (moving) this.phase += dt * (3.4 + speed * 1.55);
    else this.phase += dt * 0.6 * wb;

    const t = time + this.timeOff;
    const sw = Math.sin(this.phase), cw = Math.cos(this.phase);

    // 기본(대기 + 걷기) 타깃
    let armLx = Math.sin(t * 1.35) * 0.035 + sw * 0.52 * wb;
    let armRx = Math.sin(t * 1.35 + 1.0) * 0.035 - sw * 0.52 * wb;
    let armLz = 0.14 + Math.sin(t * 1.6) * 0.025 + wb * 0.04;
    let armRz = -0.14 - Math.sin(t * 1.6) * 0.025 - wb * 0.04;
    let legLx = -sw * 0.78 * wb;
    let legRx = sw * 0.78 * wb;
    let bodyY = Math.abs(cw) * 0.07 * wb + Math.sin(t * 1.7) * 0.012 * (1 - wb);
    let bodyRx = 0.07 * wb;
    let bodyRy = 0;
    let bodyRz = sw * 0.035 * wb;
    let headRx = -0.03 * wb;
    let headRy = Math.sin(t * 0.42) * 0.16 * (1 - wb);
    let headRz = Math.sin(t * 0.55 + 1.0) * 0.03 * (1 - wb);
    let bodyS = 1 + Math.sin(t * 1.7) * 0.008 * (1 - wb);

    // 걷기 발 들림: 앞으로 나가는 발은 살짝 들어올림 (다리는 피벗이라 회전만으로 표현)
    let eyeY = 1;

    // 행동
    const act = this.action;
    if (act) {
      act.t += dt;
      const at = act.t;
      const name = act.name;
      const ss = U.smoothstep;
      switch (name) {
        case 'roast': {
          const intro = ss(0, 0.6, at);
          armRx = U.lerp(0.85, -1.32 + Math.sin(at * 7.5) * 0.07, intro);
          armRz = U.lerp(-0.1, -0.22, intro);
          armLx = U.lerp(0, -0.5, intro);
          armLz = U.lerp(0.14, 0.34, intro);
          bodyRx = 0.09 * intro;
          bodyRy = Math.cos(at * 3.75) * 0.05 * intro;
          headRx = 0.11 * intro;
          headRy = Math.sin(at * 1.4) * 0.05;
          headRz = 0;
          break;
        }
        case 'eat': {
          const up = ss(0, 0.3, at), down = ss(1.25, 1.95, at);
          const k = up * (1 - down);
          armRx = U.lerp(armRx, -2.28 + Math.sin(at * 19) * 0.06, k);
          armRz = U.lerp(armRz, -0.3, k);
          armLx = U.lerp(armLx, -0.25, k);
          headRx = -0.16 * k;
          headRz = Math.sin(at * 6) * 0.06 * k;
          bodyY += Math.abs(Math.sin(at * 9.5)) * 0.02 * k;
          if (at >= 1.95) { this.action = null; }
          break;
        }
        case 'startle': {
          const k = Math.min(1, at / 0.1) * (1 - ss(1.0, 1.4, at));
          armLx = U.lerp(armLx, -2.35 + Math.sin(at * 24) * 0.16, k);
          armRx = U.lerp(armRx, -2.25 + Math.sin(at * 24 + 1) * 0.16, k);
          armLz = U.lerp(armLz, 0.6, k);
          armRz = U.lerp(armRz, -0.6, k);
          const jump = Math.max(0, Math.sin(at * 7.8)) * 0.24 * Math.exp(-at * 1.7);
          bodyY += jump;
          bodyRz = Math.sin(at * 16) * 0.07 * k;
          headRz = Math.sin(at * 18) * 0.16 * k;
          headRx = -0.1 * k;
          if (at >= 1.4) this.action = null;
          break;
        }
        case 'shrug': {
          const k = Math.min(1, at / 0.15) * (1 - ss(1.1, 1.5, at));
          armLz = U.lerp(armLz, 0.95, k);
          armRz = U.lerp(armRz, -0.95, k);
          armLx = U.lerp(armLx, -0.35, k);
          armRx = U.lerp(armRx, -0.35, k);
          headRz = 0.14 * k;
          headRx = 0.06 * k;
          if (at >= 1.5) this.action = null;
          break;
        }
        case 'throwLog': {
          // 0.6s 뒤로 젖힘 → 0.78s 던짐 → 팔로우스루
          if (at < 0.6) {
            const k = ss(0, 0.55, at);
            armRx = U.lerp(armRx, 2.4, k);
            armRz = U.lerp(armRz, -0.18, k);
            armLx = U.lerp(armLx, -0.95, k);
            armLz = U.lerp(armLz, 0.3, k);
            bodyRy = U.lerp(0, -0.5, k);
            bodyRx = U.lerp(bodyRx, -0.14, k);
            headRx = 0;
            headRy = 0;
          } else if (at < 1.0) {
            const k = ss(0.58, 0.8, at);
            armRx = U.lerp(2.4, -1.95, k);
            armRz = -0.18;
            armLx = U.lerp(-0.95, 0.55, k);
            armLz = 0.3;
            bodyRy = U.lerp(-0.5, 0.3, k);
            bodyRx = U.lerp(-0.14, 0.3, k);
            headRx = 0.1 * k;
            headRy = 0;
          } else {
            const k = ss(1.0, 1.5, at);
            armRx = U.lerp(-1.95, 0, k);
            bodyRy = U.lerp(0.3, 0, k);
            bodyRx = U.lerp(0.3, 0, k);
            headRx = U.lerp(0.1, 0, k);
          }
          if (at >= 1.5) this.action = null;
          break;
        }
        case 'sprinkle': {
          const k = Math.min(1, at / 0.25) * (1 - ss(1.5, 1.95, at));
          armRx = U.lerp(armRx, -2.55 + Math.sin(at * 9) * 0.12, k);
          armRz = U.lerp(armRz, -0.12 + Math.sin(at * 8.2) * 0.55, k);
          armLx = U.lerp(armLx, -0.45, k);
          armLz = U.lerp(armLz, 0.42, k);
          headRx = -0.17 * k;
          headRy = Math.sin(at * 8.2) * 0.1 * k;
          bodyRy = Math.sin(at * 8.2) * 0.12 * k;
          bodyY += Math.abs(Math.sin(at * 6)) * 0.02 * k;
          if (at >= 1.95) this.action = null;
          break;
        }
        case 'wave': {
          const k = Math.min(1, at / 0.2) * (1 - ss(1.2, 1.65, at));
          armRx = U.lerp(armRx, -2.35, k);
          armRz = U.lerp(armRz, -0.38 + Math.sin(at * 12) * 0.38, k);
          headRz = 0.08 * k;
          if (at >= 1.65) this.action = null;
          break;
        }
        case 'fishCast': {
          if (at < 0.45) {
            const k = ss(0, 0.42, at);
            armRx = U.lerp(armRx, 1.35, k);
            armRz = U.lerp(armRz, -0.35, k);
            armLx = U.lerp(armLx, -0.2, k);
            bodyRy = U.lerp(0, -0.32, k);
            bodyRx = U.lerp(bodyRx, -0.06, k);
          } else if (at < 0.9) {
            const k = ss(0.44, 0.66, at);
            armRx = U.lerp(1.35, -1.7, k);
            armRz = -0.2;
            armLx = U.lerp(-0.2, -0.5, k);
            bodyRy = U.lerp(-0.32, 0.12, k);
            bodyRx = U.lerp(-0.06, 0.12, k);
          } else {
            armRx = -1.7; armRz = -0.18; armLx = -0.5; bodyRx = 0.1; bodyRy = 0.05;
          }
          headRy = 0;
          if (at >= 1.1) this.action = null;
          break;
        }
        case 'fishHold': {
          const k = ss(0, 0.3, at);
          armRx = U.lerp(armRx, -1.7 + Math.sin(at * 1.8) * 0.045, k);
          armRz = U.lerp(armRz, -0.16, k);
          armLx = U.lerp(armLx, -0.5, k);
          armLz = U.lerp(armLz, 0.32, k);
          bodyRx = 0.05 * k;
          headRx = 0.07 * k;
          headRy = 0;
          break;
        }
        case 'fishPull': {
          if (at < 0.32) {
            const k = ss(0, 0.3, at);
            armRx = U.lerp(-1.7, -2.55, k);
            armLx = U.lerp(-0.5, -1.9, k);
            armLz = 0.4;
            bodyRx = U.lerp(0.05, -0.26, k);
            bodyY += Math.sin(k * Math.PI) * 0.12;
            headRx = -0.1 * k;
          } else {
            const k = 1 - ss(0.9, 1.35, at);
            armRx = U.lerp(armRx, -2.55, k);
            armLx = U.lerp(armLx, -1.9, k);
            headRx = -0.1 * k;
          }
          if (at >= 1.35) this.action = null;
          break;
        }
        case 'clap': {
          const cl = Math.abs(Math.sin(at * 11));
          const k = Math.min(1, at / 0.18) * (1 - ss(1.4, 1.85, at));
          armLx = U.lerp(armLx, -2.15, k);
          armRx = U.lerp(armRx, -2.15, k);
          armLz = U.lerp(armLz, 0.22 + cl * 0.38, k);
          armRz = U.lerp(armRz, -(0.22 + cl * 0.38), k);
          bodyY += cl * 0.03 * k;
          headRx = -0.06 * k;
          headRz = Math.sin(at * 5.5) * 0.08 * k;
          if (at >= 1.85) this.action = null;
          break;
        }
        case 'sleep': {
          armLx = 0.1; armRx = 0.1; armLz = 0.55; armRz = -0.55;
          legLx = 0.05; legRx = -0.05;
          bodyY = Math.sin(t * 1.1) * 0.012;
          bodyRx = 0; bodyRz = 0; headRz = 0.22; headRx = 0.05;
          eyeY = 0.25;
          break;
        }
        case 'cheer': {
          const k = Math.min(1, at / 0.2) * (1 - ss(1.8, 2.3, at));
          armLx = U.lerp(armLx, -2.6 + Math.sin(at * 10) * 0.2, k);
          armRx = U.lerp(armRx, -2.6 + Math.sin(at * 10 + 1.6) * 0.2, k);
          armLz = 0.4; armRz = -0.4;
          bodyY += Math.abs(Math.sin(at * 8)) * 0.1 * k;
          if (at >= 2.3) this.action = null;
          break;
        }
        default: break;
      }
    }

    // 부드럽게 보간
    const c = this.cur, lam = 17;
    c.armLx = U.damp(c.armLx, armLx, lam, dt);
    c.armLz = U.damp(c.armLz, armLz, lam, dt);
    c.armRx = U.damp(c.armRx, armRx, lam, dt);
    c.armRz = U.damp(c.armRz, armRz, lam, dt);
    c.legLx = U.damp(c.legLx, legLx, lam, dt);
    c.legRx = U.damp(c.legRx, legRx, lam, dt);
    c.bodyY = U.damp(c.bodyY, bodyY, lam, dt);
    c.bodyRx = U.damp(c.bodyRx, bodyRx, 12, dt);
    c.bodyRy = U.damp(c.bodyRy, bodyRy, 12, dt);
    c.bodyRz = U.damp(c.bodyRz, bodyRz, 14, dt);
    c.headRx = U.damp(c.headRx, headRx, 12, dt);
    c.headRy = U.damp(c.headRy, headRy, 8, dt);
    c.headRz = U.damp(c.headRz, headRz, 12, dt);
    c.bodyS = U.damp(c.bodyS, bodyS, 12, dt);

    this.armL.rotation.x = c.armLx; this.armL.rotation.z = c.armLz;
    this.armR.rotation.x = c.armRx; this.armR.rotation.z = c.armRz;
    this.legL.rotation.x = c.legLx; this.legR.rotation.x = c.legRx;
    this.body.position.y = c.bodyY;
    this.body.rotation.x = c.bodyRx;
    this.body.rotation.y = c.bodyRy;
    this.body.rotation.z = c.bodyRz;
    this.head.rotation.x = c.headRx;
    this.head.rotation.y = c.headRy;
    this.head.rotation.z = c.headRz;
    this.body.scale.y = c.bodyS;

    // 눈 감기 (낮잠)
    for (let i = 0; i < this.eyes.length; i++) {
      this.eyes[i].scale.y = 1.15 * (0.25 + 0.75 * U.damp(this.eyes[i].scale.y / 1.15, eyeY, 10, dt));
    }

    // 발걸음 콜백 (반걸음마다)
    if (moving && this.onStep) {
      const sgn = Math.sign(sw);
      if (sgn !== this._stepSign && Math.abs(sw) > 0.6) { this._stepSign = sgn; this.onStep(); }
    }
  };

  CH.create = function (opts) { return new CharacterRig(opts); };
})();
