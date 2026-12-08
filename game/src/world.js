// The game's rules and state, with no drawing and no browser in it: five-a-side soccer —
// players, ball physics, dribbling, shooting, passing, steals, formation AI, goalkeepers,
// goals, kick-offs and the two-minute clock. step() advances one fixed step and returns
// what happened as bit flags, so the caller can react without the world knowing about
// screens or sound. Nothing here allocates after createWorld returns: the ball trail is
// a preallocated ring, and the match stats are plain numbers on the state.
//
// Teams: 0 is YOU (red, defends the left goal, attacks right), 1 is the CPU (blue).
// reset() consumes no random, so a world reset twice plays exactly like one reset once.
// Difficulty lives on the state and only retunes the CPU: its decide times, shooting
// range, keeper tracking and speed, pressing speed and passing eagerness. The stats
// (shots, possession seconds, saves) reset with a new match and feed the full-time
// screen, so a match tells its own story.

import { BALL, CELEBRATION_SECONDS, DEFAULT_DIFFICULTY, DIFFICULTY, GOAL, KEEPER_ERROR, KICK, MATCH_SECONDS, PITCH, PLAYER, STEP } from './config.js';

export const EVENT_GOAL_YOU = 1;
export const EVENT_GOAL_CPU = 2;
export const EVENT_OVER = 4;
export const EVENT_SAVE = 8;
export const EVENT_KICK = 16;

const TEAM_YOU = 0;
const TEAM_CPU = 1;

const CX = PITCH.x + PITCH.width / 2;
const CY = PITCH.y + PITCH.height / 2;

function clamp(value, min, max) {
  return value < min ? min : value > max ? value : value;
}

