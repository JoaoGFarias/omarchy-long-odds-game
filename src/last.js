// ---- The last moment: each of the three endings is seen before the page tells it ------------------
// The rules stand still by then, and the next round makes a new city, so cars and people are simply put where the scene needs them.
const SCENE_TIME = 5;
const STILL_AT = { settle: 2.35, house: 2.4, void: 3.4 }; // with less motion: this one moment, as a still picture
const lastMoment = () => (calm() ? 2.4 : SCENE_TIME);
const SUNLIGHT = sun.intensity;
let scene_ = null; // { end, t, left, at: where the camera looks, play(t, dt), eye(t): where the camera is, dark }

const actor = (kind, x, z, angle) => {
  const car = Object.assign(newCar(kind, x, z, angle), { kept: true, y: 0, tip: 0 });
  world.cars.push(car);
  return car;
};

const walker = (x, z, angle, look, more) => {
  const p = Object.assign(newPerson(x, z, look), { kept: true, angle, state: 'stand', ...more });
  world.people.push(p);
  return p;
};

const shared_ = (t, from, to) => clamp((t - from) / (to - from), 0, 1);
const gentle = k => k * k * (3 - 2 * k);
const between_ = (a, b, k) => a + (b - a) * k;
// What is heard at some moment of a scene: once, and not when the scene is a still.
function cue(t, dt, at, play) {
  if (t >= at && t - dt < at && !calm()) play();
}

const SCENES = {
  // The car goes off the quay with nobody in it. You stand on the shore, and Ines comes for you, if she can bear to.
  settle() {
    const c = crossing(world.city, spots.quay.n);
    const edge = spots.quay.x + 2;
    const car = actor('saloon', edge - 22, c.z, 0);
    const forgiven = tale.respect.magpies >= 0;
    const ines = forgiven ? actor('racer', c.x + 2, c.z + 46, -Math.PI / 2) : null;
    Object.assign(world.me, { x: edge - 2, z: c.z + 5, angle: -0.6 });
    return {
      at: { x: edge - 1, z: c.z + 1 },
      eye: t => ({ x: edge + 12 - gentle(t / SCENE_TIME) * 2, y: 12, z: c.z + 17 }),
      dark: 0.25,
      play(t, dt) {
        const over = 1.5;
        if (t < over) car.x = edge - 22 + 22 * (t / over) ** 1.5;
        else {
          const k = t - over;
          car.x = edge + 4.2 * (1 - Math.exp(-2.2 * k));
          car.tip = -0.75 * gentle(shared_(k, 0, 0.7)) + 0.3 * gentle(shared_(k, 1.2, 3));
          car.y = -0.5 * shared_(k, 0.1, 0.6) - 2.9 * gentle(shared_(k, 0.6, 2.9));
        }
        cue(t, dt, 0.1, () => sound(70, 1.3, 'sawtooth', 130, 0.06));
        if (t >= over + 0.35 && t - dt < over + 0.35) {
          burst(edge + 3, 0.3, c.z, 46, SPLASH_TINT, 8, 0.9, 0.4);
        }
        cue(t, dt, over + 0.35, () => {
          noise(0.9, 0.5, 700);
          sound(160, 0.6, 'sine', 50, 0.2);
        });
        if (t > over + 0.6 && Math.random() < dt * 14)
          burst(car.x - Math.random() * 2, 0.15, c.z + Math.random() * 2 - 1, 1, SPLASH_TINT, 1.2, 0.8, 0.22);
        if (ines) ines.z = between_(c.z + 46, c.z + 7, 1 - (1 - shared_(t, 2.4, 4.6)) ** 2);
        else if (t > 3) {
          // Nobody comes. You start to walk.
          Object.assign(world.me, { pose: 'walk', angle: Math.PI / 2 });
          world.me.z += 1.7 * dt;
        }
        cue(t, dt, 4.5, () => ines && sound(330, 0.16, 'square', 330, 0.06));
      },
    };
  },
  // Somebody in a hurry, a phone that rings, a saloon with the key in it. Whoever looks on sits high above.
  house() {
    const p = spots.phone1;
    const road = crossing(world.city, p.n);
    Object.assign(world.me, { x: spots.exchange.x, z: spots.exchange.z });
    actor('saloon', p.x + 3, road.z + 2, 0);
    const someone = walker(p.x + 15, p.z - 1, Math.PI, 0, { state: 'flee' });
    return {
      at: { x: p.x + 1.5, z: p.z - 1.5 },
      eye: t => {
        const k = gentle(shared_(t, 2.2, SCENE_TIME));
        return { x: p.x + 4, y: 11 + k * 26, z: p.z + 12 + k * 2 };
      },
      dark: 0.15,
      play(t, dt) {
        const there = shared_(t, 0, 1.9);
        someone.x = between_(p.x + 15, p.x + 2.2, there);
        someone.z = between_(p.z - 1, p.z - 0.4, there);
        if (there === 1) Object.assign(someone, { state: 'stand', angle: t < 3.2 ? 2.3 : -1.3 });
        for (const at of [0.15, 1.15, 2.1])
          cue(t, dt, at, () => {
            for (let k = 0; k < 8; k++) setTimeout(() => sound(k % 2 ? 1150 : 920, 0.05, 'triangle', k % 2 ? 1150 : 920, 0.1), k * 55);
          });
        cue(t, dt, 2.9, () => sound(140, 0.1, 'triangle', 100, 0.1)); // picked up
      },
    };
  },
  // You at the first phone, and the whole city on its way to you.
  void() {
    const p = spots.phone1;
    const road = crossing(world.city, p.n);
    Object.assign(world.me, { x: p.x, z: p.z, angle: 0.8 });
    world.heat = 200; // the lights on the police cars
    // [kind, where it comes from, where it stops, which way it looks]
    const cars = [
      ['police', [-46, road.z - p.z + 2], [-8, road.z - p.z + 1], 0.25],
      ['police', [52, road.z - p.z - 2], [10, road.z - p.z - 1], Math.PI - 0.25],
      ['van', [60, road.z - p.z + 2], [4, road.z - p.z + 1.5], Math.PI],
      ['racer', [road.x - p.x, 50], [road.x - p.x + 1, 7], -Math.PI / 2 + 0.3],
      ['lorry', [road.x - p.x - 2, -52], [road.x - p.x - 1, -15], Math.PI / 2],
    ].map(([kind, from, to, angle], n) => ({ car: actor(kind, p.x + from[0], p.z + from[1], angle), from, to, late: n * 0.22 }));
    const crowd = [2.7, 3.5, 4.3, 5.1, 5.9].map((a, n) => ({
      a,
      who: walker(p.x + Math.cos(a) * 24, p.z + Math.sin(a) * 24, a + Math.PI, [0, 1, 2][n % 3], { foe: true }),
    }));
    return {
      at: { x: p.x, z: p.z - 2 },
      eye: t => {
        const k = gentle(t / SCENE_TIME);
        return { x: p.x + 5 - k * 3, y: 27 - k * 9, z: p.z + 14 - k * 2 };
      },
      dark: 0.5,
      play(t, dt) {
        for (const { car, from, to, late } of cars) {
          const k = 1 - (1 - shared_(t, late, late + 2.4)) ** 2;
          car.x = p.x + between_(from[0], to[0], k);
          car.z = p.z + between_(from[1], to[1], k);
        }
        for (const { a, who } of crowd) {
          const k = shared_(t, 1.2, 3.1);
          const far = between_(24, 6, k);
          who.x = p.x + Math.cos(a) * far;
          who.z = p.z + Math.sin(a) * far;
          who.state = k > 0 && k < 1 ? 'flee' : 'stand';
        }
        for (const at of [0.1, 1.1, 2.1]) cue(t, dt, at, () => sound(620, 0.9, 'triangle', 860, 0.07));
        cue(t, dt, 3.4, () => noise(1.4, 0.12, 1800)); // the radio has nothing more to say
      },
    };
  },
};

