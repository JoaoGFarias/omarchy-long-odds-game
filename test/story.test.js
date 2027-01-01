// The story: phones, jobs, respect, the odds and the endings. People and cars are put where a step wants them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../src/story.js';
import { PARK, PAVEMENT, ROAD, buildCity, tileAt } from '../src/shared/city.js';
import { newCar } from '../src/motor.js';
import { STEPS, newWorld, wanted } from '../src/world.js';

const same = (...all) => assert.deepEqual(...all);
const town = newWorld(T.TOWN);
const map = T.places(town.city);
// A quiet town: nobody about but the player.
function quiet(done = 0, respect = {}) {
  const w = { ...newWorld(T.TOWN), cars: [], drivers: [], people: [], police: [], crates: [] };
  const s = T.newStory();
  s.done = T.JOBS.slice(0, done).map(j => j.id);
  Object.assign(s.respect, respect);
  w.events.length = 0;
  return { w, s };
}

const told = w => {
  const list = w.events.map(e => e.what);
  w.events.length = 0;
  return list;
};

const step = s => T.JOBS.find(j => j.id === s.job.id).steps[s.job.step];
const go = (w, to, dx = 0) => {
  const at = w.me.car ?? w.me;
  at.x = to.x + dx;
  at.z = to.z;
};

const wait = (w, s, seconds, dt = 0.5) => {
  for (let t = 0; t < seconds && s.job; t += dt) T.follow(w, s, map, dt);
};

// Does the step at hand the way a player who makes no mistakes would.
function manage(w, s) {
  const now = step(s);
  const { job } = s;
  const { me } = w;
  if (now.do === 'take') me.car = job.car;
  if (now.do === 'go') {
    if (now.car && !me.car) me.car = job.car ?? newCar('saloon', 0, 0, 0);
    go(w, map[now.at]);
  }
  if (now.do === 'rounds' || now.do === 'race')
    for (const p of now.at) {
      go(w, map[p]);
      if (p !== now.at.at(-1)) T.follow(w, s, map, 0.1);
    }
  if (now.do === 'crash') for (let k = 0; k < now.n; k++) w.events.push({ what: 'crash', mine: true, hard: 9 });
  if (now.do === 'shake') w.heat = 0;
  if (now.do === 'fight')
    job.cast.forEach(p => {
      p.state = 'dead';
    });
  if (now.do === 'hold') {
    me.car = null;
    go(w, map[now.at]);
    wait(w, s, now.secs - 0.1);
  }
  if (now.do === 'trail') {
    go(w, map[now.to], 15);
    Object.assign(job.cast[0], map[now.to]);
  }
  if (now.do === 'choose') {
    me.car = null;
    go(w, map[now.at[0]]);
  }
  T.follow(w, s, map, 0.5);
}

test('every place is a corner of its own, on the pavement', () => {
  for (const seed of [T.TOWN, 1, 2, 3, 4, 5]) {
    const city = buildCity(seed);
    const all = Object.values(T.places(city));
    same([all.length, new Set(all.map(p => p.n)).size], [11, 11]);
    for (const p of all) assert.equal(tileAt(city, p.x, p.z), PAVEMENT);
  }
});

test('each job has its words: a name, a caller, a card for every step, an end and the radio', () => {
  const words = new Function(`${fs.readFileSync(new URL('../src/words.js', import.meta.url), 'utf8')} return WORDS.en;`)();
  for (const job of T.JOBS)
    for (const key of [`j_${job.id}`, `b_${job.id}`, `d_${job.id}`, `r_${job.id}`, ...job.steps.map((_, n) => `s_${job.id}${n}`)])
      assert.ok(words[key], key);
  for (const end of T.JOBS.at(-1).steps.at(-1).ends) assert.ok(words[`e_${end}`] && words[`t_${end}`], end);
  for (const by of [...T.FACTIONS, ...Object.keys(T.RINGS)]) assert.ok(words[by] && map[T.RINGS[by]], by);
  for (const job of T.JOBS)
    for (const one of job.steps) for (const place of [one.at, one.from, one.to].flat()) assert.ok(place === undefined || map[place], place);
  for (const why of ['down', 'wreck', 'dead', 'time', 'left', 'lost', 'seen']) assert.ok(words[`f_${why}`], why);
});

