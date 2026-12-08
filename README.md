# Sunset Strikers — Soccer Game

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/nnt94/soccer-game-makefun-v3/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/nnt94/soccer-game-makefun-v3/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

An original five-a-side soccer game, painted entirely on canvas, with no
image files and no network requests. Two minutes, red YOU against blue CPU,
goalkeepers, dribbling, shooting, passing, steals — most goals wins.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` on any static
server). You are the red team, attacking the right-hand goal; the ringed
player is yours.

- **Pick a difficulty first** — Easy, Medium or Hard on the title screen,
  with keys 1/2/3 or a click. Medium is the tuned match; Hard makes the CPU
  decide faster, shoot from further out and press harder.
- **Move** with WASD or the arrow keys. Your player dribbles the ball at
  his feet; stay close to the carrier to steal it back.
- **Space shoots** — the shot goes where the mouse is pointing, so aim at
  the corners, past the keeper.
- **Click passes** — the ball goes to the teammate best lined up with your
  click, and you take control of the receiver.
- **P pauses**, Space or click resumes. After every goal the conceding team
  kicks off; at full time the result screen shows the score plus match
  stats — shots, possession and saves — and your best result so far.

The CPU plays a formation: a keeper who tracks the ball along his line, two
defenders who press the carrier, and two forwards who shoot inside range and
pass to the open man. A shot the keeper covers is saved; a shot into the
corner beats him.

## Structure

One job per file, under `game/src/`:

- `config.js` — tuning, palette, pitch and goal dimensions, the three
  difficulties
- `random.js` — seeded random (mulberry32: the same seed, the same match)
- `audio.js` — a tiny WebAudio synth: kicks, whistles, the goal cheer
- `world.js` — rules and state: physics, dribbling, shooting, passing,
  steals, formation AI, goalkeepers, goals, kick-offs, the clock, match stats
- `input.js` — keyboard and pointer input, one-shot presses queued as flags
- `render.js` — all drawing: the pitch, crowd, ad boards, goals with nets,
  players, ball trail, goal flash, HUD, panels
- `shots.js` — the four screenshot scenes, played by the real rules
- `main.js` — boot and the fixed-step loop, plus `?shot=` staging

`main.ts` (Node 22, standard library only) hands the game in: it copies
`game/` and `screenshots/` to the output and writes `dossier.json` with the
vendored `vendor/makefun-game.ts`.

## Screenshots

Four real renders of the game's own code, staged by `?shot=` and taken in
headless Chrome at 1280×800:

1. `1-kickoff.jpg` — the title screen with the difficulty picker, 0-0, 2:00
2. `2-action.jpg` — mid-match, YOU attacking the CPU goal
3. `3-goal.jpg` — "GOAL! YOU score", the ball in the right-hand net
4. `4-fulltime.jpg` — "FULL TIME", the final score and the match stats
