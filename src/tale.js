// ---- The story on screen: phones, cards, the arrow, what to do now, saving and the endings --------
// The rules are in story.js. While a card is open the city waits, so there is time to read it.
let tale = newStory();
let spots;
let card = null;
let after = [];
let ringIn = 0;
let radioIn = 0;
let radioSays = '';
let arrow;
let beams = [];
let fresh_ = false;
let lastCount = 0;
let saidTodo = '';
let newIn = 0;
let leftWas = 0;
let sure = false;
const kept = () => (FIXED_SEED ? null : saved.get('state', null));
function keepTale() {
  if (FIXED_SEED) return;
  const { done, respect, late, won, tries } = tale;
  saved.set('state', { done, respect, late, won, tries, odds: world.odds, money: world.money });
}

function openTale() {
  const old = fresh_ ? null : kept();
  fresh_ = false;
  tale = newStory();
  card = null;
  after = [];
  radioIn = 0;
  saidTodo = '';
  $('card').hidden = true;
  put_('radio', '');
  if (old) {
    const { odds, money, ...story } = old;
    Object.assign(tale, story, { job: null, end: null });
    world.odds = odds;
    world.money = money;
  }
}

// A drawing painted on the ground.
function decal(at, wide, deep, paint) {
  const cv = document.createElement('canvas');
  cv.width = wide * 32;
  cv.height = deep * 32;
  paint(cv.getContext('2d'), cv.width, cv.height);
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(wide, deep).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.9 }),
  );
  m.position.set(at.x, 0.05, at.z);
  m.receiveShadow = true;
  scene.add(m);
}

function buildTale() {
  spots = places(world.city);
  for (const s of world.sprays)
    decal(s, 8, 4, (c, a, b) => {
      ['red', 'yellow', 'green', 'blue', 'magenta'].forEach((k, n) => {
        c.fillStyle = PALETTE[k];
        c.fillRect((a * n) / 5, 0, a / 5 + 1, b);
      });
      c.fillStyle = css(GROUND.tar);
      c.fillRect(8, 8, a - 16, b - 16);
      c.fillStyle = css(GROUND.line);
      c.beginPath();
      c.moveTo(a / 2, 18);
      c.quadraticCurveTo(a / 2 + 34, b * 0.62, a / 2, b - 20);
      c.quadraticCurveTo(a / 2 - 34, b * 0.62, a / 2, 18);
      c.fill();
    });
  decal(spots.yard, 6, 6, (c, a, b) => {
    c.fillStyle = '#1c1c1c';
    c.fillRect(0, 0, a, b);
    c.strokeStyle = PALETTE.yellow;
    c.lineWidth = 14;
    for (let k = -b; k < a; k += 40) {
      c.beginPath();
      c.moveTo(k, b);
      c.lineTo(k + b, 0);
      c.stroke();
    }
    c.fillStyle = css(GROUND.tar);
    c.fillRect(20, 20, a - 40, b - 40);
  });
  // Phone boxes: a red frame with a lit pane, one for each caller.
  const frame = std(mix(PALETTE.red, '#7a0008', 0.25));
  const pane = new THREE.MeshBasicMaterial({ color: mix(PALETTE.yellow, '#ffffff', 0.55), transparent: true, opacity: 0.8 });
  for (const name of new Set(Object.values(RINGS))) {
    const booth = new THREE.Group();
    const bit = (m, y, a, b, c) => {
      const mesh = new THREE.Mesh(BOX, m);
      mesh.position.y = y;
      mesh.scale.set(a, b, c);
      mesh.castShadow = true;
      booth.add(mesh);
    };
    bit(frame, 0.12, 1.5, 0.24, 1.5);
    bit(pane, 1.4, 1.1, 2.3, 1.1);
    bit(frame, 2.75, 1.5, 0.35, 1.5);
    for (const x of [-0.62, 0.62])
      for (const z of [-0.62, 0.62]) {
        const mesh = new THREE.Mesh(BOX, frame);
        mesh.scale.set(0.18, 2.6, 0.18);
        mesh.position.set(x, 1.4, z);
        mesh.castShadow = true;
        booth.add(mesh);
      }
    booth.position.set(spots[name].x + 1.3, 0, spots[name].z + 1.3);
    scene.add(booth);
  }
  const shape = new THREE.Shape();
  shape.moveTo(1.5, 0);
  shape.lineTo(-0.7, 1.05);
  shape.lineTo(-0.2, 0);
  shape.lineTo(-0.7, -1.05);
  shape.closePath();
  arrow = new THREE.Group();
  const flat = (size, color, y) => {
    const m = new THREE.Mesh(
      new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }),
    );
    m.scale.setScalar(size);
    m.renderOrder = 9 + y;
    arrow.add(m);
  };
  flat(1.35, BG, 0);
  flat(1, PALETTE.yellow, 1);
  scene.add(arrow);
  const tube = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true);
  for (let k = 0; k < 8; k++) {
    const m = new THREE.Mesh(
      tube,
      new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
    );
    m.visible = false;
    scene.add(m);
    beams.push(m);
  }
}

