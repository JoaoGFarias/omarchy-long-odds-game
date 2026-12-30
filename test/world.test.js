import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/world.js';
import * as C from '../src/city.js';
import { CARS, newCar, speedOf } from '../src/motor.js';
import { newPerson } from '../src/crowd.js';

const still = { x: 0, y: 0, gas: 0, steer: 0, hand: false, shoot: false, aim: null }, close = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
// An empty stretch of street, with only what a test puts there.
function empty(more = {}) { const w = S.newWorld(4); Object.assign(w, { cars: [], drivers: [], people: [], crates: [], events: [] }); const n = 2 + 2 * w.city.xs.length, p = C.lane(w.city, n, 0, 14); Object.assign(w.me, { x: p.x, z: p.z, angle: 0 }); w.roll = () => 1; return Object.assign(w, more); }
const run = (w, how, seconds) => { const seen = []; for (let t = 0; t < seconds; t += 1 / 60) { S.tick(w, { ...still, ...(typeof how === 'function' ? how(t) : how) }, 1 / 60); seen.push(...w.events); w.events.length = 0; } return seen; }, whats = list => list.map(e => e.what), put = (w, kind, dx, dz = 0, angle = 0) => { const c = newCar(kind, w.me.x + dx, w.me.z + dz, angle); w.cars.push(c); return c; }, person = (w, dx, dz = 0, look = 0) => { const p = newPerson(w.me.x + dx, w.me.z + dz, look); w.people.push(p); return p; };

