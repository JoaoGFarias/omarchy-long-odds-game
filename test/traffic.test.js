import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../src/traffic.js';
import * as C from '../src/shared/city.js';
import * as M from '../src/motor.js';

// Traffic on its own for some minutes: how far it gets, how hard it crashes, and whether anyone leaves the road.
export function rush(seed, cars, seconds) {
  const city = C.buildCity(seed);
  const roll = C.dice(seed + 5);
  const drivers = [];
  const kinds = ['runabout', 'saloon', 'taxi', 'van', 'lorry', 'racer'];
  const out = { crashes: 0, worst: 0, off: 0, far: 0, stuck: 0, dead: 0 };
  while (drivers.length < cars) {
    const n = roll(city.xs.length * city.ys.length);
    const way = roll(4);
    if (C.onward(city, n, way) < 0) continue;
    const at = C.lane(city, n, way, 14);
    if (drivers.some(d => Math.hypot(d.car.x - at.x, d.car.z - at.z) < 14)) continue;
    drivers.push(T.newDriver(city, M.newCar(kinds[drivers.length % 6], 0, 0, 0), n, way, 14, roll));
  }
  const still = new Map();
  for (let t = 0; t < seconds; t += 1 / 30) {
    const how = drivers.map(d =>
      T.driver(
        city,
        d,
        drivers.filter(o => o !== d).flatMap(o => T.bodies(o.car)),
        t,
        roll,
        1 / 30,
      ),
    );
    drivers.forEach((d, k) => {
      const { x, z } = d.car;
      M.drive(d.car, how[k], 1 / 30);
      if (M.hitWalls(city, d.car) > 4) out.crashes++;
      out.far += Math.hypot(d.car.x - x, d.car.z - z);
      if (C.tileAt(city, d.car.x, d.car.z) !== C.ROAD) out.off++;
      const s = M.speedOf(d.car) < 0.3 ? (still.get(d) ?? 0) + 1 / 30 : 0;
      still.set(d, s);
      out.stuck = Math.max(out.stuck, s);
    });
    for (let i = 0; i < drivers.length; i++)
      for (let j = 0; j < i; j++) {
        const hard = M.collide(drivers[i].car, drivers[j].car);
        if (hard > 4) out.crashes++;
        out.worst = Math.max(out.worst, hard);
      }
  }
  return {
    ...out,
    pace: out.far / cars / seconds,
    off: out.off / (seconds * 30 * cars),
    dead: [...still.values()].filter(s => s > 30).length,
  };
}

test('traffic flows for minutes, in light and heavy streets, with no crash and nobody off the road', () => {
  for (const [seed, cars] of [
    [1, 10],
    [2, 40],
    [3, 70],
  ]) {
    const r = rush(seed, cars, 120);
    assert.deepEqual([r.crashes, r.off, r.dead], [0, 0, 0], JSON.stringify(r));
    assert.ok(r.pace > 4 && r.stuck < 20, JSON.stringify(r));
  }
});

test('the lights never let both streets go at once, and let each go in turn', () => {
  for (let n = 0; n < 3; n++) {
    let ew = 0;
    let ns = 0;
    for (let t = 0; t < 36; t += 0.1) {
      const a = T.green(n, 0, t);
      const b = T.green(n, 1, t);
      assert.ok(!(a && b));
      assert.equal(a, T.green(n, 2, t));
      assert.equal(b, T.green(n, 3, t));
      ew += a;
      ns += b;
    }
    assert.ok(Math.abs(ew - 140) < 4 && Math.abs(ns - 140) < 4, `${ew} ${ns}`);
  }
});

test('a driver goes any way but back, and back only where nothing else leads on', () => {
  const city = C.buildCity(1);
  const seen = new Set();
  for (let k = 0; k < 9; k++) seen.add(T.chooseWay(city, 1 + city.xs.length, 0, () => (k % 3) % 3));
  assert.ok(!seen.has(2) && seen.size > 1);
  assert.equal(
    T.chooseWay({ xs: [2, 11], ys: [2], bridges: [true], wet: 9 }, 1, 0, () => 0),
    2,
  );
});

const alone = things => {
  const city = C.buildCity(1);
  const d = T.newDriver(city, M.newCar('saloon', 0, 0, 0), 0, 0, 12, () => 1);
  d.car.vx = 8;
  return {
    d,
    how: T.driver(
      city,
      d,
      things.map(([f, s]) => ({ x: d.car.x + f, z: d.car.z + s, r: 0.5 })),
      0,
      () => 0,
      0.1,
    ),
  };
};

test('it brakes for what is in its path and not for what is beside or behind it', () => {
  assert.equal(alone([[6, 0]]).how.gas, -1);
  for (const free of [[], [[6, 3]], [[-4, 0]], [[60, 0]]]) assert.ok(alone(free).how.gas > 0);
});