function openCard(name, who, text, then, note = '') {
  card = { age: 0, then };
  put_('card-name', name);
  put_('card-who', who);
  put_('card-text', text);
  put_('card-note', note);
  $('card').hidden = false;
  $('herald').className = '';
  urge(sentences([name, who ? say('says', { who, text }) : text, note], LANG));
}

function closeCard() {
  const { then } = card;
  card = null;
  $('card').hidden = true;
  sound(700, 0.05, 'triangle', 500, 0.08);
  then?.();
}

const clock_ = s => `${Math.floor(s / 60)}:${String(Math.ceil(s) % 60 === 0 && s % 60 ? 59 : Math.floor(s % 60)).padStart(2, '0')}`;
// How many are still to go, where a step has several: knocks, patients, corners, people to bring down.
function toGo() {
  const { job } = tale;
  const step = job && JOBS.find(j => j.id === job.id).steps[job.step];
  if (!step) return 0;
  return (
    {
      crash: step.n - job.got,
      rounds: step.at?.length - job.seen.length,
      race: step.at?.length - job.got,
      fight: job.cast.filter(p => p.state !== 'dead').length,
    }[step.do] ?? 0
  );
}

const todo = () => (tale.job ? say(`s_${tale.job.id}${tale.job.step}`) : nextJob(tale) ? say('ringing') : '');
const byPhone = reach =>
  !tale.job &&
  !tale.end &&
  !world.me.down &&
  nextJob(tale) &&
  Math.hypot(spotOf(world).x - targets(world, tale, spots)[0].x, spotOf(world).z - targets(world, tale, spots)[0].z) < reach;
const phone = () => !world.me.car && byPhone(3);
// At the wheel: what to do at a phone, or on a spot that is driven over too fast.
function wheelTip() {
  if (!world.me.car) return '';
  if (byPhone(10)) return 'tipOut';
  const { job } = tale;
  const step = job && JOBS.find(j => j.id === job.id).steps[job.step];
  return step &&
    ['go', 'rounds'].includes(step.do) &&
    speedOf(world.me.car) >= 6 &&
    targets(world, tale, spots).some(q => q !== job.car && Math.hypot(q.x - world.me.car.x, q.z - world.me.car.z) < 13)
    ? 'tipStop'
    : '';
}

function ending() {
  const lines = [say(`t_${tale.end}`)];
  if (tale.end === 'settle') lines.push(say(tale.respect.magpies >= 0 ? 'ines' : 'noInes'));
  lines.push(say(tale.late ? 'wasLate' : 'wasQuick'));
  score = world.money;
  saved.remove('state');
  beginScene();
  endRound(true, { title: say(`e_${tale.end}`), detail: lines.join('\n') });
  urge(sentences([say(`e_${tale.end}`), ...lines], LANG));
}

function showTale(event) {
  if (event.what === 'job') {
    const name = say(`j_${event.id}`);
    log('info', 'job', event.id);
    openCard(name, say(event.by), say(`b_${event.id}`), null, easing(tale) ? say('shortened') : '');
  }
  if (event.what === 'step' && !card) {
    sound(620, 0.09, 'triangle', 930, 0.12);
  }
  if (event.what === 'stop') {
    if (event.left) {
      herald(say('stops', { n: event.left }));
      tell(say('stops', { n: event.left }));
    }
    sound(740, 0.12, 'triangle', 1100, 0.16);
  }
  if (event.what === 'crushed') {
    herald(say('crushed'), 3);
    tell(say('crushed'));
    noise(0.8, 0.6, 300);
    if (!calm()) shake = 0.4;
  }
  if (event.what === 'spray') {
    herald(say('sprayed'), 3);
    tell(say('sprayed'));
    noise(0.6, 0.25, 5000);
  }
  if (event.what === 'failed') {
    log('info', 'failed', { id: event.id, why: event.why });
    const text = say('failed', { why: say(`f_${event.why}`) });
    herald(text, 4);
    tell(text);
    sound(300, 0.5, 'sawtooth', 90, 0.12);
    keepTale();
  }
  if (event.what === 'done') {
    log('info', 'done', { id: event.id, odds: world.odds, money: world.money });
    [523, 659, 784].forEach((f, k) => setTimeout(() => sound(f, 0.25, 'triangle', f, 0.14), k * 110));
    score = world.money;
    keepTale();
    openCard(
      say('done', { job: say(`j_${event.id}`) }),
      '',
      say(`d_${event.id}`),
      tale.end
        ? ending
        : () => {
            radioSays = say(`r_${event.id}`);
            radioIn = 2.5;
            tell(say('odds', { n: world.odds }));
          },
    );
  }
  if (event.what === 'down') {
    keepTale();
    tell(say('settled'));
    put_('radio', say('settled'));
    radioIn = 5;
  }
  if (event.what === 'awake') keepTale();
  if (event.what === 'home') {
    herald(say('walked'), 3);
    tell(say('walked'));
    eye.x = world.me.x;
    eye.z = world.me.z;
  }
}

