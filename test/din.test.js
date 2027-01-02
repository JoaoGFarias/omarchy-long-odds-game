import { test, assert } from '../testlib/soft.js';
import * as D from '../src/din.js';
import { CARS, newCar } from '../src/motor.js';

const HERE = { x: 0, z: 0 };
const car = (kind, x, pace, z = 0) => ({ ...newCar(kind, x, z, 0), vx: pace });
const close = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) < d, `${a} is not ${b}`);
const DT = 0.05;
const one = (c, mine = null, ears = D.newEars()) => D.engines(ears, [c], mine, HERE, DT)[0];
test('near is loud, far is silent, and it falls off faster than the distance grows', () => {
  close(D.nearness({ x: 0, z: 0 }, HERE), 1);
  close(D.nearness({ x: 24, z: 0 }, HERE), 0.25);
  close(D.nearness({ x: 0, z: 36 }, HERE), 0.0625);
  assert.equal(D.nearness({ x: 60, z: 0 }, HERE), 0);
  close(D.nearness({ x: 34, z: 36 }, { x: 10, z: 36 }), 0.25);
  close(D.nearness({ x: 5, z: 34 }, { x: 5, z: 10 }), 0.25);
  close(D.sideOf({ x: 15 }, HERE), 0.5);
  close(D.sideOf({ x: 5 }, { x: 20 }), -0.5);
  close(D.sideOf({ x: 90 }, HERE), 0.8);
  close(D.sideOf({ x: -90 }, HERE), -0.8);
});

test('an engine climbs through four gears, and drops back at each', () => {
  const at = share => D.revs(car('saloon', 0, 28 * share));
  close(at(0), 0);
  close(at(0.125), 0.5);
  close(at(0.25), 0.45);
  close(at(0.375), 0.725);
  close(at(0.5), 0.45);
  close(at(0.875), 0.725);
  close(at(1), 1);
  close(at(2), 1);
  close(at(-0.125), 0.5);
  assert.ok(at(0.2499) > 0.99);
});

test('an engine is louder the harder it pulls and the nearer it is, and one at rest only idles', () => {
  const ears = D.newEars();
  const c = car('saloon', 24, 0);
  const idle = one(c, null, ears);
  close(idle.volume, 0.16 * 0.25);
  close(idle.tone, 160);
  close(idle.side, 0.8);
  const next = pace => {
    c.vx = pace;
    return one(c, null, ears);
  };
  let pull;
  for (let i = 1; i <= 20; i++) pull = next(i * 0.6);
  const work = 1 - Math.exp(-DT * 9 * 20);
  close(pull.volume, (0.16 + (0.24 * 12) / 28 + 0.6 * work) * 0.25, 1e-6);
  close(pull.tone, 160 + 420 * D.revs(c) + 710 * work, 1e-3);
  const even = next(12);
  close(even.volume, (0.16 + (0.24 * 12) / 28 + 0.6 * work * Math.exp(-DT * 3)) * 0.25);
  for (let i = 0; i < 100; i++) next(12);
  close(next(12).volume, (0.16 + (0.24 * 12) / 28) * 0.25, 1e-4);
  const brakes = next(4);
  close(brakes.volume, (0.16 + (0.24 * 4) / 28) * 0.25, 1e-4);
  c.vx = 4 + 0.3;
  const half = D.engines(ears, [c], null, HERE, DT)[0];
  close(half.volume, (0.16 + (0.24 * 4.3) / 28 + 0.6 * 0.5 * (1 - Math.exp(-DT * 9))) * 0.25, 1e-4);
});

test('a car that was already on its way when first heard is not pulling away', () => {
  close(one(car('saloon', 0, 14)).volume, 0.16 + 0.12);
});

test("one's own car is heard in the middle at full strength wherever the ears are, and first", () => {
  const mine = car('racer', 30, 0);
  const other = car('lorry', 1, 20);
  const list = D.engines(D.newEars(), [other, mine], mine, HERE, DT);
  assert.deepEqual(
    list.map(e => e.car),
    [mine, other],
  );
  close(list[0].volume, 0.16);
  assert.equal(list[0].side, 0);
});

