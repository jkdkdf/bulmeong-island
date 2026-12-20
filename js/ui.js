/* 불멍섬 · UI (HUD, 조이스틱, 말풍선, 모달, 도감, 편지) */
(function () {
  'use strict';
  const BI = window.BI, U = BI.U;
  const UI = (BI.UI = {});
  const $ = (id) => document.getElementById(id);

  const LETTERS = [
    '부장님 몰래 불멍 중… 이 비밀은 우리 둘만의 것. 🤫',
    '오늘 하루도 정말 수고했어요. 불멍 앞에서는 다 잊어버려요.',
    '산골 공기는 마음까지 씻어 준대요. 깊게 숨 쉬어 보세요.',
    '아무 생각 없이 불만 바라봐도 괜찮은 날이에요.',
    '누군가의 하루에 작은 불씨가 되어 주고 싶었어요. 🔥',
    '물소리 들으며 걸어 보세요. 발끝이 시원해질 거예요.',
    '별이 쏟아지는 밤, 소원 하나쯤 빌어도 좋겠죠.',
    '여기까지 오느라 수고 많았어요. 잠깐 앉아 쉬어 가요.',
    '고구마는 70에서 90 사이에 꺼내야 제일 맛있대요. 🍠',
    '해먹에서 자는 낮잠은 왜 이렇게 달콤할까요.',
    '누가 이 병에 편지를 넣었을까요? 아마 당신과 비슷한 마음일 거예요.',
    '오늘 본 풍경 중 제일 예쁜 걸 하나만 꼽아 보세요.',
    '잘하고 있어요. 조금 느려도 괜찮아요. 불도 천천히 타오르니까요.',
    '따뜻한 차 한 잔 생각나는 밤이에요. ☕',
    '울고 싶은 날엔 호수에 조용히 말을 걸어 보세요. 다 들어줄 거예요.',
    '이 편지를 읽는 당신에게, 작고 다정한 행운이 함께하길. 🍀'
  ];
  UI.LETTERS = LETTERS;
  let lastLetter = -1;

  // ── 말풍선 & 이름표 ────────────────────────────────────────
  const bubbles = [];
  const nameEls = {};
  let bubbleLayer, nameTags;
  let projV = null;

  UI.bubble = function (worldPos, text, cls, dur) {
    if (!bubbleLayer) return;
    const el = document.createElement('div');
    el.className = 'bubble ' + (cls || 'emote');
    el.textContent = text;
    bubbleLayer.appendChild(el);
    bubbles.push({ world: worldPos.clone(), text: text, cls: cls || 'emote', t: 0, dur: dur || 1.8, el: el, seed: Math.random() * 6.28 });
  };

  UI.toast = function (text, dur) {
    const el = $('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), dur || 2000);
  };

  UI.update = function (dt, camera) {
    if (!projV) projV = new THREE.Vector3();
    const W = window.innerWidth, H = window.innerHeight;
    // 말풍선
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.t += dt;
      if (b.t >= b.dur) {
        if (b.el.parentNode) b.el.parentNode.removeChild(b.el);
        bubbles.splice(i, 1);
        continue;
      }
      projV.copy(b.world).project(camera);
      const visible = projV.z < 1 && projV.z > -1 && Math.abs(projV.x) < 1.15 && Math.abs(projV.y) < 1.2;
      if (!visible) { b.el.style.opacity = '0'; continue; }
      const x = (projV.x * 0.5 + 0.5) * W;
      const y = (-projV.y * 0.5 + 0.5) * H;
      const rise = Math.min(1, b.t / b.dur) * 26;
      const pop = b.t < 0.18 ? (0.6 + 0.4 * (b.t / 0.18)) : 1;
      b.el.style.transform = 'translate(-50%, -100%) translate(' + x.toFixed(1) + 'px,' + (y - rise).toFixed(1) + 'px) scale(' + pop.toFixed(2) + ')';
      const fade = Math.min(1, (b.dur - b.t) / 0.4, b.t / 0.12);
      b.el.style.opacity = String(fade);
    }
    // NPC 이름표
    const G = BI.Game, npcs = (window.__GAME__ && window.__GAME__.npcs) || [];
    const hideNames = G && (G.state.valley || G.state.nap);
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      const el = nameEls[n.id];
      if (!el) continue;
      if (hideNames) { el.style.opacity = '0'; continue; }
      projV.set(n.pos.x, n.y + 2.08, n.pos.z).project(camera);
      const dist = camera.position.distanceTo(new THREE.Vector3(n.pos.x, n.y, n.pos.z));
      const vis = projV.z < 1 && projV.z > -1 && Math.abs(projV.x) < 1.05 && Math.abs(projV.y) < 1.05 && dist < 34;
      if (!vis) { el.style.opacity = '0'; continue; }
      const x = (projV.x * 0.5 + 0.5) * W;
      const y = (-projV.y * 0.5 + 0.5) * H;
      el.style.transform = 'translate(-50%, -100%) translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
      el.style.opacity = String(U.clamp((34 - dist) / 8, 0, 0.92));
    }
  };

  // ── 굽기 패널 ──────────────────────────────────────────────
  let roastOpen = false;
  function isRoasting() { return !!(BI.Game && BI.Game.state.roast); }

  UI.setRoastPanel = function (open, type) {
    roastOpen = open;
    const panel = $('roastPanel');
    panel.hidden = !open;
    document.body.classList.toggle('roast-open', open);
    if (open) {
      const active = isRoasting();
      ['potato', 'marsh', 'pork'].forEach((t) => {
        const chip = $('food-' + t);
        chip.disabled = active;
        chip.classList.toggle('active', active && type === t);
      });
      $('btnTake').hidden = !active;
      if (!active) {
        $('roastPct').textContent = '0%';
        $('roastFill').style.width = '0%';
        $('roastMsg').textContent = '구울 음식을 골라요 🍢';
        $('roastGauge').className = 'rp-gauge';
      }
    }
  };
  UI.isRoastOpen = function () { return roastOpen; };

  UI.roastUI = function (type, p) {
    const pct = Math.min(116, p);
    $('roastPct').textContent = Math.round(Math.min(100, pct)) + '%';
    $('roastFill').style.width = Math.min(100, pct) + '%';
    $('roastKnob').style.left = Math.min(100, pct) + '%';
    const gauge = $('roastGauge');
    let msg = '천천히 노릇노릇 구워지고 있어요…';
    let cls = 'rp-gauge';
    if (pct >= 70 && pct <= 90) { msg = '지금이 완벽 구이! 😋 얼른 꺼내요!'; cls += ' perfect'; }
    else if (pct > 90 && pct <= 100) { msg = '으앗, 곧 타요! 지금 꺼내요! 🔥'; cls += ' danger'; }
    else if (pct > 100) { msg = '🔥 타고 있어요!!'; cls += ' danger'; }
    else if (pct > 55) { msg = '슬슬 좋은 색이 올라와요…'; }
    gauge.className = cls;
    $('roastMsg').textContent = msg;
    ['potato', 'marsh', 'pork'].forEach((t) => {
      const chip = $('food-' + t);
      chip.disabled = true;
      chip.classList.toggle('active', t === type);
    });
    $('btnTake').hidden = false;
  };

  // ── 통계 / 버튼 라벨 ───────────────────────────────────────
  UI.updateStats = function (stats) {
    $('perfectCount').textContent = String(stats.perfect | 0);
    const caught = Object.keys(stats.caught || {}).filter((k) => stats.caught[k] > 0).length;
    $('fishCount').textContent = String(caught);
    if (!$('fishModal').hidden) UI.renderFishBook(stats);
  };
  UI.setViewLabel = function (mode) {
    const b = $('btnView');
    b.textContent = mode === 'first' ? '🎥 3인칭' : '👁️ 1인칭';
    b.setAttribute('aria-pressed', mode === 'first' ? 'true' : 'false');
  };
  UI.setTimeLabel = function (key) {
    const b = $('btn-time');
    const ic = b.querySelector('.ic'), lb = b.querySelector('.lb');
    if (key === 'night') { ic.textContent = '☀️'; lb.textContent = '낮'; }
    else if (key === 'sunset') { ic.textContent = '🌙'; lb.textContent = '밤'; }
    else { ic.textContent = '🌅'; lb.textContent = '노을'; }
    b.setAttribute('aria-label', '시간대 바꾸기: 현재 ' + (key === 'night' ? '밤' : key === 'sunset' ? '노을' : '낮'));
  };
  UI.setFishButton = function (label, active, urgent) {
    const lb = $('fishLb');
    if (lb) lb.textContent = label;
    const b = $('btn-fish');
    b.classList.toggle('active-tool', !!active);
    b.classList.toggle('urgent', !!urgent);
  };
  UI.setSoundUi = function (on) {
    const b = $('btn-sound');
    b.querySelector('.ic').textContent = on ? '🔊' : '🔇';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.classList.toggle('active-tool', on);
  };
  UI.setValleyBar = function (on) {
    $('valleyBar').hidden = !on;
    document.body.classList.toggle('valley-on', on);
  };
  UI.setNapBar = function (on) {
    $('napBar').hidden = !on;
    document.body.classList.toggle('nap-on', on);
  };

  // ── 모달: 편지 ─────────────────────────────────────────────
  UI.openLetter = function () {
    let idx = Math.floor(Math.random() * LETTERS.length);
    if (idx === lastLetter) idx = (idx + 1 + Math.floor(Math.random() * (LETTERS.length - 1))) % LETTERS.length;
    lastLetter = idx;
    $('letterText').textContent = LETTERS[idx];
    $('letterNo').textContent = '#' + String(idx + 1).padStart(2, '0');
    const m = $('letterModal');
    m.hidden = false;
    requestAnimationFrame(() => m.classList.add('show'));
    $('letterAnother').focus({ preventScroll: true });
  };
  UI.closeLetter = function () {
    const m = $('letterModal');
    m.classList.remove('show');
    setTimeout(() => { m.hidden = true; }, 220);
  };

  // ── 모달: 물고기 도감 ──────────────────────────────────────
  UI.renderFishBook = function (stats) {
    const grid = $('fishGrid');
    const table = (BI.Game && BI.Game.FISH_TABLE) || [];
    const caught = stats.caught || {};
    let html = '';
    let count = 0;
    table.forEach((f) => {
      const n = caught[f.id] | 0;
      if (n > 0) count++;
      html += '<div class="fish-card' + (n > 0 ? ' got' : '') + '">' +
        '<div class="fc-emoji">' + (n > 0 ? f.emoji : '❓') + '</div>' +
        '<div class="fc-name">' + (n > 0 ? f.name : '???') + '</div>' +
        '<div class="fc-desc">' + (n > 0 ? f.desc : '아직 낚지 못했어요') + '</div>' +
        '<div class="fc-count">' + (n > 0 ? '× ' + n : '미발견') + '</div>' +
        '</div>';
    });
    grid.innerHTML = html;
    $('fishProgress').textContent = count + ' / ' + table.length + ' 종 수집';
  };
  UI.openFishBook = function () {
    const st = (BI.Game && BI.Game.state.stats) || { caught: {} };
    UI.renderFishBook(st);
    const m = $('fishModal');
    m.hidden = false;
    requestAnimationFrame(() => m.classList.add('show'));
  };
  UI.closeFishBook = function () {
    const m = $('fishModal');
    m.classList.remove('show');
    setTimeout(() => { m.hidden = true; }, 220);
  };

  // ── 초기화 (이벤트 연결) ───────────────────────────────────
  UI.init = function () {
    bubbleLayer = $('bubbleLayer');
    nameTags = $('nameTags');
    // NPC 이름표 요소 생성
    ['rube', 'haneul', 'norang'].forEach((id) => {
      const d = document.createElement('div');
      d.className = 'name-tag';
      d.id = 'nameTag-' + id;
      d.textContent = ({ rube: '🧣 루비', haneul: '🧢 하늘', norang: '💛 노랑' })[id];
      nameTags.appendChild(d);
      nameEls[id] = d;
    });

    // 조이스틱
    const base = $('joyBase'), knob = $('joyKnob');
    let joyId = null;
    const R = 40;
    function joyMove(e) {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > R) { dx = dx / len * R; dy = dy / len * R; }
      knob.style.transform = 'translate(-50%, -50%) translate(' + dx + 'px,' + dy + 'px)';
      base.classList.add('active');
      BI.Game.setJoystick(dx / R, -dy / R, true);
    }
    base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (joyId !== null) return;
      joyId = e.pointerId;
      try { base.setPointerCapture(e.pointerId); } catch (err) { }
      joyMove(e);
      UI.hideHint();
    });
    base.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joyMove(e); });
    const joyEnd = (e) => {
      if (e.pointerId !== joyId) return;
      joyId = null;
      knob.style.transform = 'translate(-50%, -50%)';
      base.classList.remove('active');
      BI.Game.setJoystick(0, 0, false);
    };
    base.addEventListener('pointerup', joyEnd);
    base.addEventListener('pointercancel', joyEnd);

    // 뷰 토글
    $('btnView').addEventListener('click', () => { BI.Game.toggleView(); });
    // 도크
    $('btn-roast').addEventListener('click', () => {
      UI.hideHint();
      if (isRoasting()) return;
      UI.setRoastPanel(!roastOpen, null);
      BI.Audio.sfx.click();
    });
    ['potato', 'marsh', 'pork'].forEach((t) => {
      $('food-' + t).addEventListener('click', () => {
        if (isRoasting()) return;
        BI.Game.startRoast(t);
      });
    });
    $('btnTake').addEventListener('click', () => { BI.Game.takeSkewer(); });
    $('btn-log').addEventListener('click', () => { UI.hideHint(); BI.Audio.sfx.click(); BI.Game.throwLog(); });
    $('btn-aurora').addEventListener('click', () => { UI.hideHint(); BI.Game.sprinkleAurora(); });
    $('btn-fish').addEventListener('click', () => { UI.hideHint(); BI.Game.startFishing(); });
    $('btn-nap').addEventListener('click', () => { UI.hideHint(); BI.Game.toggleNap(); });
    $('btn-letter').addEventListener('click', () => { UI.hideHint(); BI.Game.openLetter(); });
    $('btn-valley').addEventListener('click', () => { UI.hideHint(); BI.Game.toggleValley(); });
    $('btnValleyExit').addEventListener('click', () => { BI.Game.toggleValley(); });
    $('btnWake').addEventListener('click', () => { BI.Game.toggleNap(); });
    $('btn-time').addEventListener('click', () => {
      UI.hideHint();
      if (BI.App && BI.App.cycleTime) BI.App.cycleTime();
    });
    $('btn-sound').addEventListener('click', () => {
      UI.hideHint();
      const on = BI.Audio.toggle();
      UI.setSoundUi(on);
      UI.toast(on ? '🔊 자연 소리가 흐릅니다 — 계곡물, 장작불, 새소리' : '🔇 소리를 껐어요', 1800);
    });
    $('btnBook').addEventListener('click', () => { UI.openFishBook(); });

    // 편지 모달
    $('letterAnother').addEventListener('click', () => { BI.Audio.sfx.letter(); UI.openLetter(); });
    $('letterClose').addEventListener('click', () => UI.closeLetter());
    $('letterOk').addEventListener('click', () => UI.closeLetter());
    $('letterModal').addEventListener('click', (e) => { if (e.target.classList.contains('modal-backdrop')) UI.closeLetter(); });
    // 도감 모달
    $('fishClose').addEventListener('click', () => UI.closeFishBook());
    $('fishModal').addEventListener('click', (e) => { if (e.target.classList.contains('modal-backdrop')) UI.closeFishBook(); });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (!$('letterModal').hidden) UI.closeLetter();
        if (!$('fishModal').hidden) UI.closeFishBook();
      }
    });
    // 힌트 숨김
    setTimeout(() => UI.hideHint(), 12000);
  };

  let hintHidden = false;
  UI.hideHint = function () {
    if (hintHidden) return;
    hintHidden = true;
    const h = $('hint');
    if (h) h.classList.add('hide');
  };
})();
