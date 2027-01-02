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
  const full = { effects: 5, voices: 5 };
  assert.deepEqual(D.startVolumes('full'), full);
  assert.deepEqual(D.startVolumes('junk'), full);
  assert.deepEqual(D.startVolumes('quiet'), { effects: 3, voices: 3 });
  assert.deepEqual(D.startVolumes('off'), { effects: 1, voices: 0 });
});