test('no two cars of a kind turn alike, each keeps its own voice, and a lorry growls below them all', () => {
  const ears = D.newEars();
  const cars = [0, 1, 2, 3].map(x => car('taxi', x, 0));
  const hear = () => D.engines(ears, cars, null, HERE, DT);
  const a = new Map(hear().map(e => [e.car, e.pitch]));
  assert.equal(new Set(a.values()).size, 4);
  for (const e of hear()) assert.equal(e.pitch, a.get(e.car));
  close(a.get(cars[0]), 47 * (0.92 + 0.16 * 0.618034));
  close(a.get(cars[1]), 47 * (0.92 + 0.16 * 0.236068));
  const fast = car('taxi', 0, 29 / 8);
  close(one(fast).pitch, 47 * (0.92 + 0.16 * 0.618034) * 1.75);
  assert.deepEqual(Object.keys(D.ENGINES), Object.keys(CARS));
  for (const [kind, e] of Object.entries(D.ENGINES)) {
    assert.ok(e.low >= D.ENGINES.lorry.low && e.low < 70, kind);
    assert.ok(e.rough > 0 && e.rough <= 1, kind);
  }
});

test('only the six loudest are heard, wrecks and far cars not at all, and who has gone is forgotten', () => {
  const ears = D.newEars();
  const cars = [7, 3, 5, 1, 2, 6, 4, 8].map(x => car('saloon', x, 0));
  const list = D.engines(ears, cars, null, HERE, DT);
  assert.deepEqual(
    list.map(e => e.car.x),
    [1, 2, 3, 4, 5, 6],
  );
  assert.equal(D.VOICES, 6);
  assert.equal(ears.engines.size, 8);
  D.engines(ears, cars.slice(0, 2), null, HERE, DT);
  assert.deepEqual([...ears.engines.keys()], cars.slice(0, 2));
  assert.equal(one({ ...car('saloon', 0, 5), wreck: true }), undefined);
  assert.equal(one(car('saloon', 70, 9)), undefined);
});

test("a full street is no louder than a few cars, and one's own car doesn't count for that", () => {
  const mine = car('racer', 0, 40);
  const cars = [mine, ...[1, 2, 3, 4, 5].map(x => car('racer', x, 40))];
  const list = D.engines(D.newEars(), cars, mine, HERE, DT);
  const sum = l => l.reduce((s, e) => s + e.volume, 0);
  close(sum(list.slice(1)), D.FULL);
  close(list[0].volume, 0.4);
  assert.ok(list[1].volume > list[5].volume);
  const few = D.engines(D.newEars(), cars.slice(1, 3), null, HERE, DT);
  close(sum(few), 0.4 * (D.nearness({ x: 1, z: 0 }, HERE) + D.nearness({ x: 2, z: 0 }, HERE)));
});

test('the same noise again and again gets quieter, each kind for itself, and recovers', () => {
  const ears = D.newEars();
  assert.equal(D.room(ears, 'crash', 5), 1);
  assert.equal(D.room(ears, 'crash', 5), 0.5);
  close(D.room(ears, 'crash', 5), 1 / 3);
  assert.equal(D.room(ears, 'cry', 5), 1);
  close(D.room(ears, 'crash', 5.6), 1 / (1 + 3 / Math.E));
  assert.ok(D.room(ears, 'crash', 12) > 0.99);
});

test('a crash rings by its force and by the weight of the car', () => {
  const soft = D.crashOf(4, car('runabout', 0, 0));
  const hard = D.crashOf(25, car('runabout', 0, 0));
  const big = D.crashOf(25, car('lorry', 0, 0));
  close(soft.volume, 0.12 + 0.38 * 0.08);
  close(hard.volume, 0.5);
  close(D.crashOf(14, null).volume, 0.31);
  close(D.crashOf(14, null).long, 0.32);
  close(D.crashOf(90, null).long, 0.52);
  assert.deepEqual([hard.deep, hard.ring, big.ring], [150, 620, 310]);
  close(big.deep, 150 / 4 ** 0.4);
  close(D.crashOf(9, null).ring, 620 / 1.3 ** 0.5);
  assert.equal(D.crashOf(11, null).glass, 0);
  close(D.crashOf(12, null).glass, 0.15);
  close(D.crashOf(19, null).glass, 0.5);
  close(D.crashOf(60, null).glass, 1);
});

