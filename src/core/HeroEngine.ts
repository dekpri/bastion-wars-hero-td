import {
  CITADEL_GEO,
  buildRallyPoint,
  buildRegenPadPoint,
  clampToLaneBounds,
  dist,
  distSq,
  yawFromDelta,
} from './CombatMath';
import { BALANCE_CONFIG } from './configs/balanceConfig';
import { HERO_CONFIG, HERO_UPGRADE_COSTS } from './configs/heroConfig';
import type { LaneSimulator } from './LaneSimulator';
import type { ParticipantStore } from './ParticipantStore';
import type {
  EnemyEntity,
  HeroEntity,
  HeroUpgradeBranch,
  PlayerInputState,
  SimEvent,
  SkillSlot,
} from './types';

export interface HeroCommand {
  moveX: number;
  moveZ: number;
  aimX: number;
  aimZ: number;
  attack: boolean;
  castSkill: SkillSlot | null;
}

/**
 * Pure-core Hero simulation engine for all 8 heroes (Human + 7 Bots).
 * NO XP / NO leveling: uses direct Gold Rank 1-5 upgrades (Weapon / Vitality / Skills).
 */
export class HeroEngine {
  public readonly heroes: HeroEntity[] = [];
  private readonly store: ParticipantStore;

  constructor(store: ParticipantStore) {
    this.store = store;
  }

  public reset(): void {
    this.heroes.length = 0;
    for (const p of this.store.getAll()) {
      const cfg = HERO_CONFIG[p.heroId];
      const spawn = buildRallyPoint(p.laneIndex);
      const hero: HeroEntity = {
        ownerId: p.id,
        laneIndex: p.laneIndex,
        heroId: p.heroId,
        x: spawn.x,
        z: spawn.z,
        prevX: spawn.x,
        prevZ: spawn.z,
        yaw: 0,
        vx: 0,
        vz: 0,
        hp: cfg.baseHp,
        maxHp: cfg.baseHp,
        shield: 0,
        shieldTimer: 0,
        armor: cfg.baseArmor,
        damage: cfg.baseDamage,
        attackRange: cfg.attackRange,
        attackInterval: cfg.attackInterval,
        attackCooldown: 0,
        moveSpeed: cfg.moveSpeed,
        weaponRank: 1,
        vitalityRank: 1,
        skillsRank: 1,
        skillCooldowns: { Q: 0, E: 0, R: 0 },
        skillMaxCooldowns: {
          Q: cfg.skills.Q.cooldown,
          E: cfg.skills.E.cooldown,
          R: cfg.skills.R.cooldown,
        },
        buffedDamageMult: 1,
        buffedSpeedMult: 1,
        cycloneTimer: 0,
        cycloneTickTimer: 0,
        dashTimer: 0,
        dashVx: 0,
        dashVz: 0,
        animState: 'idle',
        animTimer: 0,
        attackSwingTimer: 0,
        respawnTimer: 0,
        alive: true,
        onRegenPad: false,
      };
      this.heroes.push(hero);
    }
  }

  public getHeroByLane(laneIndex: number): HeroEntity | undefined {
    return this.heroes[laneIndex];
  }

  public upgradeHero(
    participantId: string,
    branch: HeroUpgradeBranch,
    events: SimEvent[]
  ): boolean {
    const p = this.store.getById(participantId);
    if (!p || !p.alive) return false;
    const hero = this.heroes[p.laneIndex];
    if (!hero) return false;

    const currentRank =
      branch === 'weapon'
        ? hero.weaponRank
        : branch === 'vitality'
          ? hero.vitalityRank
          : hero.skillsRank;
    if (currentRank >= BALANCE_CONFIG.heroMaxRank) return false;

    const cost = HERO_UPGRADE_COSTS[currentRank];
    if (!cost || !this.store.spendGold(participantId, cost)) return false;

    if (branch === 'weapon') hero.weaponRank += 1;
    else if (branch === 'vitality') hero.vitalityRank += 1;
    else hero.skillsRank += 1;

    this.recomputeHeroStats(hero, branch === 'vitality');

    events.push({
      type: 'vfx_burst',
      laneIndex: hero.laneIndex,
      x: hero.x,
      y: 2.0,
      z: hero.z,
      colorHex: 0xffd166,
      radius: 3.4,
      cue: hero.laneIndex === 0 ? 'upgrade' : undefined,
    });
    return true;
  }