test('from the first phone to the last: every job can be done, in order', () => {
  const { w, s } = quiet();
  const odds = [];
  const paid = [];
  for (const job of T.JOBS) {
    assert.equal(T.nextJob(s), job);
    T.startJob(w, s, map);
    same(told(w).slice(0, 1), ['job']);
    assert.equal(s.job.id, job.id);
    const before = w.money;
    const at = w.odds;
    for (let n = 0; s.job && n < 9; n++) {
      assert.equal(s.job.step, n);
      assert.ok(T.targets(w, s, map).length || ['crash', 'shake'].includes(step(s).do));
      manage(w, s);
    }
    assert.equal(s.job, null, job.id);
    assert.ok(told(w).includes('done'));
    paid.push(w.money - before === job.pay * at);
    odds.push(w.odds);
  }
  same([s.end, T.nextJob(s), s.done.length, s.late, s.won], ['settle', null, 12, false, true]);
  assert.ok(paid.every(Boolean));
  same(odds, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15], 'Halcyon has had enough by the end');
  same(T.targets(w, s, map), []);
  same(w.cars.filter(c => c.kept).length + w.people.filter(p => p.kept || p.foe).length, 0);
});

test('a job pays its worth times the odds, pleases who gave it and annoys their rival', () => {
  const { w, s } = quiet(1);
  w.odds = 4;
  T.startJob(w, s, map);
  while (s.job) manage(w, s);
  same([w.money, w.odds, s.respect], [1400, 5, { local: 25, halcyon: -15, magpies: 0, vigil: 0 }]);
});

test('the odds lengthen faster with factions that cannot stand you, and stop at twenty', () => {
  same([T.hated({ respect: { local: -30, halcyon: -29, magpies: -80, vigil: 0 } })], [2]);
  const { w, s } = quiet(0, { local: -40, vigil: -30 });
  T.startJob(w, s, map);
  while (s.job) manage(w, s);
  assert.equal(w.odds, 4);
  const late = quiet(0);
  late.w.odds = 20;
  T.startJob(late.w, late.s, map);
  while (late.s.job) manage(late.w, late.s);
  assert.equal(late.w.odds, 20);
});

test('respect stays between a hundred and minus a hundred', () => {
  const s = T.newStory();
  for (let k = 0; k < 5; k++) {
    T.respectOf(s, 'vigil', 30);
    T.respectOf(s, 'local', -30);
  }
  same([s.respect.vigil, s.respect.local], [100, -100]);
});

test('some phones belong to whoever thinks most of you', () => {
  const s = T.newStory();
  const even = T.JOBS.find(j => j.id === 'even');
  const closing = T.JOBS.find(j => j.id === 'closing');
  assert.equal(T.giver(s, even), 'local');
  s.respect.vigil = 5;
  same([T.giver(s, even), T.giver(s, closing), T.giver(s, T.JOBS[0])], ['vigil', 'vigil', 'exchange']);
  const { w, s: two } = quiet(5, { magpies: 9 });
  same(T.targets(w, two, map), [map.yard]);
  T.startJob(w, two, map);
  same(w.events[0], { what: 'job', id: 'even', by: 'magpies' });
});

test('nothing happens while no job is on', () => {
  const { w, s } = quiet();
  T.follow(w, s, map, 1);
  T.fail(w, s, 'time');
  same([w.events, s.tries], [[], 0]);
});

test('a failed job can be tried again, and costs a little respect', () => {
  const { w, s } = quiet(1);
  T.startJob(w, s, map);
  told(w);
  w.events.push({ what: 'down' });
  T.follow(w, s, map, 0.1);
  same([s.job, s.tries, s.respect.local, s.done.length, w.events.at(-1)], [null, 1, -5, 1, { what: 'failed', id: 'hands', why: 'down' }]);
  told(w);
  T.startJob(w, s, map);
  assert.equal(s.job.id, 'hands');
  while (s.job) manage(w, s);
  same([s.tries, s.respect.local], [0, 20]);
  const first = quiet();
  T.startJob(first.w, first.s, map);
  T.fail(first.w, first.s, 'time');
  same(first.s.respect, T.newStory().respect);
});

const failing = (done, reach, spoil) => {
  const { w, s } = quiet(done);
  T.startJob(w, s, map);
  while (s.job.step < reach) manage(w, s);
  told(w);
  spoil(w, s);
  T.follow(w, s, map, 0.1);
  return w.events.at(-1)?.why;
};

