// SKYWARD: Alpine Approach — Procedural WebAudio synthesizer (twin-jet turbine, wind, ring chimes, alerts).
(function (global) {
  'use strict';

  function createAudioEngine() {
    let ctx = null;
    let masterGain = null;
    let jetGain = null;
    let jetOsc = null;
    let windGain = null;
    let windFilter = null;
    let rollGain = null;
    let rollFilter = null;
    let sharedNoiseBuf = null;
    let muted = false;
    let alertCooldown = 0;

    function unlock() {
      if (ctx) {
        if (ctx.state === 'suspended') ctx.resume().catch(function () {});
        return;
      }
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      try {
        ctx = new AC();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : 0.32;
        masterGain.connect(ctx.destination);

        // White noise buffer for jet exhaust, cockpit slipstream wind & runway rollout rumble.
        const bufSize = ctx.sampleRate * 2;
        const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const out = noiseBuf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) out[i] = Math.random() * 2 - 1;
        sharedNoiseBuf = noiseBuf;

        const noiseSrc = ctx.createBufferSource();
        noiseSrc.buffer = noiseBuf;
        noiseSrc.loop = true;

        windFilter = ctx.createBiquadFilter();
        windFilter.type = 'bandpass';
        windFilter.frequency.value = 340;
        windFilter.Q.value = 0.8;

        windGain = ctx.createGain();
        windGain.gain.value = 0.08;
        noiseSrc.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(masterGain);

        // Low-passed tarmac rolling rumble (seamlessly scales with rollout speed^2).
        rollFilter = ctx.createBiquadFilter();
        rollFilter.type = 'lowpass';
        rollFilter.frequency.value = 135;
        rollGain = ctx.createGain();
        rollGain.gain.value = 0.0;
        noiseSrc.connect(rollFilter);
        rollFilter.connect(rollGain);
        rollGain.connect(masterGain);

        noiseSrc.start();

        // Twin-turbine harmonic drone.
        jetOsc = ctx.createOscillator();
        jetOsc.type = 'sawtooth';
        jetOsc.frequency.value = 95;
        const jetFilter = ctx.createBiquadFilter();
        jetFilter.type = 'lowpass';
        jetFilter.frequency.value = 420;
        jetGain = ctx.createGain();
        jetGain.gain.value = 0.06;
        jetOsc.connect(jetFilter);
        jetFilter.connect(jetGain);
        jetGain.connect(masterGain);
        jetOsc.start();
      } catch (_) {
        ctx = null;
      }
    }

    function playTone(freq, dur, type, vol, slideTo) {
      if (!ctx || muted) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
      g.gain.setValueAtTime(vol || 0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    function playNoiseBurst(dur, freq, q, vol) {
      if (!ctx || muted || !sharedNoiseBuf) return;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = sharedNoiseBuf;
      const flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(freq, now);
      flt.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 0.58), now + dur);
      flt.Q.value = q || 2.0;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(vol || 0.10, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(masterGain);
      src.start(now);
      src.stop(now + dur + 0.02);
    }

    function update(state, dt) {
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const thr = state.fuel > 0 && !state.crashed ? state.throttle : 0;
      const spdFrac = Math.min(state.speed / 150, 1.2);
      const dragAir = ((state.airbrakeDeploy || 0) * 0.5 + (state.spoilerDeploy || 0) * 0.5) * Math.min(state.speed / 65, 1);

      jetOsc.frequency.setTargetAtTime(75 + thr * 145, now, 0.08);
      jetGain.gain.setTargetAtTime(0.03 + thr * 0.11, now, 0.08);
      windFilter.frequency.setTargetAtTime(220 + spdFrac * 780 + dragAir * 260, now, 0.1);
      windGain.gain.setTargetAtTime(0.03 + spdFrac * 0.14 + dragAir * 0.06, now, 0.1);
      if (rollGain && rollFilter) {
        const rumble = state.crashed ? 0 : (state.rolloutRumble || 0);
        rollFilter.frequency.setTargetAtTime(95 + rumble * 95, now, 0.09);
        rollGain.gain.setTargetAtTime(rumble * 0.22, now, 0.08);
      }

      if (alertCooldown > 0) alertCooldown -= dt;
      if (state.stalling && alertCooldown <= 0) {
        playTone(620, 0.14, 'square', 0.11, 520);
        alertCooldown = 0.42;
      }

      for (let i = 0; i < state.events.length; i++) {
        const ev = state.events[i];
        if (ev.type === 'ring') {
          const base = 520 + Math.min(ev.combo, 8) * 55;
          playTone(base, 0.16, 'triangle', 0.16);
          if (ev.perfect) {
            setTimeout(function () { playTone(base * 1.25, 0.22, 'sine', 0.18); }, 70);
          }
        } else if (ev.type === 'touchdown') {
          const strength = Math.min(Math.max(ev.intensity || 0.45, 0.25), 1.0);
          playTone(112, 0.24, 'sine', 0.13 + strength * 0.11, 42);
          playNoiseBurst(0.11, 1450, 2.2, 0.09 + strength * 0.08);
        } else if (ev.type === 'nose_touch') {
          playTone(90, 0.16, 'sine', 0.10, 46);
          playNoiseBurst(0.065, 1180, 2.4, 0.045);
        } else if (ev.type === 'landed') {
          playTone(523, 0.18, 'triangle', 0.18);
          setTimeout(function () { playTone(659, 0.18, 'triangle', 0.18); }, 110);
          setTimeout(function () { playTone(784, 0.34, 'triangle', 0.20); }, 220);
        } else if (ev.type === 'crash') {
          playTone(130, 0.45, 'sawtooth', 0.24, 34);
        }
      }
    }

    function toggleMute() {
      muted = !muted;
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(muted ? 0 : 0.32, ctx.currentTime, 0.04);
      }
      return muted;
    }

    return { unlock, update, toggleMute };
  }

  global.SKYWARD_AUDIO = { createAudioEngine };
})(window);
