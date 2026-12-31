async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 100 && !window.T; i++) await wait(100);
  const out = {};
  const errs = [];
  const $ = id => document.getElementById(id);
  const key = (k, c = k) => {
    for (const type of ['keydown', 'keyup'])
      (document.activeElement ?? window).dispatchEvent(new KeyboardEvent(type, { key: k, code: c, bubbles: true, cancelable: true }));
  };
  const until = async f => {
    for (let i = 0; i < 100 && !f(); i++) await wait(30);
    return !!f();
  };
  addEventListener('error', e => errs.push(e.message));
  const cut = () =>
    [...document.querySelectorAll('.screen.show > div, .screen.show button, #hud > span, #panel button')]
      .filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 1)
      .map(e => e.id || e.textContent.slice(0, 20));
  out.titleFocus = document.activeElement.closest('#title') !== null;
  const button = $('to-options');
  button.focus();
  key('Enter');
  await wait(100);
  out.enterStaysOnButton = T.state === 'title';
  document.activeElement.blur();
  key('o', 'KeyO');
  out.options = await until(() => T.state === 'options');
  out.optionsFocus = document.activeElement.closest('#options') !== null;
  out.behindIsShut = $('title').inert;
  const rows = [...document.querySelectorAll('#settings .row')];
  rows.find(r => r.querySelectorAll('button').length === 3).children[2].click();
  out.calm = T.calm();
  rows.at(-1).children[1].click();
  out.log = $('log').value.includes('screen') && !/file:|\/home\//.test($('log').value);
  if (cut().length) errs.push(`options cut off: ${cut()}`);
  key('Escape');
  await until(() => T.state === 'title');
  if (cut().length) errs.push(`title cut off: ${cut()}`);
  key('n', 'KeyN');
  out.started = await until(() => T.state === 'playing');
  await wait(700);
  const pads = [{ connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }];
  const frames = async n => {
    for (; n; n--) await new Promise(requestAnimationFrame);
  };
  const hold = async (b, ms = 120) => {
    pads[0].buttons[b] = { pressed: true, value: 1 };
    await wait(ms);
    await frames(2);
    pads[0].buttons[b] = { pressed: false, value: 0 };
    await wait(120);
    await frames(2);
  };
  navigator.getGamepads = () => pads;
  await hold(3);
  out.padAnswers = await until(() => T.card);
  await wait(400);
  if (document.querySelector('#card').scrollHeight > innerHeight) errs.push('the card is too tall');
  await hold(0);
  out.padReads = await until(() => !T.card);
  const x = T.w.me.x;
  pads[0].axes[0] = 1;
  await wait(500);
  pads[0].axes[0] = 0;
  out.padWalks = T.w.me.x > x + 1;
  Object.assign(T.w.me, { x: T.tale.job.car.x, z: T.tale.job.car.z + 2.2 });
  await frames(2);
  await hold(3);
  out.padBoards = !!T.w.me.car;
  const from = T.w.me.car.x;
  await hold(7, 900);
  out.padDrives = Math.abs(T.w.me.car.x - from) > 1;
  out.told = await until(() => $('live').textContent.length > 3);
  key('i', 'KeyI');
  T.tick(2);
  await wait(250);
  out.info = $('alert').textContent.length > 10;
  key('Escape');
  await until(() => T.state === 'paused');
  await wait(100);
  out.pauseFocus = document.activeElement.closest('#paused') !== null;
  if (cut().length) errs.push(`pause cut off: ${cut()}`);
  return JSON.stringify({ ok: !errs.length && Object.values(out).every(Boolean), out, lang: document.documentElement.lang, errs });
};