test('a new city has a car close by, people, traffic, and nobody after you', () => {
  for (const seed of [1, 2, 3, 4, 5]) { const w = S.newWorld(seed), p = w.me; assert.ok(w.cars.some(c => Math.hypot(c.x - p.x, c.z - p.z) < 25)); assert.ok(w.people.length > 25 && w.drivers.length > 10); assert.deepEqual([S.wanted(w), w.odds, w.money, w.police.length], [0, 1, 0, 0]); assert.equal(C.tileAt(w.city, p.x, p.z) === C.BUILDING, false); }
});
test('left alone for five minutes, the city stays full and nobody blames the player', () => {
  const w = S.newWorld(2); run(w, {}, 300); assert.ok(w.drivers.length > 12 && w.people.length > 25, `${w.drivers.length} ${w.people.length}`); assert.deepEqual([w.money, w.heat, w.me.hp], [0, 0, 100]);
});
test('getting into a parked car is no crime; pulling a driver out is', () => {
  const w = empty(), car = put(w, 'saloon', 2.5); assert.ok(S.door(w)); assert.equal(w.me.car, car); assert.equal(w.heat, 0); assert.ok(S.door(w)); assert.equal(w.me.car, null); assert.ok(Math.hypot(w.me.x - car.x, w.me.z - car.z) > 1.5);
  w.drivers.push({ car }); S.door(w); assert.equal(w.drivers.length, 0); assert.equal(w.people.length, 1); assert.equal(w.people[0].state, 'flee'); assert.ok(w.heat > 0);
});
test('no getting out at speed, nor into a wreck, a fire or a car too far away', () => {
  const w = empty(), car = put(w, 'saloon', 2.5); S.door(w); car.vx = 12; assert.equal(S.door(w), false); car.vx = 0; S.door(w); car.wreck = true; assert.equal(S.door(w), false); Object.assign(car, { wreck: false, burning: 2 }); assert.equal(S.door(w), false); car.burning = 0; car.x += 9; assert.equal(S.door(w), false);
});
test('running someone over at speed kills, pays, and is noticed; at a crawl it only pushes', () => {
  const w = empty(); put(w, 'saloon', 0).vx = 18; S.door(w); w.me.car.vx = 18; const p = person(w, 4); p.state = 'duty'; w.odds = 3; const seen = run(w, { gas: 1 }, 1); assert.equal(p.state, 'dead'); assert.equal(w.money, 30); assert.ok(whats(seen).includes('dead') && w.heat >= 9); assert.equal(w.tally.people, 1);
  const s = empty(); put(s, 'saloon', 0); S.door(s); s.me.car.vx = 2; const q = person(s, 3); run(s, {}, 0.6); assert.notEqual(q.state, 'dead'); assert.equal(s.money, 0);
});
test('shots hit the first thing in the way, cost a round each, and stop at walls', () => {
  const w = empty(); w.roll = () => 100; Object.assign(w.me, { gun: 'pistol' }); w.me.ammo.pistol = 3; const p = person(w, 8), q = person(w, 12); p.state = q.state = 'duty'; run(w, { shoot: true, aim: 0 }, 2); assert.equal(p.state, 'dead'); assert.notEqual(q.state, 'dead'); assert.equal(w.me.ammo.pistol, 0); assert.equal(w.me.gun, null); assert.equal(run(w, { shoot: true }, 0.5).filter(e => e.what === 'shot').length, 0);
  const v = empty(); v.roll = () => 100; v.me.gun = 'scatter'; v.me.ammo.scatter = 9; v.me.ammo.pistol = 1; const f = whats(run(v, { shoot: true, aim: Math.PI / 2 }, 0.1)); assert.equal(f.filter(e => e === 'shot').length, 1);
});
test('a car shot to pieces burns, blows up, hurts what is near and pays', () => {
  const w = empty(); w.roll = () => 100; w.me.gun = 'rattler'; w.me.ammo.rattler = 100; const car = put(w, 'runabout', 14), by = put(w, 'van', 14, 4), p = person(w, 17); const seen = whats(run(w, t => ({ shoot: t < 2, aim: 0 }), 8)); assert.ok(seen.includes('fire') && seen.includes('blast')); assert.ok(car.wreck); assert.equal(p.state, 'flee'); assert.ok(by.hp < CARS.van.hp); assert.equal(w.money, 25); assert.ok(w.tally.cars >= 1);
});
test('a blast knocks the player down, and armour takes the most of it first', () => {
  const w = empty(); S.blast(w, w.me.x + 3, w.me.z, false); assert.ok(w.me.hp < 60 && w.me.hp > 30); const v = empty(); v.me.armour = 100; S.blast(v, v.me.x + 3, v.me.z, false); assert.ok(v.me.hp > 80 && v.me.armour < 100);
});
test('death settles the odds, takes the weapons and starts you again in the street', () => {
  const w = empty(); w.odds = 5; w.money = 70; w.me.ammo.pistol = 9; w.me.gun = 'pistol'; w.heat = 40; w.me.hp = 1; S.blast(w, w.me.x + 1, w.me.z, false); assert.ok(w.me.down); const seen = whats(run(w, {}, 3.2)); assert.ok(seen.includes('awake')); assert.deepEqual([w.odds, w.money, w.me.hp, w.me.gun, w.me.ammo.pistol, w.heat], [1, 70, 100, null, 0, 0]);
});
test('burning along with your car is the end of you', () => { const w = empty(), car = put(w, 'taxi', 2); S.door(w); Object.assign(car, { hp: 0, burning: 0.1 }); const seen = run(w, {}, 0.3); assert.ok(whats(seen).includes('down')); assert.equal(w.me.car, null); });
test('heat makes the steps, fades once nobody sees you, and not before', () => {
  const w = empty(); assert.deepEqual(S.STEPS.map(h => S.wanted({ heat: h })), [0, 1, 2, 3, 4, 5, 6]); assert.equal(S.wanted({ heat: 11.9 }), 0); w.heat = 14; run(w, {}, 13); assert.equal(w.heat, 14); run(w, {}, 3); assert.ok(w.heat < 14 && w.heat > 0); run(w, {}, 6); assert.equal(w.heat, 0);
});
test('wanted, the police come for you, get out, and arrest you if you let them', () => {
  const w = S.newWorld(7); w.heat = 20; const seen = []; for (let k = 0; k < 90 && !seen.includes('down'); k++) { w.heat = 20; seen.push(...whats(run(w, {}, 1))); } assert.ok(seen.includes('down'), 'caught in the end'); assert.equal(w.me.end, 'held'); w.odds = 5; run(w, {}, 3.5); assert.equal(w.odds, 2); assert.equal(w.me.hp, 100);
});
test('wanted for more, they shoot', () => { const w = S.newWorld(7); let hurt = 0; for (let k = 0; k < 90 && !hurt; k++) { w.heat = 100; hurt += run(w, {}, 1).filter(e => e.what === 'ouch').length; } assert.ok(hurt); });
test('crates heal, protect and arm, and come back after a while', () => {
  const w = empty(); w.me.hp = 20; for (const what of ['health', 'armour', 'scatter']) w.crates.push({ x: w.me.x, z: w.me.z, what, back: 0 }); run(w, {}, 0.1); assert.deepEqual([w.me.hp, w.me.armour, w.me.gun, w.me.ammo.scatter], [100, 100, 'scatter', S.GUNS.scatter.crate]); w.me.hp = 50; run(w, {}, 5); assert.equal(w.me.hp, 50); run(w, {}, 56); assert.equal(w.me.hp, 100);
});
test('a car that hits someone on foot hurts them and pushes them on', () => { const w = empty(); put(w, 'van', -6).vx = 14; run(w, {}, 0.6); assert.ok(w.me.hp < 80); });
test('the same seed and the same keys play the same', () => { const play = () => { const w = S.newWorld(9); S.door(w); run(w, t => ({ gas: 1, steer: Math.sin(t), x: 1 }), 20); return JSON.stringify([w.me, w.money, w.cars.length, speedOf(w.cars[0])]); }; assert.equal(play(), play()); });
test('a blast kills those close to it, pays only when it is yours, and spares those far off', () => {
  for (const mine of [true, false]) { const w = empty(), p = person(w, 20), q = person(w, 32); S.blast(w, w.me.x + 21, w.me.z, mine); assert.deepEqual([p.state, q.state, w.money], ['dead', 'flee', mine ? 10 : 0]); }
});
test('the police take up the chase again when you are wanted again', () => {
  const w = S.newWorld(7); for (let k = 0; k < 60 && !w.police.some(c => Math.hypot(c.car.x - w.me.x, c.car.z - w.me.z) < 45); k++) { w.heat = 20; run(w, {}, 1); } assert.ok(w.police.length); w.heat = 0; run(w, {}, 0.5); assert.ok(w.police.every(c => c.leave)); w.heat = 20; run(w, {}, 0.1); assert.ok(w.police.some(c => !c.leave));
});
