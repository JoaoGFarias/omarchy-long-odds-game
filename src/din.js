// What the street sounds like: which engines are heard and how loudly, who cries out and in what voice, and how hard a
// crash rings. No sound is made in here, only the numbers for it. Loudness goes from 0 to 1, side from -1 (left) to 1.
// build.mjs puts this file into index.html without the word `export`.
import { CARS, ahead, speedOf } from './motor.js';
import { H, TILE, W } from './shared/city.js';

export const VOICES = 6;
export const EARSHOT = 48;
export const FULL = 1.1; // engines heard at once, metres, and all the others together at most
// How low an engine turns, in hertz, and how rough it is, from 0 to 1.
export const ENGINES = {
  runabout: { low: 58, rough: 0.35 },
  saloon: { low: 50, rough: 0.3 },
  taxi: { low: 47, rough: 0.5 },
  racer: { low: 64, rough: 0.7 },
  van: { low: 41, rough: 0.55 },
  ambulance: { low: 43, rough: 0.45 },
  lorry: { low: 31, rough: 0.85 },
  police: { low: 54, rough: 0.5 },
};

// How loud each kind of sound starts, from the choice for the street that earlier versions had. Whoever had the street off keeps
// phones, doors and jobs, which were never part of it.
export function startVolumes(street) {
  const step = { quiet: 3, off: 0 }[street] ?? 5;
  return { effects: Math.max(1, step), surroundings: step, voices: step, music: step };
}

const GEARS = 4;
const between = (v, a, b) => Math.max(a, Math.min(b, v));
export const newEars = () => ({
  engines: new Map(),
  sirens: new Map(),
  throats: new WeakMap(),
  shouts: new WeakMap(),
  horns: new WeakMap(),
  tunes: new WeakMap(),
  feet: { x: NaN, z: NaN, gone: 0, worn: 0, puff: 0, out: false },
  place: {},
  met: 0,
  busy: {},
});

// Everyone met gets a number of their own between 0 and 1, far from those of the last few, so no two near each other sound the same.
const own = ears => (++ears.met * 0.618034) % 1;

export const nearness = (it, at, reach = EARSHOT) => between(1 - Math.hypot(it.x - at.x, it.z - at.z) / reach, 0, 1) ** 2;
export const sideOf = (it, at) => between((it.x - at.x) / 30, -0.8, 0.8);
// How fast an engine turns, from 0 to 1: it climbs through each gear and drops back at the next.
export function revs(car) {
  const v = between(Math.abs(ahead(car)) / CARS[car.kind].top, 0, 1) * GEARS;
  const gear = Math.min(GEARS - 1, Math.floor(v));
  return gear ? 0.45 + 0.55 * (v - gear) : v;
}

// The engines that run, told how long ago it asked last. Returns the ones to be heard, nearest and hardest at work first:
// { car, volume, pitch, tone, side }. How hard one works shows in how much faster it got, not in what its driver wanted.
export function engines(ears, running, mine, at, dt) {
  // Stryker disable EqualityOperator: right at the limit nobody hears it either way
  const loudEnough = e => e.volume > 0.004;
  // Stryker restore EqualityOperator
  const rank = e => (e.car === mine ? 9 : e.volume);
  for (const car of ears.engines.keys()) if (!running.includes(car)) ears.engines.delete(car);
  const heard = running
    .map(car => {
      if (!ears.engines.has(car)) ears.engines.set(car, { own: own(ears), pace: speedOf(car), work: 0 });
      const engine = ears.engines.get(car);
      const k = CARS[car.kind];
      const pace = speedOf(car);
      const rev = revs(car);
      const { low, rough } = ENGINES[car.kind];
      // Stryker disable EqualityOperator: when both are the same there is nothing to catch up with
      const now = between((pace - engine.pace) / dt / k.push, 0, 1);
      engine.pace = pace;
      engine.work += (now - engine.work) * (1 - Math.exp(-dt * (now > engine.work ? 9 : 3)));
      // Stryker restore EqualityOperator
      return {
        car,
        volume: car.wreck ? 0 : (0.16 + (0.24 * pace) / k.top + 0.6 * engine.work) * (car === mine ? 1 : nearness(car, at)),
        pitch: low * (0.92 + 0.16 * engine.own) * (1 + 1.5 * rev),
        tone: 160 + 420 * rev + (500 + 700 * rough) * engine.work,
        side: car === mine ? 0 : sideOf(car, at),
      };
    })
    .filter(loudEnough)
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, VOICES);
  // A street full of cars is no louder than a few of them.
  const others = heard.filter(e => e.car !== mine);
  const sum = others.reduce((s, e) => s + e.volume, 0);
  const share = Math.min(1, FULL / sum);
  for (const e of others) e.volume *= share;
  return heard;
}

