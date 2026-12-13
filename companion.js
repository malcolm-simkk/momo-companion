// Momo's brain: idle life, touch reactions, voice repeat, food, yarn, sleep and needs.
'use strict';
(async function () {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const app = $('#app'), canvas = $('#momo'), fx = $('#fx'), bubble = $('#bubble'), line = $('#line'), shadowEl = $('.shadow'), yarnEl = $('.yarn');
  const audio = createMomoAudio();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rand = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => (t = clamp(t), t * t * (3 - 2 * t));
  const bump = (k, a = 0, b = 1) => (k < a || k > b) ? 0 : Math.sin(Math.PI * (k - a) / (b - a));
  const store = {get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }};

  // ---------- load the 3D model ----------
  async function loadBytes() {
    if (/^https?:/.test(location.protocol)) {
      try { const r = await fetch('momo.glb?v=gif13'); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch {}
    }
    await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'model-data.js?v=gif13'; s.onload = res; s.onerror = rej; document.head.append(s); });
    const bin = atob(momoModelData), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  let momo = null;
  try { momo = createMomo(canvas, await loadBytes()); await momo?.ready; } catch (e) { console.warn('3D unavailable, using portrait', e); momo = null; }
  if (!momo) momo = portraitMomo();

  // Simple 2D stand-in when WebGL is missing.
  function portraitMomo() {
    const img = $('#portrait'); img.hidden = false; canvas.style.opacity = 0;
    let s = {};
    const box = () => { const W = canvas.clientWidth, H = canvas.clientHeight, h = H * (s.size || .5), w = h * 409 / 650; return {W, H, h, w, x: W / 2 - w / 2, y: H * (s.feetY || .86) - h}; };
    return {
      ready: Promise.resolve(),
      draw(state) {
        s = state; const b = box();
        img.style.cssText = `inset:auto;left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;transform-origin:50% 100%;transform:translateY(${-state.lift * b.h / 6}px) scaleY(${1 - state.squash}) rotate(${state.headRoll * 12}deg)`;
        const src = state.eyes > .5 ? (state.asleep ? 'sleepy.png' : 'happy.png') : state.mouth > .3 ? 'alert.png' : 'calm.png';
        if (!img.src.endsWith(src)) img.src = src;
      },
      pick(x, y) { const b = box(), u = (x - b.x) / b.w, v = (y - b.y) / b.h; if (u < 0 || u > 1 || v < 0 || v > 1) return 'none'; if (v < .2) return 'ear'; if (v < .5) return 'head'; if (u > .7 && v > .8) return 'tail'; if (v > .85) return 'paw'; return 'belly'; },
      project(x, y) { const b = box(); return {x: b.W / 2 + x * b.h / 6, y: b.y + b.h - (y + (s.lift || 0)) * b.h / 6, unit: b.h / 6}; }
    };
  }

  // ---------- needs & friendship ----------
  const care = Object.assign({fullness: 72, joy: 70, energy: 80, xp: 0, level: 1, lightsOff: false, updated: Date.now()}, store.get('momo-care-v2', {}));
  for (const k of ['fullness', 'joy', 'energy', 'xp', 'level', 'updated']) if (!Number.isFinite(care[k])) care[k] = {fullness: 72, joy: 70, energy: 80, xp: 0, level: 1, updated: Date.now()}[k];
  const xpNeed = () => 30 + care.level * 20;
  function tickCare(change = {}) {
    const now = Date.now(), h = clamp((now - care.updated) / 36e5, 0, 72);
    const sleeping = S.asleep;
    const rate = {fullness: -4, joy: -3, energy: sleeping ? 32 : -2.5};
    for (const k of Object.keys(rate)) care[k] = clamp(care[k] + h * rate[k] + (change[k] || 0), 0, 100);
    care.updated = now; store.set('momo-care-v2', care); renderNeeds();
  }
  function renderNeeds() {
    for (const k of ['fullness', 'joy', 'energy']) {
      const el = $('#need-' + k); el.querySelector('.val').style.strokeDashoffset = 125.7 * (1 - care[k] / 100);
      el.classList.toggle('low', care[k] < 25); el.title = `${el.querySelector('span').textContent} ${Math.round(care[k])}%`;
    }
    $('#lvl').textContent = care.level; $('#xpbar').style.width = (100 * care.xp / xpNeed()) + '%';
  }
  function addXP(n) {
    care.xp += n; let up = false;
    while (care.xp >= xpNeed()) { care.xp -= xpNeed(); care.level++; up = true; }
    renderNeeds(); store.set('momo-care-v2', care);
    if (up) setTimeout(() => {
      audio.chime(); $('.level').classList.remove('up'); void $('.level').offsetWidth; $('.level').classList.add('up');
      const h = headTop(); for (let i = 0; i < 10; i++) particle('star', h.x, h.y + 40, {dx: rand(-120, 120), dy: rand(-90, 60)});
      say(`Friendship level ${care.level}! You’re my favourite human.`, 3600); if (!S.asleep) playClip('happyHop');
    }, 400);
  }

  // ---------- state ----------
  const T0 = performance.now();
  const S = {
    yaw: 0, targetYaw: 0, lastDrag: -1e9, look: {x: 0, y: 0}, lookTarget: {x: 0, y: 0}, pointer: null, pointerAt: -1e9, glanceAt: 0,
    clip: null, asleep: false, nap: false, stroking: false, strokeDir: 0, strokeTick: 0, lastStroke: -1e9,
    lastInteract: T0, nextIdle: T0 + 9000, blinkAt: T0 + 2000, blinkEnd: 0, twitch: {L: -1e9, R: -1e9}, nextTwitch: T0 + 3000,
    hearing: false, playback: null, ttsUntil: 0, down: null,
    play: {on: false, score: 0, lastToss: 0, ball: null}, size: .5, feetY: .86, started: false,
    walk: {mode: 'sit', stand: 0, x: 0, face: 0, gait: 0, amt: 0, plan: [], lastStroll: T0}
  };
  if (care.lightsOff) { S.asleep = true; app.classList.add('lightsoff'); }
  tickCare(); renderNeeds();

  // ---------- layout ----------
  let W = 0, H = 0, hudBottom = 0;
  function layout() {
    W = app.clientWidth; H = app.clientHeight;
    hudBottom = $('.hud').getBoundingClientRect().bottom;
    const dockTop = $('.dock').getBoundingClientRect().top;
    const feet = Math.min(dockTop - 14, H * .9);
    S.feetY = feet / H;
    S.size = clamp((feet - hudBottom - 96) / H, .26, .56);
    app.style.setProperty('--feet', (S.feetY * 100) + '%');
  }
  addEventListener('resize', layout); layout();

  // ---------- clips ----------
  const CLIPS = {
    // The GIF waves at frames 22–25, jumps at 26–31 and bows at 32–38.
    hello: {dur: .70, fn: k => {
      const paw = ease(k * 3) * (1 - ease((k - .62) / .38));
      return {paw: 1.15 * paw, wave: .85 * Math.sin(k * Math.PI * 3) * paw,
        headRoll: -.10 * paw, tailLift: .45 * paw, mouth: .36 * bump(k)};
    }},
    bow: {dur: 1.08, fn: k => {
      const dip = ease(k / .4) * (1 - ease((k - .4) / .48));
      return {headPitch: .46 * dip, earL: .72 * dip, earR: .72 * dip,
        eyes: dip, squash: .075 * dip, tailSway: .12 * dip};
    }},
    pawWash: {dur: .90, fn: k => {
      const reach = bump(k);
      return {paw: .70 * reach, headPitch: .23 * reach, headRoll: -.17 * reach,
        headYaw: -.18 * reach, eyes: reach, mouth: .22 * reach};
    }},
    earL: {dur: .55, fn: (k, s, b) => ({earL: b.earL + .7 * Math.sin(k * Math.PI * 4) * (1 - k), headRoll: -.07 * bump(k), eyes: k < .4 ? 1 : 0})},
    earR: {dur: .55, fn: (k, s, b) => ({earR: b.earR + .7 * Math.sin(k * Math.PI * 4) * (1 - k), headRoll: .07 * bump(k), eyes: k < .4 ? 1 : 0})},
    highFive: {dur: 1.6, fn: (k, s) => ({paw: ease(k * 3.2) * (1 - ease((k - .78) * 4.5)) * 1.2, wave: k > .35 && k < .75 ? .5 * Math.sin(s * 9) : 0, eyes: k > .3 ? 1 : 0, mouth: bump(k, .05, .45) * .55, headRoll: -.14, tailLift: .7 * bump(k), earL: -.12, earR: -.12})},
    yawn: {dur: 2.6, fn: k => { const o = ease(k / .38) * (1 - ease((k - .66) / .3)); return {mouth: o, eyes: k > .12 && k < .88 ? 1 : 0, headPitch: -.24 * o, earL: .4 * o, earR: .4 * o, headRoll: .06 * o}; }},
    groom: {dur: 3.4, fn: (k, s) => ({paw: .62 * ease(k * 5) * (1 - ease((k - .82) * 6)) + .05 * Math.sin(s * 7), headPitch: .2 * bump(k, 0, 1), headYaw: -.2 * bump(k), headRoll: -.1 * bump(k), eyes: k > .12 && k < .9 ? 1 : 0, mouth: k > .22 && k < .82 ? .28 + .2 * Math.sin(s * 14) : 0})},
    lookAround: {dur: 3.4, fn: k => ({headYaw: .6 * Math.sin(k * Math.PI * 2), headPitch: -.06, earL: -.15, earR: -.15})},
    tailTap: {dur: 1.8, fn: (k, s) => ({tailLift: .75 * Math.abs(Math.sin(s * 6)) * bump(k), tailSway: .35 * Math.sin(s * 3)})},
    eat: {dur: 1.9, fn: (k, s) => ({headPitch: .16 * bump(k), eyes: 1, mouth: .18 + .5 * Math.abs(Math.sin(s * 9)), earL: .22, earR: .22, tailLift: .5})},
    sip: {dur: 1.9, fn: (k, s) => ({headPitch: .2 * bump(k), eyes: 1, mouth: .3 + .25 * Math.abs(Math.sin(s * 11)), tailLift: .5})},
    spicy: {dur: 2.8, fn: (k, s) => ({blush: k < .8 ? ease(k * 6) : 1 - ease((k - .8) / .2), lift: .6 * Math.abs(Math.sin(Math.PI * k * 3)) * (1 - k * .6), mouth: .95, eyes: 0, earL: .95, earR: .95, headYaw: .28 * Math.sin(s * 22) * (1 - k), tailLift: 1, tailSway: .9 * Math.sin(s * 16)})},
    refuse: {dur: 1.3, fn: (k, s) => ({headYaw: .5 * Math.sin(s * 12) * (1 - k), eyes: 1, earL: .35, earR: .35, mouth: 0})},
    catch: {dur: .8, fn: k => ({lift: .75 * bump(k, .1, .9), paw: 1.15 * bump(k, .05, .95), squash: .1 * bump(k, 0, .12) + .06 * bump(k, .88, 1), eyes: 0, mouth: bump(k, .2, .75) * .5, tailLift: .9 * bump(k), earL: -.2, earR: -.2})},
    miss: {dur: 1.1, fn: k => ({lean: .16 * bump(k), headYaw: -.45 * bump(k), headPitch: .2 * bump(k), earL: .55, earR: .55, mouth: bump(k, .3, .8) * .4, eyes: k > .5 ? 1 : 0})},
    happyHop: {dur: .84, fn: k => {
      const flight = clamp((k - .12) / .72);
      return {lift: .72 * 4 * flight * (1 - flight), eyes: k > .24 && k < .65 ? 1 : 0,
        mouth: .32 * bump(k), tailLift: .7 * bump(k), earL: -.12, earR: -.12,
        squash: .06 * (bump(k, 0, .18) + bump(k, .8, 1))};
    }},
    wakeGrumpy: {dur: 1.8, fn: (k, s) => ({eyes: k < .12 || k > .8 ? 1 : 0, headPitch: .12, earL: .75, earR: .75, mouth: k > .25 && k < .62 ? .22 + .14 * Math.sin(s * 10) : 0, headRoll: .05})},
    complain: {dur: 2.0, fn: k => ({earL: .75, earR: .75, headPitch: .22 * bump(k), headRoll: -.08 * bump(k), mouth: bump(k, .15, .6) * .55, tailLift: 0, eyes: k > .62 ? 1 : 0})},
    pounce: {dur: .7, fn: k => ({lift: .35 * bump(k, .1, .7), squash: .12 * bump(k, 0, .15), headPitch: .15 * bump(k), earL: -.2, earR: -.2, eyes: 0, mouth: bump(k, .2, .6) * .4, tailLift: .6})},
  };
  // Interpolate joint samples at the GIF's original frame boundaries.
  function gesture(track) {
    const duration = track.holds.reduce((sum, ms) => sum + ms, 0);
    return {dur: duration / 1000, fn(k) {
      let time = k * duration, i = 0;
      while (i < track.holds.length - 1 && time >= track.holds[i]) time -= track.holds[i++];
      const weight = ease(time / track.holds[i]);
      const pose = {};
      for (const [joint, values] of Object.entries(track.channels)) {
        pose[joint] = lerp(values[i], values[i + 1] ?? values[i], weight);
      }
      return pose;
    }};
  }
  for (const [name, track] of Object.entries(momo.motion?.gestures || {})) {
    CLIPS[name] = gesture(track);
  }
  const sourceTimes = momo.motion?.frameDurations;
  const stridePeriod = sourceTimes ? sourceTimes.slice(6, 10).reduce((a,b) => a+b,0) / 1000 : .48;
  const stepRate = run => 2 * Math.PI / (stridePeriod * (run ? .8 : 1));

  function playClip(name, onEnd) {
    const c = CLIPS[name] || CLIPS[{curiousTilt:'lookAround', pawTap:'highFive', blink:'earL'}[name]];
    if (!c) return;
    S.clip = {name, t0: performance.now(), dur: c.dur * 1000, fn: c.fn, onEnd};
  }

  // ---------- speech bubble & voice ----------
  let bubbleTimer = 0;
  function say(text, ms = 2600) {
    line.textContent = text; bubble.classList.add('on');
    clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => bubble.classList.remove('on'), ms);
  }
  const synth = window.speechSynthesis;
  function speak(text, squeaky = false) {
    say(text, Math.max(2400, text.length * 75 + 1200));
    const fallback = () => { S.ttsUntil = performance.now() + Math.min(5000, 400 + text.length * 55); };
    if (!audio.enabled || !synth) return fallback();
    try {
      synth.cancel(); const u = new SpeechSynthesisUtterance(text);
      const voices = synth.getVoices().filter(v => /^en/i.test(v.lang));
      u.voice = voices.find(v => /Google UK English Male|Daniel|Ryan|Guy|Aaron|Fred/i.test(v.name)) || voices[0] || null;
      u.pitch = squeaky ? 2 : 1.7; u.rate = squeaky ? 1.12 : 1.02; u.volume = 1;
      u.onstart = () => { S.ttsUntil = performance.now() + 60000; };
      u.onend = u.onerror = () => { S.ttsUntil = 0; };
      synth.speak(u); fallback();
    } catch { fallback(); }
  }
  synth?.getVoices();

  // ---------- particles ----------
  const HEART = '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.1C.9 8.6 3 5 6.6 5c2.2 0 3.6 1.3 5.4 3.2C13.8 6.3 15.2 5 17.4 5 21 5 23.1 8.6 21.6 11.9 19.5 16.4 12 21 12 21z"/></svg>';
  function particle(kind, x, y, o = {}) {
    if (reduce && kind !== 'z') return;
    const el = document.createElement('span'); el.className = 'p ' + kind;
    el.style.setProperty('--x', x + 'px'); el.style.setProperty('--y', y + 'px');
    el.style.setProperty('--dx', (o.dx ?? rand(-30, 30)) + 'px'); el.style.setProperty('--dy', (o.dy ?? 0) + 'px');
    if (o.delay) el.style.animationDelay = o.delay + 'ms';
    if (kind === 'heart') el.innerHTML = HEART;
    if (kind === 'z') el.textContent = pick(['z', 'Z', 'z']);
    if (kind === 'note') el.textContent = pick(['♪', '♫']);
    el.addEventListener('animationend', () => el.remove()); fx.append(el);
  }
  const headTop = () => momo.project(0, 5.6, 0, true);
  const mouthAt = () => momo.project(0, 3.3, 1.3, true);

  // ---------- sleep ----------
  let zTimer = 0;
  function setAsleep(on, nap = false) {
    S.asleep = on; S.nap = on && nap; audio.snore(on); if (on) { stopWalk(); S.clip = null; }
    clearInterval(zTimer);
    if (on) zTimer = setInterval(() => { const h = headTop(); particle('z', h.x + 40, h.y + 30); }, 1700);
  }
  function wake(grumpy = false) {
    if (!S.asleep) return;
    setAsleep(false); playClip(grumpy ? 'wakeGrumpy' : 'yawn'); audio.meow(grumpy ? 'grumpy' : 'yawn');
  }
  function setLights(off) {
    care.lightsOff = off; app.classList.toggle('lightsoff', off);
    const btn = $('[data-act=lights]'); btn.setAttribute('aria-pressed', off); $('#lightsLabel').textContent = off ? 'Wake' : 'Lights';
    if (off) { setAsleep(true); S.clip = null; say(pick(['Goodnight… leave the moon on for me.', 'Nap time. Wake me if there’s salmon.', 'Mm. Five hours. Maybe six.']), 2600); audio.meow('yawn'); stopPlay(); }
    else { setAsleep(false); playClip('yawn', () => { playClip('hello'); audio.meow('hello'); }); audio.meow('yawn'); say(pick(['Morning already? I was dreaming about yarn.', 'Hello again. Did I snore?']), 2800); }
    tickCare(); touch();
  }
  if (care.lightsOff) { setAsleep(true); $('[data-act=lights]').setAttribute('aria-pressed', true); $('#lightsLabel').textContent = 'Wake'; }

  function touch() {
    if (S.walk.autonomous) stopWalk();
    if (S.clip?.autonomous) S.clip = null;
    S.lastInteract = performance.now();
    S.nextIdle = S.lastInteract + rand(3200, 4800);
  }

  // ---------- touch reactions ----------
  const LINES = {
    head: ['Right between the ears, please.', 'Mrrp. That feels nice.', 'A little bow for you.'],
    belly: ['That tickles!', 'A belly rub! My favourite.'],
    paw: ['High five!', 'Paw-some.', 'Up top!', 'Beans for you.'],
    tail: ['See that little curl?', 'My tail says hello too.'],
    ear: ['That tickles!', 'Eep!', 'Did you hear something? Oh, it was you.'],
    stroke: ['Mmm, more please.', 'Right there. Perfect.', 'I could get used to this.', 'Purr-fect.']
  };
  function poke(zone, x, y) {
    touch(); audio.unlock();
    if (S.asleep) {
      if (care.lightsOff) { playClip('wakeGrumpy', () => {}); audio.meow('grumpy'); say(pick(['Mmh… it’s dark. Sleepy time.', 'Five more minutes…', 'Zzz… tell me tomorrow.']), 2200); return; }
      wake(true); say('Whuh? I was only resting my eyes.'); return;
    }
    for (let i = 0; i < 5; i++) particle('star', x, y, {dx: rand(-50, 50), dy: rand(-50, 30)});
    if (zone === 'head') { playClip('bow'); audio.meow('mrrp'); say(pick(LINES.head)); tickCare({joy: 1}); addXP(1); }
    else if (zone === 'ear') { const h = momo.project(0, 4, 0, true); playClip(x < h.x ? 'earL' : 'earR'); audio.meow('mrrp', 1.2); say(pick(LINES.ear)); addXP(1); }
    else if (zone === 'belly') { playClip('happyHop'); audio.meow('happy'); say(pick(LINES.belly)); tickCare({joy: 1}); addXP(1); }
    else if (zone === 'paw') { playClip('highFive'); setTimeout(() => { audio.blip(700, 1400, .12, .2); audio.meow('happy', 1.1); }, 300); say(pick(LINES.paw)); tickCare({joy: 2}); addXP(2); }
    else if (zone === 'tail') { playClip('tailTap'); audio.meow('mrrp'); say(pick(LINES.tail)); tickCare({joy: 1}); addXP(1); }
  }
  function strokeStart() {
    touch(); audio.unlock();
    if (S.asleep && !care.lightsOff && S.nap) { /* stays asleep, purrs in his sleep */ }
    S.stroking = true; audio.purr(true);
  }
  function strokeMove(dx) {
    S.strokeDir = clamp(S.strokeDir * .8 + dx * .02, -1, 1);
    const now = performance.now(); S.lastStroke = now;
    if (now - S.strokeTick > 380) {
      S.strokeTick = now; const h = headTop(); particle('heart', h.x + rand(-50, 50), h.y + 40, {dx: rand(-30, 30)});
      tickCare({joy: .9}); addXP(.6); touch();
    }
  }
  function strokeEnd() {
    S.stroking = false;
    setTimeout(() => { if (!S.stroking) audio.purr(false); }, 700);
    if (!S.asleep && Math.random() < .5) setTimeout(() => { if (!S.stroking) { audio.meow('mrrp', 1.1); say(pick(LINES.stroke), 2000); } }, 500);
  }

  // ---------- pointer ----------
  const local = e => { const r = canvas.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };
  canvas.addEventListener('pointerdown', e => {
    if (!S.started) return;
    const p = local(e); const zone = momo.pick(p.x, p.y);
    touch();
    S.down = {...p, sx: p.x, zone, id: e.pointerId, moved: false, startYaw: S.targetYaw, mode: null};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    const p = local(e); S.pointer = p; S.pointerAt = performance.now();
    const d = S.down; if (!d || d.id !== e.pointerId) return;
    const dx = p.x - d.x, dy = p.y - d.y;
    if (!d.moved && Math.hypot(p.x - d.sx, dy) > 9) { d.moved = true; d.mode = (d.zone === 'head' || d.zone === 'ear') ? 'stroke' : 'spin'; if (d.mode === 'stroke') strokeStart(); }
    if (d.mode === 'stroke') strokeMove(dx);
    if (d.mode === 'spin') { S.targetYaw = d.startYaw + (p.x - d.sx) * Math.PI * 2 / Math.max(340, W * .8); S.lastDrag = performance.now(); touch(); }
    d.x = p.x; d.y = p.y;
  });
  const up = e => {
    const d = S.down; if (!d || d.id !== e.pointerId) return; S.down = null;
    if (d.mode === 'stroke') strokeEnd();
    if (!d.moved && e.type === 'pointerup') {
      if (d.zone !== 'none') poke(d.zone, d.x, d.y);
      else if (S.play.on) toss(d.x, d.y);
      else { S.lookTarget = {x: 0, y: 0}; S.pointer = {x: d.x, y: d.y}; S.pointerAt = performance.now(); }
    }
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('keydown', e => {
    if (!S.started) return;
    const k = e.key.toLowerCase(), c = momo.project(0, 2, 0);
    const map = {h: 'head', b: 'belly', p: 'paw', t: 'tail', e: 'ear'};
    if (map[k]) { e.preventDefault(); poke(map[k], c.x, c.y - 120); }
    else if (k === 'enter' || k === ' ') { e.preventDefault(); strokeStart(); let n = 0; const iv = setInterval(() => { strokeMove(n % 2 ? 8 : -8); if (++n > 8) { clearInterval(iv); strokeEnd(); } }, 200); }
    else if (k === 'arrowleft' || k === 'arrowright') { e.preventDefault(); touch(); S.targetYaw += (k === 'arrowleft' ? -1 : 1) * Math.PI / 6; S.lastDrag = performance.now(); }
  });

  // ---------- talk: listen & repeat ----------
  const talkBtn = $('[data-act=talk]'), chip = $('#listening'), listenText = $('#listenText');
  async function toggleTalk() {
    audio.unlock(); touch();
    if (audio.listening) {
      audio.stopListening(); talkBtn.setAttribute('aria-pressed', false); chip.hidden = true; S.hearing = false;
      say('Okay, ears off.', 1600); return;
    }
    try {
      await audio.listen({
        onStart: () => { S.hearing = true; S.walk.plan = S.walk.plan.filter(s => s.type !== 'walk' || !s.run); chip.classList.add('hot'); listenText.textContent = 'Momo is listening…'; if (S.asleep && !care.lightsOff) wake(); touch(); },
        onEnd: buf => {
          S.hearing = false; chip.classList.remove('hot'); listenText.textContent = 'Listening… say something!';
          if (!buf) return;
          const sleepy = S.asleep;
          const pb = audio.play(buf, sleepy ? 1.22 : 1.5 + Math.random() * .12);
          S.playback = pb; bubble.classList.remove('on'); touch();
          const iv = setInterval(() => { const h = headTop(); particle('note', h.x + rand(-60, 60), h.y + 60); }, 450);
          pb.ended.then(() => {
            clearInterval(iv); S.playback = null; tickCare({joy: 2}); addXP(2);
            if (!S.asleep && Math.random() < .35) setTimeout(() => { audio.meow('mrrp', 1.2); playClip('happyHop'); }, 250);
          });
        }
      });
      talkBtn.setAttribute('aria-pressed', true); chip.hidden = false;
      if (!S.asleep) { audio.meow('mrrp', 1.2); playClip('earL'); }
      say(S.asleep ? 'Zzz… I can still hear you…' : 'I’m all ears! Say something and I’ll say it back.', 2600);
    } catch (err) {
      console.warn(err); talkBtn.setAttribute('aria-pressed', false);
      say('I can’t hear you — the microphone is blocked. Type to me instead!', 3600); openChat(true);
    }
  }

  // ---------- chat ----------
  const chat = $('#chat'), input = $('#say');
  function openChat(on) {
    chat.hidden = !on; $('[data-act=chat]').classList.toggle('open', on);
    if (on) { closeTray(); setTimeout(() => input.focus(), 30); }
  }
  function reply(raw) {
    const s = raw.toLowerCase(); touch();
    if (S.asleep && care.lightsOff) { speak('Zzz… ' + raw, true); return; }
    if (S.asleep) wake();
    const low = Object.entries({fullness: 'peckish', joy: 'a bit lonely', energy: 'sleepy'}).filter(([k]) => care[k] < 35).map(([, v]) => v);
    const rules = [
      [/^(wave|jump|hop|bow|wash|tilt|tap|blink|walk|run)[!. ]*$/i, m => {
        const command = m[1].toLowerCase();
        if (command === 'walk' || command === 'run') return stroll(command === 'run');
        playClip({wave:'hello',jump:'happyHop',hop:'happyHop',bow:'bow',wash:'pawWash',tilt:'curiousTilt',tap:'pawTap',blink:'blink'}[command]);
      }],
      [/^(repeat|say)\s+(.+)/i, m => { speak(raw.replace(/^(repeat|say)\s+/i, ''), true); }],
      [/\b(hello|hi|hey|yo|morning|evening)\b/, () => { playClip('hello'); speak(pick(['Hello, you! I was just thinking about you.', 'Hi hi! My whiskers knew you were coming.'])); }],
      [/how are you|how r u|you ok/, () => speak(low.length ? `Honestly? A little ${low.join(' and ')}.` : 'Fluffy, fed and fabulous. Thanks for asking!')],
      [/your name|who are you|what are you/, () => speak('I’m Momo. Glasses for reading, scarf for style.')],
      [/love|cute|good boy|adorable|best/, () => { playClip('happyHop'); speak('Stop it, my ears are going warm.'); const h = headTop(); for (let i = 0; i < 6; i++) particle('heart', h.x + rand(-60, 60), h.y + 50, {delay: i * 90}); tickCare({joy: 5}); }],
      [/sad|lonely|stress|tired|upset|bad day/, () => { speak('Come sit with me. I’ll purr for you.'); audio.purr(true); setTimeout(() => audio.purr(false), 4000); }],
      [/joke|funny/, () => speak(pick(['Why did the cat sit on the laptop? To keep an eye on the mouse.', 'What do cats eat for breakfast? Mice Krispies.']))],
      [/hungry|food|eat|treat|snack|fish|salmon/, () => { speak('Did someone say snacks?'); openTray(true); }],
      [/play|yarn|ball|game/, () => startPlay()],
      [/sleep|nap|bed|goodnight|night/, () => setLights(true)],
      [/glasses|scarf/, () => speak('The glasses are for important cat business. The scarf has my initial on it.')],
      [/meow|mew|nya/, () => { audio.meow('hello'); playClip('hello'); say('Meow! You speak cat?'); }]
    ];
    for (const [re, fn] of rules) { const m = raw.match(re) || s.match(re); if (m) { fn(m); addXP(1); return; } }
    speak(raw, true); addXP(1);
  }
  chat.addEventListener('submit', e => { e.preventDefault(); const v = input.value.trim(); if (!v) return; input.value = ''; audio.unlock(); reply(v); });

  // ---------- food ----------
  const tray = $('#tray');
  function openTray(on) { tray.hidden = !on; $('[data-act=feed]').classList.toggle('open', on); if (on) openChat(false); }
  function closeTray() { openTray(false); }
  const FOOD = {
    fish: {fullness: 22, joy: 4, clip: 'eat', sound: () => audio.munch(4), line: ['Mmm, salmon! My favourite.', 'Fresh fish? You spoil me.']},
    milk: {fullness: 10, joy: 4, clip: 'sip', sound: () => audio.lap(6), line: ['Slurp. Do I have a milk moustache?', 'Creamy. Exactly how I like it.']},
    cookie: {fullness: 8, joy: 7, clip: 'eat', sound: () => audio.munch(5), line: ['Crunchy! Don’t tell the vet.', 'Cookie! Cookie! Cookie!']},
    chili: {fullness: 2, joy: 3, clip: 'spicy', sound: () => { audio.munch(2); setTimeout(() => { audio.meow('hot', 1.1); audio.hiss(.6); }, 350); }, line: ['HOT HOT HOT!', 'Why is my face on fire?!']}
  };
  function feed(kind, fromEl) {
    touch(); audio.unlock(); closeTray();
    if (S.asleep && care.lightsOff) { say('Zzz… breakfast in the morning…'); return; }
    if (S.asleep) wake();
    if (care.fullness > 94 && kind !== 'chili') { playClip('refuse'); audio.meow('grumpy', 1.1); say(pick(['I’m stuffed. Maybe later?', 'Not another bite. Okay, maybe one. Later.'])); return; }
    stopWalk();
    const f = FOOD[kind], r = fromEl.getBoundingClientRect(), a = app.getBoundingClientRect(), m = mouthAt();
    const el = document.createElement('span'); el.className = 'p food'; el.innerHTML = fromEl.querySelector('svg').outerHTML; fx.append(el);
    const x0 = r.left - a.left + r.width / 2 - 30, y0 = r.top - a.top, x1 = m.x - 30, y1 = m.y - 30;
    const anim = el.animate([
      {transform: `translate(${x0}px,${y0}px) scale(.8)`},
      {transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 120}px) scale(1.1) rotate(-20deg)`, offset: .5},
      {transform: `translate(${x1}px,${y1}px) scale(.55) rotate(10deg)`}
    ], {duration: reduce ? 1 : 700, easing: 'ease-in-out', fill: 'forwards'});
    S.lookTarget = {x: 0, y: .05}; playClip('lookAround'); S.clip.dur = 700; S.clip.fn = k => ({mouth: ease(k) * .9, eyes: 0, headPitch: -.08, earL: -.2, earR: -.2});
    anim.onfinish = () => {
      el.remove(); playClip(f.clip); f.sound();
      const p = mouthAt();
      for (let i = 0; i < 6; i++) particle(kind === 'milk' ? 'star' : 'crumb', p.x + rand(-20, 20), p.y + 10, {dx: rand(-60, 60), delay: i * 60});
      if (kind === 'chili') { const h = headTop(); for (let i = 0; i < 10; i++) particle('steam', h.x + rand(-70, 70), h.y + 60, {dx: rand(-40, 40), delay: i * 140}); }
      setTimeout(() => say(pick(f.line)), kind === 'chili' ? 300 : 900);
      tickCare({fullness: f.fullness, joy: f.joy}); addXP(3);
    };
  }
  $$('[data-food]').forEach(b => b.addEventListener('click', () => feed(b.dataset.food, b)));

  // ---------- yarn ----------
  const playBtn = $('[data-act=play]');
  function floorSpot(side) { const c = momo.project(0, 0, 0); const off = rand(.22, .4) * Math.min(W, H * 1.4); return {x: clamp(c.x + side * off, 40, W - 40), y: c.y + rand(0, 26)}; }
  function startPlay() {
    touch(); if (S.asleep && care.lightsOff) { say('Zzz… too dark for yarn.'); return; }
    if (S.asleep) wake();
    if (care.energy < 12) { playClip('yawn'); audio.meow('yawn'); say('Too sleepy to play… maybe after a nap?'); return; }
    if (S.play.on) return stopPlay();
    const p = floorSpot(-1);
    S.play = {on: true, score: 0, lastToss: performance.now(), ball: {x: p.x, y: p.y, flying: null}};
    yarnEl.hidden = false; playBtn.setAttribute('aria-pressed', true); closeTray(); openChat(false);
    audio.meow('hello', 1.15); playClip('happyHop');
    say('Toss me the yarn! Tap anywhere in the room.', 3000);
  }
  function stopPlay() {
    if (!S.play.on) return; S.play.on = false; if (S.walk.mode === 'up') goHome(); yarnEl.hidden = true; playBtn.setAttribute('aria-pressed', false);
    if (S.play.score) say(`${S.play.score} catch${S.play.score>1?'es':''}! That was fun.`);
  }
  function toss(x, y) {
    const b = S.play.ball; if (!b || b.flying) return; touch(); S.play.lastToss = performance.now();
    const target = momo.project(.5, 2.4, 1.6), willCatch = Math.random() < .72 + care.energy / 500;
    b.restAt = 0; b.chased = false; if (S.walk.mode === 'up' && !S.walk.plan.length) stopWalk();
    b.flying = {x0: x, y0: y, x1: target.x, y1: target.y, t0: performance.now(), dur: 750, h: 130, catch: willCatch};
    b.x = x; b.y = y; audio.blip(300, 600, .1, .12);
  }
  function updateBall(now) {
    const b = S.play.ball; if (!S.play.on || !b) return;
    if (b.flying) {
      const f = b.flying, k = clamp((now - f.t0) / f.dur);
      b.x = lerp(f.x0, f.x1, k); b.y = lerp(f.y0, f.y1, k) - f.h * Math.sin(Math.PI * k);
      if (f.phase !== 'away' && k > .55 && !f.reacted) { f.reacted = true; playClip(f.catch ? 'catch' : 'miss'); }
      if (k >= 1) {
        if (f.phase === 'away') { b.flying = null; b.restAt = f.back ? 0 : now; }
        else {
          const side = Math.random() < .5 ? -1 : 1, spot = floorSpot(side);
          if (f.catch) {
            S.play.score++; audio.meow('mrrp', 1.25); audio.blip(500, 1000, .08, .15); tickCare({joy: 3, energy: -2}); addXP(2);
            const n = S.play.score;
            if (n % 5 === 0) { setTimeout(() => { playClip('happyHop'); audio.chime(); }, 700); say(`${n} in a row! I’m basically a professional.`); }
            else say(pick(['Got it!', 'Again! Again!', 'Nice throw!', `${n}!`]), 1400);
            const p = momo.project(.5, 2.6, 1.6); for (let i = 0; i < 4; i++) particle('star', p.x, p.y, {dx: rand(-50, 50), dy: rand(-50, 20)});
          } else { audio.meow('sad', 1.1); say(pick(['Missed! Again!', 'Whoops. My glasses slipped.', 'That one was too fast!']), 1600); tickCare({energy: -1}); }
          b.flying = {x0: b.x, y0: b.y, x1: spot.x, y1: spot.y, t0: now, dur: 650, h: 90, phase: 'away'};
        }
      }
    }
    if (b.restAt && !b.flying && !b.chased && now - b.restAt > 1800 && S.walk.mode === 'sit' && !S.clip && !S.asleep && care.energy > 15) { b.restAt = 0; chaseBall(); }
    yarnEl.style.transform = `translate(${b.x}px,${b.y}px) rotate(${(b.x * 3) % 360}deg)`;
    if (now - S.play.lastToss > 45000) stopPlay();
  }

  // ---------- buttons ----------
  $$('.act').forEach(b => b.addEventListener('click', () => {
    audio.unlock(); audio.blip(560, 840, .06, .08);
    touch();
    const a = b.dataset.act;
    if (a === 'feed') openTray(tray.hidden);
    if (a === 'play') startPlay();
    if (a === 'talk') toggleTalk();
    if (a === 'chat') openChat(chat.hidden);
    if (a === 'lights') setLights(!care.lightsOff);
  }));
  const soundBtn = $('#sound');
  audio.enabled = store.get('momo-sound', true);
  const renderSound = () => { soundBtn.setAttribute('aria-pressed', audio.enabled); soundBtn.setAttribute('aria-label', audio.enabled ? 'Sound on' : 'Sound off'); };
  renderSound();
  soundBtn.addEventListener('click', () => { audio.enabled = !audio.enabled; store.set('momo-sound', audio.enabled); renderSound(); if (!audio.enabled) synth?.cancel(); else { audio.unlock(); audio.meow('mrrp'); } if (S.asleep) audio.snore(audio.enabled); });
  const sheet = $('#sheet');
  $('#help').addEventListener('click', () => { sheet.hidden = false; $('#sheetClose').focus(); });
  $('#sheetClose').addEventListener('click', () => { sheet.hidden = true; });
  sheet.addEventListener('click', e => { if (e.target === sheet) sheet.hidden = true; });
  addEventListener('keydown', e => { if (e.key === 'Escape') { sheet.hidden = true; closeTray(); openChat(false); } });

  // ---------- time of day ----------
  function sky() { const h = new Date().getHours(); app.classList.remove('day', 'dusk', 'night'); app.classList.add(h >= 7 && h < 17 ? 'day' : h >= 17 && h < 19 || h >= 5 && h < 7 ? 'dusk' : 'night'); }
  sky(); setInterval(sky, 60000);
  setInterval(() => tickCare(), 20000);
  addEventListener('pagehide', () => { tickCare(); audio.stopListening(); });

  // ---------- walking on four paws ----------
  const approach = (v, t, d) => v + clamp(t - v, -d, d);
  function unitPx() { return momo.project(0, 0, 0, false, true).unit || 60; }
  function walkingSize() {
    // Leave space for the extended tail and a full stride on narrow screens.
    return Math.min(S.size, W * .72 / H);
  }
  function maxX() { return clamp(W * 3 / (H * walkingSize()) - 3.1, .8, 7); }
  function homeX0() { return momo.project(0, 0, 0, false, true).x - S.walk.x * unitPx(); }
  function stopWalk(sit = true) { const w = S.walk; w.plan = []; w.autonomous = false; if (sit) w.mode = 'sit'; }
  function walkPlan(steps) { const w = S.walk; w.autonomous = false; w.mode = 'up'; w.plan = [{type: 'pause', ms: 250}, ...steps]; w.lastStroll = performance.now(); }
  function stroll(zoomies = false) {
    const max = maxX(), w = S.walk; let at = w.x; const steps = [];
    const n = zoomies ? 4 : 1 + (Math.random() < .55) + (care.joy > 70 && Math.random() < .5);
    for (let i = 0; i < n; i++) {
      let t; let tries = 0; do { t = zoomies ? (i % 2 ? 1 : -1) * max * rand(.7, 1) : rand(-max, max); } while (Math.abs(t - at) < 1.6 && ++tries < 12);
      steps.push({type: 'walk', x: t, run: zoomies});
      if (!zoomies) { steps.push({type: 'pause', ms: rand(500, 1400)}); if (Math.random() < .5) steps.push({type: 'do', fn: () => playClip(pick(['lookAround', 'tailTap']))}, {type: 'pause', ms: 1500, face: 0}); }
      at = t;
    }
    steps.push({type: 'walk', x: 0, run: zoomies}, {type: 'pause', ms: 350});
    walkPlan(steps);
    if (zoomies) { audio.meow('happy', 1.2); say(pick(['ZOOMIES!', 'Can’t stop, won’t stop!']), 1800); }
    else if (Math.random() < .5) say(pick(['Stretch break.', 'Patrol time.', 'Just checking the room.', 'Where did I leave my yarn…']), 1800);
  }
  function goHome() { walkPlan([{type: 'walk', x: 0}, {type: 'pause', ms: 300}]); }
  function chaseBall() {
    const b = S.play.ball, u = unitPx(), bx = (b.x - homeX0()) / u, w = S.walk;
    const side = bx >= w.x ? 1 : -1, stopAt = clamp(bx - side * 1.7, -maxX(), maxX());
    b.chased = true;
    walkPlan([{type: 'walk', x: stopAt, run: Math.abs(stopAt - w.x) > 3},
      {type: 'do', fn: () => {
        playClip('pounce'); audio.blip(400, 900, .08, .15);
        setTimeout(() => { const home = homeX0(), y = momo.project(0, 0, 0, false, true).y; b.flying = {x0: b.x, y0: b.y, x1: home + rand(-80, 80), y1: y + rand(10, 30), t0: performance.now(), dur: 700, h: 110, phase: 'away', back: true}; b.chased = false; b.restAt = 0; }, 260);
      }},
      {type: 'pause', ms: 900}, {type: 'walk', x: 0}, {type: 'pause', ms: 300}]);
  }
  function walkUpdate(now, dt) {
    const w = S.walk;
    const busy = (S.clip && !['tailTap', 'lookAround', 'pounce'].includes(S.clip.name)) || S.down || S.stroking || S.hearing || S.playback;
    w.stand = approach(w.stand, w.mode === 'up' ? 1 : 0, dt / .5);
    let moving = false, run = false;
    if (w.mode === 'up' && w.stand > .97 && !busy) {
      const step = w.plan[0];
      if (!step) {
        stopWalk();
        S.nextIdle = now + rand(1400, 2400);
      }
      else if (step.type === 'walk') {
        const dx = clamp(step.x, -maxX(), maxX()) - w.x, dir = Math.sign(dx) || 1, faceT = dir * Math.PI / 2;
        w.face = approach(w.face, faceT, dt * 5);
        if (Math.abs(w.face - faceT) < .12) {
          run = !!step.run; moving = true;
          const sp = (run ? 3.6 : 1.6) * clamp(.5 + care.energy / 100, .6, 1.2);
          w.speed = sp; w.x += dir * Math.min(Math.abs(dx), sp * dt); w.gait += dt * stepRate(run);
          if (Math.abs(dx) <= sp * dt + .01) w.plan.shift();
        }
      } else if (step.type === 'pause') {
        w.face = approach(w.face, step.face ?? (w.plan.length === 1 ? 0 : w.face), dt * 4);
        step.until ??= now + step.ms; if (now > step.until) w.plan.shift();
      } else if (step.type === 'do') { w.plan.shift(); step.fn(); }
      if (moving) touchQuiet();
    }
    if (w.mode === 'sit') w.face = approach(w.face, 0, dt * 4);
    w.amt = approach(w.amt, moving ? 1 : 0, dt * 6); w.run = run;
    const limit = lerp(Math.max(0, W / (2 * Math.min(H * S.size / 6, W * .82 / 3.6)) - 1.84), maxX(), ease(w.stand));
    w.x = clamp(w.x, -limit, limit);
  }
  function touchQuiet() { S.nextIdle = Math.max(S.nextIdle, performance.now() + 3000); }

  // ---------- idle life ----------
  // Every round includes the complete set of GIF gestures and two outings.
  const routine = [];
  function nextActivity() {
    if (!routine.length) {
      const gestures = ['hello', 'happyHop', 'bow', 'curiousTilt', 'pawTap', 'pawWash'];
      for (let i = gestures.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [gestures[i], gestures[j]] = [gestures[j], gestures[i]];
      }
      routine.push('walk', ...gestures.slice(0, 3), 'run', ...gestures.slice(3), pick(['groom', 'tailTap', 'lookAround']));
    }
    return routine.shift();
  }

  function explore(run) {
    const side = S.walk.x > .1 ? -1 : S.walk.x < -.1 ? 1 : pick([-1, 1]);
    const edge = side * maxX() * rand(.74, .96);
    const path = [{type: 'walk', x: edge, run}, {type: 'pause', ms: rand(450, 950), face: 0}];
    if (run || maxX() < 3) path.push({type: 'walk', x: -edge, run}, {type: 'pause', ms: 350});
    path.push({type: 'walk', x: 0, run}, {type: 'pause', ms: 450, face: 0});
    walkPlan(path);
    S.walk.autonomous = true;
  }

  let napUntil = 0, nextCareHint = T0 + 45000;
  function idle(now) {
    if (document.hidden || S.play.on || S.down || S.stroking || S.hearing || S.playback ||
        now < S.ttsUntil || !sheet.hidden || !tray.hidden || (document.activeElement === input && input.value.trim())) return;
    if (S.asleep) {
      if (S.nap && !care.lightsOff && now >= napUntil) {
        setAsleep(false);
        playClip('yawn');
        touch();
      }
      return;
    }
    if (S.clip || S.walk.mode === 'up' || S.walk.stand > 0 || now < S.nextIdle) return;
    if (now - S.lastInteract > 150000 && !audio.listening) {
      napUntil = now + rand(16000, 24000);
      setAsleep(true, true);
      say('Just resting my eyes�', 2000);
      return;
    }
    if (now >= nextCareHint) {
      nextCareHint = now + 60000;
      if (care.fullness < 25) say('Is it dinner time?', 2300);
      else if (care.joy < 25) say('Come sit with me?', 2300);
      else if (care.energy < 20) playClip('yawn');
      if (S.clip) return;
    }
    const activity = nextActivity();
    if (activity === 'walk' || activity === 'run') {
      explore(activity === 'run' && !reduce);
      return;
    }
    playClip(activity);
    if (S.clip) S.clip.autonomous = true;
    S.nextIdle = now + (S.clip?.dur || 0) + rand(1500, 3200);
  }

  // ---------- frame ----------
  function pose(now) {
    const t = (now - T0) / 1000, p = {};
    p.breathe = Math.sin(t * Math.PI * 2 / (S.asleep ? 4.6 : 3.1));
    // Where to look.
    let lt = {x: 0, y: 0};
    const facing = Math.abs(Math.atan2(Math.sin(S.yaw), Math.cos(S.yaw))) < .6;
    if (S.play.on && S.play.ball) { const h = momo.project(0, 4, 0); lt = {x: -clamp((S.play.ball.x - h.x) / W * 2.2, -.55, .55), y: clamp((S.play.ball.y - h.y) / H * 1.2, -.3, .3)}; }
    else if (S.pointer && now - S.pointerAt < 4000 && facing) { const h = momo.project(0, 4, 0); lt = {x: -clamp((S.pointer.x - h.x) / W * 1.8, -.45, .45), y: clamp((S.pointer.y - h.y) / H * 1.1, -.22, .26)}; }
    else { if (now > S.glanceAt) { S.glanceAt = now + rand(2500, 6000); S.lookTarget = Math.random() < .45 ? {x: 0, y: 0} : {x: rand(-.3, .3), y: rand(-.1, .08)}; } lt = S.lookTarget; }
    S.look.x = lerp(S.look.x, lt.x, .07); S.look.y = lerp(S.look.y, lt.y, .07);
    // Blink and ear twitches.
    if (now > S.blinkAt) { S.blinkEnd = now + (CLIPS.blink?.dur ?? .13) * 1000; S.blinkAt = now + (Math.random() < .2 ? 260 : rand(2200, 6000)); }
    const blinkAmount = now >= S.blinkEnd ? 0 : CLIPS.blink
      ? CLIPS.blink.fn(1 - (S.blinkEnd - now) / (CLIPS.blink.dur * 1000)).eyes : 1;

    if (now > S.nextTwitch) { S.twitch[Math.random() < .5 ? 'L' : 'R'] = now; S.nextTwitch = now + rand(2500, 8000); }
    const tw = side => { const k = (now - S.twitch[side]) / 380; return k < 1 ? .45 * Math.sin(k * Math.PI * 3) * (1 - k) : 0; };
    const droop = care.joy < 30 ? .35 : care.energy < 25 ? .2 : 0;
    if (S.asleep) {
      Object.assign(p, {headYaw: 0, headPitch: .27 + .02 * Math.sin(t * .8), headRoll: .09, earL: .28, earR: .28, eyes: 1, tailLift: .02, tailSway: .08 * Math.sin(t * .4), mouth: 0});
    } else {
      Object.assign(p, {headYaw: S.look.x, headPitch: S.look.y + droop * .2, headRoll: .035 * Math.sin(t * .7), earL: .05 + droop + tw('L'), earR: .05 + droop + tw('R'),
        tailSway: .22 * Math.sin(t * 1.1), tailLift: .12 + .08 * Math.sin(t * .7), eyes: blinkAmount, mouth: 0});
    }
    Object.assign(p, {paw: 0, wave: 0, squash: 0, lift: 0, lean: 0, blush: 0});
    // States layered on top.
    if (S.stroking || now - S.lastStroke < 500) {
      Object.assign(p, {eyes: 1, headRoll: .14 * S.strokeDir, headPitch: -.1, headYaw: S.look.x * .3, earL: .28, earR: .28, tailLift: .55, tailSway: .45 * Math.sin(t * 3)});
    }
    if (S.hearing) Object.assign(p, {headRoll: .17, headPitch: -.07, earL: -.28, earR: -.28, eyes: blinkAmount, tailLift: .35, mouth: 0});
    if (S.playback) { const lv = S.playback.level(); p.mouth = clamp((lv - .008) * 7); p.headPitch -= .05 + p.mouth * .06; p.headRoll = .06 * Math.sin(t * 3); p.earL = p.earR = -.1; p.eyes = S.asleep ? 1 : p.eyes; }
    else if (now < S.ttsUntil || (synth?.speaking && S.ttsUntil)) { p.mouth = clamp(.25 + .45 * Math.abs(Math.sin(t * 13)) * (.6 + .4 * Math.sin(t * 5.3))); p.headPitch -= .04; }
    // Active clip.
    if (S.clip) {
      const c = S.clip, k = (now - c.t0) / c.dur;
      if (k >= 1) { S.clip = null; c.onEnd?.(); }
      else {
        const part = c.fn(k, (now - c.t0) / 1000, p), w = Math.min(1, k * c.dur / 120, (1 - k) * c.dur / 180);
        for (const key in part) p[key] = lerp(p[key] ?? 0, part[key], w);
      }
    }
    const w = S.walk, st = ease(w.stand);
    p.walk = w.stand > .5 ? 1 : 0; p.posX = w.x; p.gait = w.gait; p.stride = w.amt; p.run = w.run; p.time = t;
    p.strideLen = w.speed ? w.speed * (w.run ? .45 : .62) / (stepRate(w.run) / (Math.PI * 2)) : .75;
    if (w.stand > .02 && w.stand < .98) { const k = w.stand; p.lift += .5 * Math.sin(Math.PI * k); p.squash += .06 * Math.sin(Math.PI * k * 2); }
    if (st > .01) {
      p.lift += Math.abs(Math.cos(w.gait * 2)) * .035 * w.amt; p.lean += Math.sin(w.gait) * .015 * w.amt;
      p.headYaw = lerp(p.headYaw, Math.sign(w.face) * .61, w.amt); p.headPitch = lerp(p.headPitch, -.05 + .03 * Math.sin(w.gait * 2), w.amt);
      if (!S.clip) { p.tailLift = .2 + .15 * Math.sin(t * 1.3); p.tailSway = .35 * Math.sin(t * (w.amt ? 3 : 1.4)); }
    }
    if (reduce) { p.breathe *= .3; p.lift *= .3; }
    p.yaw = S.yaw + S.walk.face; p.size = lerp(S.size, walkingSize(), st); p.feetY = S.feetY; p.asleep = S.asleep;
    p.tint = care.lightsOff ? [.45, .5, .78] : app.classList.contains('night') ? [.88, .87, .96] : app.classList.contains('dusk') ? [1, .96, .9] : [1, 1, 1];
    return p;
  }
  let lastFrame = performance.now();
  function frame(now) {
    const dt = Math.min(.05, (now - lastFrame) / 1000); lastFrame = now;
    walkUpdate(now, dt);
    if (!S.down && now - S.lastDrag > 3500) { const front = Math.round(S.yaw / (Math.PI * 2)) * Math.PI * 2; S.targetYaw = lerp(S.targetYaw, front, .04); }
    S.yaw = lerp(S.yaw, S.targetYaw, .14);
    if (S.started) idle(now);
    updateBall(now);
    const p = pose(now);
    momo.draw(p);
    // Shadow and bubble follow Momo.
    const f = momo.project(0, 0, 0, false, true), sc = 1 - clamp(p.lift * .25, 0, .5);
    shadowEl.style.cssText = `left:${f.x}px;top:${f.y}px;width:${f.unit * (3.3 + S.walk.stand * Math.abs(Math.sin(S.walk.face)) * 1.2) * sc}px;height:${f.unit * .55 * sc}px;opacity:${.38 * sc}`;
    if (bubble.classList.contains('on')) {
      const h = headTop(), bw = bubble.offsetWidth, bh = bubble.offsetHeight;
      const x = clamp(h.x, bw / 2 + 10, W - bw / 2 - 10), y = Math.max(hudBottom + bh + (chip.hidden ? 16 : 56), h.y - 4);
      bubble.style.left = x + 'px'; bubble.style.top = y + 'px';
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- start ----------
  const go = $('#go'), note = $('#loadNote');
  note.textContent = 'Tip: switch on Talk and Momo repeats everything you say.';
  go.disabled = false;
  go.addEventListener('click', () => {
    audio.unlock(); S.started = true; $('#start').classList.add('gone'); setTimeout(() => $('#start').remove(), 600);
    touch(); canvas.focus({preventScroll: true});
    if (S.asleep) { say('Zzz… (the lights are off — tap Wake)', 3000); audio.snore(true); return; }
    const h = new Date().getHours();
    S.nextIdle = performance.now() + 2600;
    playClip('hello'); setTimeout(() => audio.meow('hello'), 200);
    say(h < 12 ? 'Good morning! Pet me or talk to me.' : h < 18 ? 'Oh, hello! Pet me or talk to me.' : 'Evening! Pet me or talk to me.', 3800);
  });
  window.__momo = {stroll, chaseBall, S, care, playClip, poke, feed, startPlay, toss, setLights, say, speak, reply};
})();
