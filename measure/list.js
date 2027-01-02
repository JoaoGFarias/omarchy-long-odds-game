// Every sound of this game, for the page that page.mjs makes. Runs inside the game's page: see render.js.
// Recorded with the ears in the middle of the city and somebody three metres to the right.
makePlaces(true);
world.people = world.people.slice(0, 1);
world.drivers = [];
Object.assign(world.people[0], { x: world.me.x + 3, z: world.me.z, look: 0, state: 'walk' });
const grass = world.city.blocks.find(b => b.kind === PARK);
const PARK_AT = { x: (grass.x + 1.5) * TILE, z: (grass.y + 1.5) * TILE };
const who_ = world.people[0];
function forgetSounds() {
  motors = radio_ = null;
  lastHeard = 0;
  ears = newEars();
  farIn = 99;
  world.heat = 0;
  world.police = [];
  world.time = 0;
  world.me.car = null;
}

const happens =
  (what, more = {}) =>
  () =>
    show_({ what, x: who_.x, z: who_.z, ...more });
const earlier = (noises, tones) => () => {
  for (const given of noises) noise(...given);
  for (const given of tones) sound(...given);
};

// The ears, with the city's clock going on. set: once, at the start.
const hears = (set, move = () => {}) => {
  let begun = null;
  return () => {
    if (begun !== motors || !motors) set();
    world.time += 1 / 60;
    move(1 / 60);
    hearStreet(true);
    begun = motors;
  };
};

const ride = (kind, more = {}) => {
  world.me.car = Object.assign(newCar(kind, world.me.x, world.me.z, 0), more);
};

const chased = (...away) =>
  hears(
    () => {
      world.heat = 50;
      world.police = away.map(d => ({ car: Object.assign(newCar('police', world.me.x + d, world.me.z, 0), { vx: -Math.sign(d) * 15 }) }));
    },
    dt => {
      for (const { car } of world.police) car.x += car.vx * dt * 0.3;
    },
  );
const hum =
  (name, loud = 1) =>
  () =>
    ambience(name, makePlace(name), loud);
const tunes = kind => () => {
  if (world.me.car?.kind !== kind) ride(kind);
  playRadio(true);
};

