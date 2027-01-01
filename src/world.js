// The living city: the player, everyone else, the police, weapons and the score. No drawing in here.
// tick() moves it all on and leaves what happened in world.events, for the page to show and sound.
// build.mjs puts this file into index.html without the word `export`.
import {
  PARK,
  PAVEMENT,
  ROAD,
  TILE,
  W,
  H,
  WAYS,
  YARD,
  buildCity,
  crossing,
  dice,
  lane,
  nearestCrossing,
  onward,
  route,
  inWall,
  tileAt,
} from './shared/city.js';
import { CARS, ahead, burn, circles, collide, drive, harm, hitWalls, hurt, newCar, speedOf } from './motor.js';
import { GIRTH, LOOKS, dodge, doorstep, newPerson, scare, stroll, struck, tread, wound } from './crowd.js';
import { driver, newDriver, towards } from './traffic.js';

export const GUNS = {
  pistol: { gap: 0.32, harm: 12, reach: 38, spread: 0.03, shots: 1, crate: 40 },
  scatter: { gap: 0.8, harm: 9, reach: 18, spread: 0.3, shots: 6, crate: 14 },
  rattler: { gap: 0.09, harm: 8, reach: 42, spread: 0.09, shots: 1, crate: 120 },
};

export const STEPS = [0, 12, 35, 80, 150, 260, 420]; // heat needed for each wanted step
const LOST = 14;
const TRAFFIC = 26;
const PEOPLE = 40;
const NEAR = 45;
const FAR = 105;
const GONE = 135;
const KINDS = ['runabout', 'runabout', 'saloon', 'saloon', 'saloon', 'taxi', 'van', 'lorry', 'racer', 'ambulance'];
export const wanted = world => STEPS.findLastIndex(s => world.heat >= s);
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const spotOf = world => world.me.car ?? world.me;

