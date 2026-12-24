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
    this.brains.set(kart.id, {
      profile,
      ctfRole: roles[skillIdx % roles.length],
      waypointId: Math.floor(Math.random() * 12),
      thinkTimer: Math.random() * 0.2,
      stuckTimer: 0,
      reverseTimer: 0,
      reverseSteer: 1,
      driftHoldTimer: 0,
      targetX: 0,
      targetZ: 0,
      goalType: 'waypoint',
    });
  }

  reset() {
    for (const b of this.brains.values()) {
      b.stuckTimer = 0;
      b.reverseTimer = 0;
      b.driftHoldTimer = 0;
      b.waypointId = Math.floor(Math.random() * 12);
    }
  }

  computeInput(bot, allKarts, arena, weapons, dt, ctf = null) {
    let brain = this.brains.get(bot.id);
    if (!brain) {
      this.assignBrain(bot, 1);
      brain = this.brains.get(bot.id);
    }
    const p = brain.profile;
    const isCtf = Boolean(ctf && ctf.active && bot.team);

    if (!bot.alive) {
      return { throttle: 0, steer: 0, drift: false, driftJustPressed: false, fire: false, boost: false };
    }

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
}
