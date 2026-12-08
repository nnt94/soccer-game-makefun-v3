// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and game over.
// On the title screen, keys 1/2/3 or a click on a difficulty box pick Easy / Medium /
// Hard (Medium is the default); Space or a click anywhere else kicks off. A click on a
// difficulty box never also starts the match.
//
// ?seed=N fixes the match. ?shot=kickoff|action|goal|fulltime (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot. window.__world and window.__getScreen are hooks for play-testing.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import { createWorld, EVENT_GOAL_CPU, EVENT_GOAL_YOU, EVENT_KICK, EVENT_OVER, EVENT_SAVE } from './world.js';
import { ACTION_CONFIRM, ACTION_DIFF_EASY, ACTION_DIFF_HARD, ACTION_DIFF_MEDIUM, ACTION_HELP, ACTION_PAUSE, ACTION_SHOOT, createInput } from './input.js';
import { createRenderer, difficultyAt, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

let screen = SCREEN_TITLE;
let helpOpen = false;
window.__world = world;
window.__getScreen = () => screen;
window.__getHelp = () => helpOpen;

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

/** Rank a result: a win beats a draw beats a loss; then goal difference, then goals for. */
function resultKey(you, cpu) {
  const outcome = you > cpu ? 2 : you === cpu ? 1 : 0;
  return [outcome, you - cpu, you];
}

function betterResult(a, b) {
  if (!b) return true;
  const ka = resultKey(a.you, a.cpu);
  const kb = resultKey(b.you, b.cpu);
  for (let i = 0; i < 3; i += 1) if (ka[i] !== kb[i]) return ka[i] > kb[i];
  return false;
}

function parseBest(text) {
  const match = /^(win|draw|loss) (\d+)-(\d+)$/.exec(text || '');
  if (!match) return null;
  return { kind: match[1], you: Number(match[2]), cpu: Number(match[3]) };
}

function describeBest(text) {
  const parsed = parseBest(text);
  if (!parsed) return '';
  const verb = parsed.kind === 'win' ? 'won' : parsed.kind === 'draw' ? 'drew' : 'lost';
  return `${verb} ${parsed.you} – ${parsed.cpu}`;
}

/** The difficulty name for a difficulty action flag, or null. */
function diffFromActions(actions) {
  if (actions & ACTION_DIFF_EASY) return 'easy';
  if (actions & ACTION_DIFF_MEDIUM) return 'medium';
  if (actions & ACTION_DIFF_HARD) return 'hard';
  return null;
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, describeBest(scene.best || readBest()), null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and goals.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    // A decided series makes room for a fresh one before the next kick-off.
    if (world.seriesDecided()) world.resetSeries();
    world.reset(0, true);
    world.state.phase = 'play';
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.whistle();
    announce('Playing. Two minutes, most goals wins.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const you = world.state.scoreYou;
    const cpu = world.state.scoreCpu;
    const kind = you > cpu ? 'win' : you === cpu ? 'draw' : 'loss';
    const current = { kind, you, cpu };
    if (betterResult(current, parseBest(best))) {
      best = `${kind} ${you}-${cpu}`;
      saveBest(best);
    }
    // The match goes on the series books before anyone hears about it.
    world.recordSeriesResult(you, cpu);
    const s = world.state.series;
    const seriesText = s.you >= 2 || s.cpu >= 2
      ? ` Series won by ${s.you > s.cpu ? 'YOU' : 'CPU'} ${s.you}-${s.cpu}.`
      : s.match >= 3
        ? ` Series drawn ${s.you}-${s.cpu}.`
        : ` Series ${s.you}-${s.cpu}, match ${s.match + 1} of 3 next.`;
    audio.whistle(true);
    announce(`Full time. You ${you}, CPU ${cpu}. Best ${describeBest(best) || 'none yet'}.${seriesText}`);
  }

  /**
   * One frame's one-shot presses and click, taken exactly once by the loop. Space means
   * shoot while playing and confirm anywhere else — a confirming press never also shoots,
   * and a shooting press is never eaten by the confirm handling. On the title screen a
   * difficulty key or a click on a difficulty box only picks the difficulty; it never
   * also kicks off.
   */
  function handleActions(actions, click) {
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_HELP) {
        helpOpen = !helpOpen;
        announce(helpOpen ? 'Help open. Press H to close it.' : 'Help closed. Press Space or click to kick off.');
        return;
      }
      if (helpOpen) {
        // While the help panel is up, Space or a click only closes it — neither kicks off.
        if (actions & ACTION_CONFIRM || click) {
          helpOpen = false;
          announce('Help closed. Press Space or click to kick off.');
        }
        return;
      }
      const picked = diffFromActions(actions);
      if (picked) {
        world.setDifficulty(picked);
        announce(`Difficulty ${picked}. Press Space or click to kick off.`);
        return;
      }
      if (click) {
        const logical = renderer.toLogical(click.x, click.y);
        const box = difficultyAt(logical.x, logical.y);
        if (box) {
          world.setDifficulty(box);
          announce(`Difficulty ${box}. Press Space or click to kick off.`);
          return;
        }
      }
      if (actions & ACTION_CONFIRM || click) startGame();
      return;
    }
    if (screen === SCREEN_OVER) {
      if (actions & ACTION_CONFIRM || click) startGame();
      return;
    }
    if (screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM) || click) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
      return;
    }
    if (actions & ACTION_PAUSE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  }

  function step(actions, click) {
    const move = input.move();
    const mouse = renderer.toLogical(input.mouse().x, input.mouse().y);
    const worldInput = {
      mx: move.x,
      my: move.y,
      shoot: Boolean(actions & ACTION_SHOOT),
      shootX: mouse.x,
      shootY: mouse.y,
      pass: false,
      passX: mouse.x,
      passY: mouse.y,
    };
    if (click) {
      const logical = renderer.toLogical(click.x, click.y);
      worldInput.pass = true;
      worldInput.passX = logical.x;
      worldInput.passY = logical.y;
    }
    const events = world.step(STEP, worldInput);
    if (events & EVENT_KICK) audio.kick();
    if (events & EVENT_SAVE) audio.kick();
    if (events & EVENT_GOAL_YOU) {
      audio.goal();
      announce(world.state.goalText);
    } else if (events & EVENT_GOAL_CPU) {
      audio.goal();
      announce(world.state.goalText);
    }
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    let actions = input.takeActions();
    let click = input.takeClick();
    handleActions(actions, click);
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step(actions, click);
        // One-shot presses count once: only the first fixed step in the frame may use them.
        actions = 0;
        click = null;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const mouse = screen === SCREEN_PLAY ? renderer.toLogical(input.mouse().x, input.mouse().y) : null;
    renderer.draw(world.state, screen, describeBest(best), mouse, helpOpen);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Sunset Strikers. Pick a difficulty, then press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
