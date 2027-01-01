import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/world.js';
import * as C from '../src/shared/city.js';
import { CARS, drive, newCar, speedOf } from '../src/motor.js';
import { createHash } from 'node:crypto';
import { newPerson } from '../src/crowd.js';

const still = { x: 0, y: 0, gas: 0, steer: 0, hand: false, shoot: false, aim: null };
const close = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
// An empty stretch of street, with only what a test puts there.
function empty(more = {}) {
  const w = S.newWorld(4);
  Object.assign(w, { cars: [], drivers: [], people: [], crates: [], events: [] });
  const n = 2 + 2 * w.city.xs.length;
  const p = C.lane(w.city, n, 0, 14);
  Object.assign(w.me, { x: p.x, z: p.z, angle: 0 });
  w.roll = () => 1;
  return Object.assign(w, more);
}

const run = (w, how, seconds) => {
  const seen = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    S.tick(w, { ...still, ...(typeof how === 'function' ? how(t) : how) }, 1 / 60);
    seen.push(...w.events);
    w.events.length = 0;
  }
  return seen;
};

const whats = list => list.map(e => e.what);
const put = (w, kind, dx, dz = 0, angle = 0) => {
  const c = newCar(kind, w.me.x + dx, w.me.z + dz, angle);
  w.cars.push(c);
  return c;
};

const person = (w, dx, dz = 0, look = 0) => {
  const p = newPerson(w.me.x + dx, w.me.z + dz, look);
  w.people.push(p);
  return p;
};

test('a new city has a car close by, people, traffic, and nobody after you', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const w = S.newWorld(seed);
    const p = w.me;
    assert.ok(w.cars.some(c => Math.hypot(c.x - p.x, c.z - p.z) < 25));
    assert.ok(w.people.length > 25 && w.drivers.length > 10);
    assert.deepEqual([S.wanted(w), w.odds, w.money, w.police.length], [0, 1, 0, 0]);
    assert.equal(C.tileAt(w.city, p.x, p.z) === C.BUILDING, false);
  }
});

test('left alone for five minutes, the city stays full and nobody blames the player', () => {
  const w = S.newWorld(2);
  run(w, {}, 300);
  assert.ok(w.drivers.length > 12 && w.people.length > 25, `${w.drivers.length} ${w.people.length}`);
  assert.deepEqual([w.money, w.heat, w.me.hp], [0, 0, 100]);
});

test('getting into a parked car is no crime; pulling a driver out is', () => {
  const w = empty();
  const car = put(w, 'saloon', 2.5);
  assert.ok(S.door(w));
  assert.equal(w.me.car, car);
  assert.equal(w.heat, 0);
  assert.ok(S.door(w));
  assert.equal(w.me.car, null);
  assert.ok(Math.hypot(w.me.x - car.x, w.me.z - car.z) > 1.5);
  w.drivers.push({ car });
  S.door(w);
  assert.equal(w.drivers.length, 0);
  assert.equal(w.people.length, 1);
  assert.equal(w.people[0].state, 'flee');
  assert.ok(w.heat > 0);
});

test('no getting out at speed, nor into a wreck, a fire or a car too far away', () => {
  const w = empty();
  const car = put(w, 'saloon', 2.5);
  S.door(w);
  car.vx = 12;
  assert.equal(S.door(w), false);
  car.vx = 0;
  S.door(w);
  car.wreck = true;
  assert.equal(S.door(w), false);
  Object.assign(car, { wreck: false, burning: 2 });
  assert.equal(S.door(w), false);
  car.burning = 0;
  car.x += 9;
  assert.equal(S.door(w), false);
});

test('running someone over at speed kills, pays, and is noticed; at a crawl it only pushes', () => {
  const w = empty();
  put(w, 'saloon', 0).vx = 18;
  S.door(w);
  w.me.car.vx = 18;
  const p = person(w, 4);
  p.state = 'duty';
  w.odds = 3;
  const seen = run(w, { gas: 1 }, 1);
  assert.equal(p.state, 'dead');
  assert.equal(w.money, 30);
  assert.ok(whats(seen).includes('dead') && w.heat >= 9);
  assert.equal(w.tally.people, 1);
  const s = empty();
  put(s, 'saloon', 0);
  S.door(s);
  s.me.car.vx = 2;
  const q = person(s, 3);
  run(s, {}, 0.6);
  assert.notEqual(q.state, 'dead');
  assert.equal(s.money, 0);
});

test('shots hit the first thing in the way, cost a round each, and stop at walls', () => {
  const w = empty();
  w.roll = () => 100;
  Object.assign(w.me, { gun: 'pistol' });
  w.me.ammo.pistol = 3;
  const p = person(w, 8);
  const q = person(w, 12);
  p.state = q.state = 'duty';
  run(w, { shoot: true, aim: 0 }, 2);
  assert.equal(p.state, 'dead');
  assert.notEqual(q.state, 'dead');
  assert.equal(w.me.ammo.pistol, 0);
  assert.equal(w.me.gun, null);
  assert.equal(run(w, { shoot: true }, 0.5).filter(e => e.what === 'shot').length, 0);
  const v = empty();
  v.roll = () => 100;
  v.me.gun = 'scatter';
  v.me.ammo.scatter = 9;
  v.me.ammo.pistol = 1;
  const f = whats(run(v, { shoot: true, aim: Math.PI / 2 }, 0.1));
  assert.equal(f.filter(e => e === 'shot').length, 1);
});

test('a car shot to pieces burns, blows up, hurts what is near and pays', () => {
  const w = empty();
  w.roll = () => 100;
  w.me.gun = 'rattler';
  w.me.ammo.rattler = 100;
  const car = put(w, 'runabout', 14);
  const by = put(w, 'van', 14, 4);
  const p = person(w, 17);
  const seen = whats(run(w, t => ({ shoot: t < 2, aim: 0 }), 8));
  assert.ok(seen.includes('fire') && seen.includes('blast'));
  assert.ok(car.wreck);
  assert.equal(p.state, 'flee');
  assert.ok(by.hp < CARS.van.hp);
  assert.equal(w.money, 25);
  assert.ok(w.tally.cars >= 1);
});

