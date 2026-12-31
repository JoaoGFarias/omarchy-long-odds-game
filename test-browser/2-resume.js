async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 100 && !window.T; i++) await wait(100);
  // The page was loaded again: the story goes on where it was saved. Then the last job, once for each ending.
  const out = {};
  const errs = [];
  const ends = [];
  const $ = id => document.getElementById(id);
  const key = (k, c = k) => {
    for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { key: k, code: c, bubbles: true }));
  };
  const until = async f => {
    for (let i = 0; i < 200 && !f(); i++) await wait(30);
    return !!f();
  };
  const shut = async () => {
    if (!(await until(() => T.card))) return false;
    await wait(550);
    key(' ', 'Space');
    return until(() => !T.card);
  };
  addEventListener('error', e => errs.push(e.message));
  out.offered = !$('resume').hidden && !$('fresh').hidden && $('begin').hidden && /1 of 12/.test($('progress').textContent);
  key(' ', 'Space');
  await until(() => T.state === 'playing');
  out.resumed = T.tale.done.length === 1 && T.w.money === 200 && T.w.odds === 2;
  T.w.events.push({ what: 'down', how: 'dead' });
  T.tick(1);
  await wait(60);
  key('Escape', 'Escape');
  await until(() => T.state === 'paused');
  for (const place of ['quay', 'exchange', 'phone1']) {
    T.show('title');
    await wait(80);
    key('n', 'KeyN');
    await until(() => T.state === 'playing' && !T.tale.done.length);
    const { tale, w } = T;
    tale.done = ['wrong', 'hands', 'act', 'scrap', 'hours', 'even', 'heat', 'slips', 'fixed', 'late', 'closing'];
    tale.respect.magpies = place === 'quay' ? 30 : -30;
    for (let i = 0; i < 30 && !T.card; i++) {
      await wait(100);
      key('e', 'KeyE');
      await wait(100);
    }
    await shut();
    for (const stop of ['hall', 'tower', place]) {
      const n = tale.job?.step;
      w.heat = 0;
      w.me.hp = 100;
      w.me.car = null;
      w.me.down = 0;
      w.me.x = T.spots[stop].x;
      w.me.z = T.spots[stop].z;
      await until(() => tale.job?.step !== n);
    }
    await shut();
    await until(() => T.state === 'won');
    ends.push(`${$('over-title').textContent}: ${$('over-detail').textContent.slice(-60)}`);
  }
  out.ended = new Set(ends).size === 3 && ends.every(e => e.length > 60);
  key(' ', 'Space');
  out.again = await until(() => T.state === 'playing' && T.tale.done.length === 0);
  return JSON.stringify({ ok: !errs.length && Object.values(out).every(Boolean), out, ends, errs });
};
