// Drivers who keep to their lane, stop at lights and for whatever is in front of them, and choose their way at crossings.
// No drawing in here. A driver is { car, from, way, next, wait, cruise, goal }: on the street from crossing `from` that way, then on by `next`.
// build.mjs puts this file into index.html without the word `export`.
import { WAYS, crossing, lane, onward } from './city.js';
import { CARS, ahead, circles } from './motor.js';

export const CRUISE = 10;
export const GREEN = 7;
export const AMBER = 2;
// Whether cars going that way may enter a crossing now. Streets take turns, with a pause between for the crossing to clear.
export function green(n, way, time) {
  const at = (time + (n % 3) * 3) % (2 * (GREEN + AMBER));
  return way % 2 ? at >= GREEN + AMBER && at < 2 * GREEN + AMBER : at < GREEN;
}

// Any way on but back, unless there is no other.
export function chooseWay(city, n, way, roll) {
  const ways = [way, (way + 1) % 4, (way + 3) % 4].filter(w => onward(city, n, w) >= 0);
  return ways.length ? ways[roll(ways.length)] : (way + 2) % 4;
}

export function newDriver(city, car, from, way, along, roll) {
  const at = lane(city, from, way, along);
  Object.assign(car, { x: at.x, z: at.z, angle: at.angle });
  return { car, from, way, next: chooseWay(city, onward(city, from, way), way, roll), wait: 0, cruise: CRUISE + roll(4) - 1 };
}

const turned = a => Math.atan2(Math.sin(a), Math.cos(a));
// Steers a car towards a spot: { steer, off }, where off is how far it points away from it.
export function towards(car, x, z) {
  const off = turned(Math.atan2(z - car.z, x - car.x) - car.angle);
  return { steer: Math.max(-1, Math.min(1, off * 2.5)), off };
}

const span = (a, b) => Math.abs(b.x - a.x) + Math.abs(b.z - a.z);
// What a driver does now: { gas, steer }. things: other cars and people, as { x, z, r }, that it must not hit.
export function driver(city, d, things, time, roll, dt) {
  const { car } = d;
  let to = onward(city, d.from, d.way);
  let a = crossing(city, d.from);
  let b = crossing(city, to);
  let [dx, dz] = WAYS[d.way];
  let long = span(a, b);
  let along = (car.x - a.x) * dx + (car.z - a.z) * dz;
  // Past the middle of the crossing for its turn: it is on the next street. Turns start a little before that, right ones soonest.
  const bend = (d.next - d.way + 4) % 4;
  const start = [0, 6, 0, 3][bend];
  if (along > long - start) {
    d.from = to;
    d.way = d.next;
    to = onward(city, d.from, d.way);
    d.next = chooseWay(city, to, d.way, roll);
    [dx, dz] = WAYS[d.way];
    a = b;
    b = crossing(city, to);
    long = span(a, b);
    along = (car.x - a.x) * dx + (car.z - a.z) * dz;
  }
  const v = ahead(car);
  const aim = lane(city, d.from, d.way, Math.max(along, 0) + 5 + Math.max(0, v) * 0.35);
  const { steer, off } = towards(car, aim.x, aim.z);
  // Stryker disable EqualityOperator: a measured angle is never exactly the limit
  let pace = d.cruise * (Math.abs(off) > 0.35 ? 0.45 : 1);
  // Stryker restore EqualityOperator
  const left = long - along;
  const nose = CARS[car.kind].long / 2;
  if (d.next !== d.way && left < 16) pace = Math.min(pace, 5.5);
  if (left - nose > 4 && left - nose < 4.5 + (v * v) / 14 + 1 && !green(to, d.way, time))
    pace = Math.min(pace, Math.max(0, (left - nose - 5) * 1.2));
  // Whatever stands in its path, looking further ahead the faster it goes.
  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);
  const look = nose + 2.5 + Math.max(0, v) * 0.9;
  let room = Infinity;
  for (const t of things) {
    const ox = t.x - car.x;
    const oz = t.z - car.z;
    if (Math.abs(ox) > 24 || Math.abs(oz) > 24) continue;
    const f = ox * cos + oz * sin;
    const s = oz * cos - ox * sin;
    if (f > 0 && f - t.r < look && Math.abs(s) < CARS[car.kind].wide / 2 + t.r * 0.8) room = Math.min(room, f - t.r - nose);
  }
  // Anything it counts while this slow is less than 3 metres off its nose.
  d.wait = room < Infinity && Math.abs(v) < 0.5 ? d.wait + dt : Math.max(0, d.wait - dt * 0.5);
  // It stops short of what is in the way; having waited long enough, it noses its way out.
  pace = Math.min(pace, d.wait < 7 ? Math.max(0, (room - 1.5) * 1.1) : 2.5);
  return { gas: v > pace + 1.5 ? -1 : v > pace ? (pace < 0.3 && v > 0.2 ? -0.6 : 0) : Math.min(1, (pace - v) * 0.5), steer };
}

export const bodies = car => circles(car);
