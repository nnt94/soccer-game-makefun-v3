// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// Sunset Strikers v3: five-a-side top-down soccer, red YOU (attacks right) vs blue CPU.
// New in v3: three difficulties (Easy / Medium / Hard) chosen on the title screen —
// each one retunes the CPU's decisions, shooting range, keeper and pressing, so the
// match is a contest instead of a walkover.

export const FIELD = { width: 1280, height: 720 };

/** The pitch itself, inside the crowd ring and the ad boards. */
export const PITCH = { x: 70, y: 70, width: 1140, height: 580 };
export const GOAL = { halfHeight: 70, depth: 26 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match lasts two minutes of play; the clock freezes during goal celebrations. */
export const MATCH_SECONDS = 120;
/** How long the GOAL banner stays up before the next kick-off. */
export const CELEBRATION_SECONDS = 2.5;

export const PLAYER = {
  radius: 13,
  speed: 252,
  /** A dribbling carrier is a little slower, so pressure can catch up. */
  carrierFactor: 0.85,
  /** Seconds a defender must stay glued to the carrier to win the ball. */
  stealTime: 1.0,
  /** Seconds after losing the ball before the same player can steal it back. */
  stealCooldown: 1.0,
};

export const BALL = {
  radius: 7,
  /** Exponential velocity decay per second while the ball rolls free. */
  friction: 1.15,
  maxSpeed: 900,
  /** How many past positions the ball trail keeps, for the fading trail. */
  trailLength: 12,
};

export const KICK = {
  shootSpeed: 540,
  passSpeed: 430,
  /** Seconds after a kick before the same player may kick again. */
  cooldown: 0.3,
};

/**
 * The three difficulties. Medium is the tuned v3 match: the CPU decides in
 * 0.35–0.7 s, shoots from 360 px, its keeper tracks the ball at 0.55 and moves
 * at 0.75x, its pressers run at 0.85x and it passes 65% of the time. Easy is
 * the relaxed v2-like game; Hard is the same shape turned up further.
 * keeperTrack is how much of the ball's offset from centre the keeper mirrors;
 * keeperSpeed is his movement speed as a fraction of a player's.
 */
export const DIFFICULTY = {
  easy: {
    label: 'Easy',
    decideMin: 0.7,
    decideMax: 1.2,
    freshGainMin: 0.8,
    freshGainMax: 1.3,
    shootRange: 260,
    keeperTrack: 0.35,
    keeperSpeed: 0.55,
    pressSpeed: 0.75,
    passProb: 0.5,
  },
  medium: {
    label: 'Medium',
    decideMin: 0.3,
    decideMax: 0.6,
    freshGainMin: 0.4,
    freshGainMax: 0.7,
    shootRange: 450,
    keeperTrack: 0.5,
    keeperSpeed: 0.7,
    pressSpeed: 0.88,
    passProb: 0.25,
  },
  hard: {
    label: 'Hard',
    decideMin: 0.2,
    decideMax: 0.45,
    freshGainMin: 0.25,
    freshGainMax: 0.5,
    shootRange: 480,
    keeperTrack: 0.65,
    keeperSpeed: 0.85,
    pressSpeed: 0.9,
    passProb: 0.2,
  },
};

/** The difficulty a fresh match starts on. */
export const DEFAULT_DIFFICULTY = 'medium';

/** The keeper's seeded save error, in pixels either side of perfect. */
export const KEEPER_ERROR = 16;

export const PALETTE = {
  backdrop: '#0d1f14',
  pitchA: '#2f9e4f',
  pitchB: '#2a8f47',
  line: 'rgba(255,255,255,0.85)',
  crowdA: '#f2c94c',
  crowdB: '#e5534b',
  crowdC: '#4fc3f7',
  crowdD: '#f5f0e6',
  boardA: '#f2c94c',
  boardB: '#e5534b',
  boardC: '#ffffff',
  you: '#e5484d',
  youDark: '#a92e33',
  cpu: '#3f7fe0',
  cpuDark: '#2a56a0',
  ball: '#ffffff',
  panel: '#101c15',
  text: '#f5f7f2',
  muted: '#b8c4bb',
  gold: '#f2c94c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-strikers.best';
