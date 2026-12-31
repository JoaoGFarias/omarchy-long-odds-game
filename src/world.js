// The living city: the player, everyone else, the police, weapons and the score. No drawing in here.
// tick() moves it all on and leaves what happened in w.events, for the page to show and sound.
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
  tileAt,
} from './city.js';
import { CARS, ahead, burn, circles, collide, drive, harm, hitWalls, hurt, inWall, newCar, speedOf } from './motor.js';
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
export const wanted = w => STEPS.findLastIndex(s => w.heat >= s);
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const spotOf = w => w.me.car ?? w.me;

export function newWorld(seed) {
  const city = buildCity(seed);
  const w = {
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
  const p = crossing(city, n);
  w.me = {
    x: p.x + 1.5 * TILE,
    z: p.z + 1.5 * TILE,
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
        w.cars.push(
          newCar(
            KINDS[w.roll(KINDS.length)],
            (b.x + 1 + w.roll(Math.max(1, b.w - 2)) + 0.5) * TILE,
            (b.y + 1 + w.roll(Math.max(1, b.h - 2)) + 0.5) * TILE,
            (w.roll(4) * Math.PI) / 2,
          ),
        );
  // Two parked cars that touch: the later one goes.
  // Stryker disable EqualityOperator: parked cars stand on tile middles, never exactly 7 metres apart
  w.cars = w.cars.filter((c, i) => !w.cars.slice(0, i).some(o => gap(o, c) < 7));
  // Stryker restore EqualityOperator
  const near = lane(city, n, 0, 15);
  w.cars.push(newCar('saloon', near.x, near.z + TILE * 0.9, 0));
  for (let k = 0; k < 24; k++) {
    const at = doorstep(city, (W * TILE) / 2, (H * TILE) / 2, 0, (W * TILE) / 2, w.roll);
    if (at) w.crates.push({ ...at, what: ['pistol', 'scatter', 'rattler', 'health', 'armour'][k % 5], back: 0 });
  }
  // Four spray shops, two on each side of the river: a new coat, and nobody knows the car.
  w.sprays = [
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
  for (let k = 0; k < 400 && w.drivers.length < TRAFFIC; k++) addDriver(w, 25);
  while (w.people.length < PEOPLE) addPerson(w, 12);
  return w;
}

export function addDriver(w, near, kind = KINDS[w.roll(KINDS.length)]) {
  const { city, roll } = w;
  const me = spotOf(w);
  const n = roll(city.xs.length * city.ys.length);
  const way = roll(4);
  const to = onward(city, n, way);
  if (to < 0) return null;
  const long = gap(crossing(city, n), crossing(city, to));
  const along = 8 + roll(Math.max(1, Math.floor(long - 16)));
  const at = lane(city, n, way, along);
  const d = gap(at, me);
  if (d < near || d > FAR || w.cars.some(c => gap(c, at) < 11)) return null;
  const one = newDriver(city, newCar(kind, 0, 0, 0), n, way, along, roll);
  w.cars.push(one.car);
  w.drivers.push(one);
  return one;
}

function addPerson(w, near) {
  const me = spotOf(w);
  const at = doorstep(w.city, me.x, me.z, near, FAR, w.roll);
  if (at) {
    const luck = w.roll(10);
    w.people.push(newPerson(at.x, at.z, luck < 5 ? 0 : luck < 7 ? 1 : luck < 8 ? 2 : 3, (w.roll(4) * Math.PI) / 2));
  }
}

const say_ = (w, what, more = {}) => w.events.push({ what, ...more });
function earn(w, much, at) {
  const sum = much * w.odds;
  w.money += sum;
  say_(w, 'earn', { much: sum, x: at.x, z: at.z });
}

// truce: the police keep out of a fight between gangs until it is over.
function crime(w, heat) {
  if (w.truce) return;
  w.heat = Math.min(STEPS.at(-1) + 60, w.heat + heat);
  w.unseen = 0;
}

const panic = (w, x, z, reach, seconds) => {
  for (const p of w.people) if (Math.hypot(p.x - x, p.z - z) < reach) scare(p, x, z, seconds);
};

function kill(w, p, mine, how) {
  w.blood.push({ x: p.x, z: p.z, at: w.time });
  if (w.blood.length > 80) w.blood.shift();
  say_(w, 'dead', { x: p.x, z: p.z, how, look: p.look });
  panic(w, p.x, p.z, 16, 4);
  if (mine) {
    w.tally.people++;
    earn(w, p.cop ? 50 : p.foe ? 25 : 10, p);
    crime(w, p.cop ? 30 : p.foe ? 3 : 9);
  }
}

function harmCar(w, car, much, mine) {
  if (mine) car.blame = true;
  if (hurt(car, much)) say_(w, 'fire', { x: car.x, z: car.z });
}

// mild: the job at hand has gone wrong so often that everything does a fifth less harm.
export function harmMe(w, full) {
  const { me } = w;
  const much = w.mild ? full * 0.8 : full;
  if (me.down || much <= 0) return;
  const kept = Math.min(me.armour, much * 0.7);
  me.armour -= kept;
  me.hp -= much - kept;
  say_(w, 'ouch', { much });
  if (me.hp <= 0) {
    me.hp = 0;
    me.down = 3;
    me.end = 'dead';
    me.car = null;
    say_(w, 'down', { how: 'dead' });
  }
}

export function blast(w, x, z, mine) {
  say_(w, 'blast', { x, z });
  panic(w, x, z, 40, 6);
  for (const p of [...w.people]) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < 7 && wound(p, 60 * (1 - d / 8))) kill(w, p, mine, 'blast');
  }
  for (const c of w.cars) {
    const d = Math.hypot(c.x - x, c.z - z);
    if (d > 0.01 && d < 8) {
      harmCar(w, c, 90 * (1 - d / 9), mine);
      c.vx += (((c.x - x) / d) * 5) / CARS[c.kind].heavy;
      c.vz += (((c.z - z) / d) * 5) / CARS[c.kind].heavy;
    }
  }
  if (!w.me.car) harmMe(w, Math.max(0, 80 * (1 - gap(w.me, { x, z }) / 8)));
}

// Fires from a spot. mine: the player's shot, or an officer's.
function fire(w, from, angle, gun, mine, friend = false) {
  const g = GUNS[gun];
  for (let k = 0; k < g.shots; k++) {
    const a = angle + (w.roll(201) / 100 - 1) * g.spread;
    w.shots.push({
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
  say_(w, 'shot', { x: from.x, z: from.z, gun, mine });
  if (mine) {
    panic(w, from.x, from.z, 26, 4);
    crime(w, 0.8);
  }
}

function flyShots(w, dt) {
  w.shots = w.shots.filter(s => {
    // Stryker disable EqualityOperator: a last step of no length finds nothing new
    for (let go = Math.min(s.left, 70 * dt); go > 0; go -= 0.4) {
      // Stryker restore EqualityOperator
      s.x += s.dx * Math.min(go, 0.4);
      s.z += s.dz * Math.min(go, 0.4);
      s.left -= Math.min(go, 0.4);
      if (inWall(w.city, { x: s.x, z: s.z, r: 0.05 }, t => t !== ROAD && t !== PAVEMENT && t !== PARK && t !== YARD && t !== 0)) {
        say_(w, 'chip', { x: s.x, z: s.z });
        return false;
      }
      if (!s.mine && !s.friend && !w.me.car && gap(w.me, s) < 0.6) {
        harmMe(w, s.harm * 0.6);
        return false;
      }
      const body = w.people.find(
        p => p.state !== 'dead' && (s.friend ? p.foe : s.mine ? !p.friend : !(p.cop || p.foe)) && gap(p, s) < 0.65,
      );
      if (body) {
        say_(w, 'hit', { x: s.x, z: s.z });
        if (wound(body, s.harm)) kill(w, body, s.mine, 'shot');
        else scare(body, s.x - s.dx, s.z - s.dz, 4);
        return false;
      }
      // Stryker disable ConditionalExpression,EqualityOperator,LogicalOperator: only a quick first look, as no car reaches 4 metres from its middle
      const by = c => Math.abs(c.x - s.x) < 4 && Math.abs(c.z - s.z) < 4;
      // Stryker restore ConditionalExpression,EqualityOperator,LogicalOperator
      const car = w.cars.find(c => by(c) && circles(c).some(o => Math.hypot(o.x - s.x, o.z - s.z) < o.r) && !(s.mine && c === w.me.car));
      if (car) {
        say_(w, 'clang', { x: s.x, z: s.z });
        harmCar(w, car, s.harm, s.mine);
        if (car === w.me.car) harmMe(w, s.harm * 0.15);
        return false;
      }
    }
    return s.left > 0;
  });
}

// Into the nearest car within reach, or out of the one being driven.
export function door(w) {
  const { me } = w;
  if (me.car) {
    const c = me.car;
    if (speedOf(c) > 9) return false;
    for (const turn of [-1, 1]) {
      const a = c.angle + (turn * Math.PI) / 2;
      const x = c.x + Math.cos(a) * 1.9;
      const z = c.z + Math.sin(a) * 1.9;
      if (!inWall(w.city, { x, z, r: GIRTH })) {
        Object.assign(me, { x, z, angle: c.angle, car: null });
        say_(w, 'out');
        return true;
      }
    }
    return false;
  }
  const car = w.cars
    .filter(c => !c.wreck && !c.burning && gap(c, me) < CARS[c.kind].long / 2 + 1.4)
    .sort((a, b) => gap(a, me) - gap(b, me))[0];
  if (!car) return false;
  const k = w.drivers.findIndex(d => d.car === car);
  const cop = w.police.findIndex(p => p.car === car);
  if (k >= 0) {
    const p = newPerson(car.x - Math.sin(car.angle) * -1.9, car.z + Math.cos(car.angle) * -1.9, w.roll(3));
    scare(p, car.x, car.z, 5);
    w.people.push(p);
    w.drivers.splice(k, 1);
    crime(w, 5);
    say_(w, 'thrown', { x: p.x, z: p.z });
  }
  if (cop >= 0) {
    w.police.splice(cop, 1);
    crime(w, 25);
  }
  me.car = car;
  say_(w, 'in', { kind: car.kind });
  return true;
}

// On foot, the way they face, or sideways for a moment to get round a car.
function go(city, p, pace, dt) {
  const a = p.angle + (p.round > 0 ? 1.5 : 0);
  p.round = Math.max(0, (p.round ?? 0) - dt);
  if (tread(city, p, Math.cos(a) * pace * dt, Math.sin(a) * pace * dt)) p.round = 0;
}

// The police: cars that hunt the player down, and officers who get out to arrest or shoot.
const FORCE = [0, 1, 2, 3, 4, 5, 7];
function hunt(w, dt) {
  const { city, me } = w;
  const at = spotOf(w);
  const level = wanted(w);
  if (w.police.length < FORCE[level] && w.roll(40) === 0) {
    let d = null;
    for (let k = 0; k < 8 && !d; k++) d = addDriver(w, 50, 'police');
    if (d) {
      w.drivers.pop();
      w.police.push({ ...d, out: null, stuck: 0 });
    }
  }
  let seen = false;
  for (const c of w.police) {
    const { car } = c;
    const d = gap(car, at);
    if (d < 38) seen = true;
    if (car.wreck || c.out) {
      drive(car, { hand: true }, dt);
      continue;
    }
    c.leave = !level;
    if (c.leave) {
      drive(car, { hand: true }, dt);
      continue;
    }
    let to = at;
    if (d > 24) {
      // through the streets while far, straight at them when near
      if (!c.path?.length || c.aim !== nearestCrossing(city, at.x, at.z)) {
        c.aim = nearestCrossing(city, at.x, at.z);
        c.path = route(city, nearestCrossing(city, car.x, car.z), c.aim);
        const [a, b] = c.path.map(n => crossing(city, n));
        if (b && gap(a, b) > gap(car, b)) c.path.shift();
      }
      while (c.path.length && gap(car, crossing(city, c.path[0])) < 8) c.path.shift();
      if (c.path.length) to = crossing(city, c.path[0]);
    }
    // Stryker disable EqualityOperator: a measured angle is never exactly the limit
    const { steer, off } = towards(car, to.x, to.z);
    const slow = Math.abs(off) > 0.7;
    const close = !me.car && d < 9;
    // Stryker restore EqualityOperator
    c.stuck = speedOf(car) < 1 && !close ? c.stuck + dt : Math.max(0, c.stuck - dt);
    if (c.stuck > 1.2) c.back = 1;
    c.back = Math.max(0, (c.back ?? 0) - dt);
    if (c.back) c.stuck = 0;
    drive(
      car,
      c.back
        ? { gas: -1, steer: -steer }
        : {
            gas: close
              ? ahead(car) > 1
                ? -1
                : 0
              : !me.car && d < 30 && speedOf(car) > 3 + (d - 9) * 0.6
                ? -1
                : slow && speedOf(car) > 9
                  ? -0.6
                  : 1,
            steer,
            hand: slow && speedOf(car) > 14,
          },
      dt,
    );
    if (speedOf(car) < 3 && d < 12 && (!me.car || speedOf(me.car) < 3)) {
      c.out = newPerson(car.x + Math.sin(car.angle) * 1.9, car.z - Math.cos(car.angle) * 1.9, 0);
      Object.assign(c.out, { cop: true, hp: 40, cool: 0.8 });
      w.people.push(c.out);
    }
  }
  let held = false;
  for (const c of w.police) {
    const o = c.out;
    if (!o || o.state === 'dead') continue;
    const d = gap(o, at);
    if (!level || (d > 32 && me.car)) {
      o.cop = false;
      o.state = 'walk';
      c.out = null;
      c.leave = !level;
      continue;
    } // back on the beat
    o.angle = Math.atan2(at.z - o.z, at.x - o.x);
    o.state = 'duty';
    if (d < 1.6 + (me.car ? 1.5 : 0) && (!me.car || speedOf(me.car) < 2)) held = true;
    else if (level === 1 || d > 16) go(city, o, 5.4, dt);
    o.cool -= dt;
    if (level > 1 && d < 26 && o.cool <= 0) {
      o.cool = level > 3 ? 0.35 : 0.9;
      fire(w, o, o.angle + (w.roll(21) - 10) / 100, level > 4 ? 'rattler' : 'pistol', false);
    }
  }
  me.held = held ? me.held + dt : 0;
  if (me.held > 1.3 && !me.down) {
    me.down = 3;
    me.end = 'held';
    me.car = null;
    say_(w, 'down', { how: 'held' });
  }
  w.unseen = seen ? 0 : w.unseen + dt;
  if (w.unseen > LOST) w.heat = Math.max(0, w.heat - dt * (3 + w.heat * 0.05));
}

// Armed people who are after the player, and those out on an errand of the story's.
function cast(w, dt) {
  const at = spotOf(w);
  for (const p of w.people) {
    if (p.state === 'dead') continue;
    if (p.to) {
      errand(w, p, dt);
      continue;
    }
    if (p.friend) {
      help(w, p, dt);
      continue;
    }
    if (!p.foe) continue;
    const d = gap(p, at);
    p.state = 'duty';
    p.cool -= dt;
    if (w.me.down || d > 34) continue;
    p.angle = Math.atan2(at.z - p.z, at.x - p.x);
    if (d > 14) go(w.city, p, 3, dt);
    if (d < 24 && p.cool <= 0) {
      p.cool = 1.4 + w.roll(9) / 10;
      fire(w, p, p.angle + (w.roll(21) - 10) / 60, 'pistol', false);
    }
  }
}

// Friends stay close to the player and shoot at whoever is after both.
function help(w, p, dt) {
  const at = spotOf(w);
  const foe = w.people.filter(f => f.foe && f.state !== 'dead' && gap(f, p) < 28).sort((a, b) => gap(a, p) - gap(b, p))[0];
  const to = foe ?? at;
  p.state = 'duty';
  p.cool -= dt;
  p.angle = Math.atan2(to.z - p.z, to.x - p.x);
  if (gap(p, to) > (foe ? 15 : 5)) go(w.city, p, 5, dt);
  if (foe && p.cool <= 0) {
    p.cool = 0.7 + w.roll(5) / 10;
    fire(w, p, p.angle + (w.roll(21) - 10) / 90, 'pistol', false, true);
  }
}

// Along the pavements beside the streets, from crossing to crossing.
function errand(w, p, dt) {
  const { city } = w;
  p.path ??= route(city, nearestCrossing(city, p.x, p.z), p.to.n);
  let to = p.to;
  if (p.path.length) {
    const c = crossing(city, p.path[0]);
    to = { x: c.x + 1.5 * TILE, z: c.z + 1.5 * TILE };
    if (tileAt(city, to.x, to.z) !== PAVEMENT) to = { x: c.x - 1.5 * TILE, z: c.z - 1.5 * TILE };
    if (gap(p, to) < 1.5) {
      p.path.shift();
      return;
    }
  }
  if (gap(p, to) < 0.5) return;
  p.angle = Math.atan2(to.z - p.z, to.x - p.x);
  p.state = 'errand';
  go(city, p, 2.6, dt);
}

// Back on their feet: at a hospital street after dying, by the station after an arrest. The odds settle.
function wake(w) {
  const { me, city } = w;
  const n = me.end === 'held' ? city.xs.length - 2 : 1 + city.xs.length;
  const p = crossing(city, n);
  w.odds = me.end === 'held' ? Math.max(1, Math.floor(w.odds / 2)) : 1;
  Object.assign(me, {
    x: p.x + 1.5 * TILE,
    z: p.z + 1.5 * TILE,
    hp: 100,
    armour: 0,
    car: null,
    gun: null,
    ammo: { pistol: 0, scatter: 0, rattler: 0 },
    held: 0,
    down: 0,
    end: null,
  });
  w.heat = 0;
  w.truce = false;
  w.police.forEach(c => {
    c.leave = true;
  });
  w.shots.length = 0;
  say_(w, 'awake');
}

// input: { x, y: which way to walk, screen-wise; gas, steer, hand; shoot; aim: an angle or null }.
export function tick(w, input, dt) {
  const { me, city, roll } = w;
  w.time += dt;
  me.cool = Math.max(0, me.cool - dt);
  if (me.down) {
    me.down -= dt;
    if (me.down <= 0) wake(w);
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
  if (input.shoot && me.gun && !me.down && !me.cool) {
    me.cool = GUNS[me.gun].gap;
    me.ammo[me.gun]--;
    const c = me.car;
    const side = me.angle + (c ? Math.PI / 2 : 0);
    fire(w, c ? { x: c.x + Math.cos(side) * 1.4, z: c.z + Math.sin(side) * 1.4 } : me, input.aim ?? me.angle, me.gun, true);
    if (!me.ammo[me.gun]) me.gun = Object.keys(GUNS).find(k => me.ammo[k] > 0) ?? null;
  }

  const at = spotOf(w);
  const bodies = w.cars.filter(c => gap(c, at) < 140).flatMap(c => circles(c).map(o => ({ ...o, car: c })));
  const feet = w.people.filter(p => p.state !== 'dead').map(p => ({ x: p.x, z: p.z, r: 0.7 }));
  if (!me.car && !me.down) feet.push({ x: me.x, z: me.z, r: 0.7 });
  for (const d of w.drivers) {
    if (d.car.wreck || d.car.burning) {
      d.gone = true;
      continue;
    }
    drive(d.car, driver(city, d, [...bodies.filter(o => o.car !== d.car), ...feet], w.time, roll, dt), dt);
  }
  for (const d of w.drivers)
    if (d.gone) {
      const p = newPerson(d.car.x + Math.sin(d.car.angle) * 1.9, d.car.z - Math.cos(d.car.angle) * 1.9, roll(3));
      scare(p, d.car.x, d.car.z, 6);
      if (!d.car.wreck) w.people.push(p);
    }
  w.drivers = w.drivers.filter(d => !d.gone);
  hunt(w, dt);
  cast(w, dt);
  const busy = new Set([me.car, ...w.drivers.map(d => d.car), ...w.police.map(c => c.car)]);
  for (const c of w.cars) {
    if (!busy.has(c) && (speedOf(c) > 0.01 || c.spin)) drive(c, { hand: true }, dt);
    const hard = speedOf(c) || c.spin ? hitWalls(city, c) : 0;
    if (hard > 4) {
      harmCar(w, c, harm(hard), c === me.car);
      say_(w, 'crash', { x: c.x, z: c.z, hard, mine: c === me.car });
      if (c === me.car) harmMe(w, Math.max(0, hard - 14));
    }
    if (burn(c, dt)) {
      const mine = c.blame;
      if (c === me.car) {
        me.car = null;
        harmMe(w, 200);
      }
      blast(w, c.x, c.z, mine);
      if (mine) {
        w.tally.cars++;
        earn(w, 25, c);
        crime(w, 8);
      }
    }
  }
  const quick = new Map(w.cars.map(c => [c, speedOf(c)]));
  for (let i = 0; i < w.cars.length; i++)
    // Stryker disable EqualityOperator: a car never hits itself, as every push would be nought
    for (let j = 0; j < i; j++) {
      // Stryker restore EqualityOperator
      const a = w.cars[i];
      const b = w.cars[j];
      const hard = collide(a, b);
      if (hard < 4) continue;
      const mine = a === me.car || b === me.car;
      harmCar(w, a, harm(hard) / CARS[a.kind].heavy ** 0.5, mine);
      harmCar(w, b, harm(hard) / CARS[b.kind].heavy ** 0.5, mine);
      say_(w, 'crash', { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hard, mine });
      // Whoever drove faster is to blame: being rammed by the police is no crime.
      const other = a === me.car ? b : a;
      if (mine) {
        if (quick.get(me.car) > quick.get(other)) crime(w, w.police.some(c => c.car === other) ? 6 : 1.5);
        harmMe(w, Math.max(0, hard - 16));
      }
    }
  for (const p of w.people) {
    if (p.state === 'dead') continue;
    if (p.state !== 'duty' && p.state !== 'errand') stroll(city, p, roll, dt);
    for (const c of w.cars) {
      if (Math.abs(c.x - p.x) > 30 || Math.abs(c.z - p.z) > 30) continue;
      const v = struck(c, p);
      if (v > 3.5) {
        if (wound(p, v * 3.2)) kill(w, p, c === me.car, 'car');
        else {
          say_(w, 'thump', { x: p.x, z: p.z });
          if (c === me.car) crime(w, 3);
        }
        p.x += c.vx * 0.05;
        p.z += c.vz * 0.05;
      } else if (v >= 0 && !p.to) {
        p.round = 0.6;
        const d = gap(p, c) || 1;
        tread(city, p, ((p.x - c.x) / d) * 0.12, ((p.z - c.z) / d) * 0.12);
      } else if (c === me.car && p.state !== 'duty' && p.state !== 'errand' && p.state !== 'flee' && dodge(c, p)) p.shout = w.time;
    }
  }
  if (!me.car && !me.down)
    for (const c of w.cars) {
      const v = struck(c, me);
      if (v > 3.5) {
        harmMe(w, v * 2.5);
        tread(city, me, c.vx * 0.08, c.vz * 0.08);
      } else if (v >= 0) {
        const d = gap(me, c) || 1;
        tread(city, me, ((me.x - c.x) / d) * 0.1, ((me.z - c.z) / d) * 0.1);
      }
    }
  flyShots(w, dt);
  for (const c of w.crates) {
    if (c.back) {
      c.back = Math.max(0, c.back - dt);
      continue;
    }
    if (me.down || gap(c, at) > (me.car ? 2.4 : 1.4)) continue;
    c.back = 60;
    if (c.what === 'health') me.hp = 100;
    else if (c.what === 'armour') me.armour = 100;
    else {
      me.ammo[c.what] += GUNS[c.what].crate;
      me.gun = c.what;
    }
    say_(w, 'crate', { kind: c.what });
  }

  for (const s of w.sprays) {
    s.back = Math.max(0, s.back - dt);
    if (me.car && !s.back && gap(s, me.car) < 4 && speedOf(me.car) < 8 && (w.heat || me.car.hp < CARS[me.car.kind].hp)) {
      s.back = 30;
      w.heat = 0;
      me.car.hp = CARS[me.car.kind].hp;
      me.car.coat = (me.car.coat ?? 0) + 1;
      w.police.forEach(c => {
        if (gap(c.car, me.car) > 25) c.leave = true;
      });
      say_(w, 'spray', { x: s.x, z: s.z });
    }
  }

  // The city goes on only around the player: what is far away and out of sight makes room for something new.
  const away = c => gap(c, at) > GONE;
  w.drivers = w.drivers.filter(d => {
    if (away(d.car)) {
      d.car.gone = true;
      return false;
    }
    return true;
  });
  w.police = w.police.filter(c => {
    if (away(c.car) || (c.leave && gap(c.car, at) > 60) || (c.out?.state === 'dead' && gap(c.car, at) > 60)) {
      c.car.gone = true;
      if (c.out) c.out.cop = false;
      return false;
    }
    return true;
  });
  w.cars = w.cars.filter(c => c.kept || !(c.gone || (c.wreck && gap(c, at) > 70)));
  w.people = w.people.filter(p => (p.kept || gap(p, at) < GONE) && !(p.state === 'dead' && (p.clock += dt) > 40));
  if (w.drivers.length < TRAFFIC && roll(6) === 0) addDriver(w, 70);
  if (w.people.filter(p => p.state !== 'dead').length < PEOPLE && roll(6) === 0) addPerson(w, NEAR);
}