  private recomputeHeroStats(hero: HeroEntity, healVitalityDelta: boolean): void {
    const cfg = HERO_CONFIG[hero.heroId];
    const wBonus = hero.weaponRank - 1;
    const vBonus = hero.vitalityRank - 1;
    const sBonus = hero.skillsRank - 1;

    const prevMaxHp = hero.maxHp;
    hero.damage = Math.round(cfg.baseDamage * (1 + wBonus * 0.3));
    hero.attackInterval = cfg.attackInterval / (1 + wBonus * 0.1);
    hero.maxHp = Math.round(cfg.baseHp * (1 + vBonus * 0.28));
    hero.armor = cfg.baseArmor + vBonus * 2;

    const cdr = Math.max(0.62, 1 - sBonus * 0.08);
    hero.skillMaxCooldowns.Q = cfg.skills.Q.cooldown * cdr;
    hero.skillMaxCooldowns.E = cfg.skills.E.cooldown * cdr;
    hero.skillMaxCooldowns.R = cfg.skills.R.cooldown * cdr;

    if (healVitalityDelta && hero.alive) {
      hero.hp = Math.min(hero.maxHp, hero.hp + (hero.maxHp - prevMaxHp));
    }
  }

  public getSkillPower(hero: HeroEntity, slot: SkillSlot): number {
    const cfg = HERO_CONFIG[hero.heroId];
    const base = cfg.skills[slot].basePower;
    const skillMult = 1 + (hero.skillsRank - 1) * 0.28;
    const weaponSynergy = 1 + (hero.weaponRank - 1) * 0.08;
    return Math.round(base * skillMult * weaponSynergy * hero.buffedDamageMult);
  }