test('what spoils a job: a wreck, a death, the clock', () => {
  same(
    failing(0, 0, (w, s) => {
      s.job.car.wreck = true;
    }),
    'wreck',
  );
  same(
    failing(0, 1, (w, s) => {
      s.job.car.wreck = true;
    }),
    'wreck',
  );
  same(
    failing(1, 1, w => {
      w.tally.people++;
    }),
    'dead',
  );
  same(
    failing(0, 1, w => {
      w.tally.people++;
    }),
    undefined,
  );
  same(
    failing(0, 1, (w, s) => {
      s.job.left = 0.05;
    }),
    'time',
  );
  same(
    failing(0, 0, (w, s) => {
      wait(w, s, 500);
    }),
    undefined,
  );
  same(
    failing(8, 3, (w, s) => {
      s.job.car = { wreck: true };
    }),
    undefined,
  );
});

test('only the last call to the quay forgives being late, and remembers it', () => {
  const { w, s } = quiet(9);
  T.startJob(w, s, map);
  manage(w, s);
  wait(w, s, 80);
  assert.equal(s.job.step, 1);
  manage(w, s);
  same([s.job.step, s.late], [2, true]);
});

test('a race is paid whether won or lost', () => {
  const { w, s } = quiet(6);
  T.startJob(w, s, map);
  manage(w, s);
  w.me.car = null;
  go(w, map.arcade);
  T.follow(w, s, map, 0.1);
  assert.equal(s.job.got, 0, 'not on foot');
  w.me.car = s.job.car;
  go(w, map.tower);
  T.follow(w, s, map, 0.1);
  assert.equal(s.job.got, 0, 'in order');
  wait(w, s, 80);
  assert.ok(s.job);
  told(w);
  go(w, map.arcade);
  T.follow(w, s, map, 0.1);
  same(w.events, [{ what: 'stop', left: 4 }]);
  manage(w, s);
  same([s.job, s.won], [null, false]);
});

test('you arrive only when you stop, in the car that was asked for', () => {
  const { w, s } = quiet(1);
  T.startJob(w, s, map);
  const lorry = s.job.car;
  same(T.targets(w, s, map), [lorry]);
  manage(w, s);
  same(T.targets(w, s, map), [map.market]);
  go(w, map.market);
  lorry.vx = 8;
  T.follow(w, s, map, 0.1);
  assert.equal(s.job.step, 1);
  lorry.vx = 0;
  w.me.car = newCar('taxi', 0, 0, 0);
  go(w, map.market);
  same(T.targets(w, s, map), [lorry]);
  T.follow(w, s, map, 0.1);
  assert.equal(s.job.step, 1);
  w.me.car = null;
  go(w, map.market);
  T.follow(w, s, map, 0.1);
  assert.equal(s.job.step, 1);
  w.me.car = lorry;
  go(w, map.market, 9);
  T.follow(w, s, map, 0.1);
  assert.equal(s.job.step, 1);
  go(w, map.market, 7);
  T.follow(w, s, map, 0.1);
  assert.equal(s.job.step, 2);
});

test('a car waits beside the corner, clear of others, but never replaces your own', () => {
  const { w, s } = quiet();
  T.startJob(w, s, map);
  const { car } = s.job;
  const d = Math.hypot(car.x - map.phone1.x, car.z - map.phone1.z);
  same([car.kind, car.kept, d], ['saloon', true, 6]);
  assert.equal(tileAt(w.city, car.x, car.z), PAVEMENT);
  const two = quiet();
  const near = newCar('van', car.x + 3, car.z, 0);
  const far = newCar('van', car.x + 30, car.z, 0);
  const mine = newCar('taxi', car.x, car.z + 3, 0);
  two.w.cars.push(near, far, mine);
  two.w.me.car = mine;
  T.startJob(two.w, two.s, map);
  same(two.w.cars, [far, mine, two.s.job.car]);
});

test('every car that waits stands on the pavement', () => {
  for (const [n, job] of T.JOBS.entries())
    for (const [k, one] of job.steps.entries())
      if (one.do === 'take') {
        const { w, s } = quiet(n);
        T.startJob(w, s, map);
        while (s.job.step < k) manage(w, s);
        assert.equal(tileAt(w.city, s.job.car.x, s.job.car.z), PAVEMENT, job.id);
      }
});

