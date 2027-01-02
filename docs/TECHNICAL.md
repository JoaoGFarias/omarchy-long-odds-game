# How it is built

`npm run build` puts the parts named in `src/page.html` together into one `index.html`, without `import` lines and the word `export`. The page loads three.js from the folder above. All names share one scope, and the build fails if two parts use the same one.

## The parts

| File | What it does |
| --- | --- |
| `src/shared/city.js` | Vantry, made from a seed: streets, a river with bridges, blocks. Routes. Seeded dice |
| `src/shared/motor.js`, `src/shared/crowd.js` | How cars drive, slide and crash, and how people walk, flee and get hit. The same in every game that has cars. `motor({...})` and `crowd({...})` take whatever a game wants different, a number or a whole step: never change the files themselves for one game |
| `src/shared/smooth.js` | Draws what moves between the last two steps of the rules, so that it goes evenly on every screen |
| `src/motor.js`, `src/crowd.js` | The cars and people of this game, and what it hands to the two above |
| `src/traffic.js` | Drivers who keep their lane and stop at lights |
| `src/world.js` | The living city: the player, weapons, the police, armed people, pickups, spray shops, money and odds. `tick` leaves what happened in `events` |
| `src/story.js` | The twelve jobs as data, factions, easing, and `follow`, which moves a job on |
| `src/din.js` | The numbers for engines, voices and crashes |
| `src/tale.js` | The story on screen: phones, cards, the arrow, saving, endings |
| `src/street.js` | Makes the street sounds from `din.js` |
| `src/game.js` | The city on screen: models, camera, dials, input |
| `src/last.js` | The three endings as they are seen, before the page tells them |
| `src/words.js` | All texts of this game |
| `src/page.html` | The page and its styles |

`city`, `motor`, `crowd`, `traffic`, `world`, `story` and `din` draw nothing and are tested.

## The shared frame

`src/shared/` holds what the Game Vibes games by this author have in common.

| File | What it does |
| --- | --- |
| `kit.js` | What can be tested without a page: picking the language, joining sentences, colour contrast, the log book, lowering sharpness on a slow computer, lines for a screen reader, the gamepad |
| `binds.js` | Changing keys and gamepad buttons |
| `base.js` | The 3D renderer and camera, theme colours, saves, language, keys, gamepad, pointer and sound |
| `aid.js` | Options, the controls screen, screen readers, and what happens when something breaks |
| `effects.js` | Glow, music and slow motion |
| `loop.js` | Screens, rounds and the loop: keys, then the game's steps, then the picture |
| `log.js`, `words.js` | The log, and the texts every game shares |

## State and saves

The world is one object from `newWorld`. It is made anew each time. The story state holds finished jobs, respect, failures in a row and the flag for job 10.

Saves are in the browser's storage under `omarchy-game:long-odds:`. `state` is written after each job, each failure, death or arrest. It holds the story, odds and money. A job in progress is not saved, nor where you stand or what you carry. An ending removes it. `street` keeps the sound level, `best` the most money. The shared frame keeps language, comfort, sound, keys and a log. `?seed=` in the address turns saving off.

## Adding a job

Add an entry to `JOBS` in `src/story.js`: an id, who calls, the act, the pay and the steps. Step kinds are `go`, `take`, `rounds`, `race`, `crash`, `fight`, `hold`, `trail`, `shake` and `choose`. Add `j_`, `b_`, `d_`, `r_` and one `s_<job><step>` text per step in all six languages. Places are in `PLACES`. A new ending needs `e_` and `t_` texts.

## Tests

- `npm test`: checks that `index.html` is up to date, then unit tests. One has a computer driver play the story from the first call to an ending and compares it with `test/whole.json`. `npm run record` makes a new recording.
- `npm run coverage`: 100% of lines, branches and functions of the rules and two shared files.
- `npm run mutation`: fails if a change to the rules goes unnoticed. Needs Node 24 or newer.
- `npm run browser`: plays in a headless browser with `test-browser/`. Needs `playwright-cli`.

## Known limits

- One city, always the same streets. A job in progress is not saved.
- The browser scripts do not play every job.
