// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. The pitch has mow stripes and full markings, goals with nets, a crowd ring and
// ad boards along the bottom edge (never the top, where the scoreboard lives).
// New in v3: the title screen carries three difficulty boxes (Easy / Medium / Hard),
// the full-time panel shows match stats, the ball leaves a fading trail, a goal flashes
// gold across the screen, and the crowd bobs to the match clock — the bob is driven by
// the clock, never by Math.random, so a staged scene always paints the same frame.
import { CELEBRATION_SECONDS, DIFFICULTY, FIELD, FONT, GOAL, PALETTE, PITCH } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 32, bottom: 76 };
const BOARDS = ['SUNSET STRIKERS', 'MAKE.FUN', 'GOAL!', 'SOCCER 5-A-SIDE', 'PLAY NOW', 'TOP BIN!', 'DERBY DAY'];
const BOARD_COLORS = [PALETTE.boardA, PALETTE.boardB, PALETTE.boardC];

// The title panel's geometry, shared by the drawing and by difficultyAt() so a click
// on a box always lands where the box is painted.
const TITLE_LINES = 5;
const TITLE_BOX_H = 46;
const TITLE_BOX_GAP = 16;
const TITLE_BOX_W = 160;
const TITLE_HEIGHT = PANEL.top + TITLE_LINES * PANEL.line + 14 + TITLE_BOX_H + PANEL.bottom;
const TITLE_Y = (FIELD.height - TITLE_HEIGHT) / 2;
const TITLE_X = (FIELD.width - PANEL.width) / 2;
const TITLE_BOX_Y = TITLE_Y + PANEL.top + TITLE_LINES * PANEL.line + 14;
const TITLE_BOX_X0 = TITLE_X + (PANEL.width - (3 * TITLE_BOX_W + 2 * TITLE_BOX_GAP)) / 2;
const DIFF_ORDER = ['easy', 'medium', 'hard'];

/** The three difficulty boxes in logical coordinates, for click detection. */
export function difficultyBoxes() {
  return DIFF_ORDER.map((name, i) => ({
    name,
    x: TITLE_BOX_X0 + i * (TITLE_BOX_W + TITLE_BOX_GAP),
    y: TITLE_BOX_Y,
    w: TITLE_BOX_W,
    h: TITLE_BOX_H,
  }));
}

/** Which difficulty box (if any) a logical point falls in. */
export function difficultyAt(x, y) {
  for (const box of difficultyBoxes()) {
    if (x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h) return box.name;
  }
  return null;
}

