// What the street sounds like: which engines are heard and how loudly, who cries out and in what voice, and how hard a
// crash rings. No sound is made in here, only the numbers for it. Loudness goes from 0 to 1, side from -1 (left) to 1.
// build.mjs puts this file into index.html without the word `export`.
import { CARS, ahead, speedOf } from './motor.js';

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

// How loud each kind of sound starts, from the choice for the street that earlier versions had. Who had the street off keeps
// phones, doors and jobs, which were never part of it.
export function startVolumes(street) {
  const step = { quiet: 3, off: 0 }[street] ?? 5;
  return { effects: Math.max(1, step), voices: step };
}

const GEARS = 4;
const between = (v, a, b) => Math.max(a, Math.min(b, v));
export const newEars = () => ({ engines: new Map(), throats: new WeakMap(), met: 0, busy: {} });
// Everyone met gets a number of their own between 0 and 1, far from those of the last few, so no two near each other sound the same.
const own = ears => (++ears.met * 0.618034) % 1;

export const nearness = (it, at) => between(1 - Math.hypot(it.x - at.x, it.z - at.z) / EARSHOT, 0, 1) ** 2;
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

// How someone cries out who is run over. fatal: a longer cry that falls; otherwise a short one.
export function cryOf(ears, person, fatal) {
  if (!ears.throats.has(person)) ears.throats.set(person, own(ears));
  const t = ears.throats.get(person);
  const old = person.look === 3;
  return {
    pitch: (105 + 145 * t) * (old ? 0.9 : 1),
    mouth: 0.88 + 0.28 * t,
    long: fatal ? 0.42 + 0.25 * t : 0.16 + 0.08 * t,
    fall: fatal ? 0.55 : 0.8,
    shake: old ? 0.06 : 0.02,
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
