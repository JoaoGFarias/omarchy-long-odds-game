// The Long Odds: phones, jobs, factions and the odds. No drawing in here. A job is a list of steps, and each step is data;
// the words for it are in words.js, under j_<job> (its name), b_<job> (who says what) and s_<job><step> (what to do now).
// build.mjs puts this file into index.html without the word `export`.
import { PARK, PAVEMENT, ROAD, TILE, crossing, tileAt } from './city.js';
import { newCar, speedOf } from './motor.js';
import { newPerson, scare } from './crowd.js';
import { spotOf, wanted } from './world.js';

export const FACTIONS = ['local', 'halcyon', 'magpies', 'vigil'];
export const RIVAL = { local: 'halcyon', halcyon: 'local', magpies: 'vigil', vigil: 'magpies' };
export const TOWN = 9; // Vantry is always the same city
// steps. go: be there, in a car (or a kind of car) if it says so. take: get into a car that waits there. rounds: visit all, in any
// order. race: visit all in order, against par. crash: that many hard knocks and nobody dead. fight: bring down those who wait there.
// hold: stay there while they come. trail: follow someone, not too close. shake: lose the police. choose: pick one of the phones.
export const JOBS = [
  {
    id: 'wrong',
    by: 'exchange',
    act: 1,
    pay: 200,
    steps: [
      { do: 'take', kind: 'saloon', at: 'phone1' },
      { do: 'go', at: 'quay', car: true, secs: 100 },
    ],
  },
  {
    id: 'hands',
    by: 'local',
    act: 1,
    pay: 350,
    steps: [
      { do: 'take', kind: 'lorry', at: 'docks' },
      { do: 'go', at: 'market', car: 'lorry', secs: 130, clean: true },
      { do: 'go', at: 'docks', car: 'lorry', secs: 130, clean: true },
    ],
  },
  {
    id: 'act',
    by: 'halcyon',
    act: 1,
    pay: 450,
    steps: [{ do: 'crash', n: 3, secs: 110, clean: true }, { do: 'shake' }, { do: 'go', at: 'tower' }],
  },
  {
    id: 'scrap',
    by: 'magpies',
    act: 1,
    pay: 600,
    steps: [
      { do: 'take', kind: 'racer', at: 'arcade' },
      { do: 'go', at: 'yard', car: 'racer', secs: 90, crush: true },
      { do: 'take', kind: 'taxi', at: 'station' },
      { do: 'go', at: 'yard', car: 'taxi', secs: 90, crush: true },
    ],
  },
  {
    id: 'hours',
    by: 'vigil',
    act: 2,
    pay: 700,
    steps: [
      { do: 'take', kind: 'ambulance', at: 'hall' },
      { do: 'rounds', at: ['market', 'arcade', 'park', 'station', 'tower'], car: 'ambulance', secs: 210, clean: true },
      { do: 'go', at: 'hall', car: 'ambulance', secs: 60 },
    ],
  },
  {
    id: 'even',
    by: 'any',
    act: 2,
    pay: 900,
    steps: [
      { do: 'hold', at: 'market', secs: 50, n: 8 },
      { do: 'shake', heat: 40 },
    ],
  },
  {
    id: 'heat',
    by: 'exchange',
    act: 2,
    pay: 1000,
    steps: [
      { do: 'take', kind: 'racer', at: 'phone1' },
      { do: 'race', at: ['arcade', 'tower', 'station', 'park', 'quay'], car: true, par: 70 },
    ],
  },
  {
    id: 'slips',
    by: 'nobody',
    act: 2,
    pay: 800,
    steps: [
      { do: 'go', at: 'arcade' },
      { do: 'trail', from: 'arcade', to: 'exchange' },
      { do: 'shake', heat: 40 },
    ],
  },
  {
    id: 'fixed',
    by: 'any',
    act: 3,
    pay: 1400,
    steps: [
      { do: 'take', kind: 'van', at: 'yard' },
      { do: 'go', at: 'docks', car: 'van', secs: 100 },
      { do: 'go', at: 'tower', car: 'van', secs: 100 },
      { do: 'fight', at: 'station', n: 5 },
    ],
  },
  {
    id: 'late',
    by: 'magpies',
    act: 3,
    pay: 0,
    steps: [
      { do: 'take', kind: 'ambulance', at: 'hall' },
      { do: 'go', at: 'quay', car: 'ambulance', secs: 75, soft: true },
      { do: 'go', at: 'phone1' },
    ],
  },
  {
    id: 'closing',
    by: 'best',
    act: 3,
    pay: 2000,
    steps: [
      { do: 'fight', at: 'exchange', n: 7, friends: true },
      { do: 'shake', heat: 60 },
    ],
  },
  {
    id: 'night',
    by: 'ada',
    act: 3,
    pay: 5000,
    steps: [
      { do: 'go', at: 'hall', heat: 120, vest: true },
      { do: 'go', at: 'tower', heat: 170, vest: true },
      { do: 'choose', at: ['quay', 'exchange', 'phone1'], ends: ['settle', 'house', 'void'] },
    ],
  },
];
const PLACES = {
  phone1: [0.08, 0.1],
  quay: [0.95, 0.86],
  docks: [0.1, 0.85],
  market: [0.3, 0.45],
  tower: [0.72, 0.2],
  arcade: [0.32, 0.12],
  yard: [0.9, 0.55],
  station: [0.62, 0.62],
  hall: [0.22, 0.68],
  park: [0.8, 0.8],
  exchange: [0.95, 0.12],
};