test('rounds: every patient once, in any order, while standing still', () => {
  const { w, s } = quiet(4);
  T.startJob(w, s, map);
  manage(w, s);
  told(w);
  go(w, map.park);
  s.job.car.vx = 9;
  T.follow(w, s, map, 0.1);
  same(s.job.seen, []);
  s.job.car.vx = 0;
  T.follow(w, s, map, 0.1);
  T.follow(w, s, map, 0.1);
  same([s.job.seen, w.events], [['park'], [{ what: 'stop', left: 4 }]]);
  assert.equal(T.targets(w, s, map).length, 4);
  assert.ok(!T.targets(w, s, map).includes(map.park));
});

test('crashes count when they are yours and hard', () => {
  const { w, s } = quiet(2);
  T.startJob(w, s, map);
  told(w);
  w.events.push({ what: 'crash', mine: false, hard: 30 }, { what: 'crash', mine: true, hard: 7 }, { what: 'crash', mine: true, hard: 7.5 });
  T.follow(w, s, map, 0.1);
  assert.equal(s.job.got, 1);
  same(T.targets(w, s, map), []);
});

test('in a fight you find a pistol, the police stay away, and you are patched up after', () => {
  const { w, s } = quiet(8);
  w.heat = 50;
  T.startJob(w, s, map);
  while (s.job.step < 3) manage(w, s);
  same([w.truce, w.heat, w.me.gun, w.me.ammo.pistol, s.job.cast.length, s.job.pals.length], [true, 0, 'pistol', 60, 5, 0]);
  for (const p of s.job.cast) assert.ok(p.foe && p.kept && Math.hypot(p.x - map.station.x, p.z - map.station.z) < 12);
  s.job.cast[0].state = 'dead';
  assert.equal(T.targets(w, s, map).length, 4);
  w.me.hp = 20;
  w.me.gun = 'rattler';
  manage(w, s);
  same([s.job, w.me.hp, w.truce, w.me.gun], [null, 100, false, 'rattler']);
  const armed = quiet(5);
  armed.w.me.gun = 'scatter';
  T.startJob(armed.w, armed.s, map);
  same([armed.w.me.gun, armed.w.me.ammo.pistol], ['scatter', 0]);
});

test('whoever thinks well of you comes along to the last break-in', () => {
  for (const [respect, n] of [
    [0, 1],
    [45, 2],
    [100, 5],
  ]) {
    const { w, s } = quiet(10, { vigil: respect });
    T.startJob(w, s, map);
    same([s.job.pals.length, s.job.cast.length, s.job.by], [n, 7, respect ? 'vigil' : 'local']);
    for (const p of s.job.pals) assert.ok(p.friend && !p.foe && p.hp === 60 && Math.hypot(p.x - w.me.x, p.z - w.me.z) < 7);
    while (s.job) manage(w, s);
    assert.ok(w.people.every(p => !p.friend && !p.kept));
  }
  for (const [tries, n] of [
    [2, 3],
    [9, 5],
  ]) {
    const { w, s } = quiet(10);
    s.tries = tries;
    T.startJob(w, s, map);
    assert.equal(s.job.pals.length, n);
  }
});

test('nobody waits in the water or inside a house', () => {
  const { w } = quiet();
  for (const at of Object.values(map))
    for (const p of T.band(w, at, 12, 14)) assert.ok([ROAD, PAVEMENT, PARK].includes(tileAt(w.city, p.x, p.z)));
});

test('to hold a street you must get there and stay', () => {
  const { w, s } = quiet(5);
  T.startJob(w, s, map);
  go(w, map.quay);
  wait(w, s, 200);
  assert.equal(s.job.left, 50, 'the clock waits for you');
  go(w, map.market);
  wait(w, s, 20);
  const some = s.job.cast.length;
  assert.ok(some > 2 && some < 6, `${some}`);
  go(w, map.market, 40);
  wait(w, s, 5);
  go(w, map.market, 25);
  T.follow(w, s, map, 0.1);
  go(w, map.market, 40);
  wait(w, s, 5);
  assert.ok(s.job, 'a short walk is forgiven');
  wait(w, s, 3);
  same([s.job, w.events.at(-1).why], [null, 'left']);
  const two = quiet(5);
  T.startJob(two.w, two.s, map);
  go(two.w, map.market);
  wait(two.w, two.s, 49);
  assert.equal(two.s.job.cast.length, 8);
  wait(two.w, two.s, 2);
  same([two.s.job.step, wanted(two.w) > 0], [1, true]);
});

