async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 100 && !window.T; i++) await wait(100);
  const out = {};
  const errs = [];
  const $ = id => document.getElementById(id);
  const key = (k, c = k) => {
    for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { key: k, code: c, bubbles: true }));
  };
  const until = async f => {
    for (let i = 0; i < 150 && !f(); i++) await wait(30);
    return !!f();
  };
  const shut = async () => {
    await until(() => T.card);
    await wait(550);
    key(' ', 'Space');
    return until(() => !T.card);
  };
  addEventListener('error', e => errs.push(e.message));
  key(' ', 'Space');
  out.started = await until(() => T.state === 'playing');
  out.rings = /phone/i.test($('todo').textContent);
  out.tip = await until(() => /E/.test($('tip').textContent));
  key('e', 'KeyE');
  out.card = await until(() => T.card && !$('card').hidden && $('card-text').textContent.length > 40);
  const t = T.w.time;
  await wait(300);
  out.waits = T.w.time === t;
  out.spoken = await until(() => $('alert').textContent.includes('saloon'));
  out.shut = await shut();
  const car = T.tale.job.car;
  T.w.me.x = car.x;
  T.w.me.z = car.z + 2.2;
  await wait(100);
  key('e', 'KeyE');
  out.drives = await until(() => T.w.me.car === car && T.tale.job.step === 1);
  out.clock = await until(() => /^1:3\d$/.test($('todo-time').textContent));
  Object.assign(car, { x: T.spots.quay.x, z: T.spots.quay.z, vx: 0, vz: 0 });
  out.done = await until(() => T.tale.done.length === 1 && T.card);
  out.paid = T.w.money === 200 && T.w.odds === 2 && $('score').textContent === '200';
  await shut();
  T.w.heat = 100;
  out.stars = await until(() => document.querySelectorAll('#stars .on').length === 3);
  T.w.heat = 0;
  key('e', 'KeyE');
  out.out = await until(() => !T.w.me.car);
  T.w.me.gun = 'pistol';
  T.w.me.ammo.pistol = 5;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
  out.shoots = await until(() => T.w.me.ammo.pistol < 5);
  window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true }));
  T.w.events.push({ what: 'ouch', much: 20 });
  out.rim = await until(() => Number($('pain').style.opacity) > 0.2);
  out.answersNothing = await (async () => {
    T.w.cars = T.w.cars.filter(c => Math.hypot(c.x - T.w.me.x, c.z - T.w.me.z) > 12);
    key('e', 'KeyE');
    return until(() => /No car/.test($('herald').textContent));
  })();
  window.dispatchEvent(new Event('blur'));
  out.waitsAway = await until(() => T.state === 'paused');
  key('Escape', 'Escape');
  await until(() => T.state === 'playing');
  key('Escape', 'Escape');
  out.paused = await until(() => T.state === 'paused' && /Vigil/.test($('standing').textContent));
  // Between jobs: home on foot. In a job: given up, by the button too. Both ask once more. After two failures the card says it is easier.
  const text = () => $('way-out').textContent;
  const tale = T.tale;
  T.w.me.x += 60;
  key('g', 'KeyG');
  out.asks = (await until(() => /again/.test(text()))) && T.state === 'paused';
  key('Escape', 'Escape');
  await until(() => T.state === 'playing');
  key('Escape', 'Escape');
  out.forgets = await until(() => T.state === 'paused' && /^Walk/.test(text()));
  key('g', 'KeyG');
  await until(() => /again/.test(text()));
  key('g', 'KeyG');
  out.home = await until(() => T.state === 'playing' && Math.hypot(T.w.me.x - T.spots.phone1.x, T.w.me.z - T.spots.phone1.z) < 2);
  const said = [];
  new MutationObserver(() => said.push($('herald').textContent)).observe($('herald'), {
    childList: true,
    characterData: true,
    subtree: true,
  }); // every message, even one that is soon replaced
  for (const n of [1, 2, 3]) {
    said.length = 0;
    T.w.heat = 0;
    Object.assign(T.w.me, { x: T.spots.docks.x, z: T.spots.docks.z, car: null, down: 0 });
    await wait(60);
    key('e', 'KeyE');
    await until(() => T.card);
    out[`note${n}`] = /shortened/.test($('card-note').textContent) === (n === 3);
    await shut();
    key('Escape', 'Escape');
    await until(() => T.state === 'paused' && /^Give/.test(text()));
    $('way-out').click();
    await until(() => /again/.test(text()));
    $('way-out').click();
    out[`gives${n}`] = await until(() => T.state === 'playing' && !tale.job && tale.tries === n && said.some(s => /gave it up/.test(s)));
    if (!out[`gives${n}`]) errs.push(`giving up ${n}: ${T.state}, tries ${tale.tries}, job ${!!tale.job}, said ${said}`);
  }
  return JSON.stringify({ ok: !errs.length && Object.values(out).every(Boolean), out, errs });
};