// Every place is a street corner: the pavement south of a crossing, on the east side, or on the west where the river is.
export function places(city) {
  const across = city.xs.length;
  const all = {};
  for (const [name, [u, v]] of Object.entries(PLACES)) {
    const n = Math.round(u * (across - 1)) + Math.round(v * (city.ys.length - 1)) * across;
    const p = crossing(city, n);
    const spots = [1.5, -1.5].map(a => ({ x: p.x + a * TILE, z: p.z + 1.5 * TILE, n }));
    all[name] = spots.find(s => tileAt(city, s.x, s.z) === PAVEMENT);
  }
  return all;
}

export const newStory = () => ({ done: [], respect: { local: 0, halcyon: 0, magpies: 0, vigil: 0 }, job: null, end: null, tries: 0 });
// After two, three and four failures in a row a job gets easier: a fifth more time, a fifth fewer people and police each time,
// and at last whatever hits you does a fifth less harm (w.mild). How many tries went wrong is kept in s.tries, and only the next job can be tried, so it is always about that one.
export const easing = s => Math.min(3, Math.max(0, s.tries - 1));
const more = (s, much) => (much * (5 + easing(s))) / 5;
const fewer = (s, many) => Math.round((many * (5 - easing(s))) / 5);
export const nextJob = s => JOBS.find(j => !s.done.includes(j.id)) ?? null;
// Whose phone rings for a job: a faction's own, or for some jobs whoever respects you most.
export const giver = (s, job) =>
  job.by === 'any' || job.by === 'best' ? FACTIONS.reduce((a, b) => (s.respect[b] > s.respect[a] ? b : a)) : job.by;
export const RINGS = {
  exchange: 'phone1',
  nobody: 'park',
  ada: 'phone1',
  local: 'docks',
  halcyon: 'tower',
  magpies: 'yard',
  vigil: 'hall',
};

export const respectOf = (s, who, by) => {
  s.respect[who] = Math.max(-100, Math.min(100, s.respect[who] + by));
};

// How many factions can't stand you. The odds lengthen by one with each job, and by one more for each of these.
export const hated = s => FACTIONS.filter(f => s.respect[f] <= -30).length;

const near = (a, b, r) => Math.hypot(a.x - b.x, a.z - b.z) < r;
const tell_ = (w, what, more = {}) => w.events.push({ what, ...more });

export function startJob(w, s, map) {
  const job = nextJob(s);
  s.job = { id: job.id, by: giver(s, job), step: -1, car: null, cast: [], pals: [] };
  w.mild = easing(s) === 3;
  tell_(w, 'job', { id: job.id, by: s.job.by });
  nextStep(w, s, map);
}

