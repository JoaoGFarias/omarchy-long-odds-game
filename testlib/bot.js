// Plays the story as a careful but clumsy person might: follows the arrow through the streets, in whatever is at hand.
import * as S from '../src/world.js';
import * as T from '../src/story.js';
import * as C from '../src/shared/city.js';
import { ahead, speedOf } from '../src/motor.js';
import { towards } from '../src/traffic.js';
import { struck } from '../src/crowd.js';

const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export function bot() {
  const mind = { path: [], aim: -1, stuck: 0, back: 0, press: 0, side: 1 };
  // Through the streets to a spot; straight at it once close.
  function heading(w, to) {
    const at = S.spotOf(w);
    const { city } = w;
    const n = C.nearestCrossing(city, to.x, to.z);
    if (gap(at, to) < 14) return to;
    if (mind.aim !== n || !mind.path.length) {
      mind.aim = n;
      mind.path = C.route(city, C.nearestCrossing(city, at.x, at.z), n);
      const [a, b] = mind.path;
      if (b !== undefined && gap(at, C.crossing(city, b)) < gap(C.crossing(city, a), C.crossing(city, b))) mind.path.shift();
    }
    while (mind.path.length && gap(at, C.crossing(city, mind.path[0])) < 7) mind.path.shift();
    return mind.path.length ? C.crossing(city, mind.path[0]) : to;
  }
  return function play(w, s, map, dt) {
    const { me } = w;
    const at = S.spotOf(w);
    const input = { x: 0, y: 0, gas: 0, steer: 0, hand: false, shoot: false, aim: null };
    const step = s.job && T.JOBS.find(j => j.id === s.job.id).steps[s.job.step];
    mind.press = Math.max(0, mind.press - dt);
    const press = () => {
      if (!mind.press) {
        mind.press = 0.5;
        S.door(w);
      }
    };
    // A minute on one spot with no job: walk home, as anyone could from the pause screen.
    if (s.job || gap(at, mind.camp ?? { x: 1e9, z: 0 }) > 10) {
      mind.camp = { x: at.x, z: at.z };
      mind.lost = 0;
    } else if ((mind.lost += dt) > 60) {
      mind.lost = 0;
      T.walkHome(w, s, map);
      return input;
    }
    let goal = T.targets(w, s, map)[0] ?? null;
    if (step?.do === 'rounds') goal = T.targets(w, s, map).sort((a, b) => gap(a, at) - gap(b, at))[0];
    const hunted =
      S.wanted(w) &&
      (!step || step.do === 'shake' || S.wanted(w) > 1) &&
      !['fight', 'hold', 'trail', 'choose', 'rounds', 'race'].includes(step?.do) &&
      !step?.heat;
    if (hunted && me.car) goal = w.sprays.filter(p => !p.back).sort((a, b) => gap(a, at) - gap(b, at))[0] ?? goal;
    const foe = w.people
      .filter(p => (p.foe || (p.cop && S.wanted(w) > 1)) && p.state !== 'dead' && gap(p, at) < 30)
      .sort((a, b) => gap(a, at) - gap(b, at))[0];
    if (
      !me.car &&
      me.gun &&
      foe &&
      !(foe.cop && ['shake', 'go', undefined].includes(step?.do)) &&
      step?.do !== 'choose' &&
      step?.do !== 'take'
    ) {
      input.aim = Math.atan2(foe.z - me.z, foe.x - me.x);
      input.shoot = gap(foe, me) < 26;
      if (gap(foe, me) > 18) {
        input.x = Math.cos(input.aim);
        input.y = Math.sin(input.aim);
      } else {
        input.x = Math.cos(input.aim + 1.57 * Math.sign(Math.sin(w.time)));
        input.y = Math.sin(input.aim + 1.57 * Math.sign(Math.sin(w.time)));
      }
      return input;
    }
    if (!goal && step?.do !== 'crash' && step?.do !== 'shake') return input;
    // Nowhere for eight seconds: give this car up and find another.
    if (gap(at, mind.mark ?? { x: 1e9, z: 0 }) > 6 || !me.car) {
      mind.mark = { x: at.x, z: at.z };
      mind.idle = 0;
    } else mind.idle += dt;
    if (mind.idle > 8 && me.car) {
      mind.shun = me.car;
      mind.shunned = 25;
      mind.idle = 0;
    }
    mind.shunned = Math.max(0, (mind.shunned ?? 0) - dt);
    if (!mind.shunned) mind.shun = null;
    if (me.car && (me.car.burning || me.car.hp < 12 || mind.shun === me.car)) {
      if (speedOf(me.car) > 5) input.gas = ahead(me.car) > 0 ? -1 : 1;
      else press();
      return input;
    }
    if (!me.car && w.cars.some(c => c.burning && gap(c, me) < 9)) {
      const c = w.cars.find(c => c.burning && gap(c, me) < 9);
      input.x = me.x - c.x;
      input.y = me.z - c.z;
      return input;
    }
    const special = step && (step.do === 'take' || (typeof step.car === 'string' && me.car !== s.job.car));
    const foot = !s.job || ['fight', 'hold', 'trail', 'choose'].includes(step.do);
    const far = goal && gap(goal, at) > (step?.do === 'trail' ? 1e9 : 30);
    if (
      me.car &&
      ((special && gap(s.job.car, at) < 9 && me.car !== s.job.car) || (foot && goal && gap(goal, at) < 16) || step?.do === 'trail')
    ) {
      if (speedOf(me.car) > 3) input.gas = ahead(me.car) > 0 ? -1 : 1;
      else press();
      return input;
    }
    if (!me.car && special && gap(s.job.car, me) < 3.6) {
      press();
    }
    // On foot and far to go: any car will do.
    if (!me.car && (far || step?.do === 'crash' || step?.do === 'shake') && !(special && gap(s.job.car, me) < 60)) {
      const c = w.cars
        .filter(c => !c.wreck && !c.burning && c.hp > 15 && c !== mind.shun && speedOf(c) < 4 && !w.police.some(p => p.car === c))
        .sort((a, b) => gap(a, me) - gap(b, me))[0];
      if (c && gap(c, me) < 70) {
        if (gap(c, me) < 3) press();
        goal = c;
      }
    }
    if (!me.car && !goal) {
      input.x = 1;
      return input;
    }
    if (!me.car) {
      const d = gap(goal, me);
      const to = step?.do === 'trail' ? goal : heading(w, goal);
      if (step?.do === 'trail' && d < 16) {
        if (d < 11) {
          input.x = (me.x - goal.x) / (d || 1);
          input.y = (me.z - goal.z) / (d || 1);
        }
        return input;
      }
      let a = Math.atan2(to.z - me.z, to.x - me.x);
      mind.stuck = Math.hypot(me.x - (mind.x ?? 0), me.z - (mind.z ?? 0)) < 0.02 ? mind.stuck + dt : Math.max(0, mind.stuck - dt * 2);
      mind.x = me.x;
      mind.z = me.z;
      if (mind.stuck > 0.3) {
        mind.dodge = 1;
        mind.stuck = 0;
        mind.side = -mind.side;
      }
      mind.dodge = Math.max(0, (mind.dodge ?? 0) - dt);
      if (mind.dodge) a += 1.4 * mind.side;
      input.x = Math.cos(a);
      input.y = Math.sin(a);
      return input;
    }
    // Driving
    const car = me.car;
    let to;
    let pace = step?.clean ? 11 : 17;
    if (step?.do === 'crash') {
      to = w.cars.filter(c => c !== car && !c.wreck && gap(c, car) < 90).sort((a, b) => gap(a, car) - gap(b, car))[0] ?? map.tower;
      pace = 22;
    } else to = heading(w, goal ?? map.tower);
    const { steer, off } = towards(car, to.x, to.z);
    const v = ahead(car);
    if (Math.abs(off) > 0.5) pace = 7;
    if (goal && gap(goal, car) < 20 && step?.do !== 'race') pace = Math.min(pace, 2 + gap(goal, car) * 0.45);
    const cos = Math.cos(car.angle);
    const sin = Math.sin(car.angle);
    if (step?.clean)
      for (const p of w.people) {
        const f = (p.x - car.x) * cos + (p.z - car.z) * sin;
        const q = (p.z - car.z) * cos - (p.x - car.x) * sin;
        if (p.state !== 'dead' && f > 0 && f < 5 + v * 0.9 && Math.abs(q) < 2.2) pace = 0;
      }
    // People who will not move on: back away and go round them.
    mind.wait = pace ? 0 : (mind.wait ?? 0) + dt;
    if (mind.wait > 4) {
      mind.wait = 0;
      mind.back = 1.2;
    }
    mind.stuck = speedOf(car) < 0.6 && pace > 1 ? mind.stuck + dt : Math.max(0, mind.stuck - dt);
    if (mind.stuck > 1) {
      mind.back = 1.2;
      mind.stuck = 0;
    }
    mind.back = Math.max(0, mind.back - dt);
    if (mind.back) return { ...input, gas: -1, steer: -steer };
    return { ...input, gas: v > pace + 1 ? -1 : v < pace ? 1 : 0, steer };
  };
}

