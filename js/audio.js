/* 불멍섬 · Web Audio 자연 소리 & 효과음 (전부 합성, 외부 파일 없음) */
(function () {
  'use strict';
  const BI = (window.BI = window.BI || {});
  const A = (BI.Audio = {
    ctx: null, master: null, enabled: false, ready: false,
    fire: 0, night: 0, valley: 0, dayBoost: 1,
    _birdTimer: 2.0, _crackleTimer: 0, _crickets: null, _chirpGain: null,
    _muted: 1.0
  });

  function makeNoise(ctx, seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  A.init = function () {
    if (A.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      const ctx = new AC();
      A.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);
      A.master = master;
      A.noiseBuf = makeNoise(ctx, 2.5);

      // ── 계곡물: 밴드패스 노이즈 2겹
      function noiseLayer(type, freq, q, gain) {
        const src = ctx.createBufferSource();
        src.buffer = A.noiseBuf; src.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = ctx.createGain(); g.gain.value = gain;
        src.connect(f); f.connect(g); g.connect(master);
        src.start();
        // 아주 느린 출렁임
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13 + Math.random() * 0.1;
        const lg = ctx.createGain(); lg.gain.value = gain * 0.25;
        lfo.connect(lg); lg.connect(g.gain); lfo.start();
        return { src, f, g };
      }
      A.streamGainNode = ctx.createGain(); A.streamGainNode.gain.value = 1; A.streamGainNode.connect(master);
      function streamLayer(type, freq, q, gain) {
        const src = ctx.createBufferSource(); src.buffer = A.noiseBuf; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = ctx.createGain(); g.gain.value = gain;
        src.connect(f); f.connect(g); g.connect(A.streamGainNode); src.start();
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11 + Math.random() * 0.12;
        const lg = ctx.createGain(); lg.gain.value = gain * 0.3;
        lfo.connect(lg); lg.connect(g.gain); lfo.start();
        return { src, f, g };
      }
      streamLayer('bandpass', 820, 0.7, 0.11);
      streamLayer('bandpass', 2300, 0.9, 0.035);
      streamLayer('lowpass', 260, 0.6, 0.05);

      // ── 장작불: 낮은 웅웅거림
      const lowSrc = ctx.createBufferSource(); lowSrc.buffer = A.noiseBuf; lowSrc.loop = true;
      const lowF = ctx.createBiquadFilter(); lowF.type = 'lowpass'; lowF.frequency.value = 420;
      const lowG = ctx.createGain(); lowG.gain.value = 0.035;
      lowSrc.connect(lowF); lowF.connect(lowG); lowG.connect(master); lowSrc.start();
      A.fireLowGain = lowG;

      // ── 귀뚜라미 (밤)
      const cr = ctx.createOscillator(); cr.type = 'triangle'; cr.frequency.value = 4300;
      const crAm = ctx.createOscillator(); crAm.type = 'square'; crAm.frequency.value = 31;
      const crAmG = ctx.createGain(); crAmG.gain.value = 0.5;
      const crG = ctx.createGain(); crG.gain.value = 0.0;
      cr.connect(crG); crAm.connect(crAmG); crAmG.connect(crG.gain);
      crG.connect(master); cr.start(); crAm.start();
      A._crickets = crG;

      // ── 새소리용 게인
      A._chirpGain = ctx.createGain(); A._chirpGain.gain.value = 1.0; A._chirpGain.connect(master);

      A.ready = true;
      return true;
    } catch (e) {
      return false;
    }
  };

  A.enable = function () {
    if (!A.init()) return false;
    if (A.ctx.state === 'suspended') A.ctx.resume();
    A.enabled = true;
    A.master.gain.setTargetAtTime(0.85, A.ctx.currentTime, 0.4);
    return true;
  };
  A.disable = function () {
    A.enabled = false;
    if (A.ctx) A.master.gain.setTargetAtTime(0.0, A.ctx.currentTime, 0.2);
  };
  A.toggle = function () {
    if (A.enabled) { A.disable(); return false; }
    A.enable(); return true;
  };

  // 주변음 레벨 설정 (메인 루프에서 호출)
  A.setScene = function (night, fireLevel, valley) {
    A.night = night; A.fire = fireLevel; A.valley = valley;
    if (!A.ready || !A.enabled) return;
    const t = A.ctx.currentTime;
    A.streamGainNode.gain.setTargetAtTime(1.0 + valley * 1.3, t, 0.5);
    A.fireLowGain.gain.setTargetAtTime(0.02 + 0.05 * Math.min(fireLevel, 2.5), t, 0.4);
    A._crickets.gain.setTargetAtTime(0.012 * night, t, 0.8);
  };

  // 짧은 효과음 도우미
  function envGain(ctx, dest, t0, attack, decay, peak) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
    g.connect(dest);
    return g;
  }
  function noiseBurst(freq, q, type, attack, decay, peak, when) {
    if (!A.enabled || !A.ready) return;
    const ctx = A.ctx, t0 = ctx.currentTime + (when || 0);
    const src = ctx.createBufferSource(); src.buffer = A.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = envGain(ctx, A.master, t0, attack, decay, peak);
    src.connect(f); f.connect(g); src.start(t0); src.stop(t0 + attack + decay + 0.05);
    return { f, src };
  }
  function tone(freq, dur, peak, type, when, slideTo) {
    if (!A.enabled || !A.ready) return;
    const ctx = A.ctx, t0 = ctx.currentTime + (when || 0);
    const o = ctx.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const g = envGain(ctx, A.master, t0, 0.012, dur, peak);
    o.connect(g); o.start(t0); o.stop(t0 + dur + 0.08);
  }

  A.sfx = {
    click: function () { tone(660, 0.06, 0.05, 'sine', 0, 520); },
    whoosh: function () {
      const b = noiseBurst(900, 0.8, 'bandpass', 0.18, 0.18, 0.16);
      if (b) { b.f.frequency.setValueAtTime(400, A.ctx.currentTime); b.f.frequency.exponentialRampToValueAtTime(1800, A.ctx.currentTime + 0.3); }
    },
    flare: function () {
      noiseBurst(320, 0.6, 'lowpass', 0.03, 0.55, 0.4);
      noiseBurst(2400, 0.8, 'bandpass', 0.02, 0.3, 0.12);
      tone(90, 0.35, 0.18, 'sine', 0, 55);
    },
    sparkle: function () {
      const notes = [1318, 1568, 1975, 2349, 2637, 3135];
      notes.forEach((n, i) => tone(n, 0.16, 0.045, 'sine', i * 0.055));
      noiseBurst(5200, 0.7, 'bandpass', 0.02, 0.6, 0.04);
    },
    chime: function () {
      tone(880, 0.5, 0.09, 'sine'); tone(1318, 0.65, 0.075, 'sine', 0.11);
      tone(1760, 0.8, 0.05, 'sine', 0.22);
    },
    undercooked: function () { tone(330, 0.25, 0.06, 'triangle', 0, 220); },
    burnt: function () {
      noiseBurst(700, 0.5, 'lowpass', 0.02, 0.5, 0.22);
      tone(240, 0.35, 0.07, 'sawtooth', 0, 110);
    },
    cast: function () {
      noiseBurst(1400, 0.8, 'bandpass', 0.1, 0.2, 0.1);
      tone(900, 0.15, 0.03, 'sine', 0.15, 300);
      noiseBurst(700, 1.2, 'lowpass', 0.02, 0.3, 0.12, 0.42);
    },
    bite: function () { tone(1046, 0.1, 0.08, 'square', 0, 1046); tone(1568, 0.18, 0.08, 'square', 0.12); },
    catch: function () {
      [659, 784, 1046, 1318].forEach((n, i) => tone(n, 0.25, 0.08, 'triangle', i * 0.09));
      noiseBurst(1000, 0.5, 'lowpass', 0.02, 0.35, 0.15);
    },
    splash: function () { noiseBurst(1100, 0.6, 'bandpass', 0.02, 0.35, 0.16); },
    miss: function () { tone(420, 0.22, 0.05, 'triangle', 0, 300); },
    letter: function () { tone(740, 0.2, 0.05, 'sine'); tone(988, 0.3, 0.04, 'sine', 0.1); },
    nap: function () { [523, 440, 392, 330].forEach((n, i) => tone(n, 0.45, 0.045, 'sine', i * 0.22)); },
    wake: function () { [392, 523, 659].forEach((n, i) => tone(n, 0.3, 0.05, 'sine', i * 0.1)); }
  };

  // 매 프레임 호출: 불 크래클 + 새소리 랜덤
  A.update = function (dt) {
    if (!A.ready || !A.enabled) return;
    // 장작 크래클
    A._crackleTimer -= dt;
    if (A._crackleTimer <= 0) {
      const lvl = Math.min(A.fire, 2.6);
      A._crackleTimer = 0.06 + Math.random() * (0.28 / (0.4 + lvl));
      noiseBurst(1800 + Math.random() * 2200, 1.4, 'bandpass', 0.003, 0.02 + Math.random() * 0.05, 0.05 + Math.random() * 0.12 * lvl);
      if (Math.random() < 0.22) tone(120 + Math.random() * 80, 0.04, 0.03 * lvl, 'square');
    }
    // 낮 새소리
    if (A.night < 0.55) {
      A._birdTimer -= dt;
      if (A._birdTimer <= 0) {
        A._birdTimer = 2.2 + Math.random() * 4.2;
        const base = 2200 + Math.random() * 1400;
        const reps = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < reps; i++) {
          const ctx = A.ctx, t0 = ctx.currentTime + i * 0.11;
          const o = ctx.createOscillator(); o.type = 'sine';
          o.frequency.setValueAtTime(base, t0);
          o.frequency.exponentialRampToValueAtTime(base * (1.15 + Math.random() * 0.2), t0 + 0.05);
          o.frequency.exponentialRampToValueAtTime(base * 0.92, t0 + 0.09);
          const g = envGain(ctx, A._chirpGain, t0, 0.01, 0.08, 0.03 * (1 - A.night));
          o.connect(g); o.start(t0); o.stop(t0 + 0.14);
        }
      }
    }
  };
})();