/** The crowd is fixed at boot from its own seeded random, so it never flickers or moves. */
function buildCrowd() {
  const random = createRandom(20261207);
  const dots = [];
  const colors = [PALETTE.crowdA, PALETTE.crowdB, PALETTE.crowdC, PALETTE.crowdD];
  for (let i = 0; i < 520; i += 1) {
    const side = Math.floor(random() * 4);
    let x;
    let y;
    if (side === 0) {
      x = PITCH.x + random() * PITCH.width;
      y = 12 + random() * 44;
    } else if (side === 1) {
      x = PITCH.x + random() * PITCH.width;
      y = FIELD.height - 58 + random() * 44;
    } else if (side === 2) {
      x = 10 + random() * 44;
      y = PITCH.y + random() * PITCH.height;
    } else {
      x = FIELD.width - 54 + random() * 44;
      y = PITCH.y + random() * PITCH.height;
    }
    dots.push({ x, y, r: 2.5 + random() * 2.5, color: colors[Math.floor(random() * colors.length)] });
  }
  return dots;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const crowd = buildCrowd();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  /** Convert client pixels to logical playfield coordinates. */
  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * FIELD.width,
      y: ((clientY - rect.top) / rect.height) * FIELD.height,
    };
  }

  /** Convert logical playfield coordinates to canvas pixels (for the mouse-aim marker). */
  function toCanvas(lx, ly) {
    return { x: view.x + lx * view.scale, y: view.y + ly * view.scale };
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  /** The crowd bobs to the match clock: the same clock, the same frame, every time. */
  function drawCrowd(state) {
    for (let i = 0; i < crowd.length; i += 1) {
      const dot = crowd[i];
      const bob = Math.sin(state.clock * 2.2 + i * 1.7) * 2.5;
      context.fillStyle = dot.color;
      context.beginPath();
      context.arc(dot.x, dot.y + bob, dot.r, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawBoards() {
    const y = FIELD.height - 62;
    const w = PITCH.width / BOARDS.length;
    for (let i = 0; i < BOARDS.length; i += 1) {
      context.fillStyle = BOARD_COLORS[i % BOARD_COLORS.length];
      context.fillRect(PITCH.x + i * w + 2, y, w - 4, 26);
      context.fillStyle = i % 3 === 2 ? '#222' : i % 3 === 0 ? '#222' : '#fff';
      context.font = `bold 13px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(BOARDS[i], PITCH.x + i * w + w / 2, y + 14);
    }
    context.textBaseline = 'alphabetic';
  }

  function line(x1, y1, x2, y2) {
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }

  function drawPitch() {
    // Mow stripes.
    const stripes = 12;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
      context.fillRect(PITCH.x + (i * PITCH.width) / stripes, PITCH.y, PITCH.width / stripes + 1, PITCH.height);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    line(PITCH.x + PITCH.width / 2, PITCH.y, PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 80, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes.
    const boxW = 150;
    const boxH = 300;
    context.strokeRect(PITCH.x, PITCH.y + (PITCH.height - boxH) / 2, boxW, boxH);
    context.strokeRect(PITCH.x + PITCH.width - boxW, PITCH.y + (PITCH.height - boxH) / 2, boxW, boxH);
    // Penalty spots.
    context.beginPath();
    context.arc(PITCH.x + 105, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(PITCH.x + PITCH.width - 105, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
    context.fill();
    // Corner arcs (quarter-circles inside the pitch).
    const cr = 22;
    context.beginPath();
    context.arc(PITCH.x, PITCH.y, cr, 0, Math.PI / 2);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x + PITCH.width, PITCH.y, cr, Math.PI / 2, Math.PI);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x, PITCH.y + PITCH.height, cr, -Math.PI / 2, 0);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x + PITCH.width, PITCH.y + PITCH.height, cr, Math.PI, Math.PI * 1.5);
    context.stroke();
    // Goals with nets, outside each end.
    drawGoal(PITCH.x, -1);
    drawGoal(PITCH.x + PITCH.width, 1);
    // Corner flags.
    context.fillStyle = PALETTE.gold;
    for (const [fx, fy] of [
      [PITCH.x, PITCH.y],
      [PITCH.x + PITCH.width, PITCH.y],
      [PITCH.x, PITCH.y + PITCH.height],
      [PITCH.x + PITCH.width, PITCH.y + PITCH.height],
    ]) {
      context.fillRect(fx - 2, fy - 16, 3, 16);
      context.beginPath();
      context.moveTo(fx + 1, fy - 16);
      context.lineTo(fx + 14, fy - 12);
      context.lineTo(fx + 1, fy - 8);
      context.closePath();
      context.fill();
    }
  }

  function drawGoal(lineX, dir) {
    const cy = PITCH.y + PITCH.height / 2;
    const top = cy - GOAL.halfHeight;
    const x0 = lineX;
    const x1 = lineX + dir * GOAL.depth;
    context.strokeStyle = '#ffffff';
    context.lineWidth = 4;
    context.strokeRect(Math.min(x0, x1), top, GOAL.depth, GOAL.halfHeight * 2);
    context.strokeStyle = 'rgba(255,255,255,0.45)';
    context.lineWidth = 1;
    for (let i = 1; i < 4; i += 1) {
      line(x0 + (dir * GOAL.depth * i) / 4, top, x0 + (dir * GOAL.depth * i) / 4, top + GOAL.halfHeight * 2);
    }
    for (let i = 1; i < 6; i += 1) {
      line(Math.min(x0, x1), top + (GOAL.halfHeight * 2 * i) / 6, Math.max(x0, x1), top + (GOAL.halfHeight * 2 * i) / 6);
    }
  }

  function drawPlayers(state) {
    for (let i = 0; i < state.players.length; i += 1) {
      const p = state.players[i];
      const isControlled = i === state.controlled && state.phase === 'play';
      if (isControlled) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 2.5;
        context.beginPath();
        context.arc(p.x, p.y, 20, 0, Math.PI * 2);
        context.stroke();
      }
      context.fillStyle = 'rgba(0,0,0,0.32)';
      context.beginPath();
      context.ellipse(p.x + 3, p.y + 13, 14, 6, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = p.team === 0 ? PALETTE.you : PALETTE.cpu;
      context.beginPath();
      context.arc(p.x, p.y, 13, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = p.team === 0 ? PALETTE.youDark : PALETTE.cpuDark;
      context.lineWidth = 2;
      context.stroke();
      context.fillStyle = '#ffffff';
      context.font = `bold 12px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(p.num), p.x, p.y + 0.5);
      context.textBaseline = 'alphabetic';
    }
  }

  /** The ball's fading trail, newest first, from the world's preallocated ring. */
  function drawBallTrail(state) {
    const n = state.trailCount;
    for (let i = 0; i < n; i += 1) {
      const slot = state.trail[(state.trailHead - 1 - i + state.trail.length) % state.trail.length];
      const alpha = 0.22 * (1 - i / n);
      context.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
      context.beginPath();
      context.arc(slot.x, slot.y, Math.max(2, 6 - i * 0.4), 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawBall(state) {
    drawBallTrail(state);
    const b = state.ball;
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.ellipse(b.x + 2, b.y + 6, 7, 3.5, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(b.x, b.y, 7, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#222';
    context.lineWidth = 1;
    context.stroke();
    context.fillStyle = '#222';
    context.beginPath();
    context.arc(b.x - 2, b.y - 1, 2, 0, Math.PI * 2);
    context.fill();
  }

  function formatClock(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  function drawHud(state, screen) {
    const cx = FIELD.width / 2;
    context.fillStyle = 'rgba(10,20,14,0.85)';
    context.fillRect(cx - 190, 8, 380, 64);
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.lineWidth = 1;
    context.strokeRect(cx - 190, 8, 380, 64);
    text('YOU', cx - 168, 36, 22, PALETTE.you, 'left');
    text(`${state.scoreYou} – ${state.scoreCpu}`, cx, 36, 28, PALETTE.text, 'center');
    text('CPU', cx + 168, 36, 22, PALETTE.cpu, 'right');
    text(formatClock(state.clock), cx, 62, 19, PALETTE.text, 'center');
    // The series score rides under the scoreboard once a match is on the books.
    const s = state.series;
    if (s.match > 0 || s.you > 0 || s.cpu > 0) {
      text(`Series ${s.you} – ${s.cpu}`, cx, 92, 16, PALETTE.muted, 'center');
    }
  }

  /** A gold flash over the whole field while a goal is celebrated, fading with the timer. */
  function drawGoalFlash(state) {
    const alpha = 0.2 * (state.goalTimer / CELEBRATION_SECONDS);
    if (alpha <= 0) return;
    context.fillStyle = `rgba(242,201,76,${alpha.toFixed(3)})`;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
  }

  function drawGoalBanner(state) {
    context.fillStyle = 'rgba(10,20,14,0.72)';
    context.fillRect(0, FIELD.height / 2 - 58, FIELD.width, 116);
    const youScored = state.goalText.includes('YOU score');
    text('GOAL!', FIELD.width / 2, FIELD.height / 2 - 6, 54, PALETTE.gold, 'center');
    text(state.goalText, FIELD.width / 2, FIELD.height / 2 + 38, 26, youScored ? PALETTE.you : PALETTE.cpu, 'center');
  }

  function drawPanel(title, lines, prompt, titleColor) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = 'rgba(255,255,255,0.2)';
    context.lineWidth = 1;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 48, titleColor || PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 23, PALETTE.gold, 'center');
  }

  /** The title screen: the game, the rules, and three difficulty boxes to pick from. */
  function drawTitle(state, best) {
    const x = TITLE_X;
    const y = TITLE_Y;
    const height = TITLE_HEIGHT;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = 'rgba(255,255,255,0.2)';
    context.lineWidth = 1;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text('SUNSET STRIKERS', FIELD.width / 2, y + 78, 48, PALETTE.gold, 'center');
    const lines = [
      'Five-a-side. Two minutes. Red is YOU, blue is the CPU.',
      'Move with WASD or the arrow keys. The ringed player is yours.',
      'Space shoots — aim with the mouse. Click passes to a teammate.',
      'Steal the ball by staying close to the carrier. Most goals wins.',
      best ? `Best result: ${best}` : 'No match played yet — make this one count.',
    ];
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    // Difficulty boxes: the selected one is gold, the others are dark.
    for (const box of difficultyBoxes()) {
      const selected = box.name === state.difficulty;
      context.fillStyle = selected ? PALETTE.gold : 'rgba(255,255,255,0.08)';
      context.fillRect(box.x, box.y, box.w, box.h);
      context.strokeStyle = selected ? PALETTE.gold : 'rgba(255,255,255,0.35)';
      context.lineWidth = selected ? 2 : 1;
      context.strokeRect(box.x, box.y, box.w, box.h);
      context.font = `bold 18px ${FONT}`;
      context.fillStyle = selected ? '#222' : PALETTE.text;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      const key = box.name === 'easy' ? '1' : box.name === 'medium' ? '2' : '3';
      context.fillText(`${key} · ${DIFFICULTY[box.name].label}`, box.x + box.w / 2, box.y + box.h / 2 + 1);
      context.textBaseline = 'alphabetic';
    }
    text('Pick a difficulty, then press Space or click to kick off', FIELD.width / 2, y + height - 38, 23, PALETTE.gold, 'center');
    // The series standing sits below the panel: the match about to start is
    // always match + 1, since the counter only counts finished matches.
    const s = state.series;
    const decided = s.you >= 2 || s.cpu >= 2 || s.match >= 3;
    const seriesText = decided
      ? `Series won by ${s.you > s.cpu ? 'YOU' : 'CPU'} — ${s.you} – ${s.cpu}`
      : `Series: YOU ${s.you} – ${s.cpu} CPU · Match ${s.match + 1} of 3`;
    text(seriesText, FIELD.width / 2, y + height + 32, 20, PALETTE.muted, 'center');
    text('Press H for help', FIELD.width / 2, y + height + 58, 18, PALETTE.muted, 'center');
  }

  /** The match log as short lines: the last four goals and saves, oldest first. */
  function eventLines(state) {
    const lines = [];
    const start = Math.max(0, state.eventCount - 4);
    for (let i = start; i < state.eventCount; i += 1) {
      const g = state.eventLog[i];
      const who = g.team === 0 ? 'YOU' : 'CPU';
      if (g.goal) lines.push(`${g.minute}'  #${g.scorer} ${who} scores — ${g.you} – ${g.cpu}`);
      else lines.push(`${g.minute}'  #${g.scorer} ${who} save`);
    }
    return lines;
  }

  /**
   * Man of the match, from the same numbers the world keeps: three points a
   * goal, one a save for a keeper, shirt order breaking ties so the same
   * match always names the same player. A quiet match names nobody.
   */
  function motmLine(state) {
    let best = null;
    let bestScore = 0;
    for (let i = 0; i < state.players.length; i += 1) {
      const p = state.players[i];
      let score = state.goalsByPlayer[i] * 3;
      let saves = 0;
      if (p.role === 'GK') {
        saves = p.team === 0 ? state.stats.savesYou : state.stats.savesCpu;
        score += saves;
      }
      if (score > bestScore) {
        bestScore = score;
        best = { num: p.num, team: p.team, goals: state.goalsByPlayer[i], saves };
      }
    }
    if (!best) return 'Man of the match: no standout performance';
    const who = best.team === 0 ? 'YOU' : 'CPU';
    const parts = [];
    if (best.goals > 0) parts.push(`${best.goals} goal${best.goals > 1 ? 's' : ''}`);
    if (best.saves > 0) parts.push(`${best.saves} save${best.saves > 1 ? 's' : ''}`);
    return `Man of the match: #${best.num} ${who} — ${parts.join(' and ')}`;
  }

  /** One line for the best-of-three series, as it stands after this match. */
  function seriesLine(state) {
    const s = state.series;
    if (s.you >= 2 || s.cpu >= 2) return `Series won by ${s.you > s.cpu ? 'YOU' : 'CPU'} — ${s.you} – ${s.cpu}`;
    if (s.match >= 3) return `Series drawn — ${s.you} – ${s.cpu}`;
    return `Series: YOU ${s.you} – ${s.cpu} CPU · Match ${s.match} of 3 done`;
  }

  /** The full-time lines: score, shots, possession and saves, then the best result. */
  function fullTimeLines(state, best) {
    const s = state.stats;
    const totalPoss = s.possYou + s.possCpu;
    const possYou = totalPoss > 0 ? Math.round((s.possYou / totalPoss) * 100) : 50;
    return [
      `Final score: YOU ${state.scoreYou} – ${state.scoreCpu} CPU`,
      `Shots: YOU ${s.shotsYou} – ${s.shotsCpu} CPU`,
      `Possession: YOU ${possYou}% – ${100 - possYou}% CPU`,
      `Saves: YOU ${s.savesYou} – ${s.savesCpu} CPU`,
      best ? `Best result: ${best}` : '',
    ];
  }

  /** Paint one frame: the ground, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, mouse, help) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawCrowd(state);
    drawPitch();
    drawBoards();
    drawPlayers(state);
    drawBall(state);
    if (state.phase === 'goal') drawGoalFlash(state);
    if (screen === SCREEN_TITLE) {
      if (help) {
        drawPanel('HOW TO PLAY', [
          'Move with WASD or the arrow keys — the ringed player is yours.',
          'Space shoots: aim with the mouse first, then press Space.',
          'Click anywhere to pass toward a teammate in that direction.',
          'Stay close to the carrier to steal the ball back.',
          'Keys 1, 2 and 3 pick Easy, Medium or Hard on this screen.',
          'P or Escape pauses; H opens and closes this help.',
          'Two minutes, most goals wins the match.',
          'First to two match wins takes the best-of-three series.',
        ], 'Press H to close this panel', PALETTE.gold);
        return;
      }
      drawTitle(state, best);
      return;
    }
    drawHud(state, screen);
    if (mouse && screen === SCREEN_PLAY && state.phase === 'play') {
      const m = toCanvas(mouse.x, mouse.y);
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.strokeStyle = 'rgba(255,255,255,0.85)';
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(m.x, m.y, 9, 0, Math.PI * 2);
      context.stroke();
      line(m.x - 13, m.y, m.x - 5, m.y);
      line(m.x + 5, m.y, m.x + 13, m.y);
      line(m.x, m.y - 13, m.x, m.y - 5);
      line(m.x, m.y + 5, m.x, m.y + 13);
      context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    }
    if (state.phase === 'goal' && screen === SCREEN_PLAY) drawGoalBanner(state);
    else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The clock is stopped. The crowd waits.'], 'Press P or Space to resume');
    } else if (screen === SCREEN_OVER) {
      const you = state.scoreYou;
      const cpu = state.scoreCpu;
      const verdict = you > cpu ? 'You win!' : you < cpu ? 'CPU wins.' : 'A draw.';
      const titleColor = you > cpu ? PALETTE.gold : PALETTE.text;
      const s = state.series;
      const decided = s.you >= 2 || s.cpu >= 2 || s.match >= 3;
      const prompt = decided ? 'Series decided — press Space or click for a new series' : 'Press Space or click to play again';
      const lines = fullTimeLines(state, best).concat([motmLine(state), seriesLine(state)], eventLines(state));
      drawPanel(`FULL TIME — ${verdict}`, lines, prompt, titleColor);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toLogical };
}
