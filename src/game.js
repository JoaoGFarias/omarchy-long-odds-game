// ---- Drawing, sound and input. What happens is decided in world.js; this shows it. ----------------
const DARK = PALETTE.mode === 'dark';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);
const BG = PALETTE.background;
const FG = PALETTE.foreground;
const C_ = {
  tar: mix(BG, FG, DARK ? 0.1 : 0.42),
  slab: mix(BG, FG, DARK ? 0.3 : 0.2),
  line: mix(BG, FG, DARK ? 0.75 : 0.02),
  grass: mix(PALETTE.green, BG, DARK ? 0.62 : 0.42),
  sea: mix(PALETTE.blue, BG, DARK ? 0.62 : 0.35),
  yard: mix(PALETTE.orange, BG, DARK ? 0.72 : 0.5),
};

const css = c => `#${c.getHexString()}`;
const PAINTS = ['red', 'blue', 'green', 'yellow', 'cyan', 'magenta', 'orange'].map(k =>
  mix(PALETTE[k], DARK ? '#ffffff' : '#000000', 0.06),
);
const CLOTHES = [mix(FG, PALETTE.blue, 0.5), mix(BG, FG, 0.35), mix(PALETTE.orange, FG, 0.2), mix(PALETTE.magenta, FG, 0.45)];
const SKINS = ['#f0c8a4', '#d29b72', '#9a6545', '#5f3d2a'];
let w = null;
let town = null;
let carViews = new Map();
let folk;
let blots;
let crateViews;
let shotViews;
let sparks = [];
let rings = [];
let eye = { x: 0, z: 0, high: 78 };
let mapBase;
let told = 0;
let hood;
let meMark;
const M4 = new THREE.Matrix4();
const Q4 = new THREE.Quaternion();
const V3 = new THREE.Vector3();
const S3 = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const TINT = new THREE.Color();
const hide = new THREE.Matrix4().makeScale(0, 0, 0);
const place = (x, y, z, turn = 0, sx = 1, sy = sx, sz = sx) =>
  M4.compose(V3.set(x, y, z), Q4.setFromAxisAngle(UP, -turn), S3.set(sx, sy, sz));
const std = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...more });

// The ground, painted once: tar, kerbs, lines, crossings, grass and water.
function groundPicture(city) {
  const P = 20;
  const cv = document.createElement('canvas');
  const c = cv.getContext('2d');
  cv.width = W * P;
  cv.height = H * P;
  const luck = dice(99);
  const paint = [C_.sea, C_.tar, C_.slab, C_.slab, C_.grass, C_.yard].map(css);
  for (let r = 0; r < H; r++)
    for (let k = 0; k < W; k++) {
      const t = city.tiles[r * W + k];
      c.fillStyle = paint[t];
      c.fillRect(k * P, r * P, P, P);
      if (t === PAVEMENT || t === BUILDING) {
        c.strokeStyle = css(mix(C_.slab, BG, 0.22));
        c.lineWidth = 1;
        for (const d of [0, P / 2]) {
          c.strokeRect(k * P + d, r * P, P / 2, P / 2);
          c.strokeRect(k * P + d, r * P + P / 2, P / 2, P / 2);
        }
      } else
        for (let n = 0; n < 9; n++) {
          c.fillStyle = css(mix(t === ROAD ? C_.tar : t === PARK ? C_.grass : t === YARD ? C_.yard : C_.sea, luck(2) ? FG : BG, 0.09));
          c.fillRect(k * P + luck(P), r * P + luck(P), 1 + luck(t === WATER ? 7 : 2), 1 + luck(2));
        }
    }
  const line = css(C_.line);
  c.fillStyle = line;
  for (let n = 0; n < city.xs.length * city.ys.length; n++)
    for (const way of [0, 1]) {
      const m = onward(city, n, way);
      if (m < 0) continue;
      const a = crossing(city, n);
      const b = crossing(city, m);
      const k = P / TILE;
      const long = (Math.abs(a.x - b.x) + Math.abs(a.z - b.z)) * k;
      c.save();
      c.translate(a.x * k, a.z * k);
      if (way) c.rotate(Math.PI / 2);
      c.globalAlpha = 0.75;
      for (let d = 2.1 * P; d < long - 2.1 * P; d += 18) c.fillRect(d, -1, 10, 2);
      c.globalAlpha = 0.6;
      for (const d of [1.15 * P, long - 1.75 * P])
        for (let s = (-1.8 * P) / 2 - 1; s < (1.8 * P) / 2; s += 7) c.fillRect(d, s, 0.6 * P, 3.4);
      c.restore();
    }
  c.globalAlpha = 1;
  c.strokeStyle = css(mix(C_.slab, FG, 0.35));
  c.lineWidth = 2; // kerbs
  for (let r = 1; r < H - 1; r++)
    for (let k = 1; k < W - 1; k++)
      if (city.tiles[r * W + k] === ROAD) {
        c.beginPath();
        if (city.tiles[r * W + k - 1] !== ROAD) {
          c.moveTo(k * P, r * P);
          c.lineTo(k * P, r * P + P);
        }
        if (city.tiles[r * W + k + 1] !== ROAD) {
          c.moveTo(k * P + P, r * P);
          c.lineTo(k * P + P, r * P + P);
        }
        if (city.tiles[r * W - W + k] !== ROAD) {
          c.moveTo(k * P, r * P);
          c.lineTo(k * P + P, r * P);
        }
        if (city.tiles[r * W + W + k] !== ROAD) {
          c.moveTo(k * P, r * P + P);
          c.lineTo(k * P + P, r * P + P);
        }
        c.stroke();
      }
  return cv;
}

