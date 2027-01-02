// ---- Street sounds: engines, crashes and voices, from the numbers in din.js ---------------------------------------
// Before version 1.2 there was one choice for the street, kept as `street`. It says where the volumes start.
const SOUND_KINDS = startVolumes(saved.get('street', 'full'));
const SOUND_SAMPLES = { voices: () => throat(shoutOf(ears, {}), 1, 0) };
let ears = newEars();
let motors = null;
let lastHeard = 0;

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
    ...seatless(gain),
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
  };
}

// A siren: a horn that goes up and down, and duller from afar.
function sirenVoice() {
  const a = _audio;
  const horn_ = a.createOscillator();
  const filter = a.createBiquadFilter();
  const gain = a.createGain();
  const pan = a.createStereoPanner();
  horn_.type = 'sawtooth';
  filter.type = 'lowpass';
  gain.gain.value = 0;
  horn_.connect(filter).connect(gain).connect(pan).connect(motors.bus);
  horn_.start();
  return {
    ...seatless(gain),
    set(e, now, quick) {
      const to = (p, v, s = 0.04) => (quick ? p.setValueAtTime(v, now) : p.setTargetAtTime(v, now, s));
      to(horn_.frequency, e.pitch);
      to(filter.frequency, e.tone, 0.1);
      to(pan.pan, e.side);
      gain.gain.setTargetAtTime(e.volume, now, 0.1);
    },
  };
}

// The tyres of your car: a hiss in a narrow band, and a tone that is never quite steady.
function tyreVoice() {
  const a = _audio;
  const hiss = a.createBufferSource();
  const band = a.createBiquadFilter();
  const tone = a.createOscillator();
  const low = a.createGain();
  const gain = a.createGain();
  const buffer = a.createBuffer(1, a.sampleRate, a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  hiss.buffer = buffer;
  hiss.loop = true;
  band.type = 'bandpass';
  band.Q.value = 4;
  tone.type = 'triangle';
  low.gain.value = 0.35;
  gain.gain.value = 0;
  hiss.connect(band).connect(gain).connect(motors.bus);
  tone.connect(low).connect(gain);
  hiss.start();
  tone.start();
  return {
    set({ volume, tone: hz }, now) {
      band.frequency.setTargetAtTime(hz, now, 0.05);
      tone.frequency.setTargetAtTime(hz * (0.94 + Math.random() * 0.12), now, 0.03);
      gain.gain.setTargetAtTime(volume, now, volume ? 0.04 : 0.09);
    },
  };
}

const seatless = gain => ({
  car: null,
  free: 0,
  hush(now) {
    gain.gain.setTargetAtTime(0, now, 0.08);
  },
});

// Gives each sound that is heard a voice, the one it had if it had one, and quiets the rest.
function seat(voices, heard, now) {
  for (const slot of voices)
    if (slot.car && !heard.some(e => e.car === slot.car)) {
      slot.car = null;
      slot.free = now + 0.3;
      slot.hush(now);
    }
  for (const e of heard) {
    let slot = voices.find(q => q.car === e.car);
    const fresh = !slot;
    slot ??= voices.find(q => !q.car && q.free <= now);
    if (slot) {
      slot.car = e.car;
      slot.set(e, now, fresh);
    }
  }
}

// Twenty times a second: which cars are heard now, and how.
function hearStreet(on) {
  if (_audio?.state !== 'running') return;
  const now = _audio.currentTime;
  const dt = now - lastHeard;
  if (dt < 0.05) return;
  lastHeard = now;
  if (!motors) {
    motors = { bus: _audio.createGain(), loud: 0 };
    motors.bus.gain.value = 0;
    motors.bus.connect(speakers());
    motors.voices = Array.from({ length: VOICES }, voice);
    motors.sirens = Array.from({ length: SIRENS }, sirenVoice);
    motors.tyres = tyreVoice();
  }
  const loud = on ? 0.17 : 0;
  if (loud !== motors.loud) {
    motors.loud = loud;
    motors.bus.gain.setTargetAtTime(loud, now, 0.12);
  }
  if (!on) return;
  const { me } = world;
  const pace = Math.min(dt, 0.2);
  const running = [
    ...new Set([...world.drivers.map(d => d.car), ...world.police.filter(c => !c.out).map(c => c.car), ...(me.car ? [me.car] : [])]),
  ];
  const heard = engines(ears, running, me.car, spotOf(world), pace);
  seat(motors.voices, heard, now);
  seat(motors.sirens, sirens(ears, hunters(world.police, me.down ? 0 : wanted(world)), spotOf(world), pace), now);
  const soft = me.car && [PARK, YARD].includes(tileAt(world.city, me.car.x, me.car.z));
  motors.tyres.set(me.car && !me.car.wreck ? tyres(me.car, isHeld('action'), soft) : { volume: 0, tone: 800 }, now);
  hornSound(horn(ears, world.drivers, spotOf(world), world.time));
  if (me.car || me.down) ears.feet.x = NaN;
  else walkSound(onFoot(ears, me, pace), tileAt(world.city, me.x, me.z));
  const { shouts, scolds } = mouths(ears, world.people, world.time);
  for (const person of shouts) speak(person, 'shout', [shoutOf(ears, person)]);
  for (const person of scolds) speak(person, 'scold', scoldOf(ears, person));
}

// One sound that rises at once and dies away, from the side where it happened.
function strike(volume, long, side, make, kind = 'effects', wait = 0) {
  const t = _audio.currentTime + wait;
  const gain = _audio.createGain();
  const pan = _audio.createStereoPanner();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + long);
  pan.pan.value = side;
  gain.connect(pan).connect(speakers(kind));
  make(t, gain, t + long);
}