test('everyone has a voice of their own and keeps it; who dies cries longer and lower, and the old shake', () => {
  const ears = D.newEars();
  const a = { look: 0 };
  const b = { look: 0 };
  const old = { look: 3 };
  const x = D.cryOf(ears, a, false);
  const y = D.cryOf(ears, b, false);
  close(x.pitch, 105 + 145 * 0.618034);
  close(y.pitch, 105 + 145 * 0.236068);
  assert.equal(D.cryOf(ears, a, false).pitch, x.pitch);
  close(x.mouth, 0.88 + 0.28 * 0.618034);
  close(x.long, 0.16 + 0.08 * 0.618034);
  const dies = D.cryOf(ears, a, true);
  close(dies.long, 0.42 + 0.25 * 0.618034);
  assert.deepEqual([x.fall, dies.fall, x.volume, dies.volume, x.shake], [0.8, 0.55, 0.22, 0.3, 0.02]);
  const o = D.cryOf(ears, old, true);
  close(o.pitch, (105 + 145 * 0.854102) * 0.9, 1e-4);
  assert.equal(o.shake, 0.06);
});

test('who made a noise is whoever is closest to it, if anybody is close', () => {
  const list = [
    { x: 4, z: 0 },
    { x: 0, z: 2 },
    { x: 0, z: 3 },
  ];
  assert.equal(D.closest(list, HERE, 6), list[1]);
  assert.equal(D.closest(list, HERE, 2), null);
  assert.equal(D.closest(list, { x: 4, z: 1 }, 6), list[0]);
  assert.equal(D.closest([], HERE, 6), null);
  assert.equal(D.closest([{ x: 0, z: 9 }], { x: 0, z: 10 }, 3).z, 9);
});

test('the volumes start where the choice for the street was', () => {
  const all = n => ({ effects: n, surroundings: n, voices: n, music: n });
  assert.deepEqual(D.startVolumes('full'), all(5));
  assert.deepEqual(D.startVolumes('junk'), all(5));
  assert.deepEqual(D.startVolumes('quiet'), all(3));
  assert.deepEqual(D.startVolumes('off'), { ...all(0), effects: 1 });
});

const AWAY = { kind: 'police', vx: 0, vz: 0, angle: 0 };
test('only police cars on the hunt, with somebody in them, sound their siren', () => {
  const on = { car: { wreck: false } };
  const list = [on, { car: { wreck: true } }, { car: {}, out: {} }, { car: {}, leave: true }];
  assert.deepEqual(D.hunters(list, 2), [on.car]);
  assert.deepEqual(D.hunters(list, 0), []);
});

test('a siren goes up and down, louder and brighter when near, fast when very near', () => {
  const ears = D.newEars();
  const c = { ...AWAY, x: 55, z: 0 };
  const hear = (dt, at = HERE) => D.sirens(ears, [c], at, dt)[0];
  const first = hear(0);
  close(first.volume, 0.5 * 0.25);
  close(first.tone, 500 + 3500 * 0.25);
  assert.equal(first.side, 0.8);
  assert.equal(first.car, c);
  const low = 600 + 90 * 0.618034;
  close(first.pitch, low, 1e-4);
  const round = 3.4 + 0.618034;
  close(hear(round / 4).pitch, low * 1.4, 1e-3);
  close(hear(round / 4).pitch, low * 1.8, 1e-3);
  close(hear(round / 4).pitch, low * 1.4, 1e-3);
  close(hear(round / 4).pitch, low, 1e-2);
  c.x = 28;
  close(hear(round / 4).pitch, low * 1.4, 1e-2);
  c.x = 27.9;
  close(hear(0.45 / 4).pitch, low * 1.8, 1e-2);
  c.x = 110;
  assert.equal(hear(0), undefined);
});

test('a siren is higher while it comes nearer, whoever of the two moves, and lower as it goes away', () => {
  const pitch = (car, at) => D.sirens(D.newEars(), [{ ...AWAY, ...car }], at, 0)[0].pitch / (600 + 90 * 0.618034);
  close(pitch({ x: 30, z: 40, vx: -3, vz: -4 }, HERE), 1 + 5 / 343, 1e-6);
  close(pitch({ x: 30, z: 40, vx: 3, vz: 4 }, { x: 0, z: 0, vx: 0, vz: 0 }), 1 - 5 / 343, 1e-6);
  close(pitch({ x: 30, z: 40 }, { x: 0, z: 0, vx: 3, vz: 4 }), 1 + 5 / 343, 1e-6);
  close(pitch({ x: 7, z: 9, vx: 5 }, { x: 7, z: 9 }), 1);
});