function buildTown(city) {
  if (town) {
    scene.remove(town);
    town.traverse(o => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.emissiveMap?.dispose();
    });
  }
  town = new THREE.Group();
  scene.add(town);
  const pic = groundPicture(city);
  const tex = new THREE.CanvasTexture(pic);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  mapBase = pic;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(W * TILE, H * TILE).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }),
  );
  ground.position.set((W * TILE) / 2, 0, (H * TILE) / 2);
  ground.receiveShadow = true;
  town.add(ground);
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(W * TILE + 400, H * TILE + 400).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: C_.sea, roughness: 0.95 }),
  );
  sea.position.set((W * TILE) / 2, -0.3, (H * TILE) / 2);
  town.add(sea);
  // Walls with lit windows, all houses in one shape; roofs with a rim, a hut and some pipes.
  const cv = document.createElement('canvas');
  const lit = document.createElement('canvas');
  for (const q of [cv, lit]) {
    q.width = q.height = 64;
  }
  const a = cv.getContext('2d');
  const b = lit.getContext('2d');
  a.fillStyle = '#ffffff';
  a.fillRect(0, 0, 64, 64);
  b.fillStyle = '#000';
  b.fillRect(0, 0, 64, 64);
  for (let k = 0; k < 4; k++) {
    const x = 6 + (k % 2) * 32;
    const y = 8 + (k >> 1) * 32;
    a.fillStyle = '#48505f';
    a.fillRect(x, y, 20, 17);
    if (k !== 1) {
      b.fillStyle = k ? '#8a6a30' : '#ffd27a';
      b.fillRect(x, y, 20, 17);
    }
  }
  const wrap = q => {
    const t = new THREE.CanvasTexture(q);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const pos = [];
  const nor = [];
  const uv = [];
  const col = [];
  const roofs = [];
  const tops = [mix(FG, PALETTE.red, 0.45), mix(FG, PALETTE.blue, 0.45), mix(FG, PALETTE.yellow, 0.35), mix(FG, BG, 0.35)].map(c =>
    c.lerp(new THREE.Color(BG), DARK ? 0.45 : 0.15),
  );
  for (const h of city.buildings) {
    const x0 = h.x * TILE + 0.3;
    const z0 = h.y * TILE + 0.3;
    const x1 = (h.x + h.w) * TILE - 0.3;
    const z1 = (h.y + h.h) * TILE - 0.3;
    const up = 1.5 + h.tall * 1.5;
    const c = tops[h.look];
    h.up = up;
    for (const [ax, az, bx, bz, nx, nz] of [
      [x0, z1, x1, z1, 0, 1],
      [x1, z1, x1, z0, 1, 0],
      [x1, z0, x0, z0, 0, -1],
      [x0, z0, x0, z1, -1, 0],
    ]) {
      const long = Math.round(Math.hypot(bx - ax, bz - az) / 4);
      const t = Math.max(1, Math.round(up / 4));
      for (const [x, y, z, u, v] of [
        [ax, 0, az, 0, 0],
        [bx, 0, bz, long, 0],
        [bx, up, bz, long, t],
        [ax, 0, az, 0, 0],
        [bx, up, bz, long, t],
        [ax, up, az, 0, t],
      ]) {
        pos.push(x, y, z);
        nor.push(nx, 0, nz);
        uv.push(u, v);
        col.push(c.r, c.g, c.b);
      }
    }
    roofs.push(
      [(x0 + x1) / 2, up, (z0 + z1) / 2, x1 - x0, 0.3, z1 - z0, c, 1],
      [(x0 + x1) / 2, up + 0.25, (z0 + z1) / 2, x1 - x0 - 0.8, 0.3, z1 - z0 - 0.8, c, 0.72],
    );
    if (h.w > 2 && h.h > 1) roofs.push([x0 + 2.6, up + 1, z0 + 2.4, 2.4, 1.6, 2, c, 1.15]);
    if (h.w * h.h > 7) for (const d of [0, 1.6]) roofs.push([x1 - 2 - d, up + 0.7, z1 - 2.2, 1.1, 0.9, 1.6, c, 0.95]);
  }
  const walls = new THREE.BufferGeometry();
  for (const [k, list, n] of [
    ['position', pos, 3],
    ['normal', nor, 3],
    ['uv', uv, 2],
    ['color', col, 3],
  ])
    walls.setAttribute(k, new THREE.Float32BufferAttribute(list, n));
  const wallsMesh = new THREE.Mesh(
    walls,
    new THREE.MeshStandardMaterial({
      map: wrap(cv),
      emissiveMap: wrap(lit),
      emissive: '#ffffff',
      emissiveIntensity: DARK ? 0.7 : 0,
      vertexColors: true,
      roughness: 0.9,
    }),
  );
  wallsMesh.castShadow = wallsMesh.receiveShadow = true;
  town.add(wallsMesh);
  const many = (geometry, material, list, cast = true) => {
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length));
    mesh.count = list.length;
    list.forEach(([x, y, z, sx, sy, sz, color, k = 1], n) => {
      mesh.setMatrixAt(n, place(x, y, z, 0, sx, sy, sz));
      mesh.setColorAt(n, TINT.copy(color).multiplyScalar(k));
    });
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    town.add(mesh);
    return mesh;
  };
  const box = new THREE.BoxGeometry(1, 1, 1);
  many(box, std('#ffffff'), roofs);
  const trees = [];
  const trunks = [];
  const luck = dice(5);
  const leaf = [mix(PALETTE.green, BG, 0.25), mix(PALETTE.green, PALETTE.yellow, 0.25), mix(PALETTE.green, BG, 0.4)];
  const lamps = [];
  const glows = [];
  for (const q of city.blocks)
    if (q.kind === PARK)
      for (let k = 0; k < (q.w * q.h) / 2.4; k++) {
        const x = (q.x + 0.4 + luck(q.w * 10 - 8) / 10) * TILE;
        const z = (q.y + 0.4 + luck(q.h * 10 - 8) / 10) * TILE;
        const s = 2 + luck(16) / 10;
        trees.push([x, 3.2, z, s, s, s, leaf[luck(3)]], [x + 0.7, 4.3, z - 0.5, s * 0.62, s * 0.62, s * 0.62, leaf[luck(3)], 1.15]);
        trunks.push([x, 1, z, 0.35, 2.4, 0.35, mix(PALETTE.orange, BG, 0.6)]);
      }
  for (const x of city.xs)
    for (const z of city.ys)
      if (tileAt(city, (x - 0.5) * TILE, (z - 0.5) * TILE) === PAVEMENT) {
        const a_ = (x - 0.25) * TILE;
        const b_ = (z - 0.25) * TILE;
        lamps.push([a_, 2.4, b_, 0.18, 4.8, 0.18, mix(BG, FG, 0.5)], [a_ + 0.7, 4.8, b_ + 0.7, 1.3, 0.14, 0.3, mix(BG, FG, 0.5)]);
        glows.push([a_ + 1.2, 4.65, b_ + 1.1, 0.5, 0.16, 0.5, new THREE.Color('#ffe2a0')]);
      }
  many(new THREE.IcosahedronGeometry(1, 1), std('#ffffff', { flatShading: true }), trees);
  many(box, std('#ffffff'), trunks);
  many(box, std('#ffffff'), lamps);
  many(box, new THREE.MeshBasicMaterial({ color: DARK ? '#ffffff' : '#c8b890' }), glows, false);
}

