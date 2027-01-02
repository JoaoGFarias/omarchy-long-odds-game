// ---- Drawing, sound and input. What happens is decided in world.js; this shows it. ----------------
const DARK = PALETTE.mode === 'dark';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);
const BG = PALETTE.background;
const FG = PALETTE.foreground;
const GROUND = {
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
const moves = smooth();
let world = null;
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
  const tilePixels = 20;
  const canvas = document.createElement('canvas');
  const ink = canvas.getContext('2d');
  canvas.width = W * tilePixels;
  canvas.height = H * tilePixels;
  const luck = dice(99);
  const paint = [GROUND.sea, GROUND.tar, GROUND.slab, GROUND.slab, GROUND.grass, GROUND.yard].map(css);
  for (let r = 0; r < H; r++)
    for (let k = 0; k < W; k++) {
      const t = city.tiles[r * W + k];
      ink.fillStyle = paint[t];
      ink.fillRect(k * tilePixels, r * tilePixels, tilePixels, tilePixels);
      if (t === PAVEMENT || t === BUILDING) {
        ink.strokeStyle = css(mix(GROUND.slab, BG, 0.22));
        ink.lineWidth = 1;
        for (const d of [0, tilePixels / 2]) {
          ink.strokeRect(k * tilePixels + d, r * tilePixels, tilePixels / 2, tilePixels / 2);
          ink.strokeRect(k * tilePixels + d, r * tilePixels + tilePixels / 2, tilePixels / 2, tilePixels / 2);
        }
      } else
        for (let n = 0; n < 9; n++) {
          ink.fillStyle = css(
            mix(t === ROAD ? GROUND.tar : t === PARK ? GROUND.grass : t === YARD ? GROUND.yard : GROUND.sea, luck(2) ? FG : BG, 0.09),
          );
          ink.fillRect(k * tilePixels + luck(tilePixels), r * tilePixels + luck(tilePixels), 1 + luck(t === WATER ? 7 : 2), 1 + luck(2));
        }
    }
  const line = css(GROUND.line);
  ink.fillStyle = line;
  for (let n = 0; n < city.xs.length * city.ys.length; n++)
    for (const way of [0, 1]) {
      const m = onward(city, n, way);
      if (m < 0) continue;
      const a = crossing(city, n);
      const b = crossing(city, m);
      const k = tilePixels / TILE;
      const long = (Math.abs(a.x - b.x) + Math.abs(a.z - b.z)) * k;
      ink.save();
      ink.translate(a.x * k, a.z * k);
      if (way) ink.rotate(Math.PI / 2);
      ink.globalAlpha = 0.75;
      for (let d = 2.1 * tilePixels; d < long - 2.1 * tilePixels; d += 18) ink.fillRect(d, -1, 10, 2);
      ink.globalAlpha = 0.6;
      for (const d of [1.15 * tilePixels, long - 1.75 * tilePixels])
        for (let s = (-1.8 * tilePixels) / 2 - 1; s < (1.8 * tilePixels) / 2; s += 7) ink.fillRect(d, s, 0.6 * tilePixels, 3.4);
      ink.restore();
    }
  ink.globalAlpha = 1;
  ink.strokeStyle = css(mix(GROUND.slab, FG, 0.35));
  ink.lineWidth = 2; // kerbs
  for (let r = 1; r < H - 1; r++)
    for (let k = 1; k < W - 1; k++)
      if (city.tiles[r * W + k] === ROAD) {
        ink.beginPath();
        if (city.tiles[r * W + k - 1] !== ROAD) {
          ink.moveTo(k * tilePixels, r * tilePixels);
          ink.lineTo(k * tilePixels, r * tilePixels + tilePixels);
        }
        if (city.tiles[r * W + k + 1] !== ROAD) {
          ink.moveTo(k * tilePixels + tilePixels, r * tilePixels);
          ink.lineTo(k * tilePixels + tilePixels, r * tilePixels + tilePixels);
        }
        if (city.tiles[r * W - W + k] !== ROAD) {
          ink.moveTo(k * tilePixels, r * tilePixels);
          ink.lineTo(k * tilePixels + tilePixels, r * tilePixels);
        }
        if (city.tiles[r * W + W + k] !== ROAD) {
          ink.moveTo(k * tilePixels, r * tilePixels + tilePixels);
          ink.lineTo(k * tilePixels + tilePixels, r * tilePixels + tilePixels);
        }
        ink.stroke();
      }
  return canvas;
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
    new THREE.MeshStandardMaterial({ color: GROUND.sea, roughness: 0.95 }),
  );
  sea.position.set((W * TILE) / 2, -0.3, (H * TILE) / 2);
  town.add(sea);
  // Walls with lit windows, all houses in one shape; roofs with a rim, a hut and some pipes.
  const facade = document.createElement('canvas');
  const lit = document.createElement('canvas');
  for (const q of [facade, lit]) {
    q.width = q.height = 64;
  }
  const a = facade.getContext('2d');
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
  for (const house of city.buildings) {
    const x0 = house.x * TILE + 0.3;
    const z0 = house.y * TILE + 0.3;
    const x1 = (house.x + house.w) * TILE - 0.3;
    const z1 = (house.y + house.h) * TILE - 0.3;
    const up = 1.5 + house.tall * 1.5;
    const roofColour = tops[house.look];
    house.up = up;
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
        col.push(roofColour.r, roofColour.g, roofColour.b);
      }
    }
    roofs.push(
      [(x0 + x1) / 2, up, (z0 + z1) / 2, x1 - x0, 0.3, z1 - z0, roofColour, 1],
      [(x0 + x1) / 2, up + 0.25, (z0 + z1) / 2, x1 - x0 - 0.8, 0.3, z1 - z0 - 0.8, roofColour, 0.72],
    );
    if (house.w > 2 && house.h > 1) roofs.push([x0 + 2.6, up + 1, z0 + 2.4, 2.4, 1.6, 2, roofColour, 1.15]);
    if (house.w * house.h > 7) for (const d of [0, 1.6]) roofs.push([x1 - 2 - d, up + 0.7, z1 - 2.2, 1.1, 0.9, 1.6, roofColour, 0.95]);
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
      map: wrap(facade),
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
  const { long, wide } = CARS[kind];
  const boxy = ['van', 'ambulance', 'lorry'].includes(kind);
  const low = kind === 'racer';
  const paint = new THREE.Group();
  const rest = new THREE.Group();
  const painted = new THREE.MeshBasicMaterial();
  const glass = new THREE.MeshBasicMaterial();
  const dark = new THREE.MeshBasicMaterial();
  const lamp = new THREE.MeshBasicMaterial();
  const tail = new THREE.MeshBasicMaterial();
  const slab = (group, m, x, y, z, l, h, b, taper = 1) => {
    const box = new THREE.BoxGeometry(l, h, b);
    const points = box.attributes.position;
    if (taper !== 1)
      for (let i = 0; i < points.count; i++)
        if (points.getY(i) > 0) {
          points.setX(i, points.getX(i) * taper);
          points.setZ(i, (points.getZ(i) * (taper + 1)) / 2);
        }
    box.computeVertexNormals();
    const mesh = new THREE.Mesh(box, m);
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  const deck = low ? 0.62 : 0.78;
  slab(paint, painted, 0, deck / 2 + 0.22, 0, long, deck - 0.2, wide, 0.95);
  if (kind === 'lorry') {
    slab(paint, painted, long / 2 - 0.95, 1.3, 0, 1.7, 1.5, wide * 0.94, 0.92);
    slab(rest, dark, -0.95, 1.5, 0, long - 2.2, 1.9, wide);
    slab(rest, glass, long / 2 - 0.35, 1.6, 0, 0.5, 0.7, wide * 0.86);
  } else if (boxy) {
    slab(paint, painted, -0.35, 1.35, 0, long - 1, 1.3, wide * 0.96, 0.96);
    slab(rest, glass, long / 2 - 0.9, 1.35, 0, 0.75, 0.7, wide * 0.88, 0.8);
  } else {
    slab(rest, glass, -0.25, deck + 0.42, 0, long * 0.52, 0.55, wide * 0.88, 0.76);
    slab(paint, painted, -0.28, deck + 0.71, 0, long * 0.34, 0.07, wide * 0.74);
  }
  for (const x of [long * 0.31, -long * 0.31]) for (const s of [-1, 1]) slab(rest, dark, x, 0.32, s * (wide / 2 - 0.08), 0.68, 0.64, 0.24);
  for (const s of [-1, 1]) {
    slab(rest, lamp, long / 2 - 0.02, 0.6, s * wide * 0.34, 0.14, 0.18, 0.4);
    slab(rest, tail, -long / 2 + 0.02, 0.62, s * wide * 0.34, 0.12, 0.16, 0.4);
  }
  if (low) slab(paint, painted, -long / 2 + 0.25, 1, 0, 0.4, 0.08, wide * 0.9);
  if (kind === 'taxi') slab(rest, lamp, -0.28, deck + 0.86, 0, 0.4, 0.22, 0.8);
  if (kind === 'ambulance') {
    slab(rest, tail, -0.6, 2.03, 0, 1.7, 0.05, 0.45);
    slab(rest, tail, -0.6, 2.03, 0, 0.45, 0.05, 1.7);
  }
  if (kind === 'police') slab(rest, dark, long * 0.36, deck + 0.02, 0, long * 0.22, 0.06, wide * 0.9);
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
  const model = new THREE.Group();
  const fixed = { taxi: 3, ambulance: 7, police: 8 }[car.kind];
  const shell = new THREE.Mesh(paint, paints[fixed ?? n % 7]);
  shell.castShadow = true;
  model.add(shell);
  for (const [geometry, k] of rest) {
    const m = new THREE.Mesh(geometry, bits[k]);
    m.castShadow = k === 1;
    model.add(m);
  }
  if (car.kind === 'police') {
    model.siren = [-1, 1].map(s => {
      const m = new THREE.Mesh(BOX, new THREE.MeshBasicMaterial({ color: s < 0 ? PALETTE.red : PALETTE.blue }));
      m.scale.set(0.4, 0.2, 0.55);
      m.position.set(-0.25, 1.62, s * 0.35);
      model.add(m);
      return m;
    });
  }
  scene.add(model);
  return model;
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
  world = newWorld(TOWN);
  buildTown(world.city);
  buildTale();
  dressTitle();
  eye.x = world.me.x;
  eye.z = world.me.z;
}

