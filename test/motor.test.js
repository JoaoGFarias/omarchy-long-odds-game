// The cars of this game. How cars move is tested in shared-motor.test.js.
import { test, assert } from '../testlib/soft.js';
import * as M from '../src/motor.js';
import { BUILDING, H, ROAD, W, WATER } from '../src/shared/city.js';

test('a new car stands still, whole, and of its kind', () => {
  assert.deepEqual(M.newCar('taxi', 1, 2, 3), {
    kind: 'taxi',
    x: 1,
    z: 2,
    angle: 3,
    vx: 0,
    vz: 0,
    spin: 0,
    hp: 85,
    burning: 0,
    wreck: false,
  });
});

test('houses and water stop a car', () => {
  for (const kind of [BUILDING, WATER]) {
    const tiles = new Uint8Array(W * H).fill(ROAD);
    tiles[5 * W + 10] = kind;
    const hard = M.hitWalls({ tiles }, Object.assign(M.newCar('saloon', 37.9, 22, 0), { vx: 15 }));
    assert.ok(Math.abs(hard - 15) < 1e-9);
  }
});

test('harm grows, then fire, then a bang, once', () => {
  const car = M.newCar('runabout', 0, 0, 0);
  assert.equal(M.hurt(car, 0), false);
  assert.deepEqual([M.hurt(car, -5), car.hp], [false, M.CARS[car.kind].hp]);
  assert.equal(M.hurt(car, 59), false);
  assert.equal(M.burn(car, 1), false);
  assert.equal(M.hurt(car, 5), true);
  assert.equal(car.hp, 0);
  assert.equal(M.hurt(car, 5), false);
  assert.equal(M.burn(car, M.FUSE - 0.1), false);
  assert.equal(car.wreck, false);
  assert.equal(M.burn(car, 0.2), true);
  assert.ok(car.wreck);
  assert.equal(M.burn(car, 1), false);
  assert.equal(M.hurt(car, 5), false);
});