const canHear = () => !_muted && _audio?.state === 'running';
function crashSound(event) {
  const near = nearness(event, spotOf(world));
  const left = near > 0.01 && canHear() ? room(ears, 'crash', world.time) : 0;
  if (!left) return;
  const crash = crashOf(event.hard, closest(world.cars, event, 6));
  const side = sideOf(event, spotOf(world));
  const volume = crash.volume * near * left;
  noise(crash.long, volume * 0.9, 380 + 900 * crash.volume);
  strike(volume, crash.long * 0.8, side, (t, out, end) => {
    const o = _audio.createOscillator();
    o.frequency.setValueAtTime(crash.deep, t);
    o.frequency.exponentialRampToValueAtTime(crash.deep * 0.4, end);
    o.connect(out);
    o.start(t);
    o.stop(end);
  });
  strike(volume * 0.28, crash.long, side, (t, out, end) => {
    for (const k of [1, 1.47, 2.09, 2.83]) {
      const o = _audio.createOscillator();
      o.type = 'triangle';
      o.frequency.value = crash.ring * k * (0.96 + Math.random() * 0.08);
      o.connect(out);
      o.start(t);
      o.stop(end);
    }
  });
  if (crash.glass)
    for (let i = 0; i < 5; i++)
      setTimeout(
        () =>
          sound(
            2300 + Math.random() * 2600,
            0.05 + Math.random() * 0.06,
            'triangle',
            2000 + Math.random() * 1500,
            0.045 * crash.glass * near * left,
          ),
        40 + i * 28 + Math.random() * 30,
      );
}

// A voice: a buzz through two narrow bands, as a throat and a mouth make it, open at first and closing.
function crySound(event, fatal) {
  const near = nearness(event, spotOf(world));
  const who = closest(world.people, event, 3);
  const left = who && near > 0.01 && canHear() ? room(ears, 'cry', world.time) : 0;
  if (!left) return;
  throat(cryOf(ears, who, fatal), near * left, sideOf(event, spotOf(world)));
}