function resized() {
  fitPixels();
}

function reset() {
  endScene();
  ears = newEars();
  if (_audio) makePlaces(true);
  world = newWorld(TOWN);
  if (!FIXED_SEED) world.roll = dice(1 + Math.floor(random() * 1e9));
  openTale();
  for (const v of carViews.values()) scene.remove(v);
  carViews.clear();
  sparks = [];
  rings = [];
  score = world.money;
  pain = 0;
  eye.x = world.me.x;
  eye.z = world.me.z;
}

function herald(text, seconds = 1.8) {
  $('herald').textContent = text;
  $('herald').className = 'show';
  clearTimeout(herald.timer);
  herald.timer = setTimeout(() => {
    $('herald').className = '';
  }, seconds * 1000);
}

const near_ = (e, reach = 60) => clamp(1 - Math.hypot(e.x - spotOf(world).x, e.z - spotOf(world).z) / reach, 0, 1);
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

function show_(event) {
  showTale(event);
  const volume = near_(event);
  const red = mix(PALETTE.red, '#a00000', 0.55);
  if (event.what === 'earn') {
    score = world.money;
    const d = document.createElement('div');
    d.className = 'pay';
    d.textContent = `+${event.much}`;
    const p = V3.set(event.x, 2, event.z).project(camera);
    d.style.left = `${(p.x + 1) * 50}%`;
    d.style.top = `${(1 - p.y) * 50}%`;
    document.body.append(d);
    setTimeout(() => d.remove(), 900);
  }
  if (event.what === 'dead') {
    burst(event.x, 0.8, event.z, 14, red, 5, 0.6, 0.16);
    noise(0.12, 0.3 * volume, 420);
    if (event.how === 'car') crySound(event, true);
  }
  if (event.what === 'hit' || event.what === 'thump') {
    burst(event.x, 1, event.z, 5, red, 3, 0.4, 0.12);
    noise(0.07, 0.25 * volume, 500);
    if (event.what === 'thump') crySound(event, false);
  }
  if (event.what === 'clang' || event.what === 'chip') {
    burst(event.x, 1, event.z, 4, new THREE.Color('#ffe9a8'), 5, 0.25, 0.08);
    sound(900, 0.04, 'square', 500, 0.05 * volume);
  }
  if (event.what === 'crash') {
    burst(event.x, 0.8, event.z, Math.min(16, event.hard), new THREE.Color('#ffd98a'), 6, 0.35, 0.1);
    crashSound(event);
    if (event.mine && !calm()) shake = Math.min(0.6, event.hard / 40);
  }
  if (event.what === 'shot') {
    gunSound(event, volume);
  }
  if (event.what === 'blast') {
    rings.push({ x: event.x, z: event.z, t: 0 });
    burst(event.x, 1, event.z, 46, new THREE.Color('#ffb347'), 13, 0.7, 0.55);
    burst(event.x, 1.5, event.z, 26, new THREE.Color('#4a4038'), 6, 1.6, 0.9);
    noise(0.9, 0.9 * volume, 240);
    if (!calm()) shake = 0.9 * volume;
  }
  if (event.what === 'ouch') {
    pain = Math.min(1, pain + event.much / 25);
    if (event.much > 3) noise(0.09, 0.2, 260);
  }
  if (event.what === 'in') {
    herald(say(event.kind));
    tell(say(event.kind));
    doorSound(true);
  }
  if (event.what === 'out') doorSound(false);
  if (event.what === 'thrown') {
    const driver_ = closest(world.people, event, 3);
    if (driver_) speak(driver_, 'shout', [shoutOf(ears, driver_)]);
  }
  if (event.what === 'fire') noise(0.9, 0.22 * volume, 800);
  if (event.what === 'crate') {
    herald(say(event.kind));
    tell(say(event.kind));
    sound(520, 0.1, 'triangle', 1040, 0.16);
  }
  if (event.what === 'down') {
    herald(say(event.how), 3);
    urge(say(event.how));
    sound(220, 0.7, 'sawtooth', 60, 0.16);
  }
}

