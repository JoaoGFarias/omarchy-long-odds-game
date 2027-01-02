# The Long Odds

Crime and odds in a port city, seen from above, for [Omarchy](https://omarchy.org) Game Vibes. For adults: violence and blood.

Ada Rusk drove an ambulance, until the night she was late. Now the payphones of Vantry ring for her.

![Closing Night: the police close behind on the way to the hall](screenshot.png)

- Twelve jobs in three acts, with three endings. Take any car, drive, run, shoot, and lose the police.
- Four factions with their own view of you: a dockers' union, an insurer, car thieves and a parish watch. What pleases one annoys its rival.
- The odds against you are your score multiplier. They go up with every job done, and further with every faction that can't stand you.
- Repainting a car makes the police forget it. Friends come along when a job goes wrong too often.
- A job that went wrong twice in a row gets a little easier, and its card says so. You can give a job up, or walk home if you are stuck.
- The story is saved after every job.
- Every car has its own engine, louder the harder it pulls and the nearer it is, and everyone has their own voice. The options make the street quiet or silence it.

The [story](docs/STORY.md) and the [walkthrough](docs/WALKTHROUGH.md) give everything away. [TECHNICAL.md](docs/TECHNICAL.md) says how it is built.

**[Play in the browser](https://lantern-row-games.github.io/long-odds/)**, with nothing to install. It needs a keyboard, a mouse or a gamepad. It opens behind a page for adults.

## Install

```bash
omarchy games vibes install https://github.com/lantern-row-games/omarchy-long-odds-game.git
```

It then appears in Game Vibes as **The Long Odds**. To remove it: `omarchy games vibes remove long-odds`.

## Play

| Key | What it does |
| --- | --- |
| Arrows or WASD | Walk, or drive and steer |
| E or Enter | Get into a car or out of it, or pick up a ringing phone |
| Space | Shoot on foot; handbrake in a car |
| X | Shoot from a car |
| C | Next weapon |
| Mouse | Aim and shoot, on foot |
| I | Read out where things stand |
| G | When paused: give up the job, or walk home between jobs. Press it twice |
| N | New story, on the title |
| O | Options, when paused or on the title |
| Esc or P | Pause, resume, or go back to the list |
| M | Sound on or off |

Every key and every gamepad button can be changed, in the options (`O`) under Controls: two keys and one button for each action. If something else already had the key, the two swap. Button names follow the gamepad: PlayStation, Xbox, Nintendo, or numbers for any other. `Esc` always pauses.

With a gamepad, the stick or the cross stands for the arrows and the triggers drive. A shoots or pulls the handbrake, X shoots from a car, Y gets in, out, or picks up the phone, the right bumper changes weapon, the left one reads out, Start pauses. On the title, pause, end and options screens the stick or the cross goes from button to button, A presses and B goes back.

The city waits when you turn to another window. Follow the yellow arrow: it points to the ringing phone, and then to wherever the job goes on. What to do now stands at the top left, with the clock when there is one.

One HTML file drawn with three.js, with nothing to download. It follows your Omarchy theme: a city by day in a light theme, by night in a dark one.

## For everyone

- English, Portuguese, Spanish, French, German and Chinese (Simplified). It follows your system, or choose in the options. The translations were made by an AI and no native speaker has checked them yet, so corrections are welcome.
- Playable by keyboard alone or with a gamepad.
- Jobs, messages and the state of things are read out by screen readers, but moving through the city needs sight. Nobody has tested it with a real screen reader.
- What you hear you can also see: a ringing phone, hits, the last seconds of a clock, the police and how hard they look for you, the radio.
- Volumes in the options, each down to off: everything, effects, surroundings, voices, music.
- Options (O) for less movement and no glow. Less movement is the default if your system asks for it. Text colours are adjusted where a theme would make them hard to read.
- If something goes wrong, the options have a log to look at or save. It stays on your computer, and leaves out file paths.

## Working on it

Change the parts in `src/`, then run `npm run build` to put them together into `index.html`. There is nothing to install.

- `npm test` runs the unit tests and checks that `index.html` is up to date. One of them has a computer driver play the whole story from the first call to an ending, and compares it with a recording. If you change the rules on purpose, `npm run record` makes a new one.
- `npm run coverage` and `npm run mutation` test the tests of the city, the traffic, the crowd and the story.
- All texts are in `src/words.js` and `src/shared/words.js`, one block for each language.
- `npm run browser` plays the game in a headless browser.

## Notes

It makes no network requests. Built with Claude Code.

Help is welcome, also without writing code: see [CONTRIBUTING.md](CONTRIBUTING.md).

Licensed under the [MIT licence](LICENSE). The frame around the game (menus, input, loop) grew out of Omarchy's game template, also under the MIT licence, with its own notice in `LICENSE-omarchy`.