function dist(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Formation spots, from the left goal outward: GK, two defenders, two forwards. */
function formation(team) {
  const spots = [
    { role: 'GK', num: 1, x: PITCH.x + 34, y: CY },
    { role: 'DF', num: 4, x: PITCH.x + 250, y: PITCH.y + 150 },
    { role: 'DF', num: 5, x: PITCH.x + 250, y: PITCH.y + PITCH.height - 150 },
    { role: 'FW', num: 9, x: PITCH.x + 470, y: PITCH.y + 200 },
    { role: 'FW', num: 10, x: PITCH.x + 470, y: PITCH.y + PITCH.height - 200 },
  ];
  if (team === TEAM_CPU) {
    for (const spot of spots) spot.x = PITCH.x + PITCH.width - (spot.x - PITCH.x);
  }
  return spots;
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    const spots = formation(team);
    for (let i = 0; i < spots.length; i += 1) {
      const spot = spots[i];
      players.push({
        team,
        role: spot.role,
        num: spot.num,
        x: spot.x,
        y: spot.y,
        homeX: spot.x,
        homeY: spot.y,
        fx: team === TEAM_YOU ? 1 : -1,
        fy: 0,
        decideTimer: 1.6,
        kickCooldown: 0,
        stealCooldown: 0,
        pressTimer: 0,
      });
    }
  }
  const ball = { x: CX, y: CY, vx: 0, vy: 0, owner: null, passTarget: null, lastTouch: null, grace: 0 };
  // The ball trail: a preallocated ring of past free-ball positions, newest first
  // when read through trailAt(). Nothing allocates while the match runs.
  const trail = [];
  for (let i = 0; i < BALL.trailLength; i += 1) trail.push({ x: CX, y: CY });
  // The match log: preallocated slots for goals and saves, oldest first, so the
  // full-time screen can retell the match. A slot records who did it, in which
  // minute, wearing which number, and the score right after a goal.
  const eventLog = [];
  for (let i = 0; i < 16; i += 1) eventLog.push({ team: -1, minute: 0, scorer: 0, goal: false, you: 0, cpu: 0 });
  // Goals per player, by index into players: the man-of-the-match race.
  const goalsByPlayer = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const state = {
    players,
    ball,
    trail,
    trailHead: 0,
    trailCount: 0,
    scoreYou: 0,
    scoreCpu: 0,
    clock: MATCH_SECONDS,
    phase: 'title',
    goalTimer: 0,
    goalText: '',
    controlled: 3,
    kickoffTeam: TEAM_YOU,
    difficulty: DEFAULT_DIFFICULTY,
    stats: { shotsYou: 0, shotsCpu: 0, possYou: 0, possCpu: 0, savesYou: 0, savesCpu: 0 },
    eventLog,
    eventCount: 0,
    goalsByPlayer,
    series: { you: 0, cpu: 0, match: 0 },
  };

  /** The CPU tuning for the current difficulty; Medium is the tuned v3 match. */
  function diff() {
    return DIFFICULTY[state.difficulty] || DIFFICULTY[DEFAULT_DIFFICULTY];
  }

  function setDifficulty(name) {
    if (DIFFICULTY[name]) state.difficulty = name;
  }

  function kickoffPlayer(team) {
    // The first forward of the kicking-off team takes the kick-off.
    for (const p of players) if (p.team === team && p.role === 'FW') return p;
    return players[team * 5];
  }

  function placeTeams() {
    for (const p of players) {
      p.x = p.homeX;
      p.y = p.homeY;
      p.fx = p.team === TEAM_YOU ? 1 : -1;
      p.fy = 0;
      p.decideTimer = 1.6;
      p.kickCooldown = 0;
      p.stealCooldown = 0;
      p.pressTimer = 0;
    }
  }

  /** Full reset for a new match, or positions-only for the next kick-off. */
  function reset(kickoffTeam = TEAM_YOU, full = true) {
    if (full) {
      state.scoreYou = 0;
      state.scoreCpu = 0;
      state.clock = MATCH_SECONDS;
      state.phase = 'title';
      state.goalText = '';
      state.stats.shotsYou = 0;
      state.stats.shotsCpu = 0;
      state.stats.possYou = 0;
      state.stats.possCpu = 0;
      state.stats.savesYou = 0;
      state.stats.savesCpu = 0;
      state.eventCount = 0;
      for (let i = 0; i < goalsByPlayer.length; i += 1) goalsByPlayer[i] = 0;
    }
    state.kickoffTeam = kickoffTeam;
    state.goalTimer = 0;
    state.trailHead = 0;
    state.trailCount = 0;
    placeTeams();
    ball.x = CX;
    ball.y = CY;
    ball.vx = 0;
    ball.vy = 0;
    ball.passTarget = null;
    ball.lastTouch = null;
    ball.grace = 0;
    ball.owner = kickoffPlayer(kickoffTeam);
    state.controlled = kickoffTeam === TEAM_YOU ? players.indexOf(ball.owner) : 3;
  }

  function goalLineX(team) {
    // The goal line the team attacks: YOU attacks right, CPU attacks left.
    return team === TEAM_YOU ? PITCH.x + PITCH.width : PITCH.x;
  }

  function movePlayer(p, mx, my, dt, isCarrier, speedMul = 1) {
    const len = Math.hypot(mx, my);
    if (len < 0.01) return;
    const speed = PLAYER.speed * (isCarrier ? PLAYER.carrierFactor : 1) * speedMul;
    const nx = mx / len;
    const ny = my / len;
    p.x = clamp(p.x + nx * speed * dt, PITCH.x + PLAYER.radius, PITCH.x + PITCH.width - PLAYER.radius);
    p.y = clamp(p.y + ny * speed * dt, PITCH.y + PLAYER.radius, PITCH.y + PITCH.height - PLAYER.radius);
    p.fx = nx;
    p.fy = ny;
  }

  function kick(p, tx, ty, speed) {
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / len) * speed;
    ball.vy = (dy / len) * speed;
    ball.owner = null;
    ball.lastTouch = p;
    // A kicked ball ignores players for a moment, so it cannot die on the
    // pressing defender standing on the shooter's toes.
    ball.grace = 0.12;
    p.kickCooldown = KICK.cooldown;
  }

  function gainPossession(p) {
    ball.owner = p;
    ball.vx = 0;
    ball.vy = 0;
    ball.passTarget = null;
    if (p.team === TEAM_YOU) state.controlled = players.indexOf(p);
    if (p.team === TEAM_CPU) p.decideTimer = diff().freshGainMin + random() * (diff().freshGainMax - diff().freshGainMin);
    p.pressTimer = 0;
    p.stealCooldown = PLAYER.stealCooldown;
  }

  function keeperCovers(keeper, ballY) {
    return Math.abs(keeper.y - ballY) < 30;
  }

  /**
   * Note one match event (a goal or a save) in the log. The minute counts from
   * kick-off, so a goal at 112 seconds left is a first-minute goal. The log
   * holds sixteen events; a wild match simply stops recording after that.
   */
  function logEvent(team, scorerNum, isGoal) {
    if (state.eventCount >= eventLog.length) return;
    const slot = eventLog[state.eventCount];
    slot.team = team;
    slot.minute = Math.floor((MATCH_SECONDS - state.clock) / 60) + 1;
    slot.scorer = scorerNum;
    slot.goal = isGoal;
    slot.you = state.scoreYou;
    slot.cpu = state.scoreCpu;
    state.eventCount += 1;
  }

  function doGoal(scoringTeam) {
    if (scoringTeam === TEAM_YOU) state.scoreYou += 1;
    else state.scoreCpu += 1;
    // Credit the goal: the last touch when it belongs to the scoring team,
    // otherwise the scoring team's first forward takes the scorer's shirt.
    const scorer = ball.lastTouch && ball.lastTouch.team === scoringTeam
      ? ball.lastTouch
      : kickoffPlayer(scoringTeam);
    goalsByPlayer[players.indexOf(scorer)] += 1;
    logEvent(scoringTeam, scorer.num, true);
    state.goalText = scoringTeam === TEAM_YOU
      ? `GOAL! YOU score — ${state.scoreYou} – ${state.scoreCpu}`
      : `GOAL! CPU scores — ${state.scoreYou} – ${state.scoreCpu}`;
    state.phase = 'goal';
    state.goalTimer = CELEBRATION_SECONDS;
    ball.vx *= 0.2;
    ball.vy *= 0.2;
    // The team that conceded kicks off.
    state.kickoffTeam = scoringTeam === TEAM_YOU ? TEAM_CPU : TEAM_YOU;
    return scoringTeam === TEAM_YOU ? EVENT_GOAL_YOU : EVENT_GOAL_CPU;
  }

  /** Player-vs-player separation so nobody stands inside a teammate. */
  function separatePlayers() {
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        const a = players[i];
        const b = players[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = PLAYER.radius * 2;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }

  /** Record the ball's position in the trail ring while it rolls free. */
  function recordTrail() {
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed < 50) return;
    const slot = trail[state.trailHead];
    slot.x = ball.x;
    slot.y = ball.y;
    state.trailHead = (state.trailHead + 1) % trail.length;
    if (state.trailCount < trail.length) state.trailCount += 1;
  }

  /** Ball physics and collisions with players, run BEFORE the goal check so a keeper
   * standing on the line can stop a shot with his body. Returns event flags. */
  function ballStep(dt) {
    let events = 0;
    if (ball.owner) {
      const o = ball.owner;
      ball.x = o.x + o.fx * (PLAYER.radius + BALL.radius + 1);
      ball.y = o.y + o.fy * (PLAYER.radius + BALL.radius + 1);
      return events;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const decay = Math.exp(-BALL.friction * dt);
    ball.vx *= decay;
    ball.vy *= decay;
    if (ball.grace > 0) ball.grace -= dt;
    const speed = Math.hypot(ball.vx, ball.vy);
    recordTrail();

    // Pitch walls: top and bottom always bounce; the ends bounce outside the mouth.
    if (ball.y < PITCH.y + BALL.radius) {
      ball.y = PITCH.y + BALL.radius;
      ball.vy = Math.abs(ball.vy) * 0.6;
    } else if (ball.y > PITCH.y + PITCH.height - BALL.radius) {
      ball.y = PITCH.y + PITCH.height - BALL.radius;
      ball.vy = -Math.abs(ball.vy) * 0.6;
    }
    const inMouth = Math.abs(ball.y - CY) < GOAL.halfHeight - 2;
    if (ball.x < PITCH.x + BALL.radius && !inMouth) {
      ball.x = PITCH.x + BALL.radius;
      ball.vx = Math.abs(ball.vx) * 0.6;
    } else if (ball.x > PITCH.x + PITCH.width - BALL.radius && !inMouth) {
      ball.x = PITCH.x + PITCH.width - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * 0.6;
    }
    // The back of the net stops the ball.
    if (ball.x < PITCH.x - GOAL.depth + BALL.radius) ball.x = PITCH.x - GOAL.depth + BALL.radius;
    if (ball.x > PITCH.x + PITCH.width + GOAL.depth - BALL.radius) ball.x = PITCH.x + PITCH.width + GOAL.depth - BALL.radius;

    // Players: a slow ball is trapped, a fast one deflects off the body.
    // During the kick grace the ball passes through everyone.
    if (ball.grace <= 0) {
      for (const p of players) {
        const d = dist(ball.x, ball.y, p.x, p.y);
        if (d >= PLAYER.radius + BALL.radius) continue;
        if (speed < 300) {
          gainPossession(p);
          return events;
        }
        const nx = (ball.x - p.x) / (d || 1);
        const ny = (ball.y - p.y) / (d || 1);
        ball.x = p.x + nx * (PLAYER.radius + BALL.radius + 0.5);
        ball.y = p.y + ny * (PLAYER.radius + BALL.radius + 0.5);
        const along = ball.vx * nx + ball.vy * ny;
        if (along < 0) {
          ball.vx -= 1.55 * along * nx;
          ball.vy -= 1.55 * along * ny;
        }
      }
    }

    // A pass is received when the ball reaches its target.
    if (ball.passTarget) {
      const t = ball.passTarget;
      if (dist(ball.x, ball.y, t.x, t.y) < 34) gainPossession(t);
    }
    return events;
  }

  /** After collisions: did the ball cross a goal line inside the mouth? A keeper whose
   * line coverage reaches the ball saves it instead — the seeded error keeps corners open. */
  function goalStep() {
    let events = 0;
    const inMouth = Math.abs(ball.y - CY) < GOAL.halfHeight - 4;
    if (!inMouth || ball.owner) return events;
    if (ball.x > PITCH.x + PITCH.width + 2) {
      const keeper = players[5]; // CPU keeper defends the right goal.
      if (keeperCovers(keeper, ball.y)) {
        ball.x = PITCH.x + PITCH.width - BALL.radius - 1;
        ball.vx = -Math.abs(ball.vx) * 0.45;
        ball.vy += (random() * 2 - 1) * KEEPER_ERROR * 8;
        state.stats.savesCpu += 1;
        logEvent(TEAM_CPU, 1, false);
        return EVENT_SAVE;
      }
      return doGoal(TEAM_YOU);
    }
    if (ball.x < PITCH.x - 2) {
      const keeper = players[0]; // YOU keeper defends the left goal.
      if (keeperCovers(keeper, ball.y)) {
        ball.x = PITCH.x + BALL.radius + 1;
        ball.vx = Math.abs(ball.vx) * 0.45;
        ball.vy += (random() * 2 - 1) * KEEPER_ERROR * 8;
        state.stats.savesYou += 1;
        logEvent(TEAM_YOU, 1, false);
        return EVENT_SAVE;
      }
      return doGoal(TEAM_CPU);
    }
    return events;
  }

  function aiStep(p, dt) {
    const targetX = goalLineX(p.team);
    const carrier = ball.owner;
    const d = diff();

    /**
     * Dribble at the goal, sidestepping the nearest defender instead of running
     * straight into him: the veer is perpendicular to the goal run, on the side
     * away from the defender, so the carrier keeps advancing while slipping past
     * pressure. Without it the carrier runs head-on into the presser and is
     * stripped before ever reaching shooting range.
     */
    function carrierDribble() {
      let mx = targetX - p.x;
      let my = CY - p.y;
      let nearest = null;
      let nearestD = 110;
      for (const o of players) {
        if (o.team === p.team) continue;
        const d2 = dist(p.x, p.y, o.x, o.y);
        if (d2 < nearestD) {
          nearestD = d2;
          nearest = o;
        }
      }
      if (nearest) {
        const glen = Math.hypot(mx, my) || 1;
        const gx = mx / glen;
        const gy = my / glen;
        // Which side of the goal run is the defender on?
        const cross = gx * (nearest.y - p.y) - gy * (nearest.x - p.x);
        const px = -gy;
        const py = gx;
        const side = cross > 0 ? -1 : 1;
        mx = gx + px * side * 0.7;
        my = gy + py * side * 0.7;
      }
      movePlayer(p, mx, my, dt, true);
    }

    if (p.role === 'GK') {
      // Hold the line between the ball and the goal's centre — never a perfect
      // mirror of the ball, so a shot into the corner beats him. Rush out only
      // when a loose ball comes right at him.
      const gx = p.team === TEAM_YOU ? PITCH.x + 30 : PITCH.x + PITCH.width - 30;
      let ty = CY + (ball.y - CY) * d.keeperTrack;
      ty = clamp(ty, CY - GOAL.halfHeight - 10, CY + GOAL.halfHeight + 10);
      let tx = gx;
      let speedMul = d.keeperSpeed;
      if (!carrier && dist(ball.x, ball.y, p.x, p.y) < 120) {
        tx = ball.x;
        ty = ball.y;
        speedMul = 1;
      }
      movePlayer(p, tx - p.x, ty - p.y, dt, false, speedMul);
      return;
    }
    if (carrier === p) {
      // CPU carrier: decide, then shoot, pass or dribble.
      p.decideTimer -= dt;
      if (p.decideTimer > 0) {
        carrierDribble();
        return;
      }
      const goalDist = dist(p.x, p.y, targetX, CY);
      if (goalDist < d.shootRange) {
        const corner = CY + (random() < 0.5 ? -1 : 1) * (GOAL.halfHeight - 14);
        kick(p, targetX, corner, KICK.shootSpeed);
        state.stats.shotsCpu += 1;
        p.decideTimer = d.decideMin + random() * (d.decideMax - d.decideMin);
        return;
      }
      // Pass to the teammate furthest upfield if one is open.
      let bestMate = null;
      let bestScore = -Infinity;
      for (const mate of players) {
        if (mate.team !== p.team || mate === p) continue;
        const upfield = p.team === TEAM_YOU ? mate.x - p.x : p.x - mate.x;
        const open = Math.min(...players.filter((o) => o.team !== p.team).map((o) => dist(mate.x, mate.y, o.x, o.y)));
        const score = upfield + open;
        if (score > bestScore) {
          bestScore = score;
          bestMate = mate;
        }
      }
      if (bestMate && random() < d.passProb) {
        ball.passTarget = bestMate;
        kick(p, bestMate.x, bestMate.y, KICK.passSpeed);
        p.decideTimer = d.decideMin + random() * (d.decideMax - d.decideMin);
        return;
      }
      p.decideTimer = d.decideMin + random() * (d.decideMax - d.decideMin);
      carrierDribble();
      return;
    }
    if (!carrier) {
      // Loose ball: the closest outfielder on each team chases it.
      let closest = null;
      let closestD = Infinity;
      for (const mate of players) {
        if (mate.team !== p.team || mate.role === 'GK') continue;
        const d2 = dist(ball.x, ball.y, mate.x, mate.y);
        if (d2 < closestD) {
          closestD = d2;
          closest = mate;
        }
      }
      if (closest === p) {
        movePlayer(p, ball.x - p.x, ball.y - p.y, dt, false, 0.92);
        return;
      }
    } else if (carrier.team !== p.team) {
      // Press the carrier — but only the closest outfielder on the team does;
      // the rest hold their formation shape instead of swarming.
      let closest = null;
      let closestD = Infinity;
      for (const mate of players) {
        if (mate.team !== p.team || mate.role === 'GK') continue;
        const d2 = dist(ball.x, ball.y, mate.x, mate.y);
        if (d2 < closestD) {
          closestD = d2;
          closest = mate;
        }
      }
      if (closest === p) {
        // Pressers run slower than a dribbling carrier, so they can cut off
        // the carrier's path and win loose balls, but cannot simply run a
        // carrier down from behind and strip him every time.
        movePlayer(p, ball.x - p.x, ball.y - p.y, dt, false, d.pressSpeed);
        return;
      }
    }
    // Formation shape, shifted a little toward the ball.
    const tx = clamp(p.homeX + (ball.x - CX) * 0.22, PITCH.x + 30, PITCH.x + PITCH.width - 30);
    const ty = clamp(p.homeY + (ball.y - CY) * 0.3, PITCH.y + 30, PITCH.y + PITCH.height - 30);
    movePlayer(p, tx - p.x, ty - p.y, dt, false);
  }

  function stealStep(dt) {
    const carrier = ball.owner;
    if (!carrier) return;
    for (const p of players) {
      if (p.team === carrier.team || p.stealCooldown > 0) continue;
      if (dist(p.x, p.y, carrier.x, carrier.y) < PLAYER.radius * 2) {
        p.pressTimer += dt;
        if (p.pressTimer >= PLAYER.stealTime) {
          gainPossession(p);
          return;
        }
      } else {
        p.pressTimer = 0;
      }
    }
  }

  /**
   * One fixed step. `input` is { mx, my, shoot, shootX, shootY, pass, passX, passY } for
   * the controlled player; the CPU drives itself. Returns EVENT_* flags.
   */
  function step(dt, input) {
    let events = 0;
    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      ballStep(dt);
      if (state.goalTimer <= 0) {
        reset(state.kickoffTeam, false);
        state.phase = 'play';
      }
      return events;
    }
    if (state.phase !== 'play') return events;

    state.clock -= dt;
    if (state.clock <= 0) {
      state.clock = 0;
      state.phase = 'over';
      return EVENT_OVER;
    }

    // Possession time accrues to whoever holds the ball.
    if (ball.owner) {
      if (ball.owner.team === TEAM_YOU) state.stats.possYou += dt;
      else state.stats.possCpu += dt;
    }

    for (const p of players) {
      if (p.kickCooldown > 0) p.kickCooldown -= dt;
      if (p.stealCooldown > 0) p.stealCooldown -= dt;
    }

    // The controlled player (a YOU outfielder) moves and kicks by the input.
    const controlled = players[state.controlled];
    if (controlled) {
      movePlayer(controlled, input.mx || 0, input.my || 0, dt, ball.owner === controlled);
      if (ball.owner === controlled && controlled.kickCooldown <= 0) {
        if (input.shoot) {
          kick(controlled, input.shootX, input.shootY, KICK.shootSpeed);
          state.stats.shotsYou += 1;
          events |= EVENT_KICK;
        } else if (input.pass) {
          // Pass toward the click: the teammate best aligned with that direction receives.
          const dx = input.passX - controlled.x;
          const dy = input.passY - controlled.y;
          const len = Math.hypot(dx, dy) || 1;
          let bestMate = null;
          let bestDot = 0.35;
          for (const mate of players) {
            if (mate.team !== TEAM_YOU || mate === controlled) continue;
            const mx2 = mate.x - controlled.x;
            const my2 = mate.y - controlled.y;
            const mLen = Math.hypot(mx2, my2) || 1;
            const dot = (dx / len) * (mx2 / mLen) + (dy / len) * (my2 / mLen);
            if (dot > bestDot) {
              bestDot = dot;
              bestMate = mate;
            }
          }
          if (bestMate) {
            ball.passTarget = bestMate;
            kick(controlled, bestMate.x, bestMate.y, KICK.passSpeed);
          } else {
            kick(controlled, input.passX, input.passY, KICK.passSpeed);
          }
          events |= EVENT_KICK;
        }
      }
    }

    // Everyone else plays themselves.
    for (let i = 0; i < players.length; i += 1) {
      if (i === state.controlled) continue;
      aiStep(players[i], dt);
    }

    stealStep(dt);
    separatePlayers();
    events |= ballStep(dt);
    events |= goalStep();
    return events;
  }

  /**
   * The best-of-three series: first to two match wins takes it, three matches
   * at most. `match` counts completed matches, so the next match to play is
   * always match + 1. A draw moves the count on without moving the score.
   */
  function recordSeriesResult(you, cpu) {
    if (you > cpu) state.series.you += 1;
    else if (cpu > you) state.series.cpu += 1;
    state.series.match += 1;
  }

  function resetSeries() {
    state.series.you = 0;
    state.series.cpu = 0;
    state.series.match = 0;
  }

  function seriesDecided() {
    return state.series.you >= 2 || state.series.cpu >= 2 || state.series.match >= 3;
  }

  /**
   * Man of the match: three points a goal, one a save for a keeper, scanned in
   * shirt order so a tie always names the same player. A quiet match with no
   * goals and no saves returns null instead of crowning a false hero.
   */
  function manOfTheMatch() {
    let bestIndex = -1;
    let bestScore = 0;
    for (let i = 0; i < players.length; i += 1) {
      let score = goalsByPlayer[i] * 3;
      if (players[i].role === 'GK') {
        score += players[i].team === TEAM_YOU ? state.stats.savesYou : state.stats.savesCpu;
      }
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }
    if (bestIndex < 0) return null;
    const p = players[bestIndex];
    const keeperSaves = p.role === 'GK' ? (p.team === TEAM_YOU ? state.stats.savesYou : state.stats.savesCpu) : 0;
    return { num: p.num, team: p.team, goals: goalsByPlayer[bestIndex], saves: keeperSaves };
  }

  reset(TEAM_YOU, true);
  return { state, reset, step, setDifficulty, recordSeriesResult, resetSeries, seriesDecided, manOfTheMatch };
}
