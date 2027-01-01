// The cars of this game. How they move and crash is in shared/motor.js; what is different here is handed to it below.
import { motor } from './shared/motor.js';
import { inWall } from './shared/city.js';

// push: how hard it pulls away. top: its top speed. grip: how fast it stops sliding sideways. heavy: its weight.
export const CARS = {
  runabout: { long: 3.8, wide: 1.8, push: 11, top: 24, grip: 7, turn: 2.6, heavy: 1, hp: 60 },
  saloon: { long: 4.5, wide: 1.9, push: 12, top: 28, grip: 6, turn: 2.4, heavy: 1.3, hp: 80 },
  taxi: { long: 4.5, wide: 1.9, push: 13, top: 29, grip: 6, turn: 2.5, heavy: 1.3, hp: 85 },
  racer: { long: 4.4, wide: 2, push: 19, top: 40, grip: 6.5, turn: 2.7, heavy: 1.2, hp: 70 },
  van: { long: 5, wide: 2.1, push: 9, top: 24, grip: 5, turn: 2.1, heavy: 2, hp: 110 },
  ambulance: { long: 5.4, wide: 2.2, push: 13, top: 31, grip: 6, turn: 2.3, heavy: 2, hp: 120 },
  lorry: { long: 7, wide: 2.4, push: 7, top: 20, grip: 4.5, turn: 1.6, heavy: 4, hp: 180 },
  police: { long: 4.6, wide: 1.9, push: 16, top: 34, grip: 7, turn: 2.6, heavy: 1.4, hp: 100 },
};

export const newCar = (kind, x, z, angle) => ({ kind, x, z, angle, vx: 0, vz: 0, spin: 0, hp: CARS[kind].hp, burning: 0, wreck: false });
export const FUSE = 4; // seconds from catching fire to blowing up

export const spec = car => CARS[car.kind];
const cars = motor({ spec });
export const { drive, circles, collide, speedOf, ahead, harm } = cars;
// Keeps a car out of walls and water. Returns how hard it hit, in metres a second.
export const hitWalls = (city, car) => cars.hitWalls(car, c => inWall(city, c));

// Takes health off a car. With none left it catches fire; true when that has just happened.
export function hurt(car, much) {
  if (car.wreck || car.burning || much <= 0) return false;
  car.hp = Math.max(0, car.hp - much);
  if (car.hp) return false;
  car.burning = FUSE;
  return true;
}

// Lets the fire burn on. True in the step it blows up.
export function burn(car, dt) {
  if (!car.burning) return false;
  car.burning = Math.max(0, car.burning - dt);
  if (car.burning) return false;
  car.wreck = true;
  return true;
}