const SOUND_LIST = [
  { name: 'Siren, near', says: 'A police car 20 metres away', each: chased(20), seconds: 6 },
  { name: 'Siren, far', says: '75 metres away', each: chased(75), seconds: 8 },
  { name: 'Three sirens', says: 'The most there can be', each: chased(25, -45, 60, 70), seconds: 8 },
  { name: 'The hunt grows', says: 'One step: the police radio, no words', play: () => policeSound(1) },
  { name: 'The hunt grows', says: 'Five steps', play: () => policeSound(5), seconds: 3 },
  { name: 'They have lost you', says: 'The last click', play: () => policeSound(0) },
  {
    name: 'Your engine',
    says: 'A saloon pulls away',
    each: hears(
      () => ride('saloon'),
      dt => {
        world.me.car.vx += 7 * dt;
      },
    ),
    seconds: 4,
  },
  { name: 'Tyres in a slide', each: hears(() => ride('racer', { vx: 15, vz: 9 })), seconds: 2 },
  { name: 'Tyres on grass', each: hears(() => ride('racer', { vx: 15, vz: 9, x: PARK_AT.x, z: PARK_AT.z })), seconds: 2 },
  {
    name: 'Horn of a taxi',
    says: 'You stand in its way',
    play: () => hornSound({ pitch: 7.2 * ENGINES.taxi.low, volume: 0.11, side: -0.2 }),
  },
  { name: 'Horn of a lorry', play: () => hornSound({ pitch: 7.2 * ENGINES.lorry.low, volume: 0.11, side: 0.2 }) },
  ...[
    ['tar', ROAD],
    ['pavement', PAVEMENT],
    ['grass', PARK],
    ['yard', YARD],
  ].map(([name, ground]) => ({
    name: `Steps on ${name}`,
    play: () => {
      for (let n = 0; n < 5; n++) setTimeout(() => walkSound({ step: true, breath: 0 }, ground), n * 340);
    },
  })),
  {
    name: 'Out of breath',
    says: 'After a long run',
    play: () => {
      for (let n = 0; n < 3; n++) setTimeout(() => walkSound({ step: false, breath: 1, out: n % 2 === 0 }, ROAD), n * 620);
    },
  },
  { name: 'Somebody jumps aside', says: 'A shout', play: () => speak(who_, 'shout', [shoutOf(ears, who_)]) },
  { name: 'And scolds', play: () => speak(who_, 'scold', scoldOf(ears, who_)) },
  { name: 'Run over', says: 'A short cry', play: happens('thump') },
  { name: 'Run over and killed', says: 'A longer one that falls', play: happens('dead', { how: 'car' }) },
  { name: 'Pistol', play: happens('shot', { gun: 'pistol' }) },
  { name: 'Scatter gun', play: happens('shot', { gun: 'scatter' }) },
  {
    name: 'Rattler',
    play: () => {
      for (let n = 0; n < 8; n++) setTimeout(happens('shot', { gun: 'rattler' }), n * 90);
    },
  },
  { name: 'Before: pistol and rattler', says: 'Version 1.1.0', play: earlier([[0.07, 0.3 * 0.95, 1600]], []) },
  { name: 'Shot hits metal', play: happens('clang') },
  { name: 'Crash', says: 'Light', play: happens('crash', { hard: 6 }) },
  { name: 'Crash', says: 'Hard, with glass', play: happens('crash', { hard: 24 }) },
  { name: 'A car catches fire', says: 'Four seconds until it blows up', play: happens('fire') },
  { name: 'Blast', play: happens('blast') },
  { name: 'You are hit', play: happens('ouch', { much: 10 }) },
  { name: 'Into a car', says: 'The door shuts', play: () => doorSound(true) },
  { name: 'Before: into a car', says: 'Version 1.1.0', play: earlier([], [[180, 0.08, 'square', 120, 0.08]]) },
  { name: 'Out of a car', play: () => doorSound(false) },
  { name: 'That door stays shut', says: 'No car, no room, too fast', play: () => lockedSound() },
  { name: 'Crate', play: () => sound(520, 0.1, 'triangle', 1040, 0.16) },
  { name: 'Down', says: 'Dead or arrested', play: happens('down', { how: 'dead' }) },
  { name: 'Spray shop', says: 'The can is shaken, then sprays', play: () => spraySound() },
  { name: 'Before: spray shop', says: 'Version 1.1.0', play: earlier([[0.6, 0.25, 5000]], []) },
  { name: 'Crusher', play: () => noise(0.8, 0.6, 300) },
  {
    name: 'Phone',
    play: () => {
      for (let k = 0; k < 8; k++) setTimeout(() => sound(k % 2 ? 1150 : 920, 0.05, 'triangle', k % 2 ? 1150 : 920, 0.1), k * 55);
    },
  },
  ...Object.keys(STATIONS).map(kind => ({ name: `Radio of the ${kind}`, says: 'While you sit in it', each: tunes(kind), seconds: 12 })),
  { name: 'The docks', says: 'Surroundings', each: hum('harbour'), seconds: 12 },
  { name: 'The centre', says: 'Surroundings', each: hum('centre'), seconds: 12 },
  { name: 'The parish', says: 'Surroundings', each: hum('parish'), seconds: 12 },
  { name: 'The outer streets', says: 'Surroundings: wind from the sea', each: hum('shore'), seconds: 12 },
  { name: 'Gulls', says: 'Docks and outer streets, now and then', play: () => gulls(1), seconds: 3 },
  { name: "A ship's horn", says: 'Docks, now and then', play: () => shipHorn(1), seconds: 4 },
  { name: 'A horn far off', says: 'Centre, now and then', play: () => farHorn(1) },
  { name: 'Bells', says: 'Parish, now and then', play: () => bells(1), seconds: 7 },
];