test('a follower stays near, but not too near', () => {
  const start = () => {
    const { w, s } = quiet(7);
    T.startJob(w, s, map);
    manage(w, s);
    go(w, map.arcade, 20);
    return { w, s, man: s.job.cast[0] };
  };
  const a = start();
  same([a.man.state, a.man.to, T.targets(a.w, a.s, map)], ['errand', map.exchange, [a.man]]);
  wait(a.w, a.s, 30);
  assert.ok(a.s.job);
  go(a.w, a.man, 5);
  wait(a.w, a.s, 1);
  assert.ok(a.s.job);
  go(a.w, a.man, 8);
  T.follow(a.w, a.s, map, 0.1);
  go(a.w, a.man, 5);
  wait(a.w, a.s, 1);
  assert.ok(a.s.job);
  wait(a.w, a.s, 1);
  same([a.s.job, a.w.events.at(-1).why, a.man.state], [null, 'seen', 'flee']);
  const b = start();
  go(b.w, b.man, 56);
  T.follow(b.w, b.s, map, 0.1);
  assert.equal(b.w.events.at(-1).why, 'lost');
  const c = start();
  c.man.state = 'dead';
  T.follow(c.w, c.s, map, 0.1);
  assert.equal(c.w.events.at(-1).why, 'lost');
  const d = start();
  go(d.w, d.man, 3);
  wait(d.w, d.s, 7);
  assert.ok(d.s.job, 'time to step back at first');
  wait(d.w, d.s, 2);
  assert.equal(d.s.job, null);
});

test('the crusher takes the car and leaves you beside it', () => {
  const { w, s } = quiet(3);
  T.startJob(w, s, map);
  manage(w, s);
  const { car } = s.job;
  told(w);
  manage(w, s);
  same([w.me.car, w.cars.includes(car), w.me.x - map.yard.x, s.job.car.kind], [null, false, 2.5, 'taxi']);
  assert.ok(told(w).includes('crushed'));
});

test('the last night: police everywhere, a vest, and three phones to choose from', () => {
  for (const [k, end] of ['settle', 'house', 'void'].entries()) {
    const { w, s } = quiet(11);
    w.me.hp = 5;
    T.startJob(w, s, map);
    same([w.heat, w.me.hp, w.me.armour], [120, 100, 100]);
    w.heat = 300;
    manage(w, s);
    assert.equal(w.heat, 300);
    manage(w, s);
    same([w.heat, w.truce], [0, true]);
    const [one] = [T.targets(w, s, map)[k]];
    w.me.car = newCar('taxi', one.x, one.z, 0);
    T.follow(w, s, map, 0.1);
    assert.ok(s.job, 'not from a car');
    w.me.car = null;
    go(w, one, 4);
    T.follow(w, s, map, 0.1);
    assert.ok(s.job);
    go(w, one, 2);
    T.follow(w, s, map, 0.1);
    same([s.end, s.job], [end, null]);
  }
});

test('heat asked for by a step never cools what is there already', () => {
  const { w, s } = quiet(5);
  T.startJob(w, s, map);
  w.truce = false;
  assert.ok(STEPS[2] <= 40);
  manage(w, s);
  assert.equal(w.heat, 40);
});

test('a job gets easier after two failures in a row, and again after three and four', () => {
  same(
    [0, 1, 2, 3, 4, 50].map(tries => T.easing({ tries })),
    [0, 0, 1, 2, 3, 3],
  );
  const at = (done, tries) => {
    const { w, s } = quiet(done);
    s.tries = tries;
    T.startJob(w, s, map);
    return { w, s };
  };
  const clocks = tries => {
    const { w, s } = at(1, tries);
    manage(w, s);
    return s.job.left;
  };
  same([0, 1, 2, 3, 4, 9].map(clocks), [130, 130, 156, 182, 208, 208], 'a clock runs longer');
  same(
    [1, 2, 3, 4].map(tries => at(2, tries).s.job.left),
    [110, 132, 154, 176],
  );
  same(
    [1, 2, 3, 4].map(tries => at(10, tries).s.job.cast.length),
    [7, 6, 4, 3],
    'fewer people wait',
  );
  same(
    [1, 2, 3, 4].map(tries => at(11, tries).w.heat),
    [120, 96, 72, 48],
    'fewer police come',
  );
  same(
    [1, 2, 3, 4].map(tries => {
      const { w, s } = at(11, tries);
      w.heat = 0;
      manage(w, s);
      return w.heat;
    }),
    [170, 136, 102, 68],
  );
  same(
    [1, 2, 3, 4, 9].map(tries => at(1, tries).w.mild),
    [false, false, false, true, true],
    'less harm at the last',
  );
  const lost = at(0, 4);
  const won = at(0, 4);
  T.fail(lost.w, lost.s, 'quit');
  while (won.s.job) manage(won.w, won.s);
  same([lost.w.mild, won.w.mild], [false, false]);
});

