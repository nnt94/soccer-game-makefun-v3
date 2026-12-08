// Keyboard and pointer input. Held keys give a steering direction; one-shot presses (shoot,
// pass, start, pause, difficulty, help) are queued as bit flags and taken once by the loop, so a
// press between two frames is never lost and never counted twice. Space is both the shoot
// button in play and the confirm button on the title / full-time screens — the loop decides
// by screen, so a confirming press never also shoots. Keys 1, 2 and 3 pick the difficulty
// on the title screen and are ignored everywhere else; H opens the help panel there.

export const ACTION_CONFIRM = 1;
export const ACTION_SHOOT = 2;
export const ACTION_PAUSE = 4;
export const ACTION_DIFF_EASY = 8;
export const ACTION_DIFF_MEDIUM = 16;
export const ACTION_DIFF_HARD = 32;
export const ACTION_HELP = 64;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const DIFF = new Map([
  ['Digit1', ACTION_DIFF_EASY],
  ['Digit2', ACTION_DIFF_MEDIUM],
  ['Digit3', ACTION_DIFF_HARD],
]);
const HELP = new Set(['KeyH']);

export function createInput(target) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let actions = 0;
  let mouseX = 0;
  let mouseY = 0;
  let click = null;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM | ACTION_SHOOT;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (DIFF.has(event.code)) {
      if (!event.repeat) actions |= DIFF.get(event.code);
    } else if (HELP.has(event.code)) {
      if (!event.repeat) actions |= ACTION_HELP;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
  });
  target.addEventListener('pointermove', (event) => {
    mouseX = event.clientX;
    mouseY = event.clientY;
  });
  target.addEventListener('pointerdown', (event) => {
    mouseX = event.clientX;
    mouseY = event.clientY;
    click = { x: event.clientX, y: event.clientY };
  });

  return {
    /** Steering -1..1 on each axis, from the held movement keys. */
    move() {
      return { x: (right ? 1 : 0) - (left ? 1 : 0), y: (down ? 1 : 0) - (up ? 1 : 0) };
    },
    /** The mouse position in client pixels; the loop converts it to pitch coordinates. */
    mouse() {
      return { x: mouseX, y: mouseY };
    },
    /** The queued click since the last call, in client pixels, or null. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