// The same kind of noise again and again gets quieter, and has its full strength back after a second or so.
export function room(ears, what, now) {
  const b = (ears.busy[what] ??= { load: 0, at: now });
  b.load *= Math.exp((b.at - now) / 0.6);
  b.at = now;
  const left = 1 / (1 + b.load);
  b.load += 1;
  return left;
}

// How a crash rings: the heavier the car, the deeper; the harder, the longer, and with glass from a hard one on.
export function crashOf(hard, car) {
  const heavy = CARS[car?.kind]?.heavy ?? 1.3;
  const force = between((hard - 3) / 22, 0.08, 1);
  return {
    volume: 0.12 + 0.38 * force,
    long: 0.12 + 0.4 * force,
    deep: 150 / heavy ** 0.4,
    ring: 620 / heavy ** 0.5,
    glass: hard > 11 ? between((hard - 11) / 16, 0.15, 1) : 0,
  };
}

// What is always the same in somebody's voice. t: their own number, which also says how long-winded they are.
function voiceOf(ears, person) {
  if (!ears.throats.has(person)) ears.throats.set(person, own(ears));
  const t = ears.throats.get(person);
  const old = person.look === 3;
  return { t, pitch: (105 + 145 * t) * (old ? 0.9 : 1), mouth: 0.88 + 0.28 * t, shake: old ? 0.06 : 0.02 };
}

// How someone cries out who is run over. fatal: a longer cry that falls; otherwise a short one.
export function cryOf(ears, person, fatal) {
  const voice = voiceOf(ears, person);
  return {
    ...voice,
    long: fatal ? 0.42 + 0.25 * voice.t : 0.16 + 0.08 * voice.t,
    top: 1.35,
    fall: fatal ? 0.55 : 0.8,
    volume: fatal ? 0.3 : 0.22,
  };
}

// Whoever or whatever of these is closest to a spot, no more than so many metres away.
export const closest = (list, at, reach) =>
  list.reduce(
    ([one, far], it) => {
      const d = Math.hypot(it.x - at.x, it.z - at.z);
      return d < far ? [it, d] : [one, far];
    },
    [null, reach],
  )[0];

// ---- Who hunts you, and who is in your way -------------------------------------------------------------------------
export const SIRENS = 3; // heard at once
export const CALL = 110; // metres a siren carries
const YELP = 28; // nearer than this it goes up and down fast
// The police cars that sound their siren: those on the hunt, while somebody sits in them.
export const hunters = (police, level) => (level ? police.filter(p => !p.out && !p.leave && !p.car.wreck).map(p => p.car) : []);

// The nearest sirens: { car, volume, pitch, tone, side }. Each goes up and down at a pace of its own, is duller the farther off it
// is, and higher while it comes nearer.
export function sirens(ears, cars, at, dt) {
  for (const car of ears.sirens.keys()) if (!cars.includes(car)) ears.sirens.delete(car);
  const heard = cars
    .map(car => {
      if (!ears.sirens.has(car)) ears.sirens.set(car, { own: own(ears), turn: 0 });
      const siren = ears.sirens.get(car);
      const near = nearness(car, at, CALL);
      const dx = at.x - car.x;
      const dz = at.z - car.z;
      const far = Math.hypot(dx, dz) || 1;
      const closing = ((car.vx - (at.vx ?? 0)) * dx + (car.vz - (at.vz ?? 0)) * dz) / far;
      siren.turn = (siren.turn + dt / (far < YELP ? 0.45 : 3.4 + siren.own)) % 1;
      const height = 1 - Math.abs(2 * siren.turn - 1);
      return {
        car,
        volume: 0.5 * near,
        pitch: (600 + 90 * siren.own) * (1 + 0.8 * height) * (1 + closing / 343),
        tone: 500 + 3500 * near,
        side: sideOf(car, at),
      };
    })
    .filter(e => e.volume)
    .sort((a, b) => b.volume - a.volume)
    .slice(0, SIRENS);
  const share = Math.min(1, 0.7 / heard.reduce((s, e) => s + e.volume, 0));
  for (const e of heard) e.volume *= share;
  return heard;
}