// ---- Cars: the painted shell, and everything else on it ------------------------------------------
const SHAPES_ = {};
function carShape(kind) {
  if (SHAPES_[kind]) return SHAPES_[kind];
  const { long: L, wide: B } = CARS[kind];
  const boxy = ['van', 'ambulance', 'lorry'].includes(kind);
  const low = kind === 'racer';
  const paint = new THREE.Group();
  const rest = new THREE.Group();
  const P = new THREE.MeshBasicMaterial();
  const glass = new THREE.MeshBasicMaterial();
  const dark = new THREE.MeshBasicMaterial();
  const lamp = new THREE.MeshBasicMaterial();
  const tail = new THREE.MeshBasicMaterial();
  const slab = (group, m, x, y, z, l, h, b, taper = 1) => {
    const g = new THREE.BoxGeometry(l, h, b);
    const p = g.attributes.position;
    if (taper !== 1)
      for (let i = 0; i < p.count; i++)
        if (p.getY(i) > 0) {
          p.setX(i, p.getX(i) * taper);
          p.setZ(i, (p.getZ(i) * (taper + 1)) / 2);
        }
    g.computeVertexNormals();
    const q = new THREE.Mesh(g, m);
    q.position.set(x, y, z);
    group.add(q);
  };
  const deck = low ? 0.62 : 0.78;
  slab(paint, P, 0, deck / 2 + 0.22, 0, L, deck - 0.2, B, 0.95);
  if (kind === 'lorry') {
    slab(paint, P, L / 2 - 0.95, 1.3, 0, 1.7, 1.5, B * 0.94, 0.92);
    slab(rest, dark, -0.95, 1.5, 0, L - 2.2, 1.9, B);
    slab(rest, glass, L / 2 - 0.35, 1.6, 0, 0.5, 0.7, B * 0.86);
  } else if (boxy) {
    slab(paint, P, -0.35, 1.35, 0, L - 1, 1.3, B * 0.96, 0.96);
    slab(rest, glass, L / 2 - 0.9, 1.35, 0, 0.75, 0.7, B * 0.88, 0.8);
  } else {
    slab(rest, glass, -0.25, deck + 0.42, 0, L * 0.52, 0.55, B * 0.88, 0.76);
    slab(paint, P, -0.28, deck + 0.71, 0, L * 0.34, 0.07, B * 0.74);
  }
  for (const x of [L * 0.31, -L * 0.31]) for (const s of [-1, 1]) slab(rest, dark, x, 0.32, s * (B / 2 - 0.08), 0.68, 0.64, 0.24);
  for (const s of [-1, 1]) {
    slab(rest, lamp, L / 2 - 0.02, 0.6, s * B * 0.34, 0.14, 0.18, 0.4);
    slab(rest, tail, -L / 2 + 0.02, 0.62, s * B * 0.34, 0.12, 0.16, 0.4);
  }
  if (low) slab(paint, P, -L / 2 + 0.25, 1, 0, 0.4, 0.08, B * 0.9);
  if (kind === 'taxi') slab(rest, lamp, -0.28, deck + 0.86, 0, 0.4, 0.22, 0.8);
  if (kind === 'ambulance') {
    slab(rest, tail, -0.6, 2.03, 0, 1.7, 0.05, 0.45);
    slab(rest, tail, -0.6, 2.03, 0, 0.45, 0.05, 1.7);
  }
  if (kind === 'police') slab(rest, dark, L * 0.36, deck + 0.02, 0, L * 0.22, 0.06, B * 0.9);
  for (const g of [paint, rest]) fuse(g);
  return (SHAPES_[kind] = {
    paint: paint.children[0].geometry,
    rest: rest.children.map(m => [m.geometry, [glass, dark, lamp, tail].indexOf(m.material)]),
  });
}