  public stepAll(
    dt: number,
    humanInput: PlayerInputState,
    botCommands: Map<number, HeroCommand>,
    lanes: LaneSimulator,
    wave: number,
    events: SimEvent[]
  ): void {
    for (const hero of this.heroes) {
      const owner = this.store.getById(hero.ownerId);
      if (!owner || !owner.alive) {
        hero.alive = false;
        hero.animState = 'dead';
        continue;
      }

      hero.prevX = hero.x;
      hero.prevZ = hero.z;

      // Cooldowns & timers
      for (const slot of ['Q', 'E', 'R'] as SkillSlot[]) {
        if (hero.skillCooldowns[slot] > 0) {
          hero.skillCooldowns[slot] = Math.max(0, hero.skillCooldowns[slot] - dt);
        }
      }
      if (hero.attackCooldown > 0) {
        hero.attackCooldown = Math.max(0, hero.attackCooldown - dt * hero.buffedSpeedMult);
      }
      if (hero.attackSwingTimer > 0) {
        hero.attackSwingTimer = Math.max(0, hero.attackSwingTimer - dt);
      }
      if (hero.shieldTimer > 0) {
        hero.shieldTimer -= dt;
        if (hero.shieldTimer <= 0) hero.shield = 0;
      }

      // Respawn handling
      if (!hero.alive) {
        hero.respawnTimer -= dt;
        if (hero.respawnTimer <= 0) {
          const regen = buildRegenPadPoint(hero.laneIndex);
          hero.alive = true;
          hero.hp = hero.maxHp;
          hero.shield = 0;
          hero.x = regen.x;
          hero.z = regen.z;
          hero.prevX = regen.x;
          hero.prevZ = regen.z;
          hero.animState = 'idle';
          hero.respawnTimer = 0;
          events.push({
            type: 'hero_respawn',
            laneIndex: hero.laneIndex,
            x: regen.x,
            y: 1.5,
            z: regen.z,
            colorHex: 0x34d399,
            radius: 3.5,
            cue: hero.laneIndex === 0 ? 'respawn' : undefined,
          });
        }
        continue;
      }

      // Determine command for this hero
      let cmd: HeroCommand;
      if (owner.isHuman) {
        const queuedSkill = humanInput.skillQueue.shift() ?? null;
        cmd = {
          moveX: humanInput.moveX,
          moveZ: humanInput.moveZ,
          aimX: humanInput.aimX,
          aimZ: humanInput.aimZ,
          attack: humanInput.attackHeld,
          castSkill: queuedSkill,
        };
      } else {
        cmd = botCommands.get(hero.laneIndex) ?? {
          moveX: 0,
          moveZ: 0,
          aimX: hero.x,
          aimZ: hero.z - 5,
          attack: false,
          castSkill: null,
        };
      }

      // 1. Movement / Active Dash
      if (hero.dashTimer > 0) {
        hero.dashTimer -= dt;
        const nextPos = clampToLaneBounds(
          hero.laneIndex,
          hero.x + hero.dashVx * dt,
          hero.z + hero.dashVz * dt
        );
        hero.x = nextPos.x;
        hero.z = nextPos.z;
      } else {
        const len = Math.hypot(cmd.moveX, cmd.moveZ);
        if (len > 0.05) {
          const nx = cmd.moveX / Math.max(1, len);
          const nz = cmd.moveZ / Math.max(1, len);
          const spd = hero.moveSpeed * (hero.cycloneTimer > 0 ? 1.15 : 1.0);
          hero.vx = nx * spd;
          hero.vz = nz * spd;
          const nextPos = clampToLaneBounds(
            hero.laneIndex,
            hero.x + hero.vx * dt,
            hero.z + hero.vz * dt
          );
          hero.x = nextPos.x;
          hero.z = nextPos.z;
          hero.yaw = yawFromDelta(nx, nz);
          hero.animState = 'run';
          hero.animTimer += dt * 10;
        } else {
          hero.vx = 0;
          hero.vz = 0;
          hero.animState = 'idle';
          hero.animTimer += dt * 3;
        }
      }

      // 2. Hero Regen Sanctuary Pad check (+ passive out-of-combat trickle)
      const regenPt = buildRegenPadPoint(hero.laneIndex);
      const onRegen = distSq(hero.x, hero.z, regenPt.x, regenPt.z) <= (CITADEL_GEO.regenPadSize + 1.2) ** 2;
      hero.onRegenPad = onRegen;
      if (hero.hp < hero.maxHp) {
        const vitFactor = 1 + (hero.vitalityRank - 1) * 0.14;
        const rate = onRegen
          ? hero.maxHp * BALANCE_CONFIG.heroRegenPerSecPct * vitFactor
          : hero.maxHp * 0.014 * vitFactor;
        hero.hp = Math.min(hero.maxHp, hero.hp + rate * dt);
      }

      // 3. Active Blade Cyclone ticking (Gale Striker R)
      if (hero.cycloneTimer > 0) {
        hero.cycloneTimer -= dt;
        hero.cycloneTickTimer -= dt;
        hero.yaw += dt * 18;
        hero.animState = 'cast';
        if (hero.cycloneTickTimer <= 0) {
          hero.cycloneTickTimer = 0.36;
          const r = HERO_CONFIG.gale.skills.R.radius;
          const power = this.getSkillPower(hero, 'R');
          for (const e of lanes.getEnemiesInLane(hero.laneIndex)) {
            if (distSq(hero.x, hero.z, e.x, e.z) <= r * r) {
              lanes.damageEnemy(e, power, hero.ownerId, events, true);
            }
          }
          events.push({
            type: 'vfx_burst',
            laneIndex: hero.laneIndex,
            x: hero.x,
            y: 1.2,
            z: hero.z,
            colorHex: 0x5eead4,
            radius: r,
          });
        }
      }

      // 4. Cast Skill (Q / E / R)
      if (cmd.castSkill && hero.skillCooldowns[cmd.castSkill] <= 0) {
        this.castSkill(hero, cmd.castSkill, cmd.aimX, cmd.aimZ, lanes, events);
      }

      // 5. Basic Attack (auto-assists nearest enemy in range when holding LMB or standing near enemies)
      const autoEngage = owner.isHuman
        ? cmd.attack || (Math.hypot(cmd.moveX, cmd.moveZ) < 0.08)
        : cmd.attack;

      if (autoEngage && hero.attackCooldown <= 0 && hero.cycloneTimer <= 0) {
        const target = this.findAttackTarget(hero, cmd.aimX, cmd.aimZ, lanes, cmd.attack);
        if (target) {
          this.performBasicAttack(hero, target, lanes, events);
        }
      }

      if (hero.attackSwingTimer > 0 && hero.cycloneTimer <= 0) {
        hero.animState = 'attack';
      }

      // Scale respawn duration slightly with wave
      hero.respawnTimer = Math.max(
        0,
        hero.respawnTimer > 0 ? hero.respawnTimer : 0
      );
      void wave;
    }
  }