test('at most three sirens, the nearest, each with its own pitch, together not too loud, and who is gone is forgotten', () => {
  const ears = D.newEars();
  const cars = [60, 10, 80, 30, 50].map(x => ({ ...AWAY, x, z: 0 }));
  const list = D.sirens(ears, cars, HERE, 0);
  assert.deepEqual(
    list.map(e => e.car.x),
    [10, 30, 50],
  );
  const raw = [10, 30, 50].map(x => 0.5 * (1 - x / 110) ** 2);
  const sum = raw[0] + raw[1] + raw[2];
  list.forEach((e, i) => close(e.volume, (raw[i] * 0.7) / sum));
  assert.equal(new Set(list.map(e => e.pitch)).size, 3);
  assert.equal(ears.sirens.size, 5);
  D.sirens(ears, cars.slice(1, 2), HERE, 0);
  assert.deepEqual([...ears.sirens.keys()], [cars[1]]);
});

test('tyres scream in a slide or under the handbrake, and only scrape on soft ground', () => {
  const at = (vx, vz, angle = 0) => ({ vx, vz, angle });
  assert.deepEqual(D.tyres(at(20, 4), false, false), { volume: 0, tone: 820 });
  assert.deepEqual(D.tyres(at(20, 8), false, false), { volume: 0.5, tone: 1030 });
  close(D.tyres(at(-8, 20, Math.PI / 2), false, false).volume, 0.5);
  const slanted = D.tyres(at(20 * Math.cos(0.9) - 8 * Math.sin(0.9), 20 * Math.sin(0.9) + 8 * Math.cos(0.9), 0.9), false, false);
  close(slanted.volume, 0.5);
  assert.equal(D.tyres(at(0, -30), false, false).volume, 1);
  close(D.tyres(at(-12, 0), true, false).volume, 0.4);
  assert.equal(D.tyres(at(60, 0), true, false).volume, 0.6);
  assert.equal(D.tyres(at(3, 12), true, false).volume, 1);
  assert.deepEqual(D.tyres(at(0, 8), false, true), { volume: 0.25, tone: 320 });
});

test('a driver you stand in front of sounds the horn, then not again for a while', () => {
  const ears = D.newEars();
  const d = (x, z, wait, more = {}) => ({ car: { kind: 'taxi', x, z, angle: 0, ...more }, wait });
  const me = { x: 0, z: 0 };
  const blocked = d(-6, 0, 3);
  const one = D.horn(ears, [d(-6, 0, 2), blocked], me, 10);
  close(one.pitch, 7.2 * 47);
  close(one.volume, 0.14 * (1 - 6 / 48) ** 2);
  close(one.side, -0.2);
  assert.equal(D.horn(ears, [blocked], me, 13.9), null);
  assert.ok(D.horn(ears, [blocked], me, 14));
  const slanted = (x, z) => D.horn(D.newEars(), [d(x, z, 3, { angle: 0.9 })], me, 0);
  assert.ok(slanted(-6 * Math.cos(0.9), -6 * Math.sin(0.9)));
  const quiet = list => assert.equal(D.horn(D.newEars(), [list], me, 0), null);
  quiet(d(6, 0, 3));
  quiet(d(0, 0, 3));
  quiet(d(-12, 0, 3));
  quiet(d(-6, 3, 3));
  quiet(d(-6, -3, 3));
  const turned = D.horn(D.newEars(), [d(2, -6, 3, { angle: Math.PI / 2 })], me, 0);
  assert.ok(turned);
  quiet(d(2, -6, 3, { angle: -Math.PI / 2 }));
});