function beginScene() {
  // The stage is cleared first: whoever was there is not in this picture.
  world.cars = [];
  world.people = [];
  world.police = [];
  world.shots = [];
  sparks = [];
  rings = [];
  pain = 0;
  world.heat = 0;
  Object.assign(world.me, { car: null, down: 0, gun: null, pose: 'stand' });
  for (const p of document.querySelectorAll('.pay')) p.remove();
  scene_ = { end: tale.end, t: 0, left: 0, ...SCENES[tale.end]() };
  world.blood = world.blood.filter(b => Math.hypot(b.x - scene_.at.x, b.z - scene_.at.z) > 40);
  if (calm()) while (scene_.t < STILL_AT[tale.end]) stepScene(STEP);
}

function stepScene(dt) {
  scene_.t += dt;
  world.time += dt;
  scene_.play(scene_.t, dt);
}

const sceneMoves = () => !!scene_ && state === 'ending' && !calm();
function drawScene(dt) {
  if (sceneMoves()) {
    scene_.left += dt;
    for (; scene_.left >= STEP; scene_.left -= STEP) if (scene_.t < SCENE_TIME) stepScene(STEP);
  }
  const { at } = scene_;
  const from = scene_.eye(scene_.t);
  camera.position.set(from.x, from.y, from.z);
  camera.lookAt(at.x, 0, at.z);
  sun.intensity = SUNLIGHT * (1 - scene_.dark * (calm() ? 1 : gentle(shared_(scene_.t, 0, 2))));
  sun.position.set(at.x - 26, 70, at.z + 20);
  sun.target.position.set(at.x, 0, at.z);
}

function endScene() {
  scene_ = null;
  sun.intensity = SUNLIGHT;
}
