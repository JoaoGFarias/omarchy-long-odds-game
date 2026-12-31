// ---- Street sounds: engines, crashes and voices, from the numbers in din.js ---------------------------------------
const STREET = ['full', 'quiet', 'off'];
let street = STREET.includes(saved.get('street', 'full')) ? saved.get('street', 'full') : 'full';
let ears = newEars();
let motors = null;
let lastHeard = 0;
const streetGain = () => (_muted ? 0 : { full: 1, quiet: 0.4, off: 0 }[street]);
function gameOptions(add) {
  add(
    say('optStreet'),
    STREET.map(s => say(`street_${s}`)),
    STREET.indexOf(street),
    n => {
      street = STREET[n];
      saved.set('street', street);
    },
  );
}

function voice() {
  const a = _audio;
  const one = a.createOscillator();
  const two = a.createOscillator();
  const chug = a.createOscillator();
  const depth = a.createGain();
  const body = a.createGain();
  const low = a.createGain();
  const filter = a.createBiquadFilter();
  const gain = a.createGain();
  const pan = a.createStereoPanner();
  one.type = 'sawtooth';
  two.type = 'square';
  chug.type = 'sine';
  low.gain.value = 0.6;
  body.gain.value = 0.7;
  depth.gain.value = 0.2;
  filter.type = 'lowpass';
  filter.Q.value = 0.8;
  gain.gain.value = 0;
  one.connect(body);
  two.connect(low).connect(body);
  chug.connect(depth).connect(body.gain);
  body.connect(filter).connect(gain).connect(pan).connect(motors.bus);
  for (const o of [one, two, chug]) o.start();
  return {
    car: null,
    free: 0,
    set(e, now, quick) {
      const to = (p, v, s = 0.06) => (quick ? p.setValueAtTime(v, now) : p.setTargetAtTime(v, now, s));
      to(one.frequency, e.pitch);
      to(two.frequency, e.pitch / 2);
      to(chug.frequency, e.pitch / 4);
      depth.gain.value = 0.12 + 0.3 * ENGINES[e.car.kind].rough;
      to(filter.frequency, e.tone);
      to(pan.pan, e.side);
      gain.gain.setTargetAtTime(e.volume, now, 0.08);
    },
    hush(now) {
      gain.gain.setTargetAtTime(0, now, 0.08);
    },
  };
}

// Twenty times a second: which cars are heard now, and how.
function hearStreet(on) {
  if (_audio?.state !== 'running') return;
  const now = _audio.currentTime;
  const dt = now - lastHeard;
  if (dt < 0.05) return;
  lastHeard = now;
  if (!motors) {
    motors = { bus: _audio.createGain(), voices: [], loud: 0 };
    motors.bus.gain.value = 0;
    motors.bus.connect(speakers());
    motors.voices = Array.from({ length: VOICES }, voice);
  }
  const loud = on ? streetGain() * 0.17 : 0;
  if (loud !== motors.loud) {
    motors.loud = loud;
    motors.bus.gain.setTargetAtTime(loud, now, 0.12);
  }
  if (!on) return;
  const { me } = w;
  const running = [
    ...new Set([...w.drivers.map(d => d.car), ...w.police.filter(c => !c.out).map(c => c.car), ...(me.car ? [me.car] : [])]),
  ];
  const heard = engines(ears, running, me.car, spotOf(w), Math.min(dt, 0.2));
  for (const v of motors.voices)
    if (v.car && !heard.some(e => e.car === v.car)) {
      v.car = null;
      v.free = now + 0.3;
      v.hush(now);
    }
  for (const e of heard) {
    let v = motors.voices.find(q => q.car === e.car);
    const fresh = !v;
    v ??= motors.voices.find(q => !q.car && q.free <= now);
    if (v) {
      v.car = e.car;
      v.set(e, now, fresh);
    }
  }
}

// One sound that rises at once and dies away, from the side where it happened.
function strike(volume, long, side, make) {
  const t = _audio.currentTime;
  const gain = _audio.createGain();
  const pan = _audio.createStereoPanner();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + long);
  pan.pan.value = side;
  gain.connect(pan).connect(speakers());
  make(t, gain, t + long);
}

const canHear = () => !_muted && street !== 'off' && _audio?.state === 'running';
function crashSound(e) {
  const near = nearness(e, spotOf(w)) * streetGain();
  const left = near > 0.01 && canHear() ? room(ears, 'crash', w.time) : 0;
  if (!left) return;
  const c = crashOf(e.hard, closest(w.cars, e, 6));
  const side = sideOf(e, spotOf(w));
  const v = c.volume * near * left;
  noise(c.long, v * 0.9, 380 + 900 * c.volume);
  strike(v, c.long * 0.8, side, (t, out, end) => {
    const o = _audio.createOscillator();
    o.frequency.setValueAtTime(c.deep, t);
    o.frequency.exponentialRampToValueAtTime(c.deep * 0.4, end);
    o.connect(out);
    o.start(t);
    o.stop(end);
  });
  strike(v * 0.28, c.long, side, (t, out, end) => {
    for (const k of [1, 1.47, 2.09, 2.83]) {
      const o = _audio.createOscillator();
      o.type = 'triangle';
      o.frequency.value = c.ring * k * (0.96 + Math.random() * 0.08);
      o.connect(out);
      o.start(t);
      o.stop(end);
    }
  });
  if (c.glass)
    for (let i = 0; i < 5; i++)
      setTimeout(
        () =>
          sound(
            2300 + Math.random() * 2600,
            0.05 + Math.random() * 0.06,
            'triangle',
            2000 + Math.random() * 1500,
            0.045 * c.glass * near * left,
          ),
        40 + i * 28 + Math.random() * 30,
      );
}

// A voice: a buzz through two narrow bands, as a throat and a mouth make it, open at first and closing.
function crySound(e, fatal) {
  const near = nearness(e, spotOf(w)) * streetGain();
  const who = closest(w.people, e, 3);
  const left = who && near > 0.01 && canHear() ? room(ears, 'cry', w.time) : 0;
  if (!left) return;
  const c = cryOf(ears, who, fatal);
  strike(c.volume * near * left, c.long * 1.25, sideOf(e, spotOf(w)), (t, out, end) => {
    const o = _audio.createOscillator();
    const wave = _audio.createOscillator();
    const depth = _audio.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(c.pitch * 1.05, t);
    o.frequency.linearRampToValueAtTime(c.pitch * 1.35, t + c.long * 0.18);
    o.frequency.exponentialRampToValueAtTime(c.pitch * c.fall, end);
    wave.frequency.value = 8;
    depth.gain.value = c.pitch * c.shake;
    wave.connect(depth).connect(o.frequency);
    for (const [from, to, much] of [
      [760, 460, 1],
      [1250, 900, 0.6],
    ]) {
      const f = _audio.createBiquadFilter();
      const g = _audio.createGain();
      f.type = 'bandpass';
      f.Q.value = 5;
      f.frequency.setValueAtTime(from * c.mouth, t);
      f.frequency.exponentialRampToValueAtTime(to * c.mouth, end);
      g.gain.value = much * 2.2;
      o.connect(f).connect(g).connect(out);
    }
    for (const x of [o, wave]) {
      x.start(t);
      x.stop(end);
    }
  });
}