const pausesAway = () => true; // the city never stands still: it waits when the player turns to another window
let aimed = 0;
let pain = 0;
let painShown = 0;
function update(dt) {
  if (tellTale(dt)) return;
  const { me } = world;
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
    if (phone()) startJob(world, tale, spots);
    else if (!me.down && !door(world)) {
      lockedSound();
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
  if (wasPressed('info')) urge(say('stands', { hp: Math.ceil(me.hp), n: world.money, w: wanted(world), todo: todo() }));
  moves.keep([me, ...world.cars, ...world.people]);
  tick(
    world,
    me.car
      ? { gas: -dy, steer: dx, hand: isHeld('action'), shoot: isHeld('fire'), aim: null }
      : { x: dx, y: dy, shoot: isHeld('action') || isHeld('fire') || aimed > 0, aim },
    dt,
  );
  follow(world, tale, spots, dt);
  const happened = world.events.splice(0);
  for (const e of happened) show_(e);
}

// The camera hangs above, a little ahead of a car and higher when it is fast.
function followMe(me, ease, at, fast) {
  const lead = me.car ? 0.75 : 0;
  eye.x = ease(eye.x, at.x + (me.car?.vx ?? 0) * lead, 3.5);
  eye.z = ease(eye.z, at.z + (me.car?.vz ?? 0) * lead * 0.8, 3.5);
  eye.high = ease(eye.high, state === 'title' ? 78 : 34 + fast * 0.75, 1.6);
  camera.position.set(eye.x, eye.high, eye.z + eye.high * 0.2);
  camera.up.set(0, 1, 0);
  camera.lookAt(eye.x, 0, eye.z);
  sun.position.set(eye.x - 26, 70, eye.z + 20);
  sun.target.position.set(eye.x, 0, eye.z);
}

// Cars
function drawCars(dt, k) {
  const here = new Set(world.cars);
  for (const [car, model] of carViews)
    if (!here.has(car)) {
      scene.remove(model);
      carViews.delete(car);
    }
  world.cars.forEach((car, n) => {
    let model = carViews.get(car);
    if (!model) carViews.set(car, (model = carView(car, Math.floor(car.x * 7 + car.z * 3))));
    const at = moves.at(car, k);
    model.position.set(at.x, car.y ?? 0, at.z);
    model.rotation.set(0, -at.angle, car.tip ?? 0, 'YXZ');
    if (car.coat && model.coat !== car.coat) {
      model.coat = car.coat;
      model.children[0].material = paints[(n + car.coat * 3) % 7];
    }
    if (car.wreck && !model.burnt) {
      model.burnt = true;
      model.traverse(o => {
        if (o.isMesh) o.material = scorched;
      });
    }
    if (model.siren && !car.wreck) {
      const on = wanted(world) && Math.floor(world.time * 5) % 2;
      model.siren[0].visible = !wanted(world) || on;
      model.siren[1].visible = !wanted(world) || !on;
    }
    if (
      state === 'playing' &&
      (car.burning || (car.hp < CARS[car.kind].hp * 0.35 && !car.wreck)) &&
      Math.random() < dt * (car.burning ? 40 : 10)
    )
      sparks.length < 230 &&
        sparks.push({
          x: car.x + Math.cos(car.angle) * 1.3,
          y: 1.1,
          z: car.z + Math.sin(car.angle) * 1.3,
          vx: Math.random() - 0.5,
          vy: 3,
          vz: Math.random() - 0.5,
          t: 0,
          life: 0.8,
          color: car.burning ? new THREE.Color('#ff9a3c') : new THREE.Color('#555555'),
          size: 0.4,
        });
  });
}

// People: shoulders, head, two arms, two legs and, for pensioners, a stick
function drawFolk(me, k) {
  const all =
    me.car || (me.down && me.end === 'held')
      ? world.people
      : [
          {
            ...me,
            ...moves.at(me, k),
            look: 9,
            state: scene_
              ? me.pose
              : me.down
                ? 'dead'
                : isHeld('left') || isHeld('right') || isHeld('up') || isHeld('down')
                  ? 'flee'
                  : 'stand',
            mine: true,
          },
          ...world.people,
        ];
  let n = 0;
  let at;
  const part = (person, f, y, s, sx, sy, sz, color) => {
    const cos = Math.cos(at.angle);
    const sin = Math.sin(at.angle);
    folk.setMatrixAt(n, place(at.x + cos * f - sin * s, y, at.z + sin * f + cos * s, at.angle, sx, sy, sz));
    folk.setColorAt(n++, color);
  };
  for (const person of all.slice(0, CROWD)) {
    at = moves.at(person, k);
    const cloth = person.mine
      ? TINT_ME
      : person.cop
        ? TINT_COP
        : person.foe
          ? TINT_FOE
          : person.friend
            ? TINT_PAL
            : person.to
              ? TINT_LEG
              : CLOTHES[person.look];
    const skin = SKIN_[Math.abs(Math.floor(person.hp + (person.tone ??= Math.floor(Math.random() * 4)))) % 4 ? person.tone : 0];
    const old = person.look === 3;
    const swing =
      person.state === 'dead' || person.state === 'stand'
        ? 0
        : Math.sin(world.time * (person.state === 'walk' ? 7 : 14) + person.tone * 2) * (person.state === 'walk' ? 0.22 : 0.42);
    if (person.state === 'dead') {
      part(person, 0, 0.25, 0, 1.1, 0.42, 0.7, cloth);
      part(person, 0.72, 0.25, 0.05, 0.42, 0.42, 0.42, skin);
      part(person, 0.25, 0.15, 0.6, 0.7, 0.22, 0.22, cloth);
      part(person, 0.3, 0.15, -0.55, 0.3, 0.22, 0.75, cloth);
      part(person, -0.75, 0.18, 0.25, 0.9, 0.24, 0.26, TINT_LEG);
      part(person, -0.7, 0.18, -0.3, 0.85, 0.24, 0.26, TINT_LEG);
      continue;
    }
    part(person, 0, 1.2, 0, 0.55, 0.95, 0.98, cloth);
    part(person, 0.05, 1.82, 0, 0.5, 0.52, 0.48, old ? TINT_GREY : skin);
    const armed = (person.mine && me.gun) || person.cop || person.foe || person.friend;
    part(person, armed ? 0.5 : swing, 1.15, 0.5, armed ? 0.75 : 0.3, 0.3, 0.26, armed ? TINT_LEG : skin);
    part(person, -swing, 1.1, -0.5, 0.3, 0.5, 0.26, skin);
    part(person, swing * 1.1, 0.4, -0.2, 0.42, 0.75, 0.3, TINT_LEG);
    part(person, -swing * 1.1, 0.4, 0.2, 0.42, 0.75, 0.3, TINT_LEG);
    if (old) part(person, 0.55, 0.7, 0.45, 0.12, 1.4, 0.12, TINT_LEG);
  }
  for (let k = n; k < CROWD * PARTS; k++) folk.setMatrixAt(k, hide);
  folk.instanceMatrix.needsUpdate = folk.instanceColor.needsUpdate = true;
}

function drawBlood() {
  let blot = 0;
  for (const stain of world.blood) {
    const r = Math.min(1, (world.time - stain.at) * 1.5 + 0.2);
    for (let k = 0; k < 5; k++) {
      const a = stain.x * 9 + k * 2.4;
      const d = k ? 0.6 + k * 0.22 : 0;
      blots.setMatrixAt(
        blot,
        place(stain.x + Math.cos(a) * d * r, 0.03 + blot * 0.00008, stain.z + Math.sin(a) * d * r, 0, (k ? 0.45 - k * 0.05 : 0.95) * r),
      );
      blots.setColorAt(blot++, TINT_BLOOD);
    }
  }
  for (; blot < 400; blot++) blots.setMatrixAt(blot, hide);
  blots.instanceMatrix.needsUpdate = blots.instanceColor.needsUpdate = true;
}

function drawCrates() {
  let side = 0;
  for (const crate of world.crates) {
    const s = crate.back ? 0 : 1;
    const y = 0.8 + (calm() ? 0 : Math.sin(world.time * 3 + crate.x) * 0.12);
    const tint = { health: PALETTE.red, armour: PALETTE.cyan }[crate.what] ?? PALETTE.yellow;
    const a = calm() ? 0 : world.time;
    crateViews.setMatrixAt(side, place(crate.x, y, crate.z, a, 1.1 * s, 0.9 * s, 1.1 * s));
    crateViews.setColorAt(side++, TINT.set(tint));
    crateViews.setMatrixAt(side, place(crate.x, y, crate.z, a, 1.16 * s, 0.94 * s, 0.3 * s));
    crateViews.setColorAt(side++, TINT.set('#ffffff'));
  }
  crateViews.instanceMatrix.needsUpdate = crateViews.instanceColor.needsUpdate = true;
}

function drawShots() {
  for (let n = 0; n < 60; n++) {
    const shot = world.shots[n];
    shotViews.setMatrixAt(n, shot ? place(shot.x, 1.1, shot.z, Math.atan2(shot.dz, shot.dx)) : hide);
  }
  shotViews.instanceMatrix.needsUpdate = true;
}

function drawSparks(dt) {
  if (state === 'playing' || sceneMoves()) {
    for (const spark of sparks) {
      spark.t += dt;
      spark.x += spark.vx * dt;
      spark.y = Math.max(0.05, spark.y + spark.vy * dt);
      spark.z += spark.vz * dt;
      spark.vy -= 9 * dt;
      spark.vx *= 1 - dt;
      spark.vz *= 1 - dt;
    }
    sparks = sparks.filter(s => s.t < s.life);
  }
  for (let n = 0; n < 260; n++) {
    const spark = sparks[n];
    if (spark) {
      const k = spark.size * (1 - (spark.t / spark.life) * 0.7);
      hood.setMatrixAt(n, place(spark.x, spark.y, spark.z, spark.t * 5, k));
      hood.setColorAt(n, spark.color);
    } else hood.setMatrixAt(n, hide);
  }
  hood.instanceMatrix.needsUpdate = hood.instanceColor.needsUpdate = true;
}

// A ring shows where you are, and an oval which car is yours.
function markMe(me, at) {
  const mine = me.car && CARS[me.car.kind];
  meMark.visible = !me.down && !scene_;
  meMark.position.set(at.x, 0.06, at.z);
  meMark.rotation.y = -at.angle;
  meMark.scale.set(mine ? mine.long / 2 + 0.7 : 1, 1, mine ? mine.wide / 2 + 1 : 1);
  meMark.material.opacity = mine ? 0.5 : 0.9;
}

// A red rim after a hit. It swells and fades slowly, so that many hits never flash.
function showDials(dt, ease, me) {
  pain = Math.max(0, pain - dt * 0.7);
  painShown = ease(painShown, me.hp < 25 && !me.down ? Math.max(pain, 0.35) : pain, 6);
  $('pain').style.opacity = (painShown * 0.8).toFixed(2);
  put_('odds', say('odds', { n: world.odds }));
  [...$('stars').children].forEach((b, k) => b.classList.toggle('on', k < wanted(world)));
  $('hp').style.width = `${me.hp}%`;
  $('vest').style.width = `${me.armour}%`;
  put_('gun', me.gun ? `${say(me.gun)} ${me.ammo[me.gun]}` : say('bare'));
  const by = !me.car && !me.down && world.cars.some(c => !c.wreck && Math.hypot(c.x - me.x, c.z - me.z) < CARS[c.kind].long / 2 + 1.4);
  tip_(state !== 'playing' || card ? '' : phone() ? 'tipPhone' : wheelTip() || (by ? 'tipDoor' : ''));
  if (wanted(world) !== told) {
    told = wanted(world);
    if (state === 'playing') policeSound(told);
    tell(say('wantedNow', { n: told }));
  }
}

// The small map: houses, what lies about, police, enemies, and the goals at its edge.
function drawMap(at, goals) {
  const ink = $('map').getContext('2d');
  const k = 20 / TILE;
  ink.save();
  ink.clearRect(0, 0, 180, 180);
  ink.translate(90, 90);
  ink.scale(0.19, 0.19);
  ink.drawImage(mapBase, -at.x * k, -at.z * k);
  ink.fillStyle = css(mix(GROUND.slab, BG, 0.45));
  for (const house of world.city.buildings)
    ink.fillRect((house.x * TILE - at.x) * k, (house.y * TILE - at.z) * k, house.w * 20, house.h * 20);
  ink.restore();
  const dot = (o, color, r) => {
    ink.fillStyle = color;
    ink.beginPath();
    ink.arc(90 + (o.x - at.x) * k * 0.19, 90 + (o.z - at.z) * k * 0.19, r, 0, 7);
    ink.fill();
  };
  for (const q of world.crates) if (!q.back) dot(q, PALETTE.yellow, 2.5);
  for (const q of world.police) dot(q.car, PALETTE.blue, 4);
  for (const q of world.sprays) if (!q.back) dot(q, PALETTE.magenta, 3.5);
  for (const q of world.people) if (q.foe && q.state !== 'dead') dot(q, PALETTE.red, 3);
  for (const q of goals) {
    const x = (q.x - at.x) * k * 0.19;
    const z = (q.z - at.z) * k * 0.19;
    const r = Math.max(1, Math.max(Math.abs(x), Math.abs(z)) / 82);
    ink.fillStyle = PALETTE.yellow;
    ink.strokeStyle = BG;
    ink.lineWidth = 2;
    ink.fillRect(90 + x / r - 5, 90 + z / r - 5, 10, 10);
    ink.strokeRect(90 + x / r - 5, 90 + z / r - 5, 10, 10);
  }
  dot(at, PALETTE.accent, 5);
}

function draw(dt, rest = 0) {
  if (!world) return;
  const live = state === 'playing' && !card;
  hearStreet(live);
  playRadio(live);
  cityPlace(dt, live);
  const { me } = world;
  const k = state === 'playing' ? rest : 1;
  const at = moves.at(me.car ?? me, k);
  const fast = me.car ? speedOf(me.car) : 0;
  document.body.classList.toggle('playing', state === 'playing');
  const goals = drawTale(dt);
  const ease = (a, b, k) => THREE.MathUtils.damp(a, b, k, dt);
  if (scene_) drawScene(dt);
  else followMe(me, ease, at, fast);
  drawCars(dt, k);
  drawFolk(me, k);
  drawBlood();
  drawCrates();
  drawShots();
  drawSparks(dt);
  markMe(me, at);
  // Words and dials
  showDials(dt, ease, me);
  drawMap(at, goals);
}

let tipNow = null;
function tip_(key) {
  if (key === tipNow) return;
  tipNow = key;
  if (key) fill($('tip'), key);
  else $('tip').textContent = '';
}

const SPLASH_TINT = mix(PALETTE.blue, '#ffffff', 0.6);
const TINT_FOE = mix(PALETTE.red, BG, 0.15);
const TINT_PAL = mix(PALETTE.green, BG, 0.1);
const TINT_ME = new THREE.Color(PALETTE.accent);
const TINT_COP = mix(PALETTE.blue, '#101830', 0.55);
const TINT_LEG = new THREE.Color('#23252e');
const TINT_GREY = new THREE.Color('#e6e6e6');
const TINT_BLOOD = mix(PALETTE.red, '#7a0008', 0.7);
const SKIN_ = SKINS.map(c => new THREE.Color(c));