test('a blast knocks the player down, and armour takes the most of it first', () => {
  const w = empty();
  S.blast(w, w.me.x + 3, w.me.z, false);
  assert.ok(w.me.hp < 60 && w.me.hp > 30);
  const v = empty();
  v.me.armour = 100;
  S.blast(v, v.me.x + 3, v.me.z, false);
  assert.ok(v.me.hp > 80 && v.me.armour < 100);
});

test('death settles the odds, takes the weapons and starts you again in the street', () => {
  const w = empty();
  w.odds = 5;
  w.money = 70;
  w.me.ammo.pistol = 9;
  w.me.gun = 'pistol';
  w.heat = 40;
  w.me.hp = 1;
  S.blast(w, w.me.x + 1, w.me.z, false);
  assert.ok(w.me.down);
  const seen = whats(run(w, {}, 3.2));
  assert.ok(seen.includes('awake'));
  assert.deepEqual([w.odds, w.money, w.me.hp, w.me.gun, w.me.ammo.pistol, w.heat], [1, 70, 100, null, 0, 0]);
});

test('burning along with your car is the end of you', () => {
  const w = empty();
  const car = put(w, 'taxi', 2);
  S.door(w);
  Object.assign(car, { hp: 0, burning: 0.1 });
  const seen = run(w, {}, 0.3);
  assert.ok(whats(seen).includes('down'));
  assert.equal(w.me.car, null);
});

test('heat makes the steps, fades once nobody sees you, and not before', () => {
  const w = empty();
  assert.deepEqual(
    S.STEPS.map(h => S.wanted({ heat: h })),
    [0, 1, 2, 3, 4, 5, 6],
  );
  assert.equal(S.wanted({ heat: 11.9 }), 0);
  w.heat = 14;
  run(w, {}, 13);
  assert.equal(w.heat, 14);
  run(w, {}, 3);
  assert.ok(w.heat < 14 && w.heat > 0);
  run(w, {}, 6);
  assert.equal(w.heat, 0);
});

test('wanted, the police come for you, get out, and arrest you if you let them', () => {
  const w = S.newWorld(7);
  w.heat = 20;
  const seen = [];
  for (let k = 0; k < 90 && !seen.includes('down'); k++) {
    w.heat = 20;
    seen.push(...whats(run(w, {}, 1)));
  }
  assert.ok(seen.includes('down'), 'caught in the end');
  assert.equal(w.me.end, 'held');
  w.odds = 5;
  run(w, {}, 3.5);
  assert.equal(w.odds, 2);
  assert.equal(w.me.hp, 100);
});

test('wanted for more, they shoot', () => {
  const w = S.newWorld(7);
  let hurt = 0;
  for (let k = 0; k < 90 && !hurt; k++) {
    w.heat = 100;
    hurt += run(w, {}, 1).filter(e => e.what === 'ouch').length;
  }
  assert.ok(hurt);
});

test('crates heal, protect and arm, and come back after a while', () => {
  const w = empty();
  w.me.hp = 20;
  for (const what of ['health', 'armour', 'scatter']) w.crates.push({ x: w.me.x, z: w.me.z, what, back: 0 });
  run(w, {}, 0.1);
  assert.deepEqual([w.me.hp, w.me.armour, w.me.gun, w.me.ammo.scatter], [100, 100, 'scatter', S.GUNS.scatter.crate]);
  w.me.hp = 50;
  run(w, {}, 5);
  assert.equal(w.me.hp, 50);
  run(w, {}, 56);
  assert.equal(w.me.hp, 100);
});

test('a car that hits someone on foot hurts them and pushes them on', () => {
  const w = empty();
  put(w, 'van', -6).vx = 14;
  run(w, {}, 0.6);
  assert.ok(w.me.hp < 80);
});

test('the same seed and the same keys play the same', () => {
  const play = () => {
    const w = S.newWorld(9);
    S.door(w);
    run(w, t => ({ gas: 1, steer: Math.sin(t), x: 1 }), 20);
    return JSON.stringify([w.me, w.money, w.cars.length, speedOf(w.cars[0])]);
  };
  assert.equal(play(), play());
});

test('a blast kills those close to it, pays only when it is yours, and spares those far off', () => {
  for (const mine of [true, false]) {
    const w = empty();
    const p = person(w, 20);
    const q = person(w, 32);
    S.blast(w, w.me.x + 21, w.me.z, mine);
    assert.deepEqual([p.state, q.state, w.money], ['dead', 'flee', mine ? 10 : 0]);
  }
});

test('the police take up the chase again when you are wanted again', () => {
  const w = S.newWorld(7);
  for (let k = 0; k < 60 && !w.police.some(c => Math.hypot(c.car.x - w.me.x, c.car.z - w.me.z) < 45); k++) {
    w.heat = 20;
    run(w, {}, 1);
  }
  assert.ok(w.police.length);
  w.heat = 0;
  run(w, {}, 0.5);
  assert.ok(w.police.every(c => c.leave));
  w.heat = 20;
  run(w, {}, 0.1);
  assert.ok(w.police.some(c => !c.leave));
});

const armed = (w, dx, dz, more) => Object.assign(person(w, dx, dz, 2), { cool: 0.2, state: 'duty', hp: 24, ...more });
test('armed people wait until you are near, come closer and shoot; friends shoot back', () => {
  const w = empty();
  const far = armed(w, 40, 0, { foe: true });
  run(w, {}, 1);
  assert.deepEqual([far.x - w.me.x, w.me.hp], [40, 100]);
  const v = empty();
  const foe = armed(v, 20, 0, { foe: true });
  const was = foe.x;
  v.roll = n => n >> 1;
  const seen = whats(run(v, {}, 4));
  assert.ok(foe.x < was - 3 && v.me.hp < 100 && seen.includes('shot'));
  const u = empty();
  const pal = armed(u, 2, 1, { friend: true, hp: 60 });
  const it = armed(u, 14, 0, { foe: true, cool: 99 });
  u.roll = n => n >> 1;
  run(u, {}, 3);
  assert.deepEqual([it.state, u.money, u.heat, pal.state, u.me.hp], ['dead', 0, 0, 'duty', 100]);
  const x = pal.x;
  Object.assign(u.me, { x: u.me.x + 12 });
  run(u, {}, 1.5);
  assert.ok(pal.x > x + 4, 'and stay with you');
});