function throat(cry, loud, side) {
  const shape = (t, out, end) => {
    const buzz = _audio.createOscillator();
    const wave = _audio.createOscillator();
    const depth = _audio.createGain();
    buzz.type = 'sawtooth';
    buzz.frequency.setValueAtTime(cry.pitch * 1.05, t);
    buzz.frequency.linearRampToValueAtTime(cry.pitch * cry.top, t + cry.long * (cry.opens ? 0.6 : 0.18));
    buzz.frequency.exponentialRampToValueAtTime(cry.pitch * cry.fall, end);
    wave.frequency.value = 8;
    depth.gain.value = cry.pitch * cry.shake;
    wave.connect(depth).connect(buzz.frequency);
    for (const [from, to, much] of [
      [760, 460, 1],
      [1250, 900, 0.6],
    ]) {
      const f = _audio.createBiquadFilter();
      const g = _audio.createGain();
      f.type = 'bandpass';
      f.Q.value = 5;
      f.frequency.setValueAtTime((cry.opens ? to : from) * cry.mouth, t);
      f.frequency.exponentialRampToValueAtTime((cry.opens ? from : to) * cry.mouth, end);
      g.gain.value = much * 2.2;
      buzz.connect(f).connect(g).connect(out);
    }
    for (const x of [buzz, wave]) {
      x.start(t);
      x.stop(end);
    }
  };
  strike(cry.volume * loud, cry.long * 1.25, side, shape, 'voices', cry.wait);
}

// What somebody says, in pieces. Many at once are each quieter.
function speak(person, what, pieces) {
  const near = nearness(person, spotOf(world));
  const left = near > 0.01 && canHear() ? room(ears, what, world.time) : 0;
  if (left) for (const piece of pieces) throat(piece, near * left, sideOf(person, spotOf(world)));
}

function hornSound(one) {
  if (!one || !canHear()) return;
  strike(one.volume, 0.5, one.side, (t, out, end) => {
    for (const k of [1, 1.26]) {
      const o = _audio.createOscillator();
      const f = _audio.createBiquadFilter();
      o.type = 'sawtooth';
      o.frequency.value = one.pitch * k;
      f.frequency.value = 1900;
      o.connect(f).connect(out);
      o.start(t);
      o.stop(end);
    }
  });
}

// ---- Things that are trodden on, opened and shaken. See BODIES in shared/mixer.js ---------------------------------
const STEPPED = {
  [ROAD]: { hit: [0.7, 300, 1800], rings: [], thump: [130, 80, 0.5, 50] },
  [PAVEMENT]: { hit: [0.8, 420, 4200], rings: [[900, 0.12, 120]], thump: [170, 100, 0.5, 55] },
  [PARK]: { hit: [1, 80, 1300], rings: [], thump: [100, 70, 0.2, 50] },
  [YARD]: { hit: [1, 45, 5200], rings: [], thump: [140, 90, 0.2, 60] },
};

const DOOR = {
  hit: [0.8, 160, 1400],
  rings: [
    [310, 0.4, 30],
    [520, 0.25, 40],
  ],
  thump: [110, 60, 0.9, 22],
};

const HANDLE = {
  hit: [0.7, 700, 3000],
  rings: [
    [840, 0.5, 80],
    [1370, 0.3, 110],
  ],
  thump: [240, 160, 0.4, 70],
};

const BALL = {
  hit: [0.3, 1500, 9000],
  rings: [
    [2900, 0.7, 110],
    [4700, 0.4, 150],
  ],
  thump: [400, 300, 0.2, 90],
};

function walkSound({ step, breath, out }, ground) {
  if (step) knockOn(STEPPED[ground] ?? STEPPED[ROAD], { volume: 0.065 });
  if (breath) noise(out ? 0.3 : 0.22, 0.05 * breath, out ? 1300 : 2400);
}

const doorSound = shut => knockOn(DOOR, { volume: 0.13, pitch: shut ? 1 : 1.35 });
function lockedSound() {
  for (const wait of [0, 0.11]) knockOn(HANDLE, { volume: 0.14, wait });
}

// Each gun under its crack: a pistol knocks, a scatter gun booms, a rattler clatters.
function gunSound(event, volume) {
  const { crack, deep, long } = {
    pistol: { crack: [0.07, 0.3, 1600], deep: [190, 0.08], long: 0.1 },
    scatter: { crack: [0.2, 0.3, 700], deep: [95, 0.26], long: 0.3 },
    rattler: { crack: [0.045, 0.3, 3600], deep: [330, 0.04], long: 0.05 },
  }[event.gun];
  noise(crack[0], crack[1] * volume, crack[2]);
  if (volume < 0.05 || !canHear()) return;
  strike(deep[1] * volume, long, sideOf(event, spotOf(world)), (t, o_, end) => {
    const o = _audio.createOscillator();
    o.type = event.gun === 'rattler' ? 'square' : 'sine';
    o.frequency.setValueAtTime(deep[0], t);
    o.frequency.exponentialRampToValueAtTime(deep[0] * 0.4, end);
    o.connect(o_);
    o.start(t);
    o.stop(end);
  });
}

