// Smart, lively AI bot steering, waypoint navigation, item hunting, mine avoidance,
// FFA combat, and objective-driven Red vs. Blue Capture the Flag (CTF) roles.

import { SKILL_PROFILES } from './config.js';

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class AIController {
  constructor() {
    this.brains = new Map();
  }

  assignBrain(kart, skillIdx = 1) {
    const profile = SKILL_PROFILES[skillIdx % SKILL_PROFILES.length];
    const roles = ['attacker', 'defender', 'escort'];
    // Racing-only competitive speed spread:
    // - 1–2 lead rival bots (skillIdx 1 & 2) run at 95%-96% of player normal top speed
    // - remaining pack bots spread naturally across 90%-93% so races are tight & rewarding
    const isLeadRival = skillIdx === 1 || skillIdx === 2;
    const raceBaseSpeed = isLeadRival
      ? Math.max(0.95, Math.min(0.96, (skillIdx === 2 ? 0.958 : 0.952) + (Math.random() - 0.5) * 0.004))
      : Math.max(0.90, Math.min(0.93, 0.906 + ((skillIdx % 4) * 0.0075) + (Math.random() - 0.5) * 0.006));
    const raceBaseAccel = isLeadRival ? 0.98 : Math.max(0.94, Math.min(0.97, raceBaseSpeed + 0.04));
    const raceFireDelay = profile.id === 'ace' ? 0.24 : profile.id === 'pro' ? 0.34 : 0.48;
    this.brains.set(kart.id, {
      profile,
      ctfRole: roles[skillIdx % roles.length],
      waypointId: Math.floor(Math.random() * 12),
      laneOffset: ((skillIdx % 5) - 2) * 2.2, // clean varied racing lines so bots battle side-by-side
      laneShiftTimer: 2.2 + Math.random() * 2.8,
      thinkTimer: Math.random() * 0.2,
      stuckTimer: 0,
      reverseTimer: 0,
      reverseSteer: 1,
      driftHoldTimer: 0,
      targetX: 0,
      targetZ: 0,
      goalType: 'waypoint',
      // Racing-only tuning fields (never used in FFA or CTF)
      isLeadRival,
      raceBaseSpeed,
      raceBaseAccel,
      raceFireDelay,
      raceAimHold: 0,
      raceItemHold: 0,
      raceLastWeapon: null,
      raceBoostWait: 2.5 + Math.random() * 3.5,
      raceLastPadIdx: -1,
      raceSkipCurrentPad: false,
    });
  }

  reset() {
    for (const b of this.brains.values()) {
      b.stuckTimer = 0;
      b.reverseTimer = 0;
      b.driftHoldTimer = 0;
      b.raceAimHold = 0;
      b.raceItemHold = 0;
      b.raceLastWeapon = null;
      b.raceBoostWait = 2.5 + Math.random() * 3.5;
      b.raceLastPadIdx = -1;
      b.raceSkipCurrentPad = false;
      b.waypointId = Math.floor(Math.random() * 12);
    }
  }

  computeInput(bot, allKarts, arena, weapons, dt, ctf = null, race = null) {
    let brain = this.brains.get(bot.id);
    if (!brain) {
      this.assignBrain(bot, 1);
      brain = this.brains.get(bot.id);
    }
    const p = brain.profile;
    const isCtf = Boolean(ctf && ctf.active && bot.team);

    if (!bot.alive) {
      bot.aiSpeedMult = 1;
      bot.aiAccelMult = 1;
      return { throttle: 0, steer: 0, drift: false, driftJustPressed: false, fire: false, boost: false };
    }

    if (race && race.active && arena.layoutMode === 'race') {
      return this._computeRaceInput(bot, brain, allKarts, arena, weapons, dt, race);
    }
    bot.aiSpeedMult = 1;
    bot.aiAccelMult = 1;

    // 1. Unstuck escape maneuver
    if (brain.reverseTimer > 0) {
      brain.reverseTimer -= dt;
      return { throttle: -1, steer: brain.reverseSteer, drift: false, driftJustPressed: false, fire: false, boost: false };
    }
    if (Math.abs(bot.speed) < 2.5) {
      brain.stuckTimer += dt;
      if (brain.stuckTimer > 0.85) {
        brain.stuckTimer = 0;
        brain.reverseTimer = 0.58;
        brain.reverseSteer = Math.random() > 0.5 ? 1 : -1;
        return { throttle: -1, steer: brain.reverseSteer, drift: false, driftJustPressed: false, fire: false, boost: false };
      }
    } else {
      brain.stuckTimer = Math.max(0, brain.stuckTimer - dt * 2);
    }

    // 2. Find nearest alive enemy (skip teammates in CTF!)
    let nearestEnemy = null;
    let nearestDist = Infinity;
    for (const other of allKarts) {
      if (other === bot || !other.alive) continue;
      if (isCtf && other.team === bot.team) continue;
      const d = Math.hypot(other.x - bot.x, other.z - bot.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearestEnemy = other;
      }
    }

    // 3. Periodic goal selection (CTF objectives take top priority in CTF mode!)
    brain.thinkTimer -= dt;
    const curWp = arena.waypoints[brain.waypointId] || arena.waypoints[0];
    if (Math.hypot(curWp.x - bot.x, curWp.z - bot.z) < 9.5) {
      const choices = curWp.next;
      brain.waypointId = choices[Math.floor(Math.random() * choices.length)];
    }

    if (brain.thinkTimer <= 0) {
      brain.thinkTimer = p.reaction;
      let pickedGoal = false;

      if (isCtf) {
        const ownTeam = bot.team;
        const enemyTeam = ctf.getEnemyTeam(ownTeam);
        const ownFlag = ctf.flags[ownTeam];
        const enemyFlag = ctf.flags[enemyTeam];
        const ownBase = ctf.bases[ownTeam];

        // CTF Priority 1: Bot IS carrying the enemy flag!
        if (bot.carryingFlag === enemyTeam) {
          if (ownFlag.status === 'base') {
            // Sprint straight home to score!
            brain.targetX = ownBase.x;
            brain.targetZ = ownBase.z;
            brain.goalType = 'ctf-score';
            pickedGoal = true;
          } else if (ownFlag.status === 'dropped') {
            // Help recover own dropped flag so we can score
            brain.targetX = ownFlag.x;
            brain.targetZ = ownFlag.z;
            brain.goalType = 'ctf-return';
            pickedGoal = true;
          } else {
            // Circle safely near own base while teammates intercept enemy carrier
            brain.targetX = ownBase.x + Math.sin(performance.now() * 0.001) * 14;
            brain.targetZ = ownBase.z + Math.cos(performance.now() * 0.001) * 10;
            brain.goalType = 'ctf-hold';
            pickedGoal = true;
          }
        }

        // CTF Priority 2: Own flag is DROPPED -> rush to return it!
        if (!pickedGoal && ownFlag.status === 'dropped') {
          const distToDrop = Math.hypot(ownFlag.x - bot.x, ownFlag.z - bot.z);
          if (brain.ctfRole !== 'attacker' || distToDrop < 40) {
            brain.targetX = ownFlag.x;
            brain.targetZ = ownFlag.z;
            brain.goalType = 'ctf-return';
            pickedGoal = true;
          }
        }

        // CTF Priority 3: Own flag is CARRIED by an enemy -> hunt the enemy carrier!
        if (!pickedGoal && ownFlag.status === 'carried' && ownFlag.carrierId) {
          const enemyCarrier = allKarts.find((k) => k.id === ownFlag.carrierId && k.alive);
          if (enemyCarrier && (brain.ctfRole === 'defender' || Math.hypot(enemyCarrier.x - bot.x, enemyCarrier.z - bot.z) < 48)) {
            brain.targetX = enemyCarrier.x + enemyCarrier.vx * 0.3;
            brain.targetZ = enemyCarrier.z + enemyCarrier.vz * 0.3;
            brain.goalType = 'ctf-intercept';
            pickedGoal = true;
            // Prioritize aiming at enemy flag carrier
            nearestEnemy = enemyCarrier;
            nearestDist = Math.hypot(enemyCarrier.x - bot.x, enemyCarrier.z - bot.z);
          }
        }

        // CTF Priority 4: Teammate is carrying the enemy flag -> escort them!
        if (!pickedGoal && enemyFlag.status === 'carried' && enemyFlag.carrierId && enemyFlag.carrierId !== bot.id) {
          const friendlyCarrier = allKarts.find((k) => k.id === enemyFlag.carrierId && k.alive);
          if (friendlyCarrier && brain.ctfRole === 'escort') {
            brain.targetX = friendlyCarrier.x + (Math.random() - 0.5) * 10;
            brain.targetZ = friendlyCarrier.z + (Math.random() - 0.5) * 10;
            brain.goalType = 'ctf-escort';
            pickedGoal = true;
          }
        }

        // CTF Priority 5: Rush enemy flag (at enemy base or dropped) to steal it!
        if (!pickedGoal && (enemyFlag.status === 'base' || enemyFlag.status === 'dropped')) {
          // Grab a very close item box on the way if unarmed
          if (!bot.weaponId && bot.rouletteTimer <= 0) {
            for (const box of arena.itemBoxes) {
              if (!box.active || Math.abs(box.y - bot.y) > 1.5) continue;
              if (Math.hypot(box.x - bot.x, box.z - bot.z) < 16) {
                brain.targetX = box.x;
                brain.targetZ = box.z;
                brain.goalType = 'box';
                pickedGoal = true;
                break;
              }
            }
          }
          if (!pickedGoal) {
            brain.targetX = enemyFlag.x;
            brain.targetZ = enemyFlag.z;
            brain.goalType = 'ctf-steal';
            pickedGoal = true;
          }
        }
      }

      // Priority A (FFA or fallback): Hunt active Mystery Item Box if unarmed & not carrying flag
      if (!pickedGoal && !bot.weaponId && bot.rouletteTimer <= 0 && !bot.carryingFlag) {
        let bestBox = null;
        let bestD = 36;
        for (const box of arena.itemBoxes) {
          if (!box.active) continue;
          const dyPen = Math.abs(box.y - bot.y) > 1.8 ? 14 : 0;
          const d = Math.hypot(box.x - bot.x, box.z - bot.z) + dyPen;
          if (d < bestD) {
            bestD = d;
            bestBox = box;
          }
        }
        if (bestBox) {
          brain.targetX = bestBox.x;
          brain.targetZ = bestBox.z;
          brain.goalType = 'box';
          pickedGoal = true;
        }
      }

      // Priority B: Engage nearby rival if carrying offensive weapon
      if (!pickedGoal && nearestEnemy && bot.weaponId &&
          (bot.weaponId === 'rockets' || bot.weaponId === 'spread' || bot.weaponId === 'minigun') &&
          nearestDist < p.fireRange + 10) {
        const lead = 0.25;
        brain.targetX = nearestEnemy.x + nearestEnemy.vx * lead;
        brain.targetZ = nearestEnemy.z + nearestEnemy.vz * lead;
        brain.goalType = 'engage';
        pickedGoal = true;
      }

      // Priority C: Follow arena waypoint graph
      if (!pickedGoal) {
        const wp = arena.waypoints[brain.waypointId] || arena.waypoints[0];
        brain.targetX = wp.x;
        brain.targetZ = wp.z;
        brain.goalType = 'waypoint';
      }
    }

    // 4. Compute desired steering angle
    const desiredHeading = Math.atan2(brain.targetX - bot.x, brain.targetZ - bot.z);
    let angleDiff = normalizeAngle(desiredHeading - bot.heading);
    let steer = Math.max(-1, Math.min(1, angleDiff * 1.9));

    // 5. Avoid nearby armed enemy mines
    for (const m of weapons.mines) {
      if (!m.active || !m.armed || m.owner === bot) continue;
      if (isCtf && m.owner && m.owner.team === bot.team) continue;
      const dx = m.x - bot.x;
      const dz = m.z - bot.z;
      const d = Math.hypot(dx, dz);
      if (d < p.mineAvoid && Math.abs(m.y - bot.y) < 2) {
        const toMine = normalizeAngle(Math.atan2(dx, dz) - bot.heading);
        if (Math.abs(toMine) < 1.1) {
          steer = toMine > 0 ? -1 : 1;
        }
      }
    }

    // 6. Lightweight 3-probe wall / obstacle avoidance
    const fx = Math.sin(bot.heading);
    const fz = Math.cos(bot.heading);
    const probeDist = 6.2;
    const hitCenter = arena.isPointBlocked(bot.x + fx * probeDist, bot.y, bot.z + fz * probeDist, 1.8);
    if (hitCenter) {
      const leftAng = bot.heading + 0.55;
      const rightAng = bot.heading - 0.55;
      const hitL = arena.isPointBlocked(bot.x + Math.sin(leftAng) * probeDist, bot.y, bot.z + Math.cos(leftAng) * probeDist, 1.6);
      const hitR = arena.isPointBlocked(bot.x + Math.sin(rightAng) * probeDist, bot.y, bot.z + Math.cos(rightAng) * probeDist, 1.6);
      if (!hitL && hitR) steer = 1;
      else if (hitL && !hitR) steer = -1;
      else steer = angleDiff >= 0 ? 1 : -1;
    }

    // 7. Arcade drifting on sharp turns (pro/ace bots)
    let drift = false;
    if (brain.driftHoldTimer > 0) {
      brain.driftHoldTimer -= dt;
      drift = true;
    } else if (Math.abs(angleDiff) > 0.72 && bot.speed > 17 && Math.random() < p.driftChance * dt * 2.2) {
      brain.driftHoldTimer = 0.68 + Math.random() * 0.45;
      drift = true;
    }

    // 8. Smart weapon firing (carriers use shield/nitro/mines defensively!)
    let fire = false;
    if (bot.weaponId && bot.fireCooldown <= 0) {
      if (bot.weaponId === 'shield') {
        if (bot.carryingFlag || bot.hp < 70 || (nearestEnemy && nearestDist < 17)) fire = true;
      } else if (bot.weaponId === 'nitro') {
        if (bot.carryingFlag || (Math.abs(steer) < 0.32 && (nearestDist < 32 || bot.hp < 45 || Math.random() < 0.04))) fire = true;
      } else if (bot.weaponId === 'mines') {
        if (nearestEnemy && nearestDist < 15) {
          const behindDot = ((nearestEnemy.x - bot.x) * fx + (nearestEnemy.z - bot.z) * fz) / Math.max(0.1, nearestDist);
          if (behindDot < 0.1 || nearestDist < 9) fire = true;
        } else if ((bot.carryingFlag || Math.hypot(bot.x, bot.z) < 12) && Math.random() < 0.018) {
          fire = true;
        }
      } else if (nearestEnemy && nearestDist < p.fireRange) {
        const aimAngle = Math.abs(normalizeAngle(Math.atan2(nearestEnemy.x - bot.x, nearestEnemy.z - bot.z) - bot.heading));
        const tolerance = bot.weaponId === 'rockets' ? 0.55 : bot.weaponId === 'spread' ? 0.34 : 0.22;
        if (aimAngle < tolerance + p.aimError) {
          fire = true;
        }
      }
    }

    const throttle = Math.abs(steer) > 0.85 && bot.speed > 23 ? 0.65 : 1.0;
    return { throttle, steer, drift, driftJustPressed: false, fire, boost: false };
  }

  _computeRaceInput(bot, brain, allKarts, arena, weapons, dt, race) {
    const p = brain.profile;
    const track = arena.raceTrack;
    const data = track.data;
    const len = data.totalLength;

    // 1. Unstuck maneuver
    if (brain.reverseTimer > 0) {
      brain.reverseTimer -= dt;
      return { throttle: -1, steer: brain.reverseSteer, drift: false, driftJustPressed: false, fire: false, boost: false };
    }
    if (Math.abs(bot.speed) < 2.2) {
      brain.stuckTimer += dt;
      if (brain.stuckTimer > 0.9) {
        brain.stuckTimer = 0;
        brain.reverseTimer = 0.48;
        brain.reverseSteer = Math.random() > 0.5 ? 1 : -1;
        return { throttle: -1, steer: brain.reverseSteer, drift: false, driftJustPressed: false, fire: false, boost: false };
      }
    } else {
      brain.stuckTimer = Math.max(0, brain.stuckTimer - dt * 2);
    }

    // 2. Periodically vary racing line with clean, tight cornering lines
    brain.laneShiftTimer -= dt;
    if (brain.laneShiftTimer <= 0) {
      brain.laneShiftTimer = 2.6 + Math.random() * 2.8;
      brain.laneOffset = (Math.random() - 0.5) * 10.5;
    }

    const proj = track.projectPoint(bot.x, bot.z);
    const lookahead = 17 + Math.min(10, Math.max(0, bot.speed * 0.24));
    const aheadFrame = data.sampleAtS(proj.s + lookahead);
    const farFrame = data.sampleAtS(proj.s + lookahead + 20);
    const turnDelta = normalizeAngle(
      Math.atan2(farFrame.tx, farFrame.tz) - Math.atan2(aheadFrame.tx, aheadFrame.tz)
    );
    const upcomingTurn = Math.abs(turnDelta);
    const turnSign = Math.sign(turnDelta);

    // Lean slightly into upcoming corners for cleaner apexes without being robotic
    let desiredLat = brain.laneOffset + (upcomingTurn > 0.25 ? turnSign * 1.15 : 0);

    // Hit most upcoming boost pads cleanly (~82% accuracy; occasional miss keeps races natural)
    let chasedFeature = false;
    for (let pi = 0; pi < data.boostPadSpecs.length; pi++) {
      const pad = data.boostPadSpecs[pi];
      const ds = (pad.s - proj.s + len) % len;
      if (ds > 4 && ds < 28 && Math.abs(pad.lat - proj.lat) < 7.8) {
        if (brain.raceLastPadIdx !== pi) {
          brain.raceLastPadIdx = pi;
          brain.raceSkipCurrentPad = Math.random() < 0.18;
        }
        if (!brain.raceSkipCurrentPad) {
          desiredLat = pad.lat;
          chasedFeature = true;
        }
        break;
      }
    }

    // Or grab an active Mystery Item Box row ahead if unarmed!
    if (!chasedFeature && !bot.weaponId && bot.rouletteTimer <= 0) {
      let bestBox = null;
      let bestScore = 30;
      for (const box of arena.itemBoxes) {
        if (!box.active) continue;
        const bSpec = data.itemBoxSpecs[box.id];
        if (!bSpec) continue;
        const ds = (bSpec.s - proj.s + len) % len;
        if (ds > 3 && ds < 26) {
          const score = ds + Math.abs(bSpec.lat - proj.lat) * 0.8;
          if (score < bestScore) {
            bestScore = score;
            bestBox = bSpec;
          }
        }
      }
      if (bestBox) desiredLat = bestBox.lat;
    }

    desiredLat = Math.max(-(data.halfWidth - 2.5), Math.min(data.halfWidth - 2.5, desiredLat));
    const tx = aheadFrame.x + aheadFrame.rx * desiredLat;
    const tz = aheadFrame.z + aheadFrame.rz * desiredLat;

    const desiredHeading = Math.atan2(tx - bot.x, tz - bot.z);
    const angleDiff = normalizeAngle(desiredHeading - bot.heading);
    let steer = Math.max(-1, Math.min(1, angleDiff * 2.1));

    // Avoid armed mines directly ahead on the track
    for (const m of weapons.mines) {
      if (!m.active || !m.armed || m.owner === bot) continue;
      const dx = m.x - bot.x;
      const dz = m.z - bot.z;
      const d = Math.hypot(dx, dz);
      if (d < p.mineAvoid) {
        const toMine = normalizeAngle(Math.atan2(dx, dz) - bot.heading);
        if (Math.abs(toMine) < 0.95) {
          steer = toMine > 0 ? -1 : 1;
        }
      }
    }

    // Keep smoothly away from outer/inner guardrails
    if (proj.lat > data.halfWidth - 3.2) steer = Math.min(steer, 0.75);
    else if (proj.lat < -(data.halfWidth - 3.2)) steer = Math.max(steer, -0.75);

    // Balanced drift mini-turbos through wide banked corners
    let drift = false;
    if (brain.driftHoldTimer > 0) {
      brain.driftHoldTimer -= dt;
      drift = true;
    } else if (Math.abs(angleDiff) > 0.45 && bot.speed > 17.5 && Math.random() < p.driftChance * dt * 2.0) {
      brain.driftHoldTimer = 0.6 + Math.random() * 0.35;
      drift = true;
    }

    // Balanced competitive Racing speed & rubber-banding:
    // - 1–2 lead rival bots pace at 95%-96%, rest of pack at 90%-93%
    // - Behind player: gentle catch-up capped at ~102% max so pack stays exciting without teleporting past
    // - Ahead of player: holds steady 91%-93% pace (never drops down to 78%)
    const player = allKarts.find((k) => k.isPlayer);
    let speedMult = brain.raceBaseSpeed;
    if (player && !bot.raceFinished) {
      const gap = (bot.raceProgress || 0) - (player.raceProgress || 0);
      if (gap < -40) {
        const catchup = Math.min(0.08, (-gap - 40) * 0.0012);
        speedMult = Math.min(1.02, speedMult + catchup);
      } else if (gap > 35) {
        const leadFloor = brain.isLeadRival ? 0.93 : 0.91;
        const ease = Math.min(0.035, (gap - 35) * 0.0009);
        speedMult = Math.max(leadFloor, speedMult - ease);
      }
    }
    bot.aiSpeedMult = speedMult;

    // Snappy acceleration off the starting line and coming out of turns
    const isStartLaunch = (race?.elapsed || 0) < 1.5;
    bot.aiAccelMult = isStartLaunch ? brain.raceBaseAccel * 0.96 : brain.raceBaseAccel;

    // Moderate straightaway Dash Boost usage
    let boost = false;
    if (bot.quickBoostCooldown <= 0) {
      brain.raceBoostWait -= dt;
      if (brain.raceBoostWait <= 0 && Math.abs(angleDiff) < 0.24 && upcomingTurn < 0.24 && bot.speed > 16) {
        if (Math.random() < 0.9 * dt) {
          boost = true;
          brain.raceBoostWait = 3.0 + Math.random() * 3.5;
        }
      }
    }

    // Normal, fair item reaction timing during racing
    if (bot.weaponId !== brain.raceLastWeapon) {
      brain.raceLastWeapon = bot.weaponId;
      brain.raceAimHold = 0;
      brain.raceItemHold = 0;
    } else if (bot.weaponId) {
      brain.raceItemHold += dt;
    }

    let fire = false;
    if (bot.weaponId && bot.fireCooldown <= 0) {
      const fx = Math.sin(bot.heading);
      const fz = Math.cos(bot.heading);
      let aheadTarget = null;
      let aheadDist = Infinity;
      let tailgater = false;

      for (const other of allKarts) {
        if (other === bot || !other.alive) continue;
        const dx = other.x - bot.x;
        const dz = other.z - bot.z;
        const d = Math.hypot(dx, dz);
        const dot = (dx * fx + dz * fz) / Math.max(0.1, d);
        if (dot > 0.72 && d < aheadDist && d < p.fireRange) {
          aheadDist = d;
          aheadTarget = other;
        }
        if (dot < -0.45 && d < 15) {
          tailgater = true;
        }
      }

      if (bot.weaponId === 'nitro') {
        if (brain.raceItemHold > 0.35 && Math.abs(angleDiff) < 0.26) {
          fire = true;
        }
      } else if (bot.weaponId === 'shield') {
        if (brain.raceItemHold > 0.25 && (tailgater || bot.hp < 72 || (aheadTarget && aheadDist < 16))) fire = true;
      } else if (bot.weaponId === 'mines') {
        if (brain.raceItemHold > 0.35 && (tailgater || Math.random() < 0.25 * dt)) {
          fire = true;
        }
      } else if (aheadTarget) {
        const aimAngle = Math.abs(normalizeAngle(Math.atan2(aheadTarget.x - bot.x, aheadTarget.z - bot.z) - bot.heading));
        const tol = bot.weaponId === 'rockets' ? 0.48 : bot.weaponId === 'spread' ? 0.32 : 0.23;
        if (aimAngle < tol + p.aimError) {
          brain.raceAimHold += dt;
          if (brain.raceAimHold >= brain.raceFireDelay) {
            fire = true;
            brain.raceAimHold = 0;
          }
        } else {
          brain.raceAimHold = Math.max(0, brain.raceAimHold - dt * 2.0);
        }
      } else {
        brain.raceAimHold = Math.max(0, brain.raceAimHold - dt * 2.0);
      }
    }

    // Keep strong cornering momentum (only lightly lift on very sharp bends)
    let throttle = 1.0;
    const cornerSeverity = Math.max(Math.abs(angleDiff), upcomingTurn * 0.75);
    if (cornerSeverity > 0.72 && bot.speed > 22) {
      throttle = 0.8;
    } else if (cornerSeverity > 0.48 && bot.speed > 24) {
      throttle = 0.88;
    }

    return { throttle, steer, drift, driftJustPressed: false, fire, boost };
  }
}