let paints;
let bits;
let scorched;
function carView(car, n) {
  const { paint, rest } = carShape(car.kind);
  const g = new THREE.Group();
  const fixed = { taxi: 3, ambulance: 7, police: 8 }[car.kind];
  const shell = new THREE.Mesh(paint, paints[fixed ?? n % 7]);
  shell.castShadow = true;
  g.add(shell);
  for (const [geometry, k] of rest) {
    const m = new THREE.Mesh(geometry, bits[k]);
    m.castShadow = k === 1;
    g.add(m);
  }
  if (car.kind === 'police') {
    g.siren = [-1, 1].map(s => {
      const m = new THREE.Mesh(BOX, new THREE.MeshBasicMaterial({ color: s < 0 ? PALETTE.red : PALETTE.blue }));
      m.scale.set(0.4, 0.2, 0.55);
      m.position.set(-0.25, 1.62, s * 0.35);
      g.add(m);
      return m;
    });
  }
  scene.add(g);
  return g;
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CROWD = 90;
const PARTS = 7;
function build() {
  scene.fog = null;
  camera.fov = 42;
  camera.near = 1;
  camera.far = 220;
  camera.updateProjectionMatrix();
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 50, bottom: -50, near: 1, far: 160 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.04;
  scene.add(sun.target);
  paints = [...PAINTS, new THREE.Color('#f2f2ee'), mix(FG, '#ffffff', 0.5)].map(c => std(c, { roughness: 0.35, metalness: 0.15 }));
  scorched = std('#1b1715');
  bits = [
    std(mix(BG, PALETTE.blue, 0.25), { roughness: 0.15, metalness: 0.4 }),
    std('#17181c'),
    new THREE.MeshBasicMaterial({ color: '#fff2c8' }),
    new THREE.MeshBasicMaterial({ color: mix(PALETTE.red, '#ff0000', 0.4) }),
  ];
  const many = (geometry, material, n) => {
    const m = new THREE.InstancedMesh(geometry, material, n);
    m.frustumCulled = false;
    m.castShadow = true;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) {
      m.setMatrixAt(i, hide);
      m.setColorAt(i, TINT.set('#ffffff'));
    }
    scene.add(m);
    return m;
  };
  folk = many(new THREE.SphereGeometry(0.5, 14, 10), std('#ffffff'), CROWD * PARTS);
  blots = many(
    new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3, transparent: true, opacity: 0.85, depthWrite: false }),
    80 * 5,
  );
  blots.castShadow = false;
  crateViews = many(new THREE.BoxGeometry(1, 1, 1), std('#ffffff'), 24 * 2);
  shotViews = many(new THREE.BoxGeometry(1.1, 0.07, 0.07), new THREE.MeshBasicMaterial({ color: '#fff0b0' }), 60);
  shotViews.castShadow = false;
  hood = many(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }),
    260,
  );
  hood.castShadow = false;
  meMark = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.05, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: PALETTE.accent, transparent: true, opacity: 0.9 }),
  );
  scene.add(meMark);
  buildGlow(0.3, 0.86);
  $('stars').innerHTML = '<b></b>'.repeat(6);
  w = newWorld(TOWN);
  buildTown(w.city);
  buildTale();
  dressTitle();
  eye.x = w.me.x;
  eye.z = w.me.z;
}