function spraySound() {
  for (let n = 0; n < 6; n++) knockOn(BALL, { volume: 0.12, pitch: n % 2 ? 1.12 : 1, wait: n * 0.085 });
  setTimeout(() => noise(0.7, 0.25, 5000), 620);
}

// The police radio when the hunt grows, and one last click when they have lost you.
function policeSound(level) {
  if (!canHear()) return;
  const click = wait => knockOn(HANDLE, { volume: 0.07, pitch: 2, wait, kind: 'voices' });
  click(0);
  if (!level) return click(0.13);
  const pieces = chatter(level, Math.random);
  for (const { wait, long, tone } of pieces)
    strike(
      0.3,
      long,
      0,
      (t, out, end) => {
        const hiss = _audio.createBufferSource();
        const band = _audio.createBiquadFilter();
        const buzz = _audio.createOscillator();
        hiss.buffer = tornAir();
        band.type = 'bandpass';
        band.Q.value = 3;
        band.frequency.setValueAtTime(tone, t);
        band.frequency.linearRampToValueAtTime(tone * 0.7, end);
        buzz.type = 'sawtooth';
        buzz.frequency.value = 125;
        hiss.connect(band).connect(out);
        buzz.connect(band);
        for (const x of [hiss, buzz]) {
          x.start(t);
          x.stop(end);
        }
      },
      'voices',
      wait,
    );
  const last = pieces.at(-1);
  click(last.wait + last.long + 0.05);
}

const air_ = new Float32Array(12000).map(() => Math.random() * 2 - 1);
function tornAir() {
  const buffer = _audio.createBuffer(1, air_.length, 24000);
  buffer.getChannelData(0).set(air_);
  return buffer;
}

// ---- The radio of the car you sit in --------------------------------------------------------------------------------
let radio_ = null; // { bus, next, beat, car, loud }
function playRadio(on) {
  if (_audio?.state !== 'running') return;
  const { car } = world.me;
  const station = on && car && !car.wreck && STATIONS[car.kind];
  const now = _audio.currentTime;
  if (!radio_) {
    if (!station) return;
    const bus = _audio.createGain();
    const low = _audio.createBiquadFilter();
    const high = _audio.createBiquadFilter();
    bus.gain.value = 0;
    low.type = 'highpass';
    low.frequency.value = 170;
    high.frequency.value = 2600;
    bus.connect(low).connect(high).connect(speakers('music'));
    radio_ = { bus, next: 0, beat: 0, car: null, loud: 0 };
  }
  const loud = station ? 0.8 : 0;
  if (loud !== radio_.loud) {
    radio_.loud = loud;
    radio_.bus.gain.setTargetAtTime(loud, now, loud ? 0.5 : 0.08);
  }
  if (!station) return;
  if (radio_.car !== car) Object.assign(radio_, { car, beat: 16 * Math.floor(Math.random() * 4), next: now + 0.6 });
  if (radio_.next < now) radio_.next = now + 0.05;
  for (; radio_.next < now + 0.15; radio_.next += station.beat)
    for (const { hz, long, volume, wave } of tuneIn(station, tuneOf(ears, car), radio_.beat++))
      pluck(radio_.next, hz, long, volume, wave, radio_.bus);
}

// ---- The city by district -------------------------------------------------------------------------------------------
// What is always there, as layers for shared/mixer.js.
const DISTRICTS = {
  harbour: [
    { kind: 'hiss', low: 520, high: 120, volume: 0.011, sway: [5, 0.65] },
    { kind: 'hiss', low: 2200, high: 800, volume: 0.004, sway: [3, 0.8] },
    {
      kind: 'hum',
      tones: [
        [55, 1],
        [83, 0.4],
      ],
      volume: 0.004,
    },
  ],
  centre: [
    { kind: 'hiss', low: 260, high: 60, volume: 0.014, sway: [2, 0.4] },
    { kind: 'hiss', low: 1200, high: 400, volume: 0.003, sway: [3, 0.7] },
    {
      kind: 'hum',
      tones: [
        [110, 1],
        [165, 0.6],
        [220, 0.4],
      ],
      volume: 0.004,
      sway: [32, 0.95],
    },
  ],
  parish: [
    { kind: 'hiss', low: 700, high: 200, volume: 0.005, sway: [2, 0.6] },
    { kind: 'hiss', low: 3800, high: 1900, volume: 0.002, sway: [4, 0.8] },
  ],
  shore: [
    { kind: 'hiss', low: 420, high: 130, volume: 0.016, sway: [3, 0.8] },
    { kind: 'hiss', low: 1700, high: 700, volume: 0.005, sway: [2, 0.9] },
  ],
};

