/* ============================================================
   Fully procedural audio (WebAudio, no files)
   ============================================================ */
window.Sound = (function () {
  'use strict';

  let ctx = null;
  let master = null;
  let ambGain = null;
  let humGain = null;
  let breathGain = null;
  let breathFilter = null;
  let noiseBuf = null;
  let ready = false;

  let heartTimer = 0;
  let breathPhase = 0;
  let stepTimer = 0;
  let enabled = true;

  function makeNoise() {
    const len = Math.floor(ctx.sampleRate * 2);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  function env(gain, t0, a, d, peak) {
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }

  function init() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.85;
      master.connect(ctx.destination);

      noiseBuf = makeNoise();

      /* ---- ambient bed ---- */
      ambGain = ctx.createGain();
      ambGain.gain.value = 0.0;
      ambGain.connect(master);

      // electrical hum
      humGain = ctx.createGain();
      humGain.gain.value = 0.055;
      humGain.connect(ambGain);

      const hum1 = ctx.createOscillator();
      hum1.type = 'sine'; hum1.frequency.value = 55;
      hum1.connect(humGain);
      hum1.start();

      const hum2 = ctx.createOscillator();
      hum2.type = 'triangle'; hum2.frequency.value = 110.4;
      const hum2g = ctx.createGain(); hum2g.gain.value = 0.28;
      hum2.connect(hum2g); hum2g.connect(humGain);
      hum2.start();

      const hum3 = ctx.createOscillator();
      hum3.type = 'sawtooth'; hum3.frequency.value = 219.7;
      const hum3g = ctx.createGain(); hum3g.gain.value = 0.035;
      const hum3f = ctx.createBiquadFilter();
      hum3f.type = 'lowpass'; hum3f.frequency.value = 900;
      hum3.connect(hum3g); hum3g.connect(hum3f); hum3f.connect(humGain);
      hum3.start();

      // air / room tone
      const air = ctx.createBufferSource();
      air.buffer = noiseBuf; air.loop = true;
      const airF = ctx.createBiquadFilter();
      airF.type = 'lowpass'; airF.frequency.value = 420;
      const airG = ctx.createGain(); airG.gain.value = 0.06;
      air.connect(airF); airF.connect(airG); airG.connect(ambGain);
      air.start();

      // fluorescent buzz
      const buzz = ctx.createBufferSource();
      buzz.buffer = noiseBuf; buzz.loop = true;
      const buzzF = ctx.createBiquadFilter();
      buzzF.type = 'bandpass'; buzzF.frequency.value = 1650; buzzF.Q.value = 6;
      const buzzG = ctx.createGain(); buzzG.gain.value = 0.012;
      buzz.connect(buzzF); buzzF.connect(buzzG); buzzG.connect(ambGain);
      buzz.start();

      /* ---- David's breathing ---- */
      breathFilter = ctx.createBiquadFilter();
      breathFilter.type = 'bandpass';
      breathFilter.frequency.value = 520;
      breathFilter.Q.value = 0.8;

      breathGain = ctx.createGain();
      breathGain.gain.value = 0.0001;
      breathFilter.connect(breathGain);
      breathGain.connect(master);

      const breath = ctx.createBufferSource();
      breath.buffer = noiseBuf; breath.loop = true;
      breath.connect(breathFilter);
      breath.start();

      const lfo = ctx.createOscillator();
      lfo.type = 'sine'; lfo.frequency.value = 0.42;
      const lfoG = ctx.createGain(); lfoG.gain.value = 210;
      lfo.connect(lfoG);
      lfoG.connect(breathFilter.frequency);
      breathFilter.frequency.value = 640;
      lfo.start();

      ambGain.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 2.5);
      ready = true;
    } catch (e) {
      ctx = null;
    }
  }

  function tick(dt, info) {
    if (!ready || !ctx) return;
    const t = ctx.currentTime;

    // breathing follows the distance to David
    const prox = info.proximity || 0;
    const targetBreath = Math.pow(prox, 1.4) * 0.11 + (info.hunting ? 0.006 : 0.0001);
    breathGain.gain.setTargetAtTime(targetBreath, t, 0.25);

    // heartbeat
    const danger = info.danger || 0;
    if (danger > 0.18) {
      heartTimer -= dt;
      if (heartTimer <= 0) {
        heartTimer = 1.05 - 0.62 * danger;
        thump(0.16 + 0.22 * danger, 62);
        setTimeout(function () { thump(0.1 + 0.14 * danger, 52); }, 130);
      }
    } else {
      heartTimer = Math.min(heartTimer, 0.35);
    }

    // his footsteps, heard through the walls
    if (prox > 0.35) {
      stepTimer -= dt * (0.55 + prox * 1.7);
      if (stepTimer <= 0) {
        stepTimer = 0.62;
        thump(0.045 + 0.11 * prox, 74);
      }
    } else {
      stepTimer = Math.min(stepTimer, 0.12);
    }

    // ambient wobble
    breathPhase += dt;
    const wob = 0.5 + 0.06 * Math.sin(breathPhase * 3.1) + 0.04 * Math.sin(breathPhase * 7.7);
    ambGain.gain.setTargetAtTime(0.55 * wob * (info.flicker != null ? info.flicker : 1), t, 0.4);
    humGain.gain.setTargetAtTime(info.power ? 0.075 : 0.05, t, 0.5);
  }

  function thump(vol, freq) {
    if (!ready) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.55, t + 0.18);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + 0.3);
  }

  function step(sprint) {
    if (!ready) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 1;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = sprint ? 950 : 620;
    const g = ctx.createGain();
    const vol = sprint ? 0.09 : 0.055;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t, Math.random() * 1.4, 0.2);

    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(80, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(vol * 0.65, t + 0.006);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    o.connect(og); og.connect(master);
    o.start(t); o.stop(t + 0.15);
  }

  function pickup() {
    if (!ready) return;
    const t = ctx.currentTime;
    [880, 1320, 1760].forEach(function (fr, i) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(fr, t + i * 0.03);
      g.gain.setValueAtTime(0.0001, t + i * 0.03);
      g.gain.exponentialRampToValueAtTime(0.11 / (i + 1), t + i * 0.03 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.03 + 0.55);
      o.connect(g); g.connect(master);
      o.start(t + i * 0.03); o.stop(t + i * 0.03 + 0.6);
    });
  }

  function powerOn() {
    if (!ready) return;
    const t = ctx.currentTime;
    [110, 164.8, 220, 329.6].forEach(function (fr, i) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(fr * 0.5, t);
      o.frequency.exponentialRampToValueAtTime(fr, t + 1.6 + i * 0.1);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.06, t + 1.0);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + 4.6);
    });
    // switch clack
    const t2 = t + 0.02;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25, t2);
    g.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.12);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t2, 0, 0.15);
  }

  function screech() {
    if (!ready) return;
    const t = ctx.currentTime;

    // distorted scream
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(720, t);
    o.frequency.exponentialRampToValueAtTime(180, t + 0.9);
    o.frequency.exponentialRampToValueAtTime(60, t + 1.7);

    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 6);
    }
    shaper.curve = curve;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.30, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    o.connect(shaper); shaper.connect(g); g.connect(master);
    o.start(t); o.stop(t + 1.9);

    // noise blast
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(2200, t);
    f.frequency.exponentialRampToValueAtTime(300, t + 1.2);
    f.Q.value = 1.5;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.26, t + 0.02);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    src.connect(f); f.connect(ng); ng.connect(master);
    src.start(t, 0, 1.4);

    thump(0.4, 48);
  }

  function win() {
    if (!ready) return;
    const t = ctx.currentTime;
    [220, 277.2, 329.6, 440].forEach(function (fr, i) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = fr;
      g.gain.setValueAtTime(0.0001, t + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.09, t + i * 0.18 + 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 2.6);
      o.connect(g); g.connect(master);
      o.start(t + i * 0.18); o.stop(t + i * 0.18 + 2.7);
    });
  }

  function click() {
    if (!ready) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = 420;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.04, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + 0.08);
  }

  function sting() {
    if (!ready) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(1800, t);
    o.frequency.exponentialRampToValueAtTime(240, t + 0.45);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + 0.55);
  }

  function setMuted(m) {
    enabled = !m;
    if (master) master.gain.setTargetAtTime(enabled ? 0.85 : 0, ctx.currentTime, 0.1);
  }

  return {
    init: init,
    tick: tick,
    step: step,
    pickup: pickup,
    powerOn: powerOn,
    screech: screech,
    win: win,
    click: click,
    sting: sting,
    setMuted: setMuted,
    get ready() { return ready; }
  };
})();