// On the pause screen: give up the job, or walk home between two jobs. It takes a second press.
const wayOut = () => (card || world.me.down || tale.end ? '' : tale.job ? 'giveUp' : 'walkHome');
function takeWayOut() {
  const key = wayOut();
  if (!key) return;
  if (!sure) {
    sure = true;
    showWayOut();
    urge(spoken(`${key}Sure`));
    return;
  }
  if (key === 'giveUp') fail(world, tale, 'quit');
  else walkHome(world, tale, spots);
  show('playing');
}

function showWayOut() {
  const key = wayOut();
  $('way-out').hidden = !key;
  if (key) {
    const text = sure ? `${key}Sure` : key;
    if ($('way-out').dataset.text !== text) {
      $('way-out').dataset.text = text;
      fill($('way-out'), text);
    }
  }
}

function pausedInput(code) {
  if (code === 'g') takeWayOut();
}

$('way-out').onclick = takeWayOut;
// One step of the story. Returns true while a card holds the city still.
function tellTale(dt) {
  if (card) {
    card.age += dt;
    if (card.age > 0.4 && (wasPressed('action') || wasPressed('door') || wasPressed('fire') || wasClicked(0))) closeCard();
    return true;
  }
  if (radioIn > 0) {
    radioIn -= dt;
    if (radioIn <= 0) {
      if ($('radio').textContent) {
        put_('radio', '');
        radioIn = 0;
      } else {
        put_('radio', radioSays);
        tell(radioSays);
        radioIn = 9;
        noise(0.25, 0.08, 3000);
      }
    }
  }
  if (!tale.job && nextJob(tale) && (ringIn -= dt) <= 0) {
    ringIn = 2.6;
    const v = near_(targets(world, tale, spots)[0], 90);
    if (v > 0)
      for (let k = 0; k < 8; k++) setTimeout(() => sound(k % 2 ? 1150 : 920, 0.05, 'triangle', k % 2 ? 1150 : 920, 0.1 * v), k * 55);
  }
  const left = tale.job?.left;
  if (left && left < 10 && Math.ceil(left) !== lastCount) {
    lastCount = Math.ceil(left);
    sound(880, 0.05, 'square', 880, 0.06);
  }
  return false;
}

function drawTale(dt) {
  const list = card || scene_ || state === 'over' || state === 'won' ? [] : targets(world, tale, spots);
  const at = spotOf(world);
  const { job } = tale;
  const doing = todo();
  const left = toGo();
  const crash = job && JOBS.find(j => j.id === job.id).steps[job.step]?.do === 'crash';
  if (state === 'playing' && !card && doing !== saidTodo) {
    if (saidTodo) newIn = 1.5;
    saidTodo = doing;
    tell(doing);
  }
  newIn = Math.max(0, newIn - dt);
  $('todo').classList.toggle('new', newIn > 0);
  if (crash && left && left < leftWas) {
    herald(say('stops', { n: left }));
    tell(say('stops', { n: left }));
  }
  leftWas = left;
  put_('todo-left', left ? say('stops', { n: left }) : '');
  put_('todo-text', doing);
  $('todo').hidden = !doing;
  put_('todo-time', job?.left != null ? clock_(job.left) : '');
  $('todo-time').classList.toggle('late', job?.left != null && job.left < 10);
  if (state !== 'paused') sure = false;
  showWayOut();
  if (state === 'paused') put_('standing', say('respect', { list: FACTIONS.map(f => `${say(f)} ${tale.respect[f]}`).join(' · ') }));
  beams.forEach((m, k) => {
    const o = list[k];
    m.visible = !!o;
    if (!o) return;
    const live = o.state !== undefined || o.kind !== undefined;
    const r = live ? 2.6 : 2.2;
    const up = calm() ? 0 : Math.sin(world.time * 3 + k) * 0.25;
    m.position.set(o.x, (live ? 1.6 : 3) + up * 0.4, o.z);
    m.scale.set(r, live ? 3.2 : 6, r);
    m.material.color.set(o.foe ? PALETTE.red : PALETTE.yellow);
    m.material.opacity = 0.3 + up * 0.2;
  });
  const to = list.slice().sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0];
  const far = to ? Math.hypot(to.x - at.x, to.z - at.z) : 0;
  arrow.visible = far > 9;
  if (arrow.visible) {
    const a = Math.atan2(to.z - at.z, to.x - at.x);
    const r = world.me.car ? 5.5 : 3.6;
    arrow.position.set(at.x + Math.cos(a) * r, 2.2, at.z + Math.sin(a) * r);
    arrow.rotation.y = -a;
  }
  return list;
}

function screenInput(code) {
  if (state === 'title' && code === 'n') {
    fresh_ = true;
    startRound();
    return true;
  }
  return false;
}

function dressTitle() {
  const old = kept();
  $('begin').hidden = !!old;
  $('resume').hidden = $('fresh').hidden = $('progress').hidden = !old;
  if (old) put_('progress', say('progress', { n: old.done.length, all: JOBS.length, odds: say('odds', { n: old.odds }) }));
}

$('card').onclick = () => {
  if (card?.age > 0.4) closeCard();
};

$('fresh').onclick = () => {
  fresh_ = true;
  startRound();
};