test('your shots pass your friends by', () => {
  const w = empty();
  w.roll = () => 100;
  w.me.gun = 'pistol';
  w.me.ammo.pistol = 5;
  const pal = armed(w, 4, 0, { friend: true, hp: 60 });
  const foe = armed(w, 9, 0, { foe: true, cool: 99 });
  run(w, { shoot: true, aim: 0 }, 1.2);
  assert.ok(foe.state === 'dead');
  assert.equal(pal.hp, 60);
  assert.equal(w.money, 25);
});

test('while gangs settle something between them, the police see nothing', () => {
  const w = empty();
  w.truce = true;
  w.me.gun = 'pistol';
  w.me.ammo.pistol = 5;
  run(w, { shoot: true, aim: 0 }, 1);
  assert.equal(w.heat, 0);
  w.truce = false;
  run(w, { shoot: true, aim: 0 }, 0.5);
  assert.ok(w.heat > 0);
});

test('a new coat of paint makes a car whole and unknown, for those who drive in slowly', () => {
  const w = empty();
  const [s] = w.sprays;
  const car = newCar('saloon', s.x, s.z, 0);
  w.cars.push(car);
  w.me.car = car;
  assert.equal(w.sprays.length, 4);
  for (const p of w.sprays) assert.equal(C.tileAt(w.city, p.x, p.z), C.ROAD);
  run(w, {}, 0.1);
  assert.equal(car.coat, undefined, 'nothing to paint over');
  car.hp = 30;
  w.heat = 90;
  car.vx = 9;
  run(w, {}, 1 / 60);
  assert.equal(car.coat, undefined);
  Object.assign(car, { x: s.x, z: s.z, vx: 0 });
  assert.ok(whats(run(w, {}, 1 / 60)).includes('spray'));
  assert.deepEqual([w.heat, car.hp, car.coat], [0, CARS.saloon.hp, 1]);
  w.heat = 90;
  run(w, {}, 5);
  assert.ok(w.heat > 0);
  w.heat = 90;
  run(w, {}, 26);
  w.heat = 90;
  run(w, {}, 1 / 60);
  assert.equal(car.coat, 2);
});

test('getting out is not possible with a wall on either side', () => {
  const w = empty();
  const b = w.city.buildings.find(b => b.w > 2 && b.h > 2);
  const car = newCar('saloon', (b.x + b.w / 2) * C.TILE, (b.y + b.h / 2) * C.TILE, 0);
  w.cars.push(car);
  w.me.car = car;
  assert.equal(S.door(w), false);
  assert.equal(w.me.car, car);
});

test('a police car can be taken too, at a price', () => {
  const w = empty();
  const car = put(w, 'police', 2.5);
  w.police.push({ car, path: [], out: null, stuck: 0 });
  assert.ok(S.door(w));
  assert.deepEqual([w.police.length, w.heat, w.me.car], [0, 25, car]);
});

test('from a car you shoot ahead, or where you aim, until nothing is left', () => {
  const w = empty();
  w.roll = () => 100;
  const car = put(w, 'saloon', 0);
  w.me.car = car;
  w.me.gun = 'pistol';
  w.me.ammo.pistol = 2;
  w.me.ammo.scatter = 1;
  run(w, { shoot: true }, 1 / 60);
  const [a] = w.shots;
  close(a.dx, 1);
  close(a.dz, 0);
  w.shots = [];
  run(w, { shoot: true, aim: Math.PI }, 0.4);
  assert.ok(w.shots.concat([{ dx: -1 }])[0].dx < -0.99);
  assert.equal(w.me.gun, 'scatter');
  run(w, { shoot: true }, 1.5);
  assert.equal(w.me.gun, null);
  run(w, { shoot: true }, 1);
  assert.equal(w.me.car, car);
});

test('drivers leave a car that burns, and nobody walks away from a wreck', () => {
  for (const [state, n] of [
    [{ burning: 3 }, 1],
    [{ wreck: true }, 0],
  ]) {
    const w = empty();
    const d = { car: put(w, 'saloon', 30), at: 0 };
    Object.assign(d.car, state);
    w.drivers = [d];
    run(w, {}, 1 / 60);
    assert.equal(w.drivers.includes(d), false);
    assert.equal(w.people.filter(p => p.state === 'flee' && Math.hypot(p.x - d.car.x, p.z - d.car.z) < 3).length, n);
  }
});

test('someone right at the middle of a car is still pushed out of it', () => {
  const w = empty();
  const car = put(w, 'saloon', 0);
  run(w, {}, 0.5);
  assert.ok(Number.isFinite(w.me.x) && Math.hypot(w.me.x - car.x, w.me.z - car.z) < 5);
  const v = empty();
  const c = put(v, 'saloon', 10);
  const p = person(v, 10);
  p.state = 'duty';
  run(v, {}, 0.5);
  assert.ok(Number.isFinite(p.x + p.z) && p.state !== 'dead');
  assert.ok(c);
});

test('when your car is blown to pieces you are out of it', () => {
  const w = empty();
  const car = put(w, 'saloon', 0);
  w.me.car = car;
  car.wreck = true;
  run(w, {}, 1 / 60);
  assert.equal(w.me.car, null);
});

test('a friend turns to the nearest of those who are after you', () => {
  for (const [a, b] of [
    [8, -20],
    [-20, 8],
  ]) {
    const w = empty();
    const pal = armed(w, 0, 2, { friend: true, hp: 60, cool: 99 });
    for (const dx of [a, b]) armed(w, dx, 2, { foe: true, cool: 99 });
    run(w, {}, 1 / 60);
    close(pal.angle, 0);
  }
});

