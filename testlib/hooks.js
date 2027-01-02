window.T = {
  sound: {
    get audio() {
      return _audio;
    },
    get motors() {
      return motors;
    },
    get score() {
      return score_.bus;
    },
    speakers,
    hear: hearStreet,
    show(e) {
      show_(e);
    },
    watch(f) {
      const was = show_;
      show_ = e => {
        f(e);
        was(e);
      };
    },
  },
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