test('a foot comes down every stride, and running takes the breath away until you rest', () => {
  const ears = D.newEars();
  const me = { x: 0, z: 0 };
  const go = (by, dt = 0.05) => {
    me.x += by;
    return D.onFoot(ears, me, dt);
  };
  assert.deepEqual(go(0), { step: false, breath: 0 });
  assert.equal(go(1).step, false);
  assert.equal(go(0.9).step, true);
  assert.equal(go(1).step, false);
  me.z += 1;
  assert.equal(go(0).step, true);
  assert.deepEqual(go(3), { step: false, breath: 0 });
  assert.equal(go(1.7).step, false);
  close(ears.feet.gone, 1.8);
  const far = D.newEars();
  D.onFoot(far, { x: 0, z: 0 }, 0.1);
  assert.deepEqual(D.onFoot(far, { x: 3, z: 0 }, 0.1), { step: false, breath: 0 });
  const run = D.newEars();
  const at = { x: 0, z: 0 };
  D.onFoot(run, at, 0);
  const heard = [];
  for (let n = 1; n <= 28; n++) {
    at.x += 1;
    heard.push(D.onFoot(run, at, 0.5));
  }
  assert.equal(
    heard.findIndex(h => h.breath > 0),
    14,
  );
  close(heard[14].breath, 7.5 / 14);
  assert.deepEqual([heard[14].out, heard[15].breath, heard[16].out], [true, 0, false]);
  close(run.feet.worn, 1);
  D.onFoot(run, at, 3.5);
  close(run.feet.worn, 0.5);
  D.onFoot(run, at, 9);
  assert.equal(run.feet.worn, 0);
});

test('who jumps aside shouts once, and some scold when the car is past', () => {
  const ears = D.newEars();
  const a = { look: 0, state: 'flee', shout: 5 };
  const b = { look: 0, state: 'flee' };
  const c = { look: 0, state: 'flee', shout: 5 };
  const dead = { look: 0, state: 'dead', shout: 5 };
  const all = [a, b, c, dead];
  assert.deepEqual(D.mouths(ears, all, 5), { shouts: [a, c], scolds: [] });
  D.shoutOf(ears, a); // 0.618
  D.shoutOf(ears, c); // 0.236: has nothing more to say
  D.shoutOf(ears, dead); // 0.854
  assert.deepEqual(D.mouths(ears, all, 6.3), { shouts: [], scolds: [] });
  assert.deepEqual(D.mouths(ears, all, 6.4), { shouts: [], scolds: [a] });
  assert.deepEqual(D.mouths(ears, all, 6.5), { shouts: [], scolds: [] });
  a.shout = 9;
  assert.deepEqual(D.mouths(ears, all, 9), { shouts: [a], scolds: [] });
  assert.deepEqual(D.mouths(ears, all, 11), { shouts: [], scolds: [a] });
});

test('a shout rises and opens, a scolding is some low syllables, in the voice of whoever it is', () => {
  const ears = D.newEars();
  const a = { look: 0 };
  const t = 0.618034;
  const cry = D.cryOf(ears, a, false);
  const shout = D.shoutOf(ears, a);
  close(shout.long, 0.2 + 0.1 * t);
  assert.deepEqual([shout.pitch, shout.top, shout.fall, shout.opens, shout.volume], [cry.pitch, 1.6, 1.25, true, 0.2]);
  assert.deepEqual([cry.top, cry.opens], [1.35, undefined]);
  const words = D.scoldOf(ears, a);
  assert.equal(words.length, 4);
  close(words[1].pitch, cry.pitch * 0.82);
  close(words[2].pitch, cry.pitch * 0.95);
  assert.deepEqual(
    words.map(w => [w.long, w.opens]),
    [
      [0.1, true],
      [0.1, false],
      [0.2, true],
      [0.1, false],
    ],
  );
  close(words[3].wait, 0.51);
  assert.deepEqual([words[0].top, words[0].fall, words[0].volume, words[0].mouth], [1.12, 0.85, 0.13, cry.mouth]);
});

test('the police radio says more the harder they look for you, piece after piece', () => {
  const list = D.chatter(2, () => 0.5);
  assert.equal(list.length, 5);
  close(list[0].wait, 0.07);
  close(list[0].long, 0.105);
  close(list[0].tone, 1350);
  close(list[1].wait, 0.07 + 0.105 + 0.045);
  close(list[4].wait, 0.07 + 4 * 0.15);
});