// From here on: exact cases in a world made by hand. Streets cross every 40 m east and every 80 m south, from
// (12, 12), everything is road unless a test builds on it, the dice always say 1 (so nothing new turns up),
// and a tick of no length changes nothing but what is decided in it.
function bare(more = {}) {
  const tiles = new Uint8Array(C.W * C.H).fill(C.ROAD);
  const city = {
    tiles,
    xs: [2, 12, 22, 32, 42, 52, 62, 72, 82, 92],
    ys: [2, 22, 42, 62],
    bridges: [true, true, true, true],
    wet: 99,
    blocks: [],
    buildings: [],
  };
  const me = {
    x: 100,
    z: 100,
    angle: 0,
    hp: 100,
    armour: 0,
    car: null,
    gun: null,
    ammo: { pistol: 0, scatter: 0, rattler: 0 },
    cool: 0,
    held: 0,
    down: 0,
  };
  return Object.assign(
    {
      city,
      roll: () => 1,
      time: 0,
      cars: [],
      drivers: [],
      people: [],
      police: [],
      shots: [],
      crates: [],
      sprays: [],
      blood: [],
      events: [],
      heat: 0,
      unseen: 0,
      odds: 1,
      money: 0,
      tally: { cars: 0, people: 0 },
      me,
    },
    more,
  );
}

const build = (w, x, z, kind = C.BUILDING) => {
  w.city.tiles[Math.floor(z / 4) * C.W + Math.floor(x / 4)] = kind;
};

const car = (w, x, z, more = {}, kind = 'saloon') => {
  const c = Object.assign(newCar(kind, x, z, 0), more);
  w.cars.push(c);
  return c;
};

const man = (w, x, z, more = {}) => {
  const p = Object.assign(newPerson(x, z, 0), more);
  w.people.push(p);
  return p;
};

const drivingAt = (w, x, z, more = {}) => {
  const c = car(w, x, z, more);
  w.me.car = c;
  Object.assign(w.me, { x, z });
  return c;
};

const standing = (w, x, z) => Object.assign(w.me, { x, z });
const step = (w, dt = 0, how = {}) => {
  S.tick(w, { ...still, ...how }, dt);
  return w.events.splice(0);
};

const shot = (w, x, z, more = {}) => {
  const s = { x, z, dx: 1, dz: 0, left: 0.4, harm: 12, mine: false, friend: false, ...more };
  w.shots.push(s);
  return s;
};

test('a new world is the same as when it was recorded: cars, drivers, people, crates and paint shops', () => {
  const hash = createHash('sha1');
  for (const seed of [1, 2, 3, 4, 5, 573, 584]) {
    const { city, roll, ...rest } = S.newWorld(seed);
    hash.update(JSON.stringify([rest, roll(1000)]));
  }
  assert.equal(hash.digest('hex'), '6715921ce047c2c6f636c7c9eb5bc6e8db2b7bd1');
  const w = S.newWorld(4);
  const n = 1 + w.city.xs.length;
  const near = C.lane(w.city, n, 0, 15);
  assert.ok(
    w.cars.some(c => c.x === near.x && c.z === near.z + C.TILE * 0.9),
    'a car waits by the pavement',
  );
});

test('a driver turns up only as near, as far and as clear of other cars as it should', () => {
  const at = C.lane(bare().city, 0, 0, 8);
  const add = (dx, near = 45, cars = [], way = 0) => {
    const w = bare({ roll: n => (n === 4 ? way : 0) });
    standing(w, at.x - dx, at.z);
    for (const d of cars) car(w, at.x + d, at.z);
    return S.addDriver(w, near) !== null;
  };
  assert.deepEqual(
    [add(45), add(44.5), add(105), add(105.5), add(60, 45, [11]), add(60, 45, [10.5]), add(60, 45, [], 2)],
    [true, false, true, false, true, false, false],
  );
});

test('harm to the player: none is nothing, armour takes most, and the last of it is death', () => {
  const w = bare();
  S.harmMe(w, 0);
  S.harmMe(w, -5);
  assert.deepEqual([w.me.hp, w.events], [100, []]);
  w.me.armour = 50;
  drivingAt(w, 100, 100);
  S.harmMe(w, 10);
  assert.deepEqual([w.me.armour, w.me.hp, w.events.splice(0)], [43, 97, [{ what: 'ouch', much: 10 }]]);
  w.me.armour = 0;
  S.harmMe(w, 97);
  assert.deepEqual([w.me.hp, w.me.down, w.me.end, w.me.car], [0, 3, 'dead', null]);
  assert.deepEqual(w.events, [
    { what: 'ouch', much: 97 },
    { what: 'down', how: 'dead' },
  ]);
});

test('a blast reaches just so far: people, cars, the frightened and the player', () => {
  const w = bare();
  standing(w, 100, 300);
  const dead = man(w, 3, 100, { look: 1 });
  const edge = man(w, 0, 107);
  const far = man(w, 40, 100);
  const flees = man(w, 0, 139.5);
  const gone = man(w, 3, 130, { state: 'dead' });
  const on = car(w, 0.01, 100);
  const at8 = car(w, -8, 100);
  const near = car(w, -7, 100, { hp: 1 });
  S.blast(w, 0, 100, false);
  assert.deepEqual([dead.state, edge.hp, far.state, flees.state, gone.state], ['dead', 20, 'walk', 'flee', 'dead']);
  assert.deepEqual([on.hp, at8.hp, near.hp], [CARS.saloon.hp, CARS.saloon.hp, 0]);
  assert.deepEqual(w.events, [
    { what: 'blast', x: 0, z: 100 },
    { what: 'dead', x: 3, z: 100, how: 'blast', look: 1 },
    { what: 'fire', x: -7, z: 100 },
  ]);
  assert.deepEqual(w.blood, [{ x: 3, z: 100, at: 0 }]);
});

test('what you kill pays by the odds, and heat stops at sixty over the last step', () => {
  const w = bare({ odds: 2, heat: 470 });
  standing(w, 100, 300);
  man(w, 1, 100, { cop: true });
  S.blast(w, 0, 100, true);
  assert.equal(w.heat, S.STEPS.at(-1) + 60);
  assert.equal(w.money, 100);
  assert.deepEqual(
    w.events.find(e => e.what === 'earn'),
    { what: 'earn', much: 100, x: 1, z: 100 },
  );
});

