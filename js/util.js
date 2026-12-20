/* 불멍섬 · 공용 유틸 (수학, 노이즈, 캔버스 텍스처) */
(function () {
  'use strict';
  const BI = (window.BI = window.BI || {});
  const U = (BI.U = {});

  U.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.smoothstep = function (a, b, x) {
    const t = U.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  U.damp = function (cur, target, lambda, dt) {
    return U.lerp(cur, target, 1 - Math.exp(-lambda * dt));
  };
  U.wrapAngle = function (a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  };
  U.dampAngle = function (cur, target, lambda, dt) {
    const d = U.wrapAngle(target - cur);
    return cur + d * (1 - Math.exp(-lambda * dt));
  };

  // 시드 랜덤 (mulberry32)
  U.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // 값 노이즈 / fbm
  function hash2(ix, iz) {
    const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }
  U.noise2 = function (x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return U.lerp(U.lerp(a, b, ux), U.lerp(c, d, ux), uz);
  };
  U.fbm2 = function (x, z) {
    let v = 0, amp = 0.5, f = 1;
    for (let i = 0; i < 4; i++) {
      v += U.noise2(x * f, z * f) * amp;
      f *= 2.03; amp *= 0.5;
    }
    return v; // ~0..1
  };

  // hex → 선형 색 (커스텀 셰이더가 감마 보정 패스를 거치므로)
  U.col = function (hex) { return new THREE.Color(hex).convertSRGBToLinear(); };
  U.colRgb = function (hex) { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };

  // ── 캔버스 텍스처 ────────────────────────────────────────────
  function canvasTex(w, h, draw) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    draw(g, w, h);
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    return tex;
  }
  U.canvasTex = canvasTex;

  U.glowTexture = function (inner, outer) {
    // 부드러운 원형 글로우 (inner: 중심 불투명도)
    return canvasTex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,255,255,' + (inner == null ? 1 : inner) + ')');
      gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
      gr.addColorStop(0.7, 'rgba(255,255,255,0.14)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
  };

  U.dotTexture = function () {
    return canvasTex(64, 64, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.3, 'rgba(255,255,255,0.85)');
      gr.addColorStop(0.65, 'rgba(255,255,255,0.25)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
  };

  U.smokeTexture = function () {
    return canvasTex(128, 128, (g, w, h) => {
      for (let i = 0; i < 9; i++) {
        const a = U.rng(100 + i)();
        const r = 22 + ((a * 977) % 22);
        const x = 40 + ((a * 191) % 48);
        const y = 48 + ((a * 733) % 40);
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.30)');
        gr.addColorStop(0.6, 'rgba(255,255,255,0.10)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }
    });
  };

  U.cloudTexture = function (seed) {
    return canvasTex(256, 128, (g, w, h) => {
      const rnd = U.rng(seed);
      for (let i = 0; i < 18; i++) {
        const x = 50 + rnd() * 156;
        const y = 50 + rnd() * 40 - Math.abs(x - 128) * 0.16;
        const r = 20 + rnd() * 28;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.42)');
        gr.addColorStop(0.55, 'rgba(255,255,255,0.16)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }
      // 아래쪽 그림자 톤
      const gr2 = g.createLinearGradient(0, 70, 0, 128);
      gr2.addColorStop(0, 'rgba(180,205,230,0)');
      gr2.addColorStop(1, 'rgba(150,180,215,0.16)');
      g.fillStyle = gr2; g.globalCompositeOperation = 'source-atop';
      g.fillRect(0, 0, w, h);
    });
  };

  // 나무 표지판 텍스처
  U.signTexture = function (lines, bg) {
    return canvasTex(256, 128, (g, w, h) => {
      g.fillStyle = bg || '#c79a5b'; g.fillRect(0, 0, w, h);
      // 나뭇결
      const rnd = U.rng(7);
      for (let i = 0; i < 22; i++) {
        g.strokeStyle = 'rgba(90,55,25,' + (0.05 + rnd() * 0.09) + ')';
        g.lineWidth = 1 + rnd() * 2;
        const y = rnd() * h;
        g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + rnd() * 8 - 4, 170, y + rnd() * 8 - 4, w, y); g.stroke();
      }
      g.strokeStyle = 'rgba(72,44,20,0.55)'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = '#3d2612';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const fs = lines.length > 1 ? 34 : 44;
      g.font = '800 ' + fs + 'px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
      lines.forEach((ln, i) => {
        g.fillText(ln, w / 2, h / 2 + (i - (lines.length - 1) / 2) * (fs + 6));
      });
    });
  };

  U.hammockTexture = function () {
    return canvasTex(64, 256, (g, w, h) => {
      g.fillStyle = '#f2e6c8'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 8; i += 2) {
        g.fillStyle = '#d9584a';
        g.fillRect(0, (i / 8) * h, w, h / 8);
      }
      // 직조 느낌
      g.globalAlpha = 0.12;
      for (let y = 0; y < h; y += 4) { g.fillStyle = '#000'; g.fillRect(0, y, w, 1); }
      for (let x = 0; x < w; x += 4) { g.fillStyle = '#000'; g.fillRect(x, 0, 1, h); }
    });
  };

  // 간단한 지오메트리 병합 (position/normal/uv/color/index) — BufferGeometryUtils 없이 사용
  U.mergeGeometries = function (geoms) {
    const pos = [], nor = [], uv = [], col = [], idx = [];
    let base = 0;
    let hasColor = false;
    geoms.forEach((g) => { if (g.attributes.color) hasColor = true; });
    geoms.forEach((raw) => {
      const g = raw.index ? raw.toNonIndexed() : raw;
      const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, c = g.attributes.color;
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        nor.push(n ? n.getX(i) : 0, n ? n.getY(i) : 1, n ? n.getZ(i) : 0);
        uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
        if (hasColor) {
          if (c) col.push(c.getX(i), c.getY(i), c.getZ(i));
          else col.push(1, 1, 1);
        }
      }
      base += p.count;
      if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base - p.count + g.index.getX(i));
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (hasColor) out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    if (idx.length) out.setIndex(idx);
    return out;
  };
})();