test('stuck for long enough, it noses its way out', () => {
  const { d } = alone([]);
  const city = C.buildCity(1);
  const wall = [{ x: d.car.x + 3.4, z: d.car.z, r: 0.5 }];
  d.car.vx = 0;
  let how;
  for (let t = 0; t < 6; t += 0.5) how = T.driver(city, d, wall, 0, () => 0, 0.5);
  assert.equal(how.gas, 0);
  for (let t = 0; t < 3; t += 0.5) how = T.driver(city, d, wall, 0, () => 0, 0.5);
  assert.ok(how.gas > 0);
});

test('towards: the shorter way round, and never more than full lock', () => {
  const car = M.newCar('taxi', 0, 0, 3);
  assert.ok(T.towards(car, -10, -1).steer > 0);
  assert.equal(T.towards(car, 10, 0).steer, -1);
  assert.equal(T.towards({ ...car, angle: 0 }, 9, 0).steer, 0);
});

test('the lights change on the second', () => {
  assert.deepEqual(
    [0, 6.9, 7].map(t => T.green(0, 0, t)),
    [true, true, false],
  );
  assert.deepEqual(
    [8.9, 9, 15.9, 16].map(t => T.green(0, 1, t)),
    [false, true, true, false],
  );
});

// A saloon heading east from the first crossing, set down exactly, and what its driver makes of it in one short step.
function step({ x = 40, z, v = 8, way = 0, next = 0, cruise = 10, wait = 0, things = [], time = 0, dt = 0.1, angle = 0 } = {}) {
  const city = C.buildCity(1);
  const a = C.crossing(city, 0);
  const car = M.newCar('saloon', x, z ?? a.z + C.TILE / 2, angle);
  const d = { car, from: 0, way, next, wait, cruise, goal: null };
  car.vx = v * Math.cos(angle);
  car.vz = v * Math.sin(angle);
  const how = T.driver(
    city,
    d,
    things.map(([f, s, r = 0.5]) => ({ x: car.x + f, z: car.z + s, r })),
    time,
    () => 0,
    dt,
  );
  return { ...how, d, city };
}

const east = () => {
  const city = C.buildCity(1);
  return { a: C.crossing(city, 0), b: C.crossing(city, 1) };
};

test('it takes the next street only once it is past the middle of the crossing', () => {
  const { a, b } = east();
  assert.ok(b.x > a.x);
  assert.equal(step({ x: b.x }).d.from, 0);
  assert.equal(step({ x: b.x + 0.5 }).d.from, 1);
});

test('it slows for a turn from just inside sixteen metres', () => {
  const { b } = east();
  assert.ok(step({ x: b.x - 16, next: 1 }).gas > 0);
  assert.equal(step({ x: b.x - 15, next: 1 }).gas, -1);
});

test('at a red light it stops, but not with its nose at the line or over it', () => {
  const { b } = east();
  const nose = M.CARS.saloon.long / 2;
  const red = { time: 7, v: 2 };
  assert.equal(step({ x: b.x - nose - 4, ...red }).gas, 1);
  assert.equal(step({ x: b.x - nose - 4.5, ...red }).gas, -1);
});

test('what counts as in the way: ahead, within reach and no further to the side than the car is wide', () => {
  const waits = how => step({ v: 0, z: 0, ...how }).d.wait > 0;
  const look = M.CARS.saloon.long / 2 + 2.5;
  assert.equal(waits(), false);
  assert.equal(waits({ things: [[3, 0]] }), true);
  assert.equal(waits({ things: [[0, 0.5]] }), false, 'beside');
  assert.equal(waits({ things: [[look + 0.5, 0]] }), false);
  assert.equal(waits({ things: [[look + 0.4, 0]] }), true);
  assert.equal(waits({ things: [[3, M.CARS.saloon.wide / 2, 0]] }), false);
  assert.equal(waits({ things: [[3, 0.9, 0]] }), true);
  assert.equal(waits({ things: [[3, 0]], v: 0.5 }), false);
  assert.equal(waits({ things: [[3, 0]], v: 0.4 }), true);
});

test('it looks no further than 24 metres either way, however fast it goes', () => {
  const braked = (angle, f, s) => step({ v: 30, cruise: 100, angle, things: [[f, s]] }).gas === -1;
  for (const [angle, at] of [
    [0, d => [d, 0]],
    [Math.PI / 2, d => [0, d]],
  ])
    assert.deepEqual(
      [24, 25].map(d => braked(angle, ...at(d))),
      [true, false],
    );
});

test('after seven seconds of waiting it creeps on', () => {
  const stuck = wait => step({ v: 0, wait, dt: 0.5, things: [[3, 0]] }).gas;
  assert.equal(stuck(6), 0);
  assert.equal(stuck(6.5), 1);
});

test('the pedals: brake well over its pace, coast a little over it, and hold it still', () => {
  assert.equal(step({ v: 11.5 }).gas, 0);
  assert.equal(step({ v: 11.6 }).gas, -1);
  assert.equal(step({ v: 0.25, cruise: 0.25 }).gas, 0);
  assert.equal(step({ v: 0.35, cruise: 0.3 }).gas, 0);
  assert.equal(step({ v: 0.2, cruise: 0 }).gas, 0);
  assert.equal(step({ v: 0.25, cruise: 0 }).gas, -0.6);
});