test('a shot flies over water and open ground, chips a wall, and passes its own side by', () => {
  for (const open of [C.WATER, C.PAVEMENT, C.PARK, C.YARD]) {
    const w = bare();
    build(w, 42, 50, open);
    shot(w, 39.8, 50, { left: 5 });
    assert.deepEqual(step(w, 0.01), []);
    assert.equal(w.shots.length, 1);
  }
  const v = bare();
  build(v, 42, 50);
  shot(v, 39.8, 50, { left: 5 });
  assert.deepEqual(step(v, 0.01), [{ what: 'chip', x: 39.8 + 0.4, z: 50 }]);
  assert.equal(v.shots.length, 0);
  for (const more of [{ friend: true }, { mine: true }]) {
    const u = bare();
    shot(u, 99.6, 100, more);
    step(u, 0.01);
    assert.equal(u.me.hp, 100);
  }
  const u = bare();
  shot(u, 99.6, 100);
  step(u, 0.01);
  close(u.me.hp, 100 - 12 * 0.6);
});

test('a shot misses by a hair: the player, someone, a car', () => {
  const w = bare();
  standing(w, 0.4, 0);
  shot(w, 0, 0.6);
  step(w, 0.01);
  assert.equal(w.me.hp, 100);
  const v = bare();
  const p = man(v, 0.4, 0, { state: 'duty' });
  shot(v, 0, 0.65, { mine: true });
  step(v, 0.01);
  assert.equal(p.hp, 20);
  const u = bare();
  car(u, 0.4, 0);
  shot(u, 0, CARS.saloon.wide / 2, { mine: true });
  assert.deepEqual(step(u, 0.01), []);
});

test('what a shot hits is heard: a person, the death of one, a car, never your own', () => {
  const w = bare();
  const p = man(w, 50, 50, { state: 'duty' });
  shot(w, 49.6, 50, { mine: true });
  assert.deepEqual(step(w, 0.01), [{ what: 'hit', x: 50, z: 50 }]);
  assert.equal(p.hp, 8);
  shot(w, 49.6, 50, { mine: true });
  assert.equal(step(w, 0.01).find(e => e.what === 'dead').how, 'shot');
  const v = bare();
  car(v, 50, 50);
  shot(v, 49.6, 50, { mine: true });
  assert.deepEqual(step(v, 0.01), [{ what: 'clang', x: 50, z: 50 }]);
  const u = bare();
  const own = drivingAt(u, 50, 50);
  shot(u, 49.6, 50, { mine: true });
  assert.deepEqual(step(u, 0.01), []);
  assert.equal(own.hp, CARS.saloon.hp);
});

test('a shot starts from you on foot, from beside the car at the wheel, and the gun stays until empty', () => {
  const w = bare();
  Object.assign(w.me, { gun: 'rattler' });
  Object.assign(w.me.ammo, { pistol: 5, rattler: 5 });
  assert.deepEqual(step(w, 0, { shoot: true, aim: 0 }), [{ what: 'shot', x: 100, z: 100, gun: 'rattler', mine: true }]);
  assert.equal(w.me.gun, 'rattler');
  const v = bare();
  const c = drivingAt(v, 100, 100, { angle: 0.3 });
  v.me.gun = 'pistol';
  v.me.ammo.pistol = 5;
  const [e] = step(v, 0, { shoot: true });
  close(e.x, c.x + Math.cos(0.3 + Math.PI / 2) * 1.4);
  close(e.z, c.z + Math.sin(0.3 + Math.PI / 2) * 1.4);
});

test('the door: at just nine it opens, at just the reach it does not, and it tells what happened', () => {
  const w = bare();
  drivingAt(w, 100, 100, { vx: 9 });
  assert.equal(S.door(w), true);
  assert.deepEqual(w.events, [{ what: 'out' }]);
  const v = bare();
  standing(v, 0, 100);
  car(v, CARS.saloon.long / 2 + 1.4, 100);
  assert.equal(S.door(v), false);
  const u = bare();
  const c = car(u, 102, 100);
  u.drivers.push({ car: c });
  S.door(u);
  const [p] = u.people;
  assert.deepEqual(u.events, [
    { what: 'thrown', x: p.x, z: p.z },
    { what: 'in', kind: 'saloon' },
  ]);
});

// One police car in the second street from the north, and the player somewhere along it.
function chase({ x = 20, z = 12, v = 0, you = [50, 12], mine = null, stuck = 0, dt = 0.1, heat = 20, car: how = {} } = {}) {
  const w = bare({ heat });
  const c = { car: Object.assign(newCar('police', x, z, 0), { vx: v }, how), out: null, stuck };
  w.police.push(c);
  if (mine) drivingAt(w, ...you, mine);
  else standing(w, ...you);
  const before = { ...c.car };
  const events = step(w, dt);
  return {
    w,
    c,
    events,
    drove: input => {
      const twin = { ...before };
      drive(twin, input, dt);
      return twin.vx === c.car.vx && twin.vz === c.car.vz && twin.spin === c.car.spin;
    },
  };
}

test('the police are sure of you within 38 metres, and take to the streets beyond 24', () => {
  const unseen = x => chase({ you: [x, 12], car: { wreck: true }, dt: 0.5 }).w.unseen;
  assert.deepEqual([unseen(57.5), unseen(58)], [0, 0.5]);
  assert.deepEqual([chase({ you: [44, 12] }).c.aim, chase({ you: [44.5, 12] }).c.aim], [undefined, 1]);
});

test('the way through the streets leaves out crossings already passed or reached', () => {
  const path = (x, z) => chase({ x, z, you: [92, 12], dt: 0 }).c.path;
  assert.deepEqual(path(20, 36), [0, 1, 2], 'as far from the next one as the first is');
  assert.deepEqual(path(20, 12), [1, 2]);
  assert.deepEqual(
    [path(12, 20), path(12, 19.5)],
    [
      [0, 1, 2],
      [1, 2],
    ],
  );
});