export function newWorld(seed) {
  const city = buildCity(seed);
  const world = {
    city,
    seed,
    roll: dice(seed ^ 0x5bd1),
    time: 0,
    cars: [],
    drivers: [],
    people: [],
    police: [],
    shots: [],
    crates: [],
    blood: [],
    events: [],
    heat: 0,
    unseen: 0,
    odds: 1,
    money: 0,
    tally: { cars: 0, people: 0 },
    me: null,
  };
  const n = 1 + city.xs.length;
  const corner = crossing(city, n);
  world.me = {
    x: corner.x + 1.5 * TILE,
    z: corner.z + 1.5 * TILE,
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
  for (const b of city.blocks)
    if (b.kind === YARD)
      for (let k = 0; k < (b.w * b.h) / 9; k++)
        world.cars.push(
          newCar(
            KINDS[world.roll(KINDS.length)],
            (b.x + 1 + world.roll(Math.max(1, b.w - 2)) + 0.5) * TILE,
            (b.y + 1 + world.roll(Math.max(1, b.h - 2)) + 0.5) * TILE,
            (world.roll(4) * Math.PI) / 2,
          ),
        );
  // Two parked cars that touch: the later one goes.
  // Stryker disable EqualityOperator: parked cars stand on tile middles, never exactly 7 metres apart
  world.cars = world.cars.filter((c, i) => !world.cars.slice(0, i).some(o => gap(o, c) < 7));
  // Stryker restore EqualityOperator
  const near = lane(city, n, 0, 15);
  world.cars.push(newCar('saloon', near.x, near.z + TILE * 0.9, 0));
  for (let k = 0; k < 24; k++) {
    const at = doorstep(city, (W * TILE) / 2, (H * TILE) / 2, 0, (W * TILE) / 2, world.roll);
    if (at) world.crates.push({ ...at, what: ['pistol', 'scatter', 'rattler', 'health', 'armour'][k % 5], back: 0 });
  }
  // Four spray shops, two on each side of the river: a new coat, and nobody knows the car.
  world.sprays = [
    [2, 2],
    [city.wet, city.ys.length - 3],
    [city.wet + 3, 2],
    [city.xs.length - 2, city.ys.length - 3],
  ].map(([i, j]) => {
    const m = i + j * city.xs.length;
    const to = crossing(city, m);
    const a = crossing(city, m - 1);
    return { ...lane(city, m - 1, 0, (to.x - a.x) / 2), back: 0 };
  });
  for (let k = 0; k < 400 && world.drivers.length < TRAFFIC; k++) addDriver(world, 25);
  while (world.people.length < PEOPLE) addPerson(world, 12);
  return world;
}

export function addDriver(world, near, kind = KINDS[world.roll(KINDS.length)]) {
  const { city, roll } = world;
  const me = spotOf(world);
  const n = roll(city.xs.length * city.ys.length);
  const way = roll(4);
  const to = onward(city, n, way);
  if (to < 0) return null;
  const long = gap(crossing(city, n), crossing(city, to));
  const along = 8 + roll(Math.max(1, Math.floor(long - 16)));
  const at = lane(city, n, way, along);
  const d = gap(at, me);
  if (d < near || d > FAR || world.cars.some(c => gap(c, at) < 11)) return null;
  const one = newDriver(city, newCar(kind, 0, 0, 0), n, way, along, roll);
  world.cars.push(one.car);
  world.drivers.push(one);
  return one;
}

function addPerson(world, near) {
  const me = spotOf(world);
  const at = doorstep(world.city, me.x, me.z, near, FAR, world.roll);
  if (at) {
    const luck = world.roll(10);
    world.people.push(newPerson(at.x, at.z, luck < 5 ? 0 : luck < 7 ? 1 : luck < 8 ? 2 : 3, (world.roll(4) * Math.PI) / 2));
  }
}

const say_ = (world, what, more = {}) => world.events.push({ what, ...more });
function earn(world, much, at) {
  const sum = much * world.odds;
  world.money += sum;
  say_(world, 'earn', { much: sum, x: at.x, z: at.z });
}

// truce: the police keep out of a fight between gangs until it is over.
function crime(world, heat) {
  if (world.truce) return;
  world.heat = Math.min(STEPS.at(-1) + 60, world.heat + heat);
  world.unseen = 0;
}

const panic = (world, x, z, reach, seconds) => {
  for (const person of world.people) if (Math.hypot(person.x - x, person.z - z) < reach) scare(person, x, z, seconds);
};

function kill(world, person, mine, how) {
  world.blood.push({ x: person.x, z: person.z, at: world.time });
  if (world.blood.length > 80) world.blood.shift();
  say_(world, 'dead', { x: person.x, z: person.z, how, look: person.look });
  panic(world, person.x, person.z, 16, 4);
  if (mine) {
    world.tally.people++;
    earn(world, person.cop ? 50 : person.foe ? 25 : 10, person);
    crime(world, person.cop ? 30 : person.foe ? 3 : 9);
  }
}

function harmCar(world, car, much, mine) {
  if (mine) car.blame = true;
  if (hurt(car, much)) say_(world, 'fire', { x: car.x, z: car.z });
}

// mild: the job at hand has gone wrong so often that everything does a fifth less harm.
export function harmMe(world, full) {
  const { me } = world;
  const much = world.mild ? full * 0.8 : full;
  if (me.down || much <= 0) return;
  const kept = Math.min(me.armour, much * 0.7);
  me.armour -= kept;
  me.hp -= much - kept;
  say_(world, 'ouch', { much });
  if (me.hp <= 0) {
    me.hp = 0;
    me.down = 3;
    me.end = 'dead';
    me.car = null;
    say_(world, 'down', { how: 'dead' });
  }
}

export function blast(world, x, z, mine) {
  say_(world, 'blast', { x, z });
  panic(world, x, z, 40, 6);
  for (const person of [...world.people]) {
    const d = Math.hypot(person.x - x, person.z - z);
    if (d < 7 && wound(person, 60 * (1 - d / 8))) kill(world, person, mine, 'blast');
  }
  for (const car of world.cars) {
    const d = Math.hypot(car.x - x, car.z - z);
    if (d > 0.01 && d < 8) {
      harmCar(world, car, 90 * (1 - d / 9), mine);
      car.vx += (((car.x - x) / d) * 5) / CARS[car.kind].heavy;
      car.vz += (((car.z - z) / d) * 5) / CARS[car.kind].heavy;
    }
  }
  if (!world.me.car) harmMe(world, Math.max(0, 80 * (1 - gap(world.me, { x, z }) / 8)));
}

// Fires from a spot. mine: the player's shot, or an officer's.
function fire(world, from, angle, gun, mine, friend = false) {
  const g = GUNS[gun];
  for (let k = 0; k < g.shots; k++) {
    const a = angle + (world.roll(201) / 100 - 1) * g.spread;
    world.shots.push({
      x: from.x + Math.cos(a) * 0.8,
      z: from.z + Math.sin(a) * 0.8,
      dx: Math.cos(a),
      dz: Math.sin(a),
      left: g.reach,
      harm: g.harm,
      mine,
      friend,
    });
  }
  say_(world, 'shot', { x: from.x, z: from.z, gun, mine });
  if (mine) {
    panic(world, from.x, from.z, 26, 4);
    crime(world, 0.8);
  }
}

function flyShots(world, dt) {
  world.shots = world.shots.filter(shot => {
    // Stryker disable EqualityOperator: a last step of no length finds nothing new
    for (let go = Math.min(shot.left, 70 * dt); go > 0; go -= 0.4) {
      // Stryker restore EqualityOperator
      shot.x += shot.dx * Math.min(go, 0.4);
      shot.z += shot.dz * Math.min(go, 0.4);
      shot.left -= Math.min(go, 0.4);
      if (inWall(world.city, { x: shot.x, z: shot.z, r: 0.05 }, t => t !== ROAD && t !== PAVEMENT && t !== PARK && t !== YARD && t !== 0)) {
        say_(world, 'chip', { x: shot.x, z: shot.z });
        return false;
      }
      if (!shot.mine && !shot.friend && !world.me.car && gap(world.me, shot) < 0.6) {
        harmMe(world, shot.harm * 0.6);
        return false;
      }
      const body = world.people.find(
        p => p.state !== 'dead' && (shot.friend ? p.foe : shot.mine ? !p.friend : !(p.cop || p.foe)) && gap(p, shot) < 0.65,
      );
      if (body) {
        say_(world, 'hit', { x: shot.x, z: shot.z });
        if (wound(body, shot.harm)) kill(world, body, shot.mine, 'shot');
        else scare(body, shot.x - shot.dx, shot.z - shot.dz, 4);
        return false;
      }
      // Stryker disable ConditionalExpression,EqualityOperator,LogicalOperator: only a quick first look, as no car reaches 4 metres from its middle
      const by = c => Math.abs(c.x - shot.x) < 4 && Math.abs(c.z - shot.z) < 4;
      // Stryker restore ConditionalExpression,EqualityOperator,LogicalOperator
      const car = world.cars.find(
        c => by(c) && circles(c).some(o => Math.hypot(o.x - shot.x, o.z - shot.z) < o.r) && !(shot.mine && c === world.me.car),
      );
      if (car) {
        say_(world, 'clang', { x: shot.x, z: shot.z });
        harmCar(world, car, shot.harm, shot.mine);
        if (car === world.me.car) harmMe(world, shot.harm * 0.15);
        return false;
      }
    }
    return shot.left > 0;
  });
}

// Into the nearest car within reach, or out of the one being driven.
export function door(world) {
  const { me } = world;
  if (me.car) {
    const c = me.car;
    if (speedOf(c) > 9) return false;
    for (const turn of [-1, 1]) {
      const a = c.angle + (turn * Math.PI) / 2;
      const x = c.x + Math.cos(a) * 1.9;
      const z = c.z + Math.sin(a) * 1.9;
      if (!inWall(world.city, { x, z, r: GIRTH })) {
        Object.assign(me, { x, z, angle: c.angle, car: null });
        say_(world, 'out');
        return true;
      }
    }
    return false;
  }
  const car = world.cars
    .filter(c => !c.wreck && !c.burning && gap(c, me) < CARS[c.kind].long / 2 + 1.4)
    .sort((a, b) => gap(a, me) - gap(b, me))[0];
  if (!car) return false;
  const k = world.drivers.findIndex(d => d.car === car);
  const cop = world.police.findIndex(p => p.car === car);
  if (k >= 0) {
    const person = newPerson(car.x - Math.sin(car.angle) * -1.9, car.z + Math.cos(car.angle) * -1.9, world.roll(3));
    scare(person, car.x, car.z, 5);
    world.people.push(person);
    world.drivers.splice(k, 1);
    crime(world, 5);
    say_(world, 'thrown', { x: person.x, z: person.z });
  }
  if (cop >= 0) {
    world.police.splice(cop, 1);
    crime(world, 25);
  }
  me.car = car;
  say_(world, 'in', { kind: car.kind });
  return true;
}

// On foot, the way they face, or sideways for a moment to get round a car.
function go(city, person, pace, dt) {
  const a = person.angle + (person.round > 0 ? 1.5 : 0);
  person.round = Math.max(0, (person.round ?? 0) - dt);
  if (tread(city, person, Math.cos(a) * pace * dt, Math.sin(a) * pace * dt)) person.round = 0;
}

// The police: cars that hunt the player down, and officers who get out to arrest or shoot.
const FORCE = [0, 1, 2, 3, 4, 5, 7];
function hunt(world, dt) {
  const { city, me } = world;
  const at = spotOf(world);
  const level = wanted(world);
  if (world.police.length < FORCE[level] && world.roll(40) === 0) {
    let d = null;
    for (let k = 0; k < 8 && !d; k++) d = addDriver(world, 50, 'police');
    if (d) {
      world.drivers.pop();
      world.police.push({ ...d, out: null, stuck: 0 });
    }
  }
  let seen = false;
  for (const patrol of world.police) {
    const { car } = patrol;
    const range = gap(car, at);
    if (range < 38) seen = true;
    if (car.wreck || patrol.out) {
      drive(car, { hand: true }, dt);
      continue;
    }
    patrol.leave = !level;
    if (patrol.leave) {
      drive(car, { hand: true }, dt);
      continue;
    }
    let to = at;
    if (range > 24) {
      // through the streets while far, straight at them when near
      if (!patrol.path?.length || patrol.aim !== nearestCrossing(city, at.x, at.z)) {
        patrol.aim = nearestCrossing(city, at.x, at.z);
        patrol.path = route(city, nearestCrossing(city, car.x, car.z), patrol.aim);
        const [a, b] = patrol.path.map(n => crossing(city, n));
        if (b && gap(a, b) > gap(car, b)) patrol.path.shift();
      }
      while (patrol.path.length && gap(car, crossing(city, patrol.path[0])) < 8) patrol.path.shift();
      if (patrol.path.length) to = crossing(city, patrol.path[0]);
    }
    // Stryker disable EqualityOperator: a measured angle is never exactly the limit
    const { steer, off } = towards(car, to.x, to.z);
    const slow = Math.abs(off) > 0.7;
    const close = !me.car && range < 9;
    // Stryker restore EqualityOperator
    patrol.stuck = speedOf(car) < 1 && !close ? patrol.stuck + dt : Math.max(0, patrol.stuck - dt);
    if (patrol.stuck > 1.2) patrol.back = 1;
    patrol.back = Math.max(0, (patrol.back ?? 0) - dt);
    if (patrol.back) patrol.stuck = 0;
    drive(
      car,
      patrol.back
        ? { gas: -1, steer: -steer }
        : {
            gas: close
              ? ahead(car) > 1
                ? -1
                : 0
              : !me.car && range < 30 && speedOf(car) > 3 + (range - 9) * 0.6
                ? -1
                : slow && speedOf(car) > 9
                  ? -0.6
                  : 1,
            steer,
            hand: slow && speedOf(car) > 14,
          },
      dt,
    );
    if (speedOf(car) < 3 && range < 12 && (!me.car || speedOf(me.car) < 3)) {
      patrol.out = newPerson(car.x + Math.sin(car.angle) * 1.9, car.z - Math.cos(car.angle) * 1.9, 0);
      Object.assign(patrol.out, { cop: true, hp: 40, cool: 0.8 });
      world.people.push(patrol.out);
    }
  }
  let held = false;
  for (const patrol of world.police) {
    const officer = patrol.out;
    if (!officer || officer.state === 'dead') continue;
    const d = gap(officer, at);
    if (!level || (d > 32 && me.car)) {
      officer.cop = false;
      officer.state = 'walk';
      patrol.out = null;
      patrol.leave = !level;
      continue;
    } // back on the beat
    officer.angle = Math.atan2(at.z - officer.z, at.x - officer.x);
    officer.state = 'duty';
    if (d < 1.6 + (me.car ? 1.5 : 0) && (!me.car || speedOf(me.car) < 2)) held = true;
    else if (level === 1 || d > 16) go(city, officer, 5.4, dt);
    officer.cool -= dt;
    if (level > 1 && d < 26 && officer.cool <= 0) {
      officer.cool = level > 3 ? 0.35 : 0.9;
      fire(world, officer, officer.angle + (world.roll(21) - 10) / 100, level > 4 ? 'rattler' : 'pistol', false);
    }
  }
  me.held = held ? me.held + dt : 0;
  if (me.held > 1.3 && !me.down) {
    me.down = 3;
    me.end = 'held';
    me.car = null;
    say_(world, 'down', { how: 'held' });
  }
  world.unseen = seen ? 0 : world.unseen + dt;
  if (world.unseen > LOST) world.heat = Math.max(0, world.heat - dt * (3 + world.heat * 0.05));
}

// Armed people who are after the player, and those out on an errand of the story's.
function cast(world, dt) {
  const at = spotOf(world);
  for (const person of world.people) {
    if (person.state === 'dead') continue;
    if (person.to) {
      errand(world, person, dt);
      continue;
    }
    if (person.friend) {
      help(world, person, dt);
      continue;
    }
    if (!person.foe) continue;
    const d = gap(person, at);
    person.state = 'duty';
    person.cool -= dt;
    if (world.me.down || d > 34) continue;
    person.angle = Math.atan2(at.z - person.z, at.x - person.x);
    if (d > 14) go(world.city, person, 3, dt);
    if (d < 24 && person.cool <= 0) {
      person.cool = 1.4 + world.roll(9) / 10;
      fire(world, person, person.angle + (world.roll(21) - 10) / 60, 'pistol', false);
    }
  }
}

// Friends stay close to the player and shoot at whoever is after both.
function help(world, person, dt) {
  const at = spotOf(world);
  const foe = world.people
    .filter(f => f.foe && f.state !== 'dead' && gap(f, person) < 28)
    .sort((a, b) => gap(a, person) - gap(b, person))[0];
  const to = foe ?? at;
  person.state = 'duty';
  person.cool -= dt;
  person.angle = Math.atan2(to.z - person.z, to.x - person.x);
  if (gap(person, to) > (foe ? 15 : 5)) go(world.city, person, 5, dt);
  if (foe && person.cool <= 0) {
    person.cool = 0.7 + world.roll(5) / 10;
    fire(world, person, person.angle + (world.roll(21) - 10) / 90, 'pistol', false, true);
  }
}

// Along the pavements beside the streets, from crossing to crossing.
function errand(world, person, dt) {
  const { city } = world;
  person.path ??= route(city, nearestCrossing(city, person.x, person.z), person.to.n);
  let to = person.to;
  if (person.path.length) {
    const c = crossing(city, person.path[0]);
    to = { x: c.x + 1.5 * TILE, z: c.z + 1.5 * TILE };
    if (tileAt(city, to.x, to.z) !== PAVEMENT) to = { x: c.x - 1.5 * TILE, z: c.z - 1.5 * TILE };
    if (gap(person, to) < 1.5) {
      person.path.shift();
      return;
    }
  }
  if (gap(person, to) < 0.5) return;
  person.angle = Math.atan2(to.z - person.z, to.x - person.x);
  person.state = 'errand';
  go(city, person, 2.6, dt);
}

// Back on their feet: at a hospital street after dying, by the station after an arrest. The odds settle.
function wake(world) {
  const { me, city } = world;
  const n = me.end === 'held' ? city.xs.length - 2 : 1 + city.xs.length;
  const corner = crossing(city, n);
  world.odds = me.end === 'held' ? Math.max(1, Math.floor(world.odds / 2)) : 1;
  Object.assign(me, {
    x: corner.x + 1.5 * TILE,
    z: corner.z + 1.5 * TILE,
    hp: 100,
    armour: 0,
    car: null,
    gun: null,
    ammo: { pistol: 0, scatter: 0, rattler: 0 },
    held: 0,
    down: 0,
    end: null,
  });
  world.heat = 0;
  world.truce = false;
  world.police.forEach(c => {
    c.leave = true;
  });
  world.shots.length = 0;
  say_(world, 'awake');
}

// One step of the player: lying down, at the wheel or on foot.
function moveMe(world, input, dt, me) {
  const { city } = world;
  if (me.down) {
    me.down -= dt;
    if (me.down <= 0) wake(world);
  } else if (me.car) {
    drive(me.car, input, dt);
    me.x = me.car.x;
    me.z = me.car.z;
    me.angle = me.car.angle;
    if (me.car.wreck) me.car = null;
  } else {
    const d = Math.hypot(input.x, input.y);
    if (input.aim != null) me.angle = input.aim;
    else if (d) me.angle = Math.atan2(input.y, input.x);
    if (d) tread(city, me, (input.x / Math.max(1, d)) * 5.6 * dt, (input.y / Math.max(1, d)) * 5.6 * dt);
  }
}

function shoot(world, input, me) {
  if (input.shoot && me.gun && !me.down && !me.cool) {
    me.cool = GUNS[me.gun].gap;
    me.ammo[me.gun]--;
    const c = me.car;
    const side = me.angle + (c ? Math.PI / 2 : 0);
    fire(world, c ? { x: c.x + Math.cos(side) * 1.4, z: c.z + Math.sin(side) * 1.4 } : me, input.aim ?? me.angle, me.gun, true);
    if (!me.ammo[me.gun]) me.gun = Object.keys(GUNS).find(k => me.ammo[k] > 0) ?? null;
  }
}

// Everybody else's cars. A driver whose car burns gets out and runs.
function driveOthers(world, dt, at, me, roll) {
  const { city } = world;
  const bodies = world.cars.filter(c => gap(c, at) < 140).flatMap(c => circles(c).map(o => ({ ...o, car: c })));
  const feet = world.people.filter(p => p.state !== 'dead').map(p => ({ x: p.x, z: p.z, r: 0.7 }));
  if (!me.car && !me.down) feet.push({ x: me.x, z: me.z, r: 0.7 });
  for (const motorist of world.drivers) {
    if (motorist.car.wreck || motorist.car.burning) {
      motorist.gone = true;
      continue;
    }
    drive(motorist.car, driver(city, motorist, [...bodies.filter(o => o.car !== motorist.car), ...feet], world.time, roll, dt), dt);
  }
  for (const motorist of world.drivers)
    if (motorist.gone) {
      const person = newPerson(
        motorist.car.x + Math.sin(motorist.car.angle) * 1.9,
        motorist.car.z - Math.cos(motorist.car.angle) * 1.9,
        roll(3),
      );
      scare(person, motorist.car.x, motorist.car.z, 6);
      if (!motorist.car.wreck) world.people.push(person);
    }
  world.drivers = world.drivers.filter(d => !d.gone);
}

// Walls, fire, and cars without a driver.
function rollCars(world, dt, me) {
  const { city } = world;
  const busy = new Set([me.car, ...world.drivers.map(d => d.car), ...world.police.map(c => c.car)]);
  for (const car of world.cars) {
    if (!busy.has(car) && (speedOf(car) > 0.01 || car.spin)) drive(car, { hand: true }, dt);
    const hard = speedOf(car) || car.spin ? hitWalls(city, car) : 0;
    if (hard > 4) {
      harmCar(world, car, harm(hard), car === me.car);
      say_(world, 'crash', { x: car.x, z: car.z, hard, mine: car === me.car });
      if (car === me.car) harmMe(world, Math.max(0, hard - 14));
    }
    if (burn(car, dt)) {
      const mine = car.blame;
      if (car === me.car) {
        me.car = null;
        harmMe(world, 200);
      }
      blast(world, car.x, car.z, mine);
      if (mine) {
        world.tally.cars++;
        earn(world, 25, car);
        crime(world, 8);
      }
    }
  }
}

// Cars against cars.
function crashCars(world, me) {
  const quick = new Map(world.cars.map(c => [c, speedOf(c)]));
  for (let i = 0; i < world.cars.length; i++)
    // Stryker disable EqualityOperator: a car never hits itself, as every push would be nought
    for (let j = 0; j < i; j++) {
      // Stryker restore EqualityOperator
      const a = world.cars[i];
      const b = world.cars[j];
      const hard = collide(a, b);
      if (hard < 4) continue;
      const mine = a === me.car || b === me.car;
      harmCar(world, a, harm(hard) / CARS[a.kind].heavy ** 0.5, mine);
      harmCar(world, b, harm(hard) / CARS[b.kind].heavy ** 0.5, mine);
      say_(world, 'crash', { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hard, mine });
      // Whoever drove faster is to blame: being rammed by the police is no crime.
      const other = a === me.car ? b : a;
      if (mine) {
        if (quick.get(me.car) > quick.get(other)) crime(world, world.police.some(c => c.car === other) ? 6 : 1.5);
        harmMe(world, Math.max(0, hard - 16));
      }
    }
}

// Those on foot: where they go, who is hit, and who jumps aside.
function moveFolk(world, dt, roll, me) {
  const { city } = world;
  for (const person of world.people) {
    if (person.state === 'dead') continue;
    if (person.state !== 'duty' && person.state !== 'errand') stroll(city, person, roll, dt);
    for (const car of world.cars) {
      if (Math.abs(car.x - person.x) > 30 || Math.abs(car.z - person.z) > 30) continue;
      const v = struck(car, person);
      if (v > 3.5) {
        if (wound(person, v * 3.2)) kill(world, person, car === me.car, 'car');
        else {
          say_(world, 'thump', { x: person.x, z: person.z });
          if (car === me.car) crime(world, 3);
        }
        person.x += car.vx * 0.05;
        person.z += car.vz * 0.05;
      } else if (v >= 0 && !person.to) {
        person.round = 0.6;
        const d = gap(person, car) || 1;
        tread(city, person, ((person.x - car.x) / d) * 0.12, ((person.z - car.z) / d) * 0.12);
      } else if (car === me.car && person.state !== 'duty' && person.state !== 'errand' && person.state !== 'flee' && dodge(car, person))
        person.shout = world.time;
    }
  }
}

// Cars against the player on foot.
function runOver(world, me) {
  const { city } = world;
  if (!me.car && !me.down)
    for (const car of world.cars) {
      const v = struck(car, me);
      if (v > 3.5) {
        harmMe(world, v * 2.5);
        tread(city, me, car.vx * 0.08, car.vz * 0.08);
      } else if (v >= 0) {
        const d = gap(me, car) || 1;
        tread(city, me, ((me.x - car.x) / d) * 0.1, ((me.z - car.z) / d) * 0.1);
      }
    }
}

function pickCrates(world, dt, me, at) {
  for (const crate of world.crates) {
    if (crate.back) {
      crate.back = Math.max(0, crate.back - dt);
      continue;
    }
    if (me.down || gap(crate, at) > (me.car ? 2.4 : 1.4)) continue;
    crate.back = 60;
    if (crate.what === 'health') me.hp = 100;
    else if (crate.what === 'armour') me.armour = 100;
    else {
      me.ammo[crate.what] += GUNS[crate.what].crate;
      me.gun = crate.what;
    }
    say_(world, 'crate', { kind: crate.what });
  }
}

// input: { x, y: which way to walk, screen-wise; gas, steer, hand; shoot; aim: an angle or null }.
export function tick(world, input, dt) {
  const { me, roll } = world;
  world.time += dt;
  me.cool = Math.max(0, me.cool - dt);
  moveMe(world, input, dt, me);
  shoot(world, input, me);

  const at = spotOf(world);
  driveOthers(world, dt, at, me, roll);
  hunt(world, dt);
  cast(world, dt);
  rollCars(world, dt, me);
  crashCars(world, me);
  moveFolk(world, dt, roll, me);
  runOver(world, me);
  flyShots(world, dt);
  pickCrates(world, dt, me, at);

  for (const s of world.sprays) {
    s.back = Math.max(0, s.back - dt);
    if (me.car && !s.back && gap(s, me.car) < 4 && speedOf(me.car) < 8 && (world.heat || me.car.hp < CARS[me.car.kind].hp)) {
      s.back = 30;
      world.heat = 0;
      me.car.hp = CARS[me.car.kind].hp;
      me.car.coat = (me.car.coat ?? 0) + 1;
      world.police.forEach(c => {
        if (gap(c.car, me.car) > 25) c.leave = true;
      });
      say_(world, 'spray', { x: s.x, z: s.z });
    }
  }

  // The city goes on only around the player: what is far away and out of sight makes room for something new.
  const away = c => gap(c, at) > GONE;
  world.drivers = world.drivers.filter(d => {
    if (away(d.car)) {
      d.car.gone = true;
      return false;
    }
    return true;
  });
  world.police = world.police.filter(c => {
    if (away(c.car) || (c.leave && gap(c.car, at) > 60) || (c.out?.state === 'dead' && gap(c.car, at) > 60)) {
      c.car.gone = true;
      if (c.out) c.out.cop = false;
      return false;
    }
    return true;
  });
  world.cars = world.cars.filter(c => c.kept || !(c.gone || (c.wreck && gap(c, at) > 70)));
  world.people = world.people.filter(p => (p.kept || gap(p, at) < GONE) && !(p.state === 'dead' && (p.clock += dt) > 40));
  if (world.drivers.length < TRAFFIC && roll(6) === 0) addDriver(world, 70);
  if (world.people.filter(p => p.state !== 'dead').length < PEOPLE && roll(6) === 0) addPerson(world, NEAR);
}