// Plays until the story ends or time is up. Returns what happened to each job.
export function playThrough(seed, minutes = 90, watch = () => {}) {
  const w = S.newWorld(T.TOWN);
  const map = T.places(w.city);
  const s = T.newStory();
  const play = bot();
  const log = {};
  w.roll = C.dice(seed * 77 + 1);
  let begun = 0;
  for (let t = 0; t < minutes * 60 && !s.end; t += 1 / 30) {
    if (!s.job && !w.me.down) {
      const [phone] = T.targets(w, s, map);
      if (phone && Math.hypot(w.me.x - phone.x, w.me.z - phone.z) < 2.5 && !w.me.car) {
        T.startJob(w, s, map);
        begun = t;
      }
    }
    S.tick(w, play(w, s, map, 1 / 30), 1 / 30);
    T.follow(w, s, map, 1 / 30);
    for (const e of w.events) {
      if (e.what === 'done') (log[e.id] ??= { fails: [] }).secs = Math.round(t - begun);
      if (e.what === 'failed') (log[e.id] ??= { fails: [] }).fails.push(e.why);
    }
    watch(w, s, t);
    w.events.length = 0;
    if (s.job === null && T.nextJob(s) && (log[T.nextJob(s).id]?.fails.length ?? 0) > 14) break;
  }
  return {
    end: s.end,
    done: s.done.length,
    log,
    money: w.money,
    minutes: +(w.time / 60).toFixed(1),
    odds: w.odds,
    respect: s.respect,
    late: s.late,
  };
}