function resized() {
  fitPixels();
}

function reset() {
  w = newWorld(TOWN);
  if (!FIXED_SEED) w.roll = dice(1 + Math.floor(random() * 1e9));
  openTale();
  for (const v of carViews.values()) scene.remove(v);
  carViews.clear();
  sparks = [];
  rings = [];
  score = w.money;
  pain = 0;
  eye.x = w.me.x;
  eye.z = w.me.z;
}

function herald(text, seconds = 1.8) {
  $('herald').textContent = text;
  $('herald').className = 'show';
  clearTimeout(herald.timer);
  herald.timer = setTimeout(() => {
    $('herald').className = '';
  }, seconds * 1000);
}

const near_ = (e, reach = 60) => clamp(1 - Math.hypot(e.x - spotOf(w).x, e.z - spotOf(w).z) / reach, 0, 1);
function burst(x, y, z, n, color, speed, life, size) {
  for (let k = 0; k < n && sparks.length < 260; k++) {
    const a = Math.random() * 6.28;
    const s = speed * (0.3 + Math.random());
    sparks.push({
      x,
      y,
      z,
      vx: Math.cos(a) * s,
      vy: speed * Math.random() * 0.9,
      vz: Math.sin(a) * s,
      t: 0,
      life: life * (0.6 + Math.random() * 0.7),
      color,
      size,
    });
  }
}

function show_(e) {
  showTale(e);
  const v = near_(e);
  const red = mix(PALETTE.red, '#a00000', 0.55);
  if (e.what === 'earn') {
    score = w.money;
    const d = document.createElement('div');
    d.className = 'pay';
    d.textContent = `+${e.much}`;
    const p = V3.set(e.x, 2, e.z).project(camera);
    d.style.left = `${(p.x + 1) * 50}%`;
    d.style.top = `${(1 - p.y) * 50}%`;
    document.body.append(d);
    setTimeout(() => d.remove(), 900);
  }
  if (e.what === 'dead') {
    burst(e.x, 0.8, e.z, 14, red, 5, 0.6, 0.16);
    noise(0.12, 0.3 * v, 420);
    if (e.how === 'car') crySound(e, true);
  }
  if (e.what === 'hit' || e.what === 'thump') {
    burst(e.x, 1, e.z, 5, red, 3, 0.4, 0.12);
    noise(0.07, 0.25 * v, 500);
    if (e.what === 'thump') crySound(e, false);
  }
  if (e.what === 'clang' || e.what === 'chip') {
    burst(e.x, 1, e.z, 4, new THREE.Color('#ffe9a8'), 5, 0.25, 0.08);
    sound(900, 0.04, 'square', 500, 0.05 * v);
  }
  if (e.what === 'crash') {
    burst(e.x, 0.8, e.z, Math.min(16, e.hard), new THREE.Color('#ffd98a'), 6, 0.35, 0.1);
    crashSound(e);
    if (e.mine && !calm()) shake = Math.min(0.6, e.hard / 40);
  }
  if (e.what === 'shot') {
    noise(e.gun === 'scatter' ? 0.2 : 0.07, 0.3 * v, e.gun === 'scatter' ? 700 : 1600);
  }
  if (e.what === 'blast') {
    rings.push({ x: e.x, z: e.z, t: 0 });
    burst(e.x, 1, e.z, 46, new THREE.Color('#ffb347'), 13, 0.7, 0.55);
    burst(e.x, 1.5, e.z, 26, new THREE.Color('#4a4038'), 6, 1.6, 0.9);
    noise(0.9, 0.9 * v, 240);
    if (!calm()) shake = 0.9 * v;
  }
  if (e.what === 'ouch') {
    pain = Math.min(1, pain + e.much / 25);
    if (e.much > 3) noise(0.09, 0.2, 260);
  }
  if (e.what === 'in') {
    herald(say(e.kind));
    tell(say(e.kind));
    sound(180, 0.08, 'square', 120, 0.08);
  }
  if (e.what === 'out' || e.what === 'thrown') sound(150, 0.07, 'square', 100, 0.07);
  if (e.what === 'crate') {
    herald(say(e.kind));
    tell(say(e.kind));
    sound(520, 0.1, 'triangle', 1040, 0.16);
  }
  if (e.what === 'down') {
    herald(say(e.how), 3);
    urge(say(e.how));
    sound(220, 0.7, 'sawtooth', 60, 0.16);
  }
}