test('each kind of car has its station, but not those for work, and every car its own tune', () => {
  assert.deepEqual(
    Object.keys(CARS).filter(k => !D.STATIONS[k]),
    ['ambulance', 'police'],
  );
  const ears = D.newEars();
  const a = {};
  const b = {};
  assert.equal(D.tuneOf(ears, a), D.tuneOf(ears, a));
  assert.notEqual(D.tuneOf(ears, a), D.tuneOf(ears, b));
  const song = (tune, kind = 'saloon') => Array.from({ length: 64 }, (_, n) => D.tuneIn(D.STATIONS[kind], tune, n));
  const notes = song(0.3);
  assert.deepEqual(song(0.3), notes);
  assert.notDeepEqual(song(0.7), notes);
  assert.deepEqual(D.tuneIn(D.STATIONS.saloon, 0.3, 70), notes[6]);
  const beats = notes.map(l => l.filter(x => x.hz === 75).length);
  assert.deepEqual(
    beats,
    beats.map((_, n) => (n % 8 ? 0 : 1)),
  );
  const low = notes.map(l => l.filter(x => x.volume === 0.07));
  assert.deepEqual(
    low.map(l => l.length),
    low.map((_, n) => (n % 8 ? 0 : 1)),
  );
  const fifth = k => (147 / 2) * 2 ** (k / 12);
  [0, 5, 7, 0].forEach((k, bar) => close(low[bar * 16][0].hz, fifth(k)));
  close(low[0][0].long, 0.29 * 6);
  const tune = notes.map(l => l.filter(x => x.volume === 0.05));
  assert.deepEqual(
    tune[0].map(x => x.wave),
    tune[0].map(() => 'sine'),
  );
  const rests = from => tune.slice(from, from + 16).map(l => l.length);
  assert.deepEqual(rests(0), rests(16));
  assert.deepEqual(rests(0), rests(48));
  assert.notDeepEqual(rests(0), rests(32));
  assert.ok(tune.flat().every(x => x.hz >= 293 && x.hz < 1200 && Math.abs(x.long - 0.638) < 1e-9));
});

test('the districts: docks by the river and in the south, the sea all round, the parish in the west', () => {
  const at = (u, v) => D.districtAt(u * 416, v * 352);
  assert.equal(at(0.2, 0.8), 'harbour');
  assert.equal(at(0.01, 0.8), 'harbour');
  assert.equal(at(0.49, 0.3), 'harbour');
  assert.equal(at(0.43, 0.3), 'harbour');
  assert.equal(at(0.55, 0.3), 'harbour');
  assert.equal(at(0.03, 0.5), 'shore');
  assert.equal(at(0.97, 0.5), 'shore');
  assert.equal(at(0.3, 0.03), 'shore');
  assert.equal(at(0.3, 0.5), 'parish');
  assert.equal(at(0.3, 0.2), 'centre');
  assert.equal(at(0.7, 0.5), 'centre');
});

test('a district counts after some seconds in it', () => {
  const ears = D.newEars();
  const u = (x, now) => D.districtNow(ears, x * 416, 0.5 * 352, now);
  assert.equal(u(0.3, 0), 'parish');
  assert.equal(u(0.03, 1), 'parish');
  assert.equal(u(0.03, 2.5), 'parish');
  assert.equal(u(0.3, 3), 'parish');
  assert.equal(u(0.03, 5.5), 'parish');
  assert.equal(u(0.03, 5.6), 'shore');
  assert.equal(u(0.3, 8), 'shore');
});

test('time in a district counts anew each moment you are in it', () => {
  const ears = D.newEars();
  const u = (x, now) => D.districtNow(ears, x * 416, 0.5 * 352, now);
  u(0.3, 0);
  u(0.3, 2);
  assert.equal(u(0.03, 3), 'parish');
  assert.equal(u(0.03, 4.6), 'shore');
});

test('a station plays the same tune note for note', () => {
  const station = { root: 100, mode: [0, 2, 4, 7, 9], beat: 0.5, wave: 'square', busy: 0.6, drum: 4 };
  const all = Array.from({ length: 64 }, (_, n) => D.tuneIn(station, 0.3, n));
  const first = all[0].slice(0, 2);
  assert.deepEqual(first, [
    { hz: 75, long: 0.11, volume: 0.1, wave: 'sine' },
    { hz: 50, long: 3, volume: 0.07, wave: 'triangle' },
  ]);
  // The tune, as how many half tones above its lowest note, and . for a rest.
  const tune = all.map(l => l.find(x => x.wave === 'square')).map(x => (x ? Math.round(12 * Math.log2(x.hz / 200)) : '.'));
  assert.deepEqual(
    [0, 16, 32, 48].map(n => tune.slice(n, n + 16).join(' ')),
    [
      '2 . 7 9 0 . 7 9 0 . . 7 9 . . .',
      '9 . 14 16 7 . 14 16 7 . . 14 16 . . .',
      '16 19 . . 14 16 . . 14 16 19 . 12 . 16 19',
      '2 . 7 9 0 . 7 9 0 . . 7 9 . . .',
    ],
  );
});