test('how the police drive at someone on foot', () => {
  const to = (d, v, gas) => assert.ok(chase({ you: [20 + d, 12], v }).drove({ gas, steer: 0 }), `${d} m at ${v}: not ${gas}`);
  to(8.5, 1, 0);
  to(8.5, 1.5, -1);
  to(9, 0, 1);
  to(14, 6, 1);
  to(14, 6.5, -1);
  to(30, 20, 1);
  to(29.5, 20, -1);
});

test('how the police drive when you are well to the side', () => {
  const to = (v, gas, hand) =>
    assert.ok(chase({ you: [20, 30], mine: {}, v }).drove({ gas, steer: 1, hand }), `at ${v}: not ${gas} ${hand}`);
  to(9, 1, false);
  to(9.5, -0.6, false);
  to(14, -0.6, false);
  to(14.5, -0.6, true);
});

test('a police car that has stood too long backs off', () => {
  assert.equal(chase({ v: 1, stuck: 0.5, dt: 0.25 }).c.stuck, 0.25);
  assert.equal(chase({ v: 0.5, stuck: 0.5, dt: 0.25 }).c.stuck, 0.75);
  assert.equal(chase({ v: 1, stuck: 1.2, dt: 0 }).c.back, 0);
  const { c } = chase({ stuck: 5, dt: 0 });
  assert.deepEqual([c.back, c.stuck], [1, 0]);
  const side = { you: [20, 30], mine: {}, v: -2 };
  assert.ok(chase({ ...side, stuck: 5 }).drove({ gas: -1, steer: -1 }), 'backwards, turning the other way');
  assert.ok(chase(side).drove({ gas: 1, steer: 1 }));
});

test('an officer gets out only close by, from a car all but stopped, to someone all but stopped', () => {
  const out = how => !!chase({ you: [31.5, 12], dt: 0, ...how }).c.out;
  assert.deepEqual(
    [out(), out({ v: 3 }), out({ you: [32, 12] }), out({ mine: { vx: 2.5 } }), out({ mine: { vx: 3 } })],
    [true, false, false, true, false],
  );
});

// An officer on foot at (0, 200), and the player along the street from him.
function officer({ d, heat = 20, mine = null, cool = 9, held = 0, dt = 0 } = {}) {
  const w = bare({ heat });
  const o = Object.assign(newPerson(0, 200, 0), { cop: true, hp: 40, cool, state: 'duty' });
  w.people.push(o);
  const c = { car: Object.assign(newCar('police', 0, 210, 0), { wreck: true }), out: o, stuck: 0 };
  w.police.push(c);
  w.me.held = held;
  if (mine) drivingAt(w, d, 200, mine);
  else standing(w, d, 200);
  const events = step(w, dt);
  return { w, o, c, events };
}

test('an officer gives up a car that has got far away', () => {
  const near = officer({ d: 32, mine: {} });
  assert.equal(near.c.out, near.o);
  const far = officer({ d: 32.5, mine: {} });
  assert.deepEqual([far.c.out, far.o.cop, far.o.state, far.c.leave], [null, false, 'walk', false]);
});

test('an officer holds you only within arm’s length, and a car only when it is all but still', () => {
  const held = how => officer({ held: 1, ...how }).w.me.held;
  assert.deepEqual(
    [
      held({ d: 1.5 }),
      held({ d: 1.6 }),
      held({ d: 1.6 + 1.5, mine: {} }),
      held({ d: 3, mine: { vx: 1.5 } }),
      held({ d: 3, mine: { vx: 2 } }),
    ],
    [1, 0, 0, 1, 0],
  );
});

test('held for longer than it takes, you are arrested', () => {
  assert.deepEqual([officer({ d: 1, held: 1.3 }).w.me.down, officer({ d: 1, held: 1.4 }).w.me.down], [0, 3]);
  const { w, events } = officer({ d: 1, held: 1.4 });
  assert.deepEqual([w.me.end, w.me.car], ['held', null]);
  assert.deepEqual(events, [{ what: 'down', how: 'held' }]);
});

test('officers walk up from far off, and shoot when they may', () => {
  const walked = d => officer({ d, heat: 40, dt: 0.1 }).o.x > 0;
  assert.deepEqual([walked(16), walked(16.5)], [false, true]);
  const shoots = how => officer({ heat: 40, cool: 0, ...how }).events.some(e => e.what === 'shot' && !e.mine);
  assert.deepEqual(
    [shoots({ d: 25.5 }), shoots({ d: 26 }), shoots({ d: 20, cool: 0.5 }), shoots({ d: 20, heat: 12 })],
    [true, false, false, false],
  );
});

test('heat fades only after fourteen seconds unseen', () => {
  const heat = unseen => {
    const w = bare({ heat: 50, unseen });
    step(w, 1);
    return w.heat;
  };
  assert.equal(heat(13), 50);
  assert.ok(heat(13.5) < 50);
});

test('a foe notices you, comes closer and fires, each from just so near', () => {
  const foe = (d, more = {}, dt = 0) => {
    const w = bare();
    const p = man(w, 100 + d, 100, { foe: true, cool: 9, angle: 0, ...more });
    const events = step(w, dt);
    return { p, w, events };
  };
  assert.equal(foe(34).p.angle, Math.PI);
  assert.equal(foe(34.5).p.angle, 0);
  assert.equal(foe(14, {}, 0.1).p.x, 114);
  assert.ok(foe(14.5, {}, 0.1).p.x < 114.5);
  const shoots = (d, cool) => foe(d, { cool }).events.length;
  assert.deepEqual([shoots(23.5, 0), shoots(24, 0), shoots(20, 0.5)], [1, 0, 0]);
});