const pausesAway = () => true; // the city never stands still: it waits when the player turns to another window
let aimed = 0;
let pain = 0;
let painShown = 0;
function update(dt) {
  if (tellTale(dt)) return;
  const { me } = w;
  const dx = (isHeld('right') ? 1 : 0) - (isHeld('left') ? 1 : 0);
  const dy = (isHeld('down') ? 1 : 0) - (isHeld('up') ? 1 : 0);
  const clicked = wasClicked(0);
  if (clicked) aimed = 0.25;
  aimed = Math.max(0, aimed - dt);
  let aim = null;
  if (!me.car && aimed) {
    const p = pickPlane(1);
    if (p) aim = Math.atan2(p.z - me.z, p.x - me.x);
  }
  if (wasPressed('door')) {
    if (phone()) startJob(w, tale, spots);
    else if (!me.down && !door(w)) {
      sound(140, 0.06, 'triangle', 100, 0.1);
      const why = say(!me.car ? 'noCar' : speedOf(me.car) > 9 ? 'tooFast' : 'noRoom');
      herald(why);
      urge(why);
    }
  }
  if (wasPressed('swap')) {
    const have = Object.keys(GUNS).filter(k => me.ammo[k] > 0);
    if (have.length) {
      me.gun = have[(have.indexOf(me.gun) + 1) % have.length];
      sound(400, 0.04, 'square', 500, 0.05);
    }
  }
  if (wasPressed('info')) urge(say('stands', { hp: Math.ceil(me.hp), n: w.money, w: wanted(w), todo: todo() }));
  tick(
    w,
    me.car
      ? { gas: -dy, steer: dx, hand: isHeld('action'), shoot: isHeld('fire'), aim: null }
      : { x: dx, y: dy, shoot: isHeld('action') || isHeld('fire') || aimed > 0, aim },
    dt,
  );
  follow(w, tale, spots, dt);
  const happened = w.events.splice(0);
  for (const e of happened) show_(e);
}