// The tyres of your car: how loudly they scream as it slides or the handbrake holds them, and how high. Soft ground only scrapes.
export function tyres(car, hand, soft) {
  const slide = Math.abs(car.vz * Math.cos(car.angle) - car.vx * Math.sin(car.angle));
  const held = hand ? between(Math.abs(ahead(car)) / 30, 0, 0.6) : 0;
  const much = Math.max(between((slide - 4) / 8, 0, 1), held);
  return { volume: much * (soft ? 0.5 : 1), tone: soft ? 320 : 820 + 420 * much };
}

// A driver who has waited a while with you right in front sounds the horn, and not again for some seconds. One at a time.
export function horn(ears, drivers, at, now) {
  const angry = drivers.find(({ car, wait }) => {
    const dx = at.x - car.x;
    const dz = at.z - car.z;
    const before = dx * Math.cos(car.angle) + dz * Math.sin(car.angle);
    const aside = Math.abs(dz * Math.cos(car.angle) - dx * Math.sin(car.angle));
    return wait > 2 && before > 0 && before < 12 && aside < 3 && !(ears.horns.get(car) > now);
  });
  if (!angry) return null;
  const { car } = angry;
  ears.horns.set(car, now + 4);
  return { pitch: 7.2 * ENGINES[car.kind].low, volume: 0.14 * nearness(car, at), side: sideOf(car, at) };
}

// ---- On foot -------------------------------------------------------------------------------------------------------
export const STRIDE = 1.9;
// Told where you are, says whether a foot has just come down, and how hard you breathe (0: not to be heard). Running wears you
// out in some seconds, and standing still rests you.
export function onFoot(ears, me, dt) {
  const { feet } = ears;
  const gone = Math.hypot(me.x - feet.x, me.z - feet.z);
  Object.assign(feet, { x: me.x, z: me.z });
  if (!(gone < 3)) return { step: false, breath: 0 }; // just out of a car, or carried somewhere
  feet.worn = between(feet.worn + (gone ? dt / 14 : -dt / 7), 0, 1);
  feet.gone += gone;
  const step = feet.gone >= STRIDE;
  if (step) feet.gone -= STRIDE;
  feet.puff += dt;
  // Stryker disable EqualityOperator: a measured time is never exactly the limit
  const breath = feet.worn > 0.5 && feet.puff > 0.62 ? feet.worn : 0;
  // Stryker restore EqualityOperator
  if (breath) {
    feet.puff = 0;
    feet.out = !feet.out;
  }
  return { step, breath, out: feet.out };
}

// ---- What people say ------------------------------------------------------------------------------------------------
// Somebody who jumps aside shouts first, and some of them have more to say when the car is past. now: in the city's time.
export function mouths(ears, people, now) {
  const shouts = [];
  const scolds = [];
  for (const person of people) {
    if (person.shout === undefined) continue;
    const last = ears.shouts.get(person);
    if (last?.at !== person.shout) {
      ears.shouts.set(person, { at: person.shout, scolds: false });
      if (person.state !== 'dead') shouts.push(person);
    } else if (!last.scolds && now > person.shout + 1.3) {
      last.scolds = true;
      // Stryker disable EqualityOperator: no throat is exactly the limit
      if (person.state !== 'dead' && voiceOf(ears, person).t > 0.4) scolds.push(person);
    }
  }
  // Stryker restore EqualityOperator
  return { shouts, scolds };
}

// A shout rises and the mouth opens; a cry falls and it closes. So nobody takes one for the other.
export function shoutOf(ears, person) {
  const voice = voiceOf(ears, person);
  return { ...voice, long: 0.2 + 0.1 * voice.t, top: 1.6, fall: 1.25, opens: true, volume: 0.2 };
}

// A scolding: some short, low syllables, one after the other.
export function scoldOf(ears, person) {
  const voice = voiceOf(ears, person);
  return Array.from({ length: 3 + Math.round(2 * voice.t) }, (_, n) => ({
    ...voice,
    pitch: voice.pitch * (n % 2 ? 0.82 : 0.95),
    long: n % 3 === 2 ? 0.2 : 0.1,
    top: 1.12,
    fall: 0.85,
    opens: n % 2 === 0,
    volume: 0.13,
    wait: n * 0.17,
  }));
}