test('a friend looks for foes within reach, keeps a distance and fires back', () => {
  const pal = (d, { you = 0, cool = 9, dt = 0 } = {}) => {
    const w = bare();
    const p = man(w, 200, 100, { friend: true, cool });
    standing(w, 200 - you, 100);
    if (d) man(w, 200 + d, 100, { foe: true, cool: 9, state: 'dead' === d ? d : 'duty' });
    step(w, dt);
    return { p, w };
  };
  close(pal(28, { you: 9 }).p.angle, Math.PI);
  close(pal(27.5, { you: 9 }).p.angle, 0);
  assert.equal(pal(15, { dt: 0.1 }).p.x, 200);
  assert.ok(pal(15.5, { dt: 0.1 }).p.x > 200);
  assert.equal(pal(0, { you: 5, dt: 0.1 }).p.x, 200);
  assert.ok(pal(0, { you: 5.5, dt: 0.1 }).p.x < 200);
  const { p, w } = pal(10, { cool: 0 });
  assert.equal(w.shots.length, 1);
  close(p.cool, 0.8);
  close(w.shots[0].dx, Math.cos((1 - 10) / 90 + (0.01 - 1) * S.GUNS.pistol.spread));
  assert.equal(pal(10, { cool: 0.5 }).w.shots.length, 0);
  assert.equal(pal(0, { cool: 0 }).w.shots.length, 0);
});

test('on an errand they go by the pavement corners, and stop when there', () => {
  const go = (x, z, path) => {
    const w = bare();
    const p = man(w, x, z, { to: { x: 0, z: 200, n: 1 }, path });
    step(w, 0.1);
    return p;
  };
  assert.equal(go(0.5, 200, []).state, 'errand');
  assert.equal(go(0.4, 200, []).state, 'walk');
  const c = C.crossing(bare().city, 1);
  const corner = [c.x - 1.5 * C.TILE, c.z - 1.5 * C.TILE];
  assert.equal(go(corner[0] + 1.5, corner[1], [1]).path.length, 1);
  assert.equal(go(corner[0] + 1, corner[1], [1]).path.length, 0);
});

test('back on your feet the moment the time is up, where it says, with the police leaving', () => {
  for (const [end, n, odds] of [
    ['held', 8, 2],
    ['dead', 11, 1],
  ]) {
    const w = bare({ odds: 5, heat: 90 });
    const c = { car: Object.assign(newCar('police', 500, 100, 0), { wreck: true }), out: null, leave: false, stuck: 0 };
    w.police.push(c);
    Object.assign(w.me, { down: 0.5, end });
    shot(w, 100, 100, { left: 100 });
    const events = step(w, 0.5);
    const p = C.crossing(w.city, n);
    assert.deepEqual(
      [w.me.x, w.me.z, w.odds, w.me.down, w.heat, c.leave, w.shots],
      [p.x + 1.5 * C.TILE, p.z + 1.5 * C.TILE, odds, 0, 0, true, []],
    );
    assert.deepEqual(events, [{ what: 'awake' }]);
  }
});

test('standing still you are not moved, even against a wall', () => {
  const w = bare();
  build(w, 104, 100);
  standing(w, 103.8, 102);
  step(w, 0.1);
  assert.deepEqual([w.me.x, w.me.z], [103.8, 102]);
});

test('drivers see what is within 140 metres of you, and you when you stand in the way', () => {
  const brakes = (ahead, { from = 6, down = 0 } = {}) => {
    const w = bare();
    const at = C.lane(w.city, 0, 0, 8);
    const c = car(w, at.x, at.z, { vx: 8 });
    w.drivers.push({ car: c, from: 0, way: 0, next: 0, wait: 0, cruise: 10 });
    if (ahead) {
      standing(w, at.x - from, at.z);
      car(w, at.x - from + ahead, at.z);
    } else {
      standing(w, at.x + 6, at.z);
      w.me.down = down;
    }
    step(w, 0.1);
    return c.vx < 8;
  };
  assert.deepEqual([brakes(139.5, { from: 130 }), brakes(140, { from: 130 })], [true, false]);
  assert.deepEqual([brakes(0), brakes(0, { down: 1 })], [true, false]);
});

test('a driver who leaves a burning car steps out on the left', () => {
  const w = bare();
  const c = car(w, 100, 100, { angle: 0.5, burning: 3 });
  standing(w, 100, 200);
  w.drivers.push({ car: c });
  step(w);
  const [p] = w.people;
  close(p.x, 100 + Math.sin(0.5) * 1.9);
  close(p.z, 100 - Math.cos(0.5) * 1.9);
});

test('a parked car all but still stays put, and one in a wall is left alone until it moves', () => {
  const moved = vx => {
    const w = bare();
    const c = car(w, 50, 50, { vx });
    step(w, 0.1);
    return c.x > 50;
  };
  assert.deepEqual([moved(0.005), moved(0.01), moved(0.02)], [false, false, true]);
  const w = bare();
  build(w, 44, 50);
  const c = car(w, 41.85, 50);
  step(w);
  assert.equal(c.x, 41.85);
});

test('a car that hits a wall: how hard it must be, who hears of it, and what it does to you', () => {
  const hit = (vx, mine) => {
    const w = bare();
    build(w, 44, 50);
    const c = mine ? drivingAt(w, 41.85, 50, { vx }) : car(w, 41.85, 50, { vx });
    const events = step(w);
    return { w, c, events };
  };
  assert.deepEqual(hit(4, false).events, []);
  const { c, events } = hit(10, false);
  assert.deepEqual(events, [{ what: 'crash', x: c.x, z: c.z, hard: 10, mine: false }]);
  assert.equal(c.blame, undefined);
  const own = hit(10, true);
  assert.equal(own.events[0].mine, true);
  assert.equal(own.c.blame, true);
  assert.equal(own.w.me.hp, 100);
  assert.equal(hit(20, true).w.me.hp, 94);
  assert.equal(hit(20, false).w.me.hp, 100);
});

test('two cars that meet: how hard is a crash, where it was, and whose fault', () => {
  const meet = (va, vb, mine) => {
    const w = bare();
    standing(w, 100, 300);
    const a = mine ? drivingAt(w, 100, 100, { vx: va }) : car(w, 100, 100, { vx: va });
    const b = car(w, 104.4, 100, { vx: vb });
    const events = step(w);
    return { w, a, b, events };
  };
  const { a, b, events } = meet(2, -2);
  assert.deepEqual(events, [{ what: 'crash', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hard: 4, mine: false }]);
  assert.equal(meet(3, -3, true).w.heat, 0);
  assert.equal(meet(4, -2, true).w.heat, 1.5);
});