test('an easier fight for a street is as long as the first, with fewer who come', () => {
  same(
    [1, 2, 3, 4].map(tries => {
      const { w, s } = quiet(5);
      s.tries = tries;
      T.startJob(w, s, map);
      same(s.job.left, 50);
      go(w, map.market);
      wait(w, s, 24);
      const half = s.job.cast.length;
      wait(w, s, 25);
      return [half, s.job.cast.length];
    }),
    [
      [4, 8],
      [3, 6],
      [2, 5],
      [1, 3],
    ],
  );
});

test('easier to follow: more time to step back, and further to fall behind', () => {
  const start = tries => {
    const { w, s } = quiet(7);
    s.tries = tries;
    T.startJob(w, s, map);
    manage(w, s);
    const man = s.job.cast[0];
    go(w, man, 20);
    wait(w, s, 1, 0.1);
    return { w, s, man };
  };
  same(
    [1, 2, 3].map(tries => {
      const { w, s, man } = start(tries);
      s.job.near = 0;
      go(w, man, 5);
      let n = 0;
      while (s.job) {
        T.follow(w, s, map, 0.1);
        n++;
      }
      return n;
    }),
    [13, 15, 17],
  );
  same(
    [1, 2, 3].map(
      tries =>
        [54, 56, 65, 67, 76, 78].filter(d => {
          const { w, s, man } = start(tries);
          go(w, man, d);
          T.follow(w, s, map, 0.1);
          return s.job;
        }).length,
    ),
    [1, 3, 5],
  );
});

test('the race and the old call keep their clocks, however often they went wrong', () => {
  for (const [done, secs] of [
    [6, 70],
    [9, 75],
  ]) {
    const { w, s } = quiet(done);
    s.tries = 3;
    T.startJob(w, s, map);
    manage(w, s);
    assert.equal(s.job.left, secs);
  }
});

test('giving up is a failure like any other, and the next job starts as hard as ever', () => {
  const { w, s } = quiet(1);
  s.tries = 2;
  T.startJob(w, s, map);
  manage(w, s);
  const { car } = s.job;
  const me = { ...w.me };
  told(w);
  T.fail(w, s, 'quit');
  same(
    [w.events, s.job, s.tries, s.respect.local, car.kept, { ...w.me }],
    [[{ what: 'failed', id: 'hands', why: 'quit' }], null, 3, -5, false, me],
  );
  T.startJob(w, s, map);
  while (s.job) manage(w, s);
  same([s.tries, T.easing(s)], [0, 0]);
});

test('walking home frees whoever is stuck, and costs only the car', () => {
  const { w, s } = quiet(3);
  const car = newCar('taxi', 200, 200, 0);
  const wreck = (dx, kind = true) => Object.assign(newCar('van', map.phone1.x + dx, map.phone1.z, 0), { wreck: kind });
  const cars = [car, wreck(6.9), wreck(7.1), wreck(3, false)];
  Object.assign(w.me, { car, x: 200, z: 200, hp: 40, armour: 5, gun: 'pistol' });
  Object.assign(w, { cars, heat: 50, money: 70, odds: 4 });
  const me = { ...w.me };
  assert.equal(T.walkHome(w, s, map), true);
  same({ ...w.me }, { ...me, car: null, x: map.phone1.x, z: map.phone1.z });
  same([w.cars, w.heat, w.money, w.odds, told(w)], [[car, cars[2], cars[3]], 50, 70, 4, ['home']]);
  const still = (w, s) => {
    const { x } = w.me;
    same([T.walkHome(w, s, map), w.me.x, w.events], [false, x, []]);
  };
  w.me.x = 9;
  w.me.down = 1;
  still(w, s);
  w.me.down = 0;
  T.startJob(w, s, map);
  told(w);
  still(w, s);
});