const stepOf = s => JOBS.find(j => j.id === s.job.id).steps[s.job.step];
function nextStep(w, s, map) {
  const { job } = s;
  const all = JOBS.find(j => j.id === job.id);
  job.step++;
  const step = stepOf(s);
  if (!step) {
    finish(w, s, all);
    return;
  }
  Object.assign(job, {
    left: step.secs ? (step.do === 'hold' || step.soft ? step.secs : more(s, step.secs)) : (step.par ?? null),
    got: 0,
    seen: [],
    near: -7,
    there: false,
    from: w.tally.people,
  });
  w.truce = ['fight', 'hold', 'choose'].includes(step.do);
  if (w.truce) w.heat = 0;
  if (step.heat) {
    w.heat = Math.max(w.heat, fewer(s, step.heat));
    if (step.vest) w.me.hp = w.me.armour = 100;
  }
  if (step.do === 'take') {
    const at = beside(w.city, map[step.at]);
    job.car = Object.assign(newCar(step.kind, at.x, at.z, 0), { kept: true });
    w.cars = w.cars.filter(c => c === w.me.car || !near(c, at, 7));
    w.cars.push(job.car);
  }
  if ((step.do === 'fight' || step.do === 'hold') && !w.me.gun) {
    w.me.gun = 'pistol';
    w.me.ammo.pistol = 60;
    tell_(w, 'crate', { kind: 'pistol' });
  } // someone left it by the phone
  if (step.do === 'fight') {
    job.cast = band(w, map[step.at], fewer(s, step.n), 9);
    if (step.friends) job.pals = pals(w, Math.max(1, Math.floor(s.respect[job.by] / 20)) + Math.min(4, s.tries));
  }
  if (step.do === 'trail') {
    const at = map[step.from];
    const p = Object.assign(newPerson(at.x, at.z, 1), { kept: true, to: map[step.to], state: 'errand' });
    w.people.push(p);
    job.cast = [p];
  }
  tell_(w, 'step', { id: job.id, n: job.step });
}

// The pavement a few metres along from a corner, where a car can wait.
const beside = (city, at) => ({ x: at.x + Math.sign(at.x - crossing(city, at.n).x) * 6, z: at.z });
// Armed people who wait near a spot.
export function band(w, at, n, wide) {
  return Array.from({ length: n }, (_, k) => {
    const a = k * 2.4;
    const d = 2 + (k / n) * wide;
    let x = at.x + Math.cos(a) * d;
    let z = at.z + Math.sin(a) * d;
    if (![ROAD, PAVEMENT, PARK].includes(tileAt(w.city, x, z))) {
      x = at.x;
      z = at.z;
    }
    const p = Object.assign(newPerson(x, z, 2), { foe: true, kept: true, hp: 24, state: 'duty', cool: 1 + k * 0.2 });
    w.people.push(p);
    return p;
  });
}

// The faction that thinks most of you sends people along: the better it thinks of you, the more, and one more after each try that went wrong.
function pals(w, n) {
  return band(w, spotOf(w), n, 4).map(p => Object.assign(p, { foe: false, friend: true, look: 0, hp: 60 }));
}

function finish(w, s, all) {
  const { job } = s;
  s.done.push(job.id);
  w.truce = w.mild = false;
  s.job = null;
  s.tries = 0;
  release(job);
  if (FACTIONS.includes(job.by)) {
    respectOf(s, job.by, 25);
    respectOf(s, RIVAL[job.by], -15);
  }
  w.money += all.pay * w.odds;
  w.odds = Math.min(20, w.odds + 1 + hated(s));
  tell_(w, 'done', { id: job.id, pay: all.pay });
}

export function fail(w, s, why) {
  const { job } = s;
  if (!job) return;
  if (FACTIONS.includes(job.by)) respectOf(s, job.by, -5);
  release(job);
  w.truce = w.mild = false;
  s.job = null;
  s.tries++;
  tell_(w, 'failed', { id: job.id, why });
}

// A way out for someone stuck, between two jobs: on foot by the first phone. The car stays behind, and nothing else changes.
export function walkHome(w, s, map) {
  const { x, z } = map.phone1;
  if (s.job || w.me.down) return false;
  w.cars = w.cars.filter(c => !(c.wreck && near(c, map.phone1, 7))); // no wreck in the way there
  Object.assign(w.me, { x, z, car: null });
  tell_(w, 'home');
  return true;
}

const release = job => {
  for (const p of [...job.cast, ...job.pals]) {
    p.kept = p.foe = p.friend = false;
    if (p.state !== 'dead') p.state = 'walk';
  }
  if (job.car) job.car.kept = false;
};

// Where the arrow points: a list of spots still to go to.
export function targets(w, s, map) {
  if (!s.job) {
    const job = nextJob(s);
    return job ? [map[RINGS[giver(s, job)]]] : [];
  }
  const step = stepOf(s);
  const { job } = s;
  if (step.do === 'take') return [job.car];
  if (step.car && typeof step.car === 'string' && w.me.car !== job.car) return [job.car];
  if (step.do === 'go' || step.do === 'hold') return [map[step.at]];
  if (step.do === 'rounds') return step.at.filter(p => !job.seen.includes(p)).map(p => map[p]);
  if (step.do === 'race') return [map[step.at[job.got]]];
  if (step.do === 'fight') return job.cast.filter(p => p.state !== 'dead');
  if (step.do === 'trail') return job.cast;
  if (step.do === 'choose') return step.at.map(p => map[p]);
  return [];
}

