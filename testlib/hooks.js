window.T = {
  set audio(context) {
    _audio = context;
    _places = null;
    score_.bus = null;
    motors = radio_ = null;
    lastHeard = 0;
  },
  get motors() {
    return motors;
  },
  get radio() {
    return radio_;
  },
  get places() {
    return Object.keys(madePlaces);
  },
  get muted() {
    return _muted;
  },
  get ears() {
    return ears;
  },
  hear: hearStreet,
  playRadio,
  cityPlace,
  speakers,
  sound,
  noise,
  volumes,
  setVolume,
  rest: () => renderer.setAnimationLoop(null),
  tick(n) {
    for (let i = 0; i < n && state === 'playing'; i++) update(1 / 120);
  },
  get w() {
    return world;
  },
  get g() {
    return world;
  },
  get state() {
    return state;
  },
  get tale() {
    return tale;
  },
  get scene() {
    return scene_;
  },
  since: () => sinceEnd(),
  get card() {
    return card;
  },
  get spots() {
    return spots;
  },
  busy: false,
  mine: () => true,
  door: () => door(world),
  show,
  calm,
  name: NAME,
  words: WORDS[LANG],
  end: () => {
    T.finish('settle');
  },
  finish: end => {
    tale.end = end;
    ending();
  },
};