test('someone far up the road jumps out of the way of a very fast car, from 30 metres', () => {
  for (const [angle, side] of [
    [0, 'x'],
    [Math.PI / 2, 'z'],
  ])
    for (const [d, state] of [
      [30, 'flee'],
      [30.5, 'walk'],
    ]) {
      const w = bare();
      drivingAt(w, 100, 100, { angle, vx: 35 * Math.round(Math.cos(angle)), vz: 35 * Math.round(Math.sin(angle)) });
      const p = man(w, 100, 100);
      p[side] += d;
      step(w);
      assert.equal(p.state, state, `${side} ${d}`);
    }
});

test('a car bearing down at three and a half only pushes; faster it hurts, and faster still it kills', () => {
  const run = (vx, more = {}) => {
    const w = bare();
    standing(w, 100, 300);
    drivingAt(w, 100, 100, { vx });
    w.me.x = 100;
    const p = man(w, 102.5, 100, { state: 'duty', ...more });
    const events = step(w);
    return { w, p, events };
  };
  assert.deepEqual([run(3.5).p.hp, run(3.5).events], [20, []]);
  const hurt = run(3.6);
  assert.deepEqual(hurt.events, [{ what: 'thump', x: 102.5, z: 100 }]);
  assert.ok(hurt.p.hp < 20);
  assert.equal(run(10).events.find(e => e.what === 'dead').how, 'car');
});

test('officers and errand-goers do not jump aside', () => {
  for (const state of ['duty', 'errand']) {
    const w = bare();
    drivingAt(w, 100, 100, { vx: 15 });
    const p = man(w, 110, 100, { state });
    step(w);
    assert.equal(p.state, state);
  }
});

test('on foot, a car bearing down at three and a half does you no harm', () => {
  const w = bare();
  car(w, 97.5, 100, { vx: 3.5 });
  assert.deepEqual(step(w), []);
  assert.equal(w.me.hp, 100);
});

test('a crate is taken from just within reach, further from a car', () => {
  for (const [reach, mine] of [
    [1.4, false],
    [2.4, true],
  ]) {
    const w = bare();
    if (mine) drivingAt(w, 0, 100);
    else standing(w, 0, 100);
    w.crates.push({ x: reach, z: 100, what: 'armour', back: 0 });
    assert.deepEqual(step(w), [{ what: 'crate', kind: 'armour' }]);
    assert.equal(w.me.armour, 100);
  }
});

test('the paint shop: close, slow and with something to hide; only police far off lose you', () => {
  const at = ({ d = 3.5, v = 7.5, heat = 0, hp = 30, cop = 25.5 } = {}) => {
    const w = bare({ heat, sprays: [{ x: 0, z: 100, back: 0 }] });
    const c = drivingAt(w, d, 100, { vx: v, hp });
    const police = { car: Object.assign(newCar('police', d + cop, 100, 0), { wreck: true }), out: null, leave: false, stuck: 0 };
    w.police.push(police);
    const events = step(w);
    return { c, police, events };
  };
  assert.deepEqual(
    [at().c.coat, at({ d: 4 }).c.coat, at({ v: 8 }).c.coat, at({ hp: CARS.saloon.hp }).c.coat, at({ hp: CARS.saloon.hp, heat: 5 }).c.coat],
    [1, undefined, undefined, undefined, 1],
  );
  assert.deepEqual(at().events, [{ what: 'spray', x: 0, z: 100 }]);
  assert.deepEqual([at().police.leave, at({ cop: 25 }).police.leave, at({ cop: 10 }).police.leave], [true, false, false]);
});

test('what is far enough away makes room: police, cars and people, each at its own distance', () => {
  const police = (d, more = {}) => {
    const w = bare({ heat: 20 });
    standing(w, 0, 100);
    const c = { car: Object.assign(newCar('police', d, 100, 0), { wreck: true }), out: null, leave: false, stuck: 0, ...more };
    w.cars.push(c.car);
    w.police.push(c);
    step(w);
    return { kept: w.police.includes(c), c };
  };
  assert.deepEqual(
    [police(135).kept, police(135.5).kept, police(60, { leave: true }).kept, police(60.5, { leave: true }).kept],
    [true, false, true, false],
  );
  const cop = () => ({ state: 'dead', cop: true });
  assert.deepEqual([police(60, { out: cop() }).kept, police(60.5, { out: cop() }).kept], [true, false]);
  const gone = police(135.5, { out: cop() });
  assert.deepEqual([gone.c.car.gone, gone.c.out.cop], [true, false]);
  const wreck = (d, more = {}) => {
    const w = bare();
    standing(w, 0, 100);
    car(w, d, 100, { wreck: true, ...more });
    step(w);
    return w.cars.length;
  };
  assert.deepEqual([wreck(70), wreck(70.5), wreck(70.5, { kept: true })], [1, 0, 1]);
  const stays = (d, more = {}, dt = 0) => {
    const w = bare();
    standing(w, 0, 100);
    man(w, d, 100, more);
    step(w, dt);
    return w.people.length;
  };
  assert.deepEqual([stays(134.5), stays(135), stays(135, { kept: true })], [1, 0, 1]);
  assert.deepEqual([stays(10, { state: 'dead', clock: 39 }, 1), stays(10, { state: 'dead', clock: 39.5 }, 1)], [1, 0]);
});

test('a job that went wrong often does a fifth less harm, to armour and skin alike', () => {
  const left = (mild, armour, much) => {
    const w = empty();
    w.mild = mild;
    Object.assign(w.me, { hp: 100, armour });
    w.events.length = 0;
    S.harmMe(w, much);
    return [w.me.hp, w.me.armour, w.events[0].much];
  };
  assert.deepEqual(
    [left(false, 0, 50), left(true, 0, 50), left(true, 100, 100)],
    [
      [50, 0, 50],
      [60, 0, 40],
      [76, 44, 80],
    ],
  );
});