const inside = (w, step) => {
  const { car } = w.me;
  return !step.car || (car && (step.car === true || car.kind === step.car));
};

// Moves the story on after each tick of the city, from what has just happened (w.events) and where everyone is.
export function follow(w, s, map, dt) {
  const { me } = w;
  const at = spotOf(w);
  if (!s.job) return;
  const { job } = s;
  const step = stepOf(s);
  const happened = w.events;
  if (happened.some(e => e.what === 'down')) {
    fail(w, s, 'down');
    return;
  }
  if (job.car?.wreck && (step.do === 'take' || step.car)) return fail(w, s, 'wreck');
  if (step.clean && w.tally.people > job.from) return fail(w, s, 'dead');
  if (step.do === 'hold') job.there ||= near(at, map[step.at], 14); // its clock starts when you get there
  if (job.left !== null && (step.do !== 'hold' || job.there)) job.left = Math.max(0, job.left - dt);
  const late = job.left === 0;
  const stopped = !me.car || speedOf(me.car) < 6;
  let ok = false;
  if (step.do === 'take') ok = me.car === job.car;
  if (step.do === 'go') ok = inside(w, step) && near(at, map[step.at], 8) && stopped;
  if (step.do === 'rounds') {
    const here = step.at.find(p => !job.seen.includes(p) && near(at, map[p], 9));
    if (here && inside(w, step) && stopped) {
      job.seen.push(here);
      tell_(w, 'stop', { left: step.at.length - job.seen.length });
    }
    ok = job.seen.length === step.at.length;
  }
  if (step.do === 'race') {
    if (inside(w, step) && near(at, map[step.at[job.got]], 13)) {
      job.got++;
      tell_(w, 'stop', { left: step.at.length - job.got });
    }
    ok = job.got === step.at.length;
    if (ok) s.won = !late;
  }
  if (step.do === 'crash') {
    job.got += happened.filter(e => e.what === 'crash' && e.mine && e.hard > 7).length;
    ok = job.got >= step.n;
  }
  if (step.do === 'fight') ok = job.cast.every(p => p.state === 'dead');
  if (step.do === 'shake') ok = wanted(w) === 0;
  if (step.do === 'hold') {
    if (!job.there) return;
    if (!near(at, map[step.at], 26)) {
      job.seen.push(0);
      if (job.seen.length * dt > 6) return fail(w, s, 'left');
    } else job.seen = [];
    const n = fewer(s, step.n);
    const due = Math.floor((1 - job.left / step.secs) * n * 1.2);
    while (job.got < Math.min(n, due)) {
      job.got++;
      const from = map[step.at];
      job.cast.push(...band(w, { x: from.x + (job.got % 2 ? 22 : -22), z: from.z }, 1, 4));
    }
    ok = late;
  }
  if (step.do === 'trail') {
    const [p] = job.cast;
    const d = Math.hypot(p.x - at.x, p.z - at.z);
    if (p.state === 'dead') return fail(w, s, 'lost');
    job.near = d < 7 || job.near < 0 ? job.near + dt : 0; // a few seconds to step back first
    if (job.near > more(s, 1.2)) {
      fail(w, s, 'seen');
      scare(p, at.x, at.z, 9);
      return;
    }
    if (d > more(s, 55)) return fail(w, s, 'lost');
    ok = near(p, p.to, 9);
  }
  if (step.do === 'choose') {
    const k = step.at.findIndex(p => !me.car && near(me, map[p], 3));
    if (k >= 0) {
      s.end = step.ends[k];
      ok = true;
    }
  }
  if (!ok) {
    if (late && !step.soft && step.do !== 'race') fail(w, s, 'time');
    return;
  }
  if (step.soft) s.late = late;
  if (step.do === 'fight' || step.do === 'hold') me.hp = 100; // they patch you up
  if (step.crush && me.car) {
    const car = me.car;
    Object.assign(me, { car: null, x: at.x + 2.5, z: at.z });
    car.gone = true;
    w.cars = w.cars.filter(c => c !== car);
    tell_(w, 'crushed', { x: car.x, z: car.z });
  }
  nextStep(w, s, map);
}