function draw(dt) {
  if (!w) return;
  hearStreet(state === 'playing' && !card);
  const { me } = w;
  const at = spotOf(w);
  const fast = me.car ? speedOf(me.car) : 0;
  document.body.classList.toggle('playing', state === 'playing');
  const goals = drawTale(dt);
  const ease = (a, b, k) => THREE.MathUtils.damp(a, b, k, dt);
  const lead = me.car ? 0.75 : 0;
  eye.x = ease(eye.x, at.x + (me.car?.vx ?? 0) * lead, 3.5);
  eye.z = ease(eye.z, at.z + (me.car?.vz ?? 0) * lead * 0.8, 3.5);
  eye.high = ease(eye.high, state === 'title' ? 78 : 34 + fast * 0.75, 1.6);
  camera.position.set(eye.x, eye.high, eye.z + eye.high * 0.2);
  camera.up.set(0, 1, 0);
  camera.lookAt(eye.x, 0, eye.z);
  sun.position.set(eye.x - 26, 70, eye.z + 20);
  sun.target.position.set(eye.x, 0, eye.z);
  // Cars
  const here = new Set(w.cars);
  for (const [c, v] of carViews)
    if (!here.has(c)) {
      scene.remove(v);
      carViews.delete(c);
    }
  w.cars.forEach((c, n) => {
    let v = carViews.get(c);
    if (!v) carViews.set(c, (v = carView(c, Math.floor(c.x * 7 + c.z * 3))));
    v.position.set(c.x, 0, c.z);
    v.rotation.y = -c.angle;
    if (c.coat && v.coat !== c.coat) {
      v.coat = c.coat;
      v.children[0].material = paints[(n + c.coat * 3) % 7];
    }
    if (c.wreck && !v.burnt) {
      v.burnt = true;
      v.traverse(o => {
        if (o.isMesh) o.material = scorched;
      });
    }
    if (v.siren && !c.wreck) {
      const on = wanted(w) && Math.floor(w.time * 5) % 2;
      v.siren[0].visible = !wanted(w) || on;
      v.siren[1].visible = !wanted(w) || !on;
    }
    if (state === 'playing' && (c.burning || (c.hp < CARS[c.kind].hp * 0.35 && !c.wreck)) && Math.random() < dt * (c.burning ? 40 : 10))
      sparks.length < 230 &&
        sparks.push({
          x: c.x + Math.cos(c.angle) * 1.3,
          y: 1.1,
          z: c.z + Math.sin(c.angle) * 1.3,
          vx: Math.random() - 0.5,
          vy: 3,
          vz: Math.random() - 0.5,
          t: 0,
          life: 0.8,
          color: c.burning ? new THREE.Color('#ff9a3c') : new THREE.Color('#555555'),
          size: 0.4,
        });
  });
  // People: shoulders, head, two arms, two legs and, for pensioners, a stick
  const all =
    me.car || (me.down && me.end === 'held')
      ? w.people
      : [
          {
            ...me,
            look: 9,
            state: me.down ? 'dead' : isHeld('left') || isHeld('right') || isHeld('up') || isHeld('down') ? 'flee' : 'stand',
            mine: true,
          },
          ...w.people,
        ];
  let n = 0;
  const part = (p, f, y, s, sx, sy, sz, color) => {
    const c = Math.cos(p.angle);
    const q = Math.sin(p.angle);
    folk.setMatrixAt(n, place(p.x + c * f - q * s, y, p.z + q * f + c * s, p.angle, sx, sy, sz));
    folk.setColorAt(n++, color);
  };
  for (const p of all.slice(0, CROWD)) {
    const cloth = p.mine ? TINT_ME : p.cop ? TINT_COP : p.foe ? TINT_FOE : p.friend ? TINT_PAL : p.to ? TINT_LEG : CLOTHES[p.look];
    const skin = SKIN_[Math.abs(Math.floor(p.hp + (p.tone ??= Math.floor(Math.random() * 4)))) % 4 ? p.tone : 0];
    const old = p.look === 3;
    const swing =
      p.state === 'dead' || p.state === 'stand'
        ? 0
        : Math.sin(w.time * (p.state === 'walk' ? 7 : 14) + p.tone * 2) * (p.state === 'walk' ? 0.22 : 0.42);
    if (p.state === 'dead') {
      part(p, 0, 0.25, 0, 1.1, 0.42, 0.7, cloth);
      part(p, 0.72, 0.25, 0.05, 0.42, 0.42, 0.42, skin);
      part(p, 0.25, 0.15, 0.6, 0.7, 0.22, 0.22, cloth);
      part(p, 0.3, 0.15, -0.55, 0.3, 0.22, 0.75, cloth);
      part(p, -0.75, 0.18, 0.25, 0.9, 0.24, 0.26, TINT_LEG);
      part(p, -0.7, 0.18, -0.3, 0.85, 0.24, 0.26, TINT_LEG);
      continue;
    }
    part(p, 0, 1.2, 0, 0.55, 0.95, 0.98, cloth);
    part(p, 0.05, 1.82, 0, 0.5, 0.52, 0.48, old ? TINT_GREY : skin);
    const armed = (p.mine && me.gun) || p.cop || p.foe || p.friend;
    part(p, armed ? 0.5 : swing, 1.15, 0.5, armed ? 0.75 : 0.3, 0.3, 0.26, armed ? TINT_LEG : skin);
    part(p, -swing, 1.1, -0.5, 0.3, 0.5, 0.26, skin);
    part(p, swing * 1.1, 0.4, -0.2, 0.42, 0.75, 0.3, TINT_LEG);
    part(p, -swing * 1.1, 0.4, 0.2, 0.42, 0.75, 0.3, TINT_LEG);
    if (old) part(p, 0.55, 0.7, 0.45, 0.12, 1.4, 0.12, TINT_LEG);
  }
  for (let k = n; k < CROWD * PARTS; k++) folk.setMatrixAt(k, hide);
  folk.instanceMatrix.needsUpdate = folk.instanceColor.needsUpdate = true;
  n = 0;
  for (const b of w.blood) {
    const r = Math.min(1, (w.time - b.at) * 1.5 + 0.2);
    for (let k = 0; k < 5; k++) {
      const a = b.x * 9 + k * 2.4;
      const d = k ? 0.6 + k * 0.22 : 0;
      blots.setMatrixAt(
        n,
        place(b.x + Math.cos(a) * d * r, 0.03 + n * 0.00008, b.z + Math.sin(a) * d * r, 0, (k ? 0.45 - k * 0.05 : 0.95) * r),
      );
      blots.setColorAt(n++, TINT_BLOOD);
    }
  }
  for (; n < 400; n++) blots.setMatrixAt(n, hide);
  blots.instanceMatrix.needsUpdate = blots.instanceColor.needsUpdate = true;
  n = 0;
  for (const c of w.crates) {
    const s = c.back ? 0 : 1;
    const y = 0.8 + (calm() ? 0 : Math.sin(w.time * 3 + c.x) * 0.12);
    const tint = { health: PALETTE.red, armour: PALETTE.cyan }[c.what] ?? PALETTE.yellow;
    const a = calm() ? 0 : w.time;
    crateViews.setMatrixAt(n, place(c.x, y, c.z, a, 1.1 * s, 0.9 * s, 1.1 * s));
    crateViews.setColorAt(n++, TINT.set(tint));
    crateViews.setMatrixAt(n, place(c.x, y, c.z, a, 1.16 * s, 0.94 * s, 0.3 * s));
    crateViews.setColorAt(n++, TINT.set('#ffffff'));
  }
  crateViews.instanceMatrix.needsUpdate = crateViews.instanceColor.needsUpdate = true;
  for (n = 0; n < 60; n++) {
    const s = w.shots[n];
    shotViews.setMatrixAt(n, s ? place(s.x, 1.1, s.z, Math.atan2(s.dz, s.dx)) : hide);
  }
  shotViews.instanceMatrix.needsUpdate = true;
  if (state === 'playing') {
    for (const s of sparks) {
      s.t += dt;
      s.x += s.vx * dt;
      s.y = Math.max(0.05, s.y + s.vy * dt);
      s.z += s.vz * dt;
      s.vy -= 9 * dt;
      s.vx *= 1 - dt;
      s.vz *= 1 - dt;
    }
    sparks = sparks.filter(s => s.t < s.life);
  }
  for (n = 0; n < 260; n++) {
    const s = sparks[n];
    if (s) {
      const k = s.size * (1 - (s.t / s.life) * 0.7);
      hood.setMatrixAt(n, place(s.x, s.y, s.z, s.t * 5, k));
      hood.setColorAt(n, s.color);
    } else hood.setMatrixAt(n, hide);
  }
  hood.instanceMatrix.needsUpdate = hood.instanceColor.needsUpdate = true;
  // A ring shows where you are, and an oval which car is yours.
  const mine = me.car && CARS[me.car.kind];
  meMark.visible = !me.down;
  meMark.position.set(at.x, 0.06, at.z);
  meMark.rotation.y = -at.angle;
  meMark.scale.set(mine ? mine.long / 2 + 0.7 : 1, 1, mine ? mine.wide / 2 + 1 : 1);
  meMark.material.opacity = mine ? 0.5 : 0.9;
  // Words and dials
  // A red rim after a hit. It swells and fades slowly, so that many hits never flash.
  pain = Math.max(0, pain - dt * 0.7);
  painShown = ease(painShown, me.hp < 25 && !me.down ? Math.max(pain, 0.35) : pain, 6);
  $('pain').style.opacity = (painShown * 0.8).toFixed(2);
  put_('odds', say('odds', { n: w.odds }));
  [...$('stars').children].forEach((b, k) => b.classList.toggle('on', k < wanted(w)));
  $('hp').style.width = `${me.hp}%`;
  $('vest').style.width = `${me.armour}%`;
  put_('gun', me.gun ? `${say(me.gun)} ${me.ammo[me.gun]}` : say('bare'));
  const by = !me.car && !me.down && w.cars.some(c => !c.wreck && Math.hypot(c.x - me.x, c.z - me.z) < CARS[c.kind].long / 2 + 1.4);
  tip_(state !== 'playing' || card ? '' : phone() ? 'tipPhone' : wheelTip() || (by ? 'tipDoor' : ''));
  if (wanted(w) !== told) {
    told = wanted(w);
    tell(say('wantedNow', { n: told }));
  }
  const c = $('map').getContext('2d');
  const k = 20 / TILE;
  c.save();
  c.clearRect(0, 0, 180, 180);
  c.translate(90, 90);
  c.scale(0.19, 0.19);
  c.drawImage(mapBase, -at.x * k, -at.z * k);
  c.fillStyle = css(mix(C_.slab, BG, 0.45));
  for (const h of w.city.buildings) c.fillRect((h.x * TILE - at.x) * k, (h.y * TILE - at.z) * k, h.w * 20, h.h * 20);
  c.restore();
  const dot = (o, color, r) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(90 + (o.x - at.x) * k * 0.19, 90 + (o.z - at.z) * k * 0.19, r, 0, 7);
    c.fill();
  };
  for (const q of w.crates) if (!q.back) dot(q, PALETTE.yellow, 2.5);
  for (const q of w.police) dot(q.car, PALETTE.blue, 4);
  for (const q of w.sprays) if (!q.back) dot(q, PALETTE.magenta, 3.5);
  for (const q of w.people) if (q.foe && q.state !== 'dead') dot(q, PALETTE.red, 3);
  for (const q of goals) {
    const x = (q.x - at.x) * k * 0.19;
    const z = (q.z - at.z) * k * 0.19;
    const r = Math.max(1, Math.max(Math.abs(x), Math.abs(z)) / 82);
    c.fillStyle = PALETTE.yellow;
    c.strokeStyle = BG;
    c.lineWidth = 2;
    c.fillRect(90 + x / r - 5, 90 + z / r - 5, 10, 10);
    c.strokeRect(90 + x / r - 5, 90 + z / r - 5, 10, 10);
  }
  dot(at, PALETTE.accent, 5);
}

let tipNow = null;
function tip_(key) {
  if (key === tipNow) return;
  tipNow = key;
  if (key) fill($('tip'), key);
  else $('tip').textContent = '';
}

const TINT_FOE = mix(PALETTE.red, BG, 0.15);
const TINT_PAL = mix(PALETTE.green, BG, 0.1);
const TINT_ME = new THREE.Color(PALETTE.accent);
const TINT_COP = mix(PALETTE.blue, '#101830', 0.55);
const TINT_LEG = new THREE.Color('#23252e');
const TINT_GREY = new THREE.Color('#e6e6e6');
const TINT_BLOOD = mix(PALETTE.red, '#7a0008', 0.7);
const SKIN_ = SKINS.map(c => new THREE.Color(c));
