// The story to the metre and the tick: who counts as there, in time, too close or too far.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../src/story.js';
import { PAVEMENT, TILE, W, H, WATER, buildCity, crossing } from '../src/shared/city.js';
import { newCar } from '../src/motor.js';
import { newWorld } from '../src/world.js';

const town = newWorld(T.TOWN);
const map = T.places(town.city);
// A quiet town with nobody about, and the job after the first `done` ones started.
function on(done, more = {}) {
  const w = { ...newWorld(T.TOWN), cars: [], drivers: [], people: [], police: [], crates: [] };
  const s = T.newStory();
  s.done = T.JOBS.slice(0, done).map(j => j.id);
  Object.assign(w.me, more);
  w.events.length = 0;
  T.startJob(w, s, map);
  return { w, s };
}

const go = (w, to, dx = 0) => {
  const at = w.me.car ?? w.me;
  at.x = to.x + dx;
  at.z = to.z;
};

const tick = (w, s, dt = 0.5) => T.follow(w, s, map, dt);
const take = (w, s) => {
  w.me.car = s.job.car;
  tick(w, s);
};

test('each job asks for the car it says', () => {
  assert.deepEqual(
    T.JOBS.flatMap(j => j.steps.filter(one => one.car).map(one => `${j.id} ${one.car}`)),
    [
      'wrong true',
      'hands lorry',
      'hands lorry',
      'scrap racer',
      'scrap taxi',
      'hours ambulance',
      'hours ambulance',
      'heat true',
      'fixed van',
      'fixed van',
      'late ambulance',
    ],
  );
});

test('where the river is on the east side of a corner, the place is on the west', () => {
  const city = buildCity(T.TOWN);
  const tiles = new Uint8Array(W * H).fill(PAVEMENT);
  const { n } = map.quay;
  const p = crossing(city, n);
  tiles[Math.floor((p.z + 1.5 * TILE) / TILE) * W + Math.floor((p.x + 1.5 * TILE) / TILE)] = WATER;
  const { quay } = T.places({ ...city, tiles });
  assert.deepEqual([quay.x, quay.z], [p.x - 1.5 * TILE, p.z + 1.5 * TILE]);
});

test('a car waits six metres further from the crossing, on whichever side the place is', () => {
  const { w, s } = on(1);
  assert.deepEqual([s.job.car.x, s.job.car.z], [map.docks.x + 6, map.docks.z]);
  const docks = { ...map.docks, x: crossing(w.city, map.docks.n).x - 1.5 * TILE };
  T.fail(w, s, 'time');
  T.startJob(w, s, { ...map, docks });
  assert.deepEqual([s.job.car.x, s.job.car.z], [docks.x - 6, docks.z]);
});

test('there is just within eight metres, and stopped is under six metres a second', () => {
  const { w, s } = on(0);
  take(w, s);
  go(w, map.quay, 8);
  tick(w, s);
  assert.equal(s.job.step, 1);
  go(w, map.quay, 7.5);
  w.me.car.vx = 6;
  tick(w, s);
  assert.equal(s.job.step, 1);
  w.me.car.vx = 5.5;
  tick(w, s);
  assert.equal(s.job, null);
});

test('the arrow shows the place while any car will do', () => {
  const { w, s } = on(0);
  take(w, s);
  w.me.car = newCar('van', 0, 0, 0);
  assert.deepEqual(T.targets(w, s, map), [map.quay]);
});

test('each step is told, and a fight or a street to hold finds you a pistol', () => {
  const plain = on(0);
  assert.deepEqual(plain.w.events, [
    { what: 'job', id: 'wrong', by: 'exchange' },
    { what: 'step', id: 'wrong', n: 0 },
  ]);
  assert.equal(plain.w.me.gun, null);
  const { w, s } = on(5);
  assert.deepEqual(w.events, [
    { what: 'job', id: 'even', by: s.job.by },
    { what: 'crate', kind: 'pistol' },
    { what: 'step', id: 'even', n: 0 },
  ]);
});

test('those who wait stand ready and fire one after another, and are let go afterwards', () => {
  const { w, s } = on(10);
  const { cast } = s.job;
  assert.deepEqual(
    cast.slice(0, 3).map(p => [p.state, p.cool]),
    [
      ['duty', 1],
      ['duty', 1.2],
      ['duty', 1.4],
    ],
  );
  T.fail(w, s, 'time');
  assert.deepEqual([...new Set(cast.map(p => p.state))], ['walk']);
});

test('the one to follow stays in the city however far off', () => {
  const { w, s } = on(7);
  go(w, map.arcade);
  tick(w, s);
  assert.equal(s.job.step, 1);
  assert.equal(s.job.cast[0].kept, true);
});

test('following: seven metres is not too close, a moment is allowed, and fifty five is not lost', () => {
  const start = () => {
    const { w, s } = on(7);
    go(w, map.arcade);
    tick(w, s);
    return { w, s, man: s.job.cast[0] };
  };
  const near = (d, was, dt) => {
    const { w, s, man } = start();
    s.job.near = was;
    go(w, man, d);
    tick(w, s, dt);
    return s.job?.near;
  };
  assert.equal(near(7, 0.5, 0.25), 0);
  assert.equal(near(6.5, 0.5, 0.25), 0.75);
  assert.equal(near(20, -7, 0.5), -6.5, 'the grace at the start runs on');
  assert.equal(near(20, 0, 0.5), 0);
  assert.equal(near(5, 1.2, 0), 1.2);
  assert.equal(near(5, 1.2, 0.1), undefined);
  assert.equal(near(55, 0, 0.5), 0);
  assert.equal(near(55.5, 0, 0.5), undefined);
});

test('holding a street, six seconds away is forgiven, each time anew', () => {
  const { w, s } = on(5);
  go(w, map.market);
  tick(w, s);
  for (let time = 0; time < 2; time++) {
    go(w, map.market, 40);
    for (let k = 0; k < 12; k++) tick(w, s);
    assert.ok(s.job);
    go(w, map.market);
    tick(w, s);
  }
  go(w, map.market, 40);
  for (let k = 0; k < 13; k++) tick(w, s);
  assert.equal(s.job, null);
});

test('a race is neither won nor lost before the last corner', () => {
  const { w, s } = on(6);
  take(w, s);
  go(w, map.arcade);
  tick(w, s);
  assert.deepEqual([s.job.got, s.won], [1, undefined]);
});

test('only crashes count as crashes', () => {
  const { w, s } = on(2);
  w.events.push({ what: 'clang', mine: true, hard: 30 });
  tick(w, s);
  assert.equal(s.job.got, 0);
});

test('having been late for the call is remembered to the end of the job', () => {
  const { w, s } = on(9);
  take(w, s);
  for (let k = 0; k < 200; k++) tick(w, s);
  go(w, map.quay);
  tick(w, s);
  assert.deepEqual([s.job.step, s.late], [2, true]);
  go(w, map.phone1);
  tick(w, s);
  assert.deepEqual([s.job, s.late], [null, true]);
});

test('the crusher says where the car was, and the car is gone', () => {
  const { w, s } = on(3);
  take(w, s);
  const { car } = s.job;
  go(w, map.yard, 1);
  w.events.length = 0;
  tick(w, s);
  assert.equal(car.gone, true);
  assert.deepEqual(
    w.events.find(e => e.what === 'crushed'),
    { what: 'crushed', x: map.yard.x + 1, z: map.yard.z },
  );
});