// The police radio as the hunt grows: clicks, and between them a voice too torn for words. Each piece: { wait, long, tone }.
export function chatter(level, random) {
  let wait = 0.07;
  return Array.from({ length: 3 + level }, () => {
    const one = { wait, long: 0.05 + 0.11 * random(), tone: 700 + 1300 * random() };
    wait += one.long + 0.02 + 0.05 * random();
    return one;
  });
}

// ---- The radio of a car ---------------------------------------------------------------------------------------------
// Every kind of car has its station, and every car its tune. Those that are for work have none. beat: seconds.
// Stryker disable all: a table to be judged by ear; the tests only look at which cars have one
export const STATIONS = {
  runabout: { root: 196, mode: [0, 2, 4, 7, 9], beat: 0.21, wave: 'triangle', busy: 0.6, drum: 4 },
  saloon: { root: 147, mode: [0, 2, 3, 5, 7, 9, 10], beat: 0.29, wave: 'sine', busy: 0.45, drum: 8 },
  taxi: { root: 165, mode: [0, 1, 4, 5, 7, 8, 10], beat: 0.18, wave: 'square', busy: 0.65, drum: 6 },
  racer: { root: 110, mode: [0, 3, 5, 7, 10], beat: 0.15, wave: 'sawtooth', busy: 0.75, drum: 4 },
  van: { root: 131, mode: [0, 2, 4, 5, 7, 9, 11], beat: 0.26, wave: 'square', busy: 0.4, drum: 8 },
  lorry: { root: 98, mode: [0, 2, 4, 7, 9], beat: 0.25, wave: 'triangle', busy: 0.5, drum: 8 },
};

// Stryker restore all

const chance = (tune, n) => (Math.imul(Math.floor(tune * 99991) + n * 7919 + 1, 2654435761) >>> 0) / 2 ** 32;

// What a station plays on beat n of its tune (a number from 0 to 1): notes as { hz, long, volume, wave }. Four bars of sixteen,
// of which the third is different, so that it has a tune to remember.
export function tuneIn({ root, mode, beat, wave, busy, drum }, tune, n) {
  const bar = Math.floor(n / 16) % 4;
  const at = n % 16;
  const key = [0, 3, 4, 0][bar];
  const hz = k => root * 2 ** (Math.floor(k / mode.length) + mode[k % mode.length] / 12);
  const notes = [];
  if (at % drum === 0) notes.push({ hz: 75, long: 0.11, volume: 0.1, wave: 'sine' });
  if (at % 8 === 0) notes.push({ hz: hz(key) / 2, long: beat * 6, volume: 0.07, wave: 'triangle' });
  const spot = (bar === 2 ? 16 : 0) + at;
  // Stryker disable EqualityOperator: a chance is never exactly the limit
  if (chance(tune, spot) < (at % 4 ? busy * 0.7 : 0.9))
    // Stryker restore EqualityOperator
    notes.push({ hz: 2 * hz(key + Math.floor(chance(tune, spot + 50) * mode.length)), long: beat * 2.2, volume: 0.05, wave });
  return notes;
}

// Each car keeps its tune.
export function tuneOf(ears, car) {
  if (!ears.tunes.has(car)) ears.tunes.set(car, own(ears));
  return ears.tunes.get(car);
}

// ---- The city by district -------------------------------------------------------------------------------------------
// The outermost streets lie open to the sea. By the river and in the south are the docks, in the west the parish.
export function districtAt(x, z) {
  const u = x / (W * TILE);
  const v = z / (H * TILE);
  // Stryker disable EqualityOperator: nobody is ever exactly on a border
  if (v > 0.74 || Math.abs(u - 0.49) < 0.07) return 'harbour';
  if (Math.min(u, v, 1 - u) < 0.07) return 'shore';
  return u < 0.42 && v > 0.34 ? 'parish' : 'centre';
}

// Stryker restore EqualityOperator
// Where you are for the ears: a new district only counts after some seconds in it, so driving along a border changes nothing.
export function districtNow(ears, x, z, now) {
  const here = districtAt(x, z);
  const { place } = ears;
  place.name ??= here;
  if (here === place.name) place.since = now;
  else if (now - place.since > 2.5) Object.assign(place, { name: here, since: now });
  return place.name;
}
