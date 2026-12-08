// The screenshot scenes behind ?shot=kickoff|action|goal|fulltime. Each one plays the real
// rules forward from a fresh world, steered by a simple autopilot that controls the YOU
// player (chase the ball, dribble at goal, shoot in range), so every frame is what a real
// match looks like and the same seed always gives the same frame. The autopilot's own
// choices come from its own fixed-seed random, never from the world's, so the world's
// reset stays random-free and deterministic. The staged scenes all run on Medium
// difficulty — the tuned v3 match.
import { GOAL, MATCH_SECONDS, PITCH, STEP } from './config.js';
import { createRandom } from './random.js';
import { EVENT_GOAL_YOU, EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const CX = PITCH.x + PITCH.width / 2;
const CY = PITCH.y + PITCH.height / 2;
const GOAL_X = PITCH.x + PITCH.width;
const ACTION_SECONDS = 40;

/** Steer the controlled YOU player: chase a loose ball, dribble at goal, shoot in range. */
function autopilotInput(state, random) {
  const controlled = state.players[state.controlled];
  const ball = state.ball;
  const input = { mx: 0, my: 0, shoot: false, shootX: 0, shootY: 0, pass: false, passX: 0, passY: 0 };
  if (!controlled) return input;
  let tx;
  let ty;
  if (ball.owner === controlled) {
    const goalDist = Math.hypot(GOAL_X - controlled.x, CY - controlled.y);
    if (goalDist < 300) {
      input.shoot = true;
      input.shootX = GOAL_X;
      input.shootY = CY + (random() < 0.5 ? -1 : 1) * (GOAL.halfHeight - 16);
      return input;
    }
    // Dribble straight at the goal; the pressers can still catch and strip
    // the carrier, which is what makes the match flow end to end.
    tx = GOAL_X;
    ty = CY;
  } else if (!ball.owner) {
    tx = ball.x;
    ty = ball.y;
  } else if (ball.owner.team === 1) {
    // Press the CPU carrier.
    tx = ball.x;
    ty = ball.y;
  } else {
    // A teammate has it: get open upfield.
    tx = CX + 260;
    ty = controlled.y < CY ? CY - 130 : CY + 130;
  }
  const dx = tx - controlled.x;
  const dy = ty - controlled.y;
  const len = Math.hypot(dx, dy) || 1;
  input.mx = dx / len;
  input.my = dy / len;
  return input;
}

function runMatch(world, seconds, stopOn) {
  const random = createRandom(4242);
  const steps = Math.floor(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    const events = world.step(STEP, autopilotInput(world.state, random));
    if (stopOn && events & stopOn) return events;
    if (events & EVENT_OVER) return events;
  }
  return 0;
}

/**
 * Set `world` to the named scene and return the screen to draw over it. `seed` picks the
 * match; the caller scans seeds first so the goal scene really contains a YOU goal.
 */
export function stageShot(name, world) {
  if (name === 'kickoff') {
    world.reset(0, true);
    return { screen: SCREEN_TITLE, best: '' };
  }
  world.reset(0, true);
  world.state.phase = 'play';
  if (name === 'goal') {
    // Play until YOU score (the celebration freeze is the frame), or the match ends.
    const random = createRandom(4242);
    const limit = Math.floor(MATCH_SECONDS / STEP);
    for (let index = 0; index < limit; index += 1) {
      const events = world.step(STEP, autopilotInput(world.state, random));
      if (events & EVENT_GOAL_YOU) return { screen: SCREEN_PLAY, best: '' };
      if (events & EVENT_OVER) break;
    }
    return { screen: SCREEN_PLAY, best: '' };
  }
  if (name === 'fulltime') {
    // Run until the clock really hits zero: goal celebrations freeze the clock,
    // so the sim budget needs room for them on top of the 120 seconds of play.
    runMatch(world, MATCH_SECONDS + 30, 0);
    const you = world.state.scoreYou;
    const cpu = world.state.scoreCpu;
    const kind = you > cpu ? 'win' : you === cpu ? 'draw' : 'loss';
    // The real game books the match on the series in endGame; the staged scene
    // does the same, so the full-time panel tells the same story here.
    world.recordSeriesResult(you, cpu);
    return { screen: SCREEN_OVER, best: `${kind} ${you}-${cpu}` };
  }
  // 'action': a mid-match frame.
  runMatch(world, ACTION_SECONDS, 0);
  return { screen: SCREEN_PLAY, best: '' };
}

/** The same autopilot, for the Node seed scan: play a whole match and report the score and stats. */
export function simMatch(world) {
  world.reset(0, true);
  world.state.phase = 'play';
  runMatch(world, MATCH_SECONDS + 5, 0);
  const s = world.state.stats;
  return { you: world.state.scoreYou, cpu: world.state.scoreCpu, shotsYou: s.shotsYou, shotsCpu: s.shotsCpu, savesYou: s.savesYou, savesCpu: s.savesCpu };
}

/** Play until the first YOU goal; returns the match clock when it happened, or null. */
export function simFirstYouGoal(world) {
  world.reset(0, true);
  world.state.phase = 'play';
  const random = createRandom(4242);
  const limit = Math.floor(MATCH_SECONDS / STEP);
  for (let index = 0; index < limit; index += 1) {
    const events = world.step(STEP, autopilotInput(world.state, random));
    if (events & EVENT_GOAL_YOU) return world.state.clock;
    if (events & EVENT_OVER) return null;
  }
  return null;
}

/** Score at a fixed moment, for picking the action screenshot. */
export function simScoreAt(world, seconds) {
  world.reset(0, true);
  world.state.phase = 'play';
  runMatch(world, seconds, 0);
  return { you: world.state.scoreYou, cpu: world.state.scoreCpu, clock: world.state.clock };
}
