// Momo's voice: synthesised meows, purrs and hisses, plus the
// Talking-Tom style "listen then repeat in a squeaky voice" microphone loop.
// Everything stays in the browser; recordings are never stored or sent.
'use strict';
function createMomoAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, master = null, noiseBuf = null, enabled = true;
  function init() {
    if (ctx || !AC) return ctx;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = .9;
    const comp = ctx.createDynamicsCompressor(); master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  function unlock() { init(); ctx?.resume().catch(() => {}); }
  const now = () => ctx.currentTime;
  function env(g, t, a, peak, d, end = .0001) {
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end, t + a + d);
  }
  function noise() { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s; }

  // A meow: buzzy source through two moving formants (m-ee-ow).
  const MEOWS = {
    hello: {f: 560, dur: .62, rise: 1.25, fall: .72, vol: .5},
    mrrp: {f: 640, dur: .26, rise: 1.3, fall: 1.1, vol: .45, trill: true},
    happy: {f: 700, dur: .5, rise: 1.2, fall: .9, vol: .45},
    ouch: {f: 520, dur: .38, rise: 1.5, fall: .6, vol: .55},
    oof: {f: 330, dur: .32, rise: 1.1, fall: .7, vol: .5},
    sad: {f: 480, dur: .95, rise: 1.08, fall: .62, vol: .42},
    grumpy: {f: 300, dur: .7, rise: 1.05, fall: .75, vol: .45, trill: true},
    yawn: {f: 380, dur: 1.4, rise: 1.25, fall: .45, vol: .3, breath: true},
    hungry: {f: 520, dur: .85, rise: 1.18, fall: .66, vol: .45},
    hot: {f: 900, dur: .5, rise: 1.4, fall: .8, vol: .45}
  };
  function meow(kind = 'hello', pitch = 1) {
    if (!enabled || !init()) return;
    const m = MEOWS[kind] || MEOWS.hello, t = now() + .01, f0 = m.f * pitch * (.95 + Math.random() * .1), dur = m.dur;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0 * .85, t); o.frequency.linearRampToValueAtTime(f0 * m.rise, t + dur * .38); o.frequency.exponentialRampToValueAtTime(f0 * m.fall, t + dur);
    const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = m.trill ? 28 : 6; vg.gain.value = f0 * (m.trill ? .06 : .018); vib.connect(vg).connect(o.frequency);
    const f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(); f1.type = f2.type = 'bandpass'; f1.Q.value = 6; f2.Q.value = 9;
    f1.frequency.setValueAtTime(600, t); f1.frequency.linearRampToValueAtTime(1300, t + dur * .4); f1.frequency.linearRampToValueAtTime(650, t + dur);
    f2.frequency.setValueAtTime(2600, t); f2.frequency.linearRampToValueAtTime(1800, t + dur * .45); f2.frequency.linearRampToValueAtTime(900, t + dur);
    const g = ctx.createGain(), g2 = ctx.createGain(); g2.gain.value = .6;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(m.vol, t + .05); g.gain.setValueAtTime(m.vol, t + dur * .6); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(f1).connect(g); o.connect(f2).connect(g2).connect(g); g.connect(master);
    if (m.breath) { const n = noise(), nf = ctx.createBiquadFilter(), ng = ctx.createGain(); nf.type = 'bandpass'; nf.frequency.value = 1500; nf.Q.value = .8; env(ng, t, .2, .12, dur); n.connect(nf).connect(ng).connect(master); n.start(t); n.stop(t + dur + .1); }
    o.start(t); vib.start(t); o.stop(t + dur + .05); vib.stop(t + dur + .05);
    return dur;
  }
  function hiss(len = .7) {
    if (!enabled || !init()) return; const t = now(), n = noise(), hp = ctx.createBiquadFilter(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    hp.type = 'highpass'; hp.frequency.value = 2400; bp.type = 'peaking'; bp.frequency.value = 5500; bp.gain.value = 8;
    env(g, t, .04, .35, len); n.connect(hp).connect(bp).connect(g).connect(master); n.start(t); n.stop(t + len + .1);
  }
  function munch(times = 3) {
    if (!enabled || !init()) return;
    for (let i = 0; i < times; i++) {
      const t = now() + i * .17, n = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 700; f.Q.value = 1.2; env(g, t, .01, .45, .09);
      n.connect(f).connect(g).connect(master); n.start(t, Math.random()); n.stop(t + .14);
    }
  }
  function lap(times = 4) {
    if (!enabled || !init()) return;
    for (let i = 0; i < times; i++) { const t = now() + i * .2, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(320, t + .06); env(g, t, .005, .25, .07); o.connect(g).connect(master); o.start(t); o.stop(t + .1); }
  }
  function blip(from = 520, to = 1040, len = .1, vol = .18, type = 'sine') {
    if (!enabled || !init()) return; const t = now(), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len); env(g, t, .01, vol, len);
    o.connect(g).connect(master); o.start(t); o.stop(t + len + .05);
  }
  function chime() { if (!enabled || !init()) return; [784, 988, 1319].forEach((f, i) => { const t = now() + i * .11, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = f; env(g, t, .01, .22, .5); o.connect(g).connect(master); o.start(t); o.stop(t + .6); }); }
  function thud() { blip(180, 60, .18, .35, 'sine'); }

  // Purr: low rumble pulsing ~25 times a second, faded in and out.
  let purrNodes = null;
  function purr(on) {
    if (!init()) return;
    if (on && enabled && !purrNodes) {
      const t = now(), n = noise(), lp = ctx.createBiquadFilter(), amp = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain(), out = ctx.createGain();
      const hum = ctx.createOscillator(), humG = ctx.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 340; amp.gain.value = .5; lfo.frequency.value = 24; depth.gain.value = .5; lfo.connect(depth).connect(amp.gain);
      hum.frequency.value = 52; humG.gain.value = .35; hum.connect(humG).connect(amp);
      out.gain.setValueAtTime(.0001, t); out.gain.exponentialRampToValueAtTime(.55, t + .4);
      n.connect(lp).connect(amp).connect(out).connect(master); n.start(); lfo.start(); hum.start();
      purrNodes = {n, lfo, hum, out};
    } else if (!on && purrNodes) {
      const p = purrNodes, t = now(); purrNodes = null;
      p.out.gain.cancelScheduledValues(t); p.out.gain.setValueAtTime(Math.max(.0001, p.out.gain.value), t); p.out.gain.exponentialRampToValueAtTime(.0001, t + .5);
      for (const s of [p.n, p.lfo, p.hum]) s.stop(t + .55);
    }
  }
  // Soft snore while asleep.
  let snoreTimer = 0;
  function snore(on) {
    clearInterval(snoreTimer); snoreTimer = 0;
    if (!on) return;
    const breath = () => {
      if (!enabled || !init() || ctx.state !== 'running') return;
      const t = now(), n = noise(), lp = ctx.createBiquadFilter(), g = ctx.createGain(); lp.type = 'lowpass'; lp.frequency.value = 260;
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.16, t + 1.1); g.gain.exponentialRampToValueAtTime(.0001, t + 2.1);
      n.connect(lp).connect(g).connect(master); n.start(t); n.stop(t + 2.2);
    };
    breath(); snoreTimer = setInterval(breath, 4500);
  }

  // ---------- Listen & repeat ----------
  const mic = {on: false, stream: null, src: null, proc: null, sink: null, recording: false, blocked: false, chunks: [], preroll: [], floor: .008,
    loud: 0, quiet: 0, total: 0, level: 0, playing: null, analyser: null, onStart: null, onEnd: null, onLevel: null};
  async function listen(handlers) {
    if (mic.on) return true; init(); await ctx.resume();
    if (!navigator.mediaDevices?.getUserMedia) throw Error('unsupported');
    mic.stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}});
    Object.assign(mic, handlers, {on: true, recording: false, blocked: false, chunks: [], preroll: [], loud: 0});
    mic.src = ctx.createMediaStreamSource(mic.stream);
    mic.proc = ctx.createScriptProcessor(2048, 1, 1); mic.sink = ctx.createGain(); mic.sink.gain.value = 0;
    mic.src.connect(mic.proc); mic.proc.connect(mic.sink).connect(ctx.destination);
    const frameDur = 2048 / ctx.sampleRate;
    mic.proc.onaudioprocess = e => {
      const d = e.inputBuffer.getChannelData(0); let sum = 0; for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
      const rms = Math.sqrt(sum / d.length); mic.level = rms; mic.onLevel?.(rms);
      if (mic.blocked) { mic.preroll.length = 0; return; }
      const thr = Math.max(.018, mic.floor * 3.2), copy = new Float32Array(d);
      if (!mic.recording) {
        mic.preroll.push(copy); while (mic.preroll.length * frameDur > .35) mic.preroll.shift();
        if (rms > thr) { if (++mic.loud >= 2) { mic.recording = true; mic.chunks = mic.preroll.slice(); mic.quiet = 0; mic.total = mic.chunks.length * frameDur; mic.onStart?.(); } }
        else { mic.loud = 0; mic.floor = mic.floor * .97 + rms * .03; }
      } else {
        mic.chunks.push(copy); mic.total += frameDur;
        mic.quiet = rms < thr * .7 ? mic.quiet + frameDur : 0;
        if (mic.quiet > .8 || mic.total > 8) finish();
      }
    };
    return true;
  }
  function finish() {
    mic.recording = false; mic.loud = 0;
    const keep = Math.max(0, mic.chunks.length - Math.floor((mic.quiet - .15) / (2048 / ctx.sampleRate)));
    const chunks = mic.chunks.slice(0, keep); mic.chunks = [];
    const len = chunks.reduce((n, c) => n + c.length, 0);
    if (len / ctx.sampleRate < .35) { mic.onEnd?.(null); return; }
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), out = buf.getChannelData(0); let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    // Normalise and fade the edges.
    let peak = 0; for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(out[i]));
    const gain = Math.min(6, .85 / Math.max(peak, 1e-3)), fade = Math.min(len / 4, ctx.sampleRate * .03);
    for (let i = 0; i < len; i++) out[i] *= gain * Math.min(1, i / fade, (len - i) / fade);
    mic.blocked = true; mic.onEnd?.(buf);
  }
  function play(buf, rate = 1.55) {
    init(); const src = ctx.createBufferSource(), an = ctx.createAnalyser(), g = ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate; an.fftSize = 1024; g.gain.value = enabled ? 1 : 0;
    src.connect(an).connect(g).connect(master); src.start();
    const data = new Float32Array(an.fftSize);
    const level = () => { an.getFloatTimeDomainData(data); let s = 0; for (const v of data) s += v * v; return Math.sqrt(s / data.length); };
    mic.playing = src;
    const ended = new Promise(res => src.onended = () => { mic.playing = null; setTimeout(() => { mic.blocked = false; }, 350); res(); });
    return {level, ended, stop: () => { try { src.stop(); } catch {} }};
  }
  function block(v) { mic.blocked = v; if (v) { mic.recording = false; mic.chunks = []; } }
  function stopListening() {
    if (!mic.on) return; mic.on = false; mic.recording = false;
    try { mic.proc.disconnect(); mic.src.disconnect(); } catch {}
    mic.stream?.getTracks().forEach(t => t.stop()); mic.stream = null;
  }
  return {
    unlock, meow, hiss, munch, lap, blip, chime, thud, purr, snore, listen, stopListening, play, block,
    get listening() { return mic.on; }, get recording() { return mic.recording; }, get level() { return mic.level; },
    set enabled(v) { enabled = v; if (!v) { purr(false); } if (master) master.gain.value = v ? .9 : 0; }, get enabled() { return enabled; },
    get ready() { return !!ctx; }
  };
}