// Each takes some 80 ms to make. That is done while the title stands, one at a time, and what is missing when a round begins is
// made then. So they are only put in place later, in the middle of play.
layerOf.made = (data, { from }) => data.set(from);
const madePlaces = {};
function makePlace(name) {
  madePlaces[name] ??= [{ kind: 'made', from: bakeLoop(DISTRICTS[name], 24000, 16, Math.random) }];
  return madePlaces[name];
}

let stood = 0;
function makePlaces(all) {
  for (const name of Object.keys(DISTRICTS))
    if (!madePlaces[name]) {
      makePlace(name);
      if (!all) return;
    }
}

// The title, or another still screen, stands for half a second before the first one is made, and a few pictures go by before the next.
function readyPlaces() {
  if (state !== 'playing' && state !== 'ending' && ++stood > 30 && stood % 8 === 0) makePlaces(false);
}

// Now and then something far off: each has its own district.
let farIn = 6;
const FAR_OFF = {
  harbour: [gulls, shipHorn],
  centre: [farHorn],
  parish: [bells],
  shore: [gulls],
};

const bySide = () => Math.random() * 1.4 - 0.7;
function tone_(hz, long, volume, { type = 'sine', to = hz, side = 0, wait = 0, low = 4000 } = {}) {
  strike(
    volume,
    long,
    side,
    (t, out, end) => {
      const o = _audio.createOscillator();
      const f = _audio.createBiquadFilter();
      o.type = type;
      o.frequency.setValueAtTime(hz, t);
      o.frequency.exponentialRampToValueAtTime(to, end);
      f.frequency.value = low;
      o.connect(f).connect(out);
      o.start(t);
      o.stop(end);
    },
    'surroundings',
    wait,
  );
}

function gulls(loud) {
  const side = bySide();
  const hz = 1250 + Math.random() * 300;
  for (let n = 0; n < 3 + Math.random() * 3; n++)
    tone_(hz * 1.25, 0.26, 0.03 * loud, { to: hz * 0.8, side, wait: n * 0.32, type: 'triangle' });
}

function shipHorn(loud) {
  for (const hz of [92, 138]) tone_(hz, 3.2, 0.03 * loud, { type: 'sawtooth', to: hz * 0.97, side: 0.4, low: 340 });
}

function farHorn(loud) {
  const side = bySide();
  for (const wait of [0, 0.3]) tone_(390, 0.22, 0.03 * loud, { type: 'sawtooth', side, wait, low: 900 });
}

function bells(loud) {
  const side = bySide();
  [523, 440, 392].forEach((hz, n) => {
    for (const [k, much] of [
      [0.5, 0.5],
      [1, 1],
      [1.19, 0.5],
      [2, 0.3],
    ])
      tone_(hz * k, 3.4, 0.014 * much * loud, { side, wait: n * 1.1 });
  });
}

// The city is quieter at night, which is what a dark theme is here, and behind the windows of a car.
function cityPlace(dt, on) {
  readyPlaces();
  const { me } = world;
  const at = spotOf(world);
  const name = districtNow(ears, at.x, at.z, world.time);
  const loud = (DARK ? 0.65 : 1) * (me.car ? 0.6 : 1);
  ambience(madePlaces[name] ? name : null, madePlaces[name], on ? loud : 0);
  if (!on || !canHear() || (farIn -= dt) > 0) return;
  farIn = (DARK ? 16 : 11) + Math.random() * 12;
  const list = FAR_OFF[name];
  list[Math.floor(Math.random() * list.length)](loud);
}