  private findAttackTarget(
    hero: HeroEntity,
    aimX: number,
    aimZ: number,
    lanes: LaneSimulator,
    preferAim: boolean
  ): EnemyEntity | null {
    const range = hero.attackRange + 1.4;
    const r2 = range * range;
    let best: EnemyEntity | null = null;
    let bestScore = Infinity;

    for (const e of lanes.getEnemiesInLane(hero.laneIndex)) {
      const d2 = distSq(hero.x, hero.z, e.x, e.z);
      if (d2 > r2) continue;
      const aimBias = preferAim ? distSq(aimX, aimZ, e.x, e.z) * 0.45 : 0;
      const score = d2 + aimBias;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private performBasicAttack(
    hero: HeroEntity,
    target: EnemyEntity,
    lanes: LaneSimulator,
    events: SimEvent[]
  ): void {
    const cfg = HERO_CONFIG[hero.heroId];
    hero.attackCooldown = hero.attackInterval;
    hero.attackSwingTimer = 0.24;
    hero.yaw = yawFromDelta(target.x - hero.x, target.z - hero.z);

    const dmg = Math.round(hero.damage * hero.buffedDamageMult);

    if (cfg.isRanged) {
      lanes.spawnHeroProjectile(
        hero.laneIndex,
        hero.ownerId,
        'ember_bolt',
        hero.x,
        hero.z,
        target.x,
        target.z,
        target.id,
        dmg,
        1.8,
        cfg.accentColorHex
      );
      if (hero.laneIndex === 0) {
        events.push({
          type: 'audio_cue',
          laneIndex: 0,
          x: hero.x,
          y: 2,
          z: hero.z,
          cue: 'ember_cast',
        });
      }
    } else {
      // Melee strike with slight cleave for juicy hero feel
      const cleaveRadius = hero.heroId === 'warden' ? 3.2 : 2.5;
      for (const e of lanes.getEnemiesInLane(hero.laneIndex)) {
        if (e.id === target.id) {
          lanes.damageEnemy(e, dmg, hero.ownerId, events, true);
        } else if (distSq(target.x, target.z, e.x, e.z) <= cleaveRadius * cleaveRadius) {
          lanes.damageEnemy(e, Math.round(dmg * 0.55), hero.ownerId, events, true);
        }
      }
      if (hero.laneIndex === 0) {
        events.push({
          type: 'audio_cue',
          laneIndex: 0,
          x: target.x,
          y: 1.5,
          z: target.z,
          cue: 'sword_slash',
        });
      }
    }
  }

  private castSkill(
    hero: HeroEntity,
    slot: SkillSlot,
    aimX: number,
    aimZ: number,
    lanes: LaneSimulator,
    events: SimEvent[]
  ): void {
    const cfg = HERO_CONFIG[hero.heroId];
    const meta = cfg.skills[slot];
    hero.skillCooldowns[slot] = hero.skillMaxCooldowns[slot];
    hero.attackSwingTimer = 0.34;

    const power = this.getSkillPower(hero, slot);
    const enemies = lanes.getEnemiesInLane(hero.laneIndex);

    // Clamp target cast point to skill range
    let tx = aimX;
    let tz = aimZ;
    const dAim = dist(hero.x, hero.z, aimX, aimZ);
    if (dAim > 0.2) {
      hero.yaw = yawFromDelta(aimX - hero.x, aimZ - hero.z);
    }
    if (meta.range > 0 && dAim > meta.range) {
      tx = hero.x + ((aimX - hero.x) / dAim) * meta.range;
      tz = hero.z + ((aimZ - hero.z) / dAim) * meta.range;
    }

    if (hero.heroId === 'warden') {
      if (slot === 'Q') {
        // Shield Slam: heavy stun shockwave in front of hero
        const cx = hero.x + Math.sin(hero.yaw) * 3.0;
        const cz = hero.z + Math.cos(hero.yaw) * 3.0;
        for (const e of enemies) {
          if (distSq(cx, cz, e.x, e.z) <= meta.radius * meta.radius) {
            lanes.applyDebuffs(e, 0, 0, 0, 0, 1.6);
            lanes.damageEnemy(e, power, hero.ownerId, events, true);
          }
        }
        events.push({
          type: 'hero_skill',
          laneIndex: hero.laneIndex,
          x: cx,
          y: 1.2,
          z: cz,
          colorHex: meta.colorHex,
          radius: meta.radius,
          skill: slot,
          heroId: hero.heroId,
          cue: hero.laneIndex === 0 ? 'skill_heavy' : undefined,
        });
      } else if (slot === 'E') {
        // Rallying Guard: absorb shield + heal nearby friendly minions
        hero.shield = Math.max(hero.shield, power);
        hero.shieldTimer = 6.0;
        const healAmt = Math.round(power * 0.65);
        for (const m of lanes.getMinionsInLane(hero.laneIndex)) {
          if (distSq(hero.x, hero.z, m.x, m.z) <= meta.radius * meta.radius) {
            m.hp = Math.min(m.maxHp, m.hp + healAmt);
          }
        }
        events.push({
          type: 'hero_skill',
          laneIndex: hero.laneIndex,
          x: hero.x,
          y: 1.5,
          z: hero.z,
          colorHex: meta.colorHex,
          radius: meta.radius,
          skill: slot,
          heroId: hero.heroId,
          cue: hero.laneIndex === 0 ? 'skill_buff' : undefined,
        });
      } else {
        // R: Judgment Hammer — massive radiant slam + armor shred + stun
        for (const e of enemies) {
          if (distSq(tx, tz, e.x, e.z) <= meta.radius * meta.radius) {
            lanes.applyDebuffs(e, 0.35, 3.0, 8, 5.0, 1.2);
            lanes.damageEnemy(e, power, hero.ownerId, events, true);
          }
        }
        events.push({
          type: 'hero_skill',
          laneIndex: hero.laneIndex,
          x: tx,
          y: 1.5,
          z: tz,
          colorHex: meta.colorHex,
          radius: meta.radius,
          skill: slot,
          heroId: hero.heroId,
          cue: hero.laneIndex === 0 ? 'ultimate' : undefined,
        });
      }
    } else if (hero.heroId === 'ember') {
      if (slot === 'Q') {
        // Pyre Bolt: explosive AoE fire orb
        lanes.spawnHeroProjectile(
          hero.laneIndex,
          hero.ownerId,
          'pyre_bolt',
          hero.x,
          hero.z,
          tx,
          tz,
          null,
          power,
          meta.radius,
          meta.colorHex
        );
        events.push({
          type: 'hero_skill',
          laneIndex: hero.laneIndex,
          x: hero.x,
          y: 2.0,
          z: hero.z,
          colorHex: meta.colorHex,
          radius: 2.4,
          skill: slot,
          heroId: hero.heroId,
          cue: hero.laneIndex === 0 ? 'ember_cast' : undefined,
        });
      } else if (slot === 'E') {
        // Flame Snare: AoE 50% slow + burn
        for (const e of enemies) {
          if (distSq(tx, tz, e.x, e.z) <= meta.radius * meta.radius) {
            lanes.applyDebuffs(e, 0.5, 3.8, 4, 4.0, 0);
            lanes.damageEnemy(e, power, hero.ownerId, events, true);
          }
        }
        events.push({
          type: 'hero_skill',
          laneIndex: hero.laneIndex,
          x: tx,
          y: 0.9,
          z: tz,
          colorHex: meta.colorHex,
          radius: meta.radius,
          skill: slot,
          heroId: hero.heroId,
          cue: hero.laneIndex === 0 ? 'skill_heavy' : undefined,
        });
      } else {
        // R: Solar Nova — huge solar detonation
        for (const e of enemies) {
          if (distSq(tx, tz, e.x, e.z) <= meta.radius * meta.radius) {
            lanes.applyDebuffs(e, 0.25, 2.5, 6, 4.0, 0.8);
            lanes.damageEnemy(e, power, hero.ownerId, events, true);
          }
        }
        events.push({
          type: 'hero_skill',
          laneIndex: hero.laneIndex,
          x: tx,
          y: 1.8,
          z: tz,
          colorHex: meta.colorHex,
          radius: meta.radius,
          skill: slot,
          heroId: hero.heroId,
          cue: hero.laneIndex === 0 ? 'ultimate' : undefined,
        });
      }
    } else {
      // Gale Striker
      if (slot === 'Q') {
        // Twin Dash: high-speed dash slicing everyone along path
        const dx = Math.sin(hero.yaw);
        const dz = Math.cos(hero.yaw);
        const startX = hero.x;
        const startZ = hero.z;
        const dashDist = meta.range;
        hero.dashTimer = 0.22;
        hero.dashVx = (dx * dashDist) / 0.22;
        hero.dashVz = (dz * dashDist) / 0.22;

        // Slice enemies along the dash corridor
        const endPt = clampToLaneBounds(
          hero.laneIndex,
          startX + dx * dashDist,
          startZ + dz * dashDist
        );
        const midX = (startX + endPt.x) * 0.5;
        const midZ = (startZ + endPt.z) * 0.5;
        const hitR = dashDist * 0.55 + meta.radius * 0.5;
        for (const e of enemies) {
          if (distSq(midX, midZ, e.x, e.z) <= hitR * hitR) {
            lanes.damageEnemy(e, power, hero.ownerId, events, true);
          }
        }
        events.push({
          type: 'hero_skill',
          laneIndex: hero.laneIndex,
          x: midX,
          y: 1.4,
          z: midZ,
          colorHex: meta.colorHex,
          radius: meta.radius + 1.5,
          skill: slot,
          heroId: hero.heroId,
          cue: hero.laneIndex === 0 ? 'dash' : undefined,
        });
      } else if (slot === 'E') {
        // Tempest Mark: +35% damage amp mark for 5s
        for (const e of enemies) {
          if (distSq(tx, tz, e.x, e.z) <= meta.radius * meta.radius) {
            lanes.applyDebuffs(e, 0.2, 2.5, 0, 0, 0, 0.35, 5.0);
            lanes.damageEnemy(e, power, hero.ownerId, events, true);
          }
        }
        events.push({
          type: 'hero_skill',
          laneIndex: hero.laneIndex,
          x: tx,
          y: 1.2,
          z: tz,
          colorHex: meta.colorHex,
          radius: meta.radius,
          skill: slot,
          heroId: hero.heroId,
          cue: hero.laneIndex === 0 ? 'skill_buff' : undefined,
        });
      } else {
        // R: Blade Cyclone (3.2s whirling blade storm)
        hero.cycloneTimer = 3.2;
        hero.cycloneTickTimer = 0.05;
        events.push({
          type: 'hero_skill',
          laneIndex: hero.laneIndex,
          x: hero.x,
          y: 1.5,
          z: hero.z,
          colorHex: meta.colorHex,
          radius: meta.radius,
          skill: slot,
          heroId: hero.heroId,
          cue: hero.laneIndex === 0 ? 'ultimate' : undefined,
        });
      }
    }
  }
}
