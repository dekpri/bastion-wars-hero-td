import {
  buildCorePoint,
  buildRallyPoint,
  buildRegenPadPoint,
  dist,
  distSq,
  getLaneHalfWidth,
  laneLocalToWorld,
  scoreTrackCoverage,
} from './CombatMath';
import { BALANCE_CONFIG } from './configs/balanceConfig';
import { BOT_ARCHETYPES, BOT_DIFFICULTY_PROFILES } from './configs/botConfig';
import { HERO_CONFIG } from './configs/heroConfig';
import { SEND_CONFIG, SEND_LIST } from './configs/sendConfig';
import { SQUAD_CONFIG } from './configs/squadConfig';
import { TOWER_CONFIG } from './configs/towerConfig';
import type { EconomyEngine } from './EconomyEngine';
import type { HeroCommand, HeroEngine } from './HeroEngine';
import type { LaneSimulator } from './LaneSimulator';
import type { ParticipantStore } from './ParticipantStore';
import type {
  Difficulty,
  EnemyEntity,
  HeroUpgradeBranch,
  ParticipantState,
  SendMonsterId,
  SimEvent,
  SkillSlot,
  SquadUnitTypeId,
  TowerTypeId,
} from './types';

interface BotRuntimeState {
  econCooldown: number;
  microCooldown: number;
  lastCommand: HeroCommand;
}

export interface BotActionBridge {
  buildTowerAt(participantId: string, x: number, z: number, type: TowerTypeId): boolean;
  upgradeTowerById(participantId: string, towerId: number): boolean;
  upgradeHero(participantId: string, branch: HeroUpgradeBranch): boolean;
  recruitSquad(participantId: string, unitType: SquadUnitTypeId): boolean;
  upgradeSquad(participantId: string, slotIndex: number): boolean;
  hireMercenary(participantId: string): boolean;
  sendMonster(
    participantId: string,
    monsterId: SendMonsterId,
    mode: 'next_ring' | 'picker',
    targetLane?: number
  ): boolean;
}

/**
 * Pure-TypeScript staggered Bot AI engine for Lanes 1..7:
 * - 4 distinct archetypes (Tower Architect, Hero Carry, Squad Commander, Income Saboteur)
 * - Emergency Defense Override (Core HP <= 40% or >= 3 leaks last wave)
 * - Contextual Hero Micro (choke hold vs kite, chase leakers, regen pad retreat <25% HP, Q/E/R)
 * - Zero stat or gold cheats across Easy / Normal / Hard difficulties
 */
export class BotAI {
  private readonly store: ParticipantStore;
  private readonly lanes: LaneSimulator;
  private readonly heroes: HeroEngine;
  private readonly economy: EconomyEngine;
  private readonly bots = new Map<string, BotRuntimeState>();
  private difficulty: Difficulty = 'normal';

  constructor(
    store: ParticipantStore,
    lanes: LaneSimulator,
    heroes: HeroEngine,
    economy: EconomyEngine
  ) {
    this.store = store;
    this.lanes = lanes;
    this.heroes = heroes;
    this.economy = economy;
  }

  public reset(difficulty: Difficulty): void {
    this.difficulty = difficulty;
    this.bots.clear();
    const profile = BOT_DIFFICULTY_PROFILES[difficulty];
    for (const p of this.store.getAll()) {
      if (p.isHuman) continue;
      // Stagger initial timers across lanes so all 7 bots never spike on the same tick
      const stagger = (p.laneIndex * 0.06) % profile.econInterval;
      this.bots.set(p.id, {
        econCooldown: stagger,
        microCooldown: (p.laneIndex * 0.03) % profile.microInterval,
        lastCommand: {
          moveX: 0,
          moveZ: 0,
          aimX: 0,
          aimZ: 0,
          attack: false,
          castSkill: null,
        },
      });
    }
  }

  public step(
    dt: number,
    wave: number,
    bridge: BotActionBridge,
    _events: SimEvent[]
  ): Map<number, HeroCommand> {
    const profile = BOT_DIFFICULTY_PROFILES[this.difficulty];
    const commands = new Map<number, HeroCommand>();

    for (const p of this.store.getAlive()) {
      if (p.isHuman) continue;
      const rt = this.bots.get(p.id);
      if (!rt) continue;

      // 1. Staggered Economy / 4-Pillar Spending (~0.35s)
      rt.econCooldown -= dt;
      if (rt.econCooldown <= 0) {
        rt.econCooldown = profile.econInterval * (0.85 + Math.random() * 0.3);
        this.runEconomyDecision(p, wave, bridge);
      }

      // 2. Staggered Hero Micro (~0.20s)
      rt.microCooldown -= dt;
      if (rt.microCooldown <= 0) {
        rt.microCooldown = profile.microInterval * (0.9 + Math.random() * 0.2);
        rt.lastCommand = this.computeHeroMicro(p);
      } else {
        // Consume queued skill only on the tick it was issued
        rt.lastCommand = { ...rt.lastCommand, castSkill: null };
      }

      commands.set(p.laneIndex, rt.lastCommand);
    }

    return commands;
  }

  private runEconomyDecision(
    bot: ParticipantState,
    wave: number,
    bridge: BotActionBridge
  ): void {
    const profile = BOT_DIFFICULTY_PROFILES[this.difficulty];
    const arch = BOT_ARCHETYPES[bot.archetype ?? 'tower_architect'];
    const spendableGold = bot.gold * (1 - profile.reserveGoldRatio);
    if (spendableGold < 40) return;

    const coreRatio = bot.coreHp / bot.maxCoreHp;
    const emergency = coreRatio <= 0.4 || bot.leaksLastWave >= 3;

    // Emergency Defense Override: pause Sends, reinforce Towers / Hero / Mercenary
    if (emergency) {
      const enemiesInLane = this.lanes.getEnemiesInLane(bot.laneIndex).length;
      if (
        enemiesInLane >= 4 &&
        bot.mercenaryBoughtWave !== wave &&
        bot.gold >= BALANCE_CONFIG.mercenaryCost
      ) {
        if (bridge.hireMercenary(bot.id)) return;
      }
      if (this.tryBuildOrUpgradeTower(bot, bridge, true)) return;
      if (this.tryUpgradeHero(bot, bridge)) return;
      this.tryBuyOrUpgradeSquad(bot, bridge);
      return;
    }

    // Ensure every bot builds at least 2 starter towers early so lanes feel competitive
    const laneTowers = this.lanes.getTowersInLane(bot.laneIndex);
    if (laneTowers.length < 2 && bot.gold >= 80) {
      if (this.tryBuildOrUpgradeTower(bot, bridge, false)) return;
    }

    // Weighted pillar selection matching each Bot Archetype's exact spend profile
    const roll = Math.random();
    const tEnd = arch.towerWeight;
    const hEnd = tEnd + arch.heroWeight;
    const sEnd = hEnd + arch.squadWeight;

    if (roll < tEnd) {
      if (!this.tryBuildOrUpgradeTower(bot, bridge, false)) {
        this.trySendMonster(bot, wave, bridge);
      }
    } else if (roll < hEnd) {
      if (!this.tryUpgradeHero(bot, bridge)) {
        this.tryBuildOrUpgradeTower(bot, bridge, false);
      }
    } else if (roll < sEnd) {
      if (!this.tryBuyOrUpgradeSquad(bot, bridge)) {
        this.tryBuildOrUpgradeTower(bot, bridge, false);
      }
    } else {
      if (!this.trySendMonster(bot, wave, bridge)) {
        this.tryBuildOrUpgradeTower(bot, bridge, false);
      }
    }
  }

  private tryBuildOrUpgradeTower(
    bot: ParticipantState,
    bridge: BotActionBridge,
    emergency: boolean
  ): boolean {
    const existing = this.lanes.getTowersInLane(bot.laneIndex);
    const waypoints = this.lanes.waypoints[bot.laneIndex];
    if (!waypoints) return false;

    // Upgrade existing towers cleanly alongside expanding into bends
    if (existing.length >= 3 && Math.random() < (existing.length >= 10 ? 0.65 : 0.4)) {
      const upgradeable = existing.filter((t) => {
        const c = this.economy.getTowerUpgradeCost(t);
        return c !== null && bot.gold >= c;
      });
      if (upgradeable.length > 0) {
        const pick = upgradeable[Math.floor(Math.random() * upgradeable.length)]!;
        return bridge.upgradeTowerById(bot.id, pick.id);
      }
    }

    // Balanced tower mix: Frost slow + Mortar splash + Ballista anti-boss + War Banner aura
    const frostCount = existing.filter((t) => t.type === 'frost').length;
    const bannerCount = existing.filter((t) => t.type === 'banner').length;
    const ballistaCount = existing.filter((t) => t.type === 'ballista').length;
    const mortarCount = existing.filter((t) => t.type === 'mortar').length;

    let chosenType: TowerTypeId;
    if (frostCount < Math.max(1, Math.floor(existing.length / 4)) && existing.length >= 1) {
      chosenType = 'frost';
    } else if (bannerCount < Math.max(1, Math.floor(existing.length / 5)) && !emergency && existing.length >= 2) {
      chosenType = 'banner';
    } else if (mortarCount <= ballistaCount) {
      chosenType = 'mortar';
    } else {
      chosenType = 'ballista';
    }

    if (bot.gold < TOWER_CONFIG[chosenType].tiers[1].cost) {
      if (bot.gold >= TOWER_CONFIG.ballista.tiers[1].cost) chosenType = 'ballista';
      else return false;
    }

    const range = TOWER_CONFIG[chosenType].tiers[1].range;
    let bestPt: { x: number; z: number } | null = null;
    let bestScore = -1;

    // Sample 26 candidate spots inside the serpentine bend islands & score multi-segment coverage
    for (let i = 0; i < 26; i++) {
      const r = 46 + Math.random() * 72; // covers all 3 hairpin bends
      const maxLat = Math.max(2, getLaneHalfWidth(r) - 3.5);
      const lat = (Math.random() * 2 - 1) * maxLat;
      const pt = laneLocalToWorld(bot.laneIndex, r, lat);

      if (!this.lanes.checkTowerPlacement(bot.laneIndex, pt.x, pt.z).valid) continue;

      let score: number;
      if (chosenType === 'banner') {
        // Place War Banner where it buffs the most existing towers + covers the rally bend
        const r2 = range * range;
        const nearbyTowers = existing.filter(
          (t) => t.type !== 'banner' && distSq(pt.x, pt.z, t.x, t.z) <= r2
        ).length;
        score = nearbyTowers * 18 + scoreTrackCoverage(pt.x, pt.z, range, waypoints) * 0.4;
      } else {
        // Score by how many bends/segments of the winding road fall inside tower range!
        score = scoreTrackCoverage(pt.x, pt.z, range, waypoints);
      }

      if (score > bestScore) {
        bestScore = score;
        bestPt = pt;
      }
    }

    if (!bestPt) return false;
    return bridge.buildTowerAt(bot.id, bestPt.x, bestPt.z, chosenType);
  }

  private tryUpgradeHero(bot: ParticipantState, bridge: BotActionBridge): boolean {
    const hero = this.heroes.getHeroByLane(bot.laneIndex);
    if (!hero) return false;

    const branches: HeroUpgradeBranch[] =
      bot.heroId === 'warden'
        ? ['vitality', 'weapon', 'skills']
        : bot.heroId === 'ember'
          ? ['skills', 'weapon', 'vitality']
          : ['weapon', 'skills', 'vitality'];

    // Pick lowest-rank affordable branch
    const candidates = branches
      .map((branch) => ({
        branch,
        rank:
          branch === 'weapon'
            ? hero.weaponRank
            : branch === 'vitality'
              ? hero.vitalityRank
              : hero.skillsRank,
        cost: this.economy.getHeroUpgradeCost(hero, branch),
      }))
      .filter((c) => c.cost !== null && bot.gold >= c.cost)
      .sort((a, b) => a.rank - b.rank);

    if (candidates.length === 0) return false;
    return bridge.upgradeHero(bot.id, candidates[0]!.branch);
  }

  private tryBuyOrUpgradeSquad(bot: ParticipantState, bridge: BotActionBridge): boolean {
    // Upgrade existing slots once we have 3+ minions
    if (bot.squadSlots.length >= 3 && (bot.squadSlots.length >= BALANCE_CONFIG.maxSquadSlots || Math.random() < 0.4)) {
      const upgradeable = bot.squadSlots.filter((s) => {
        const c = this.economy.getSquadUpgradeCost(s.unitType, s.tier);
        return c !== null && bot.gold >= c;
      });
      if (upgradeable.length > 0) {
        const slot = upgradeable[Math.floor(Math.random() * upgradeable.length)]!;
        return bridge.upgradeSquad(bot.id, slot.slotIndex);
      }
    }

    if (bot.squadSlots.length >= BALANCE_CONFIG.maxSquadSlots) return false;

    const guardCount = bot.squadSlots.filter((s) => s.unitType === 'iron_guard').length;
    const xbowCount = bot.squadSlots.filter((s) => s.unitType === 'crossbowman').length;
    const clericCount = bot.squadSlots.filter((s) => s.unitType === 'field_cleric').length;

    let type: SquadUnitTypeId = 'iron_guard';
    if (guardCount < 2) type = 'iron_guard';
    else if (clericCount < 1) type = 'field_cleric';
    else if (xbowCount < 2) type = 'crossbowman';
    else type = Math.random() < 0.5 ? 'iron_guard' : 'crossbowman';

    if (bot.gold < SQUAD_CONFIG[type].tiers[1].cost) return false;
    return bridge.recruitSquad(bot.id, type);
  }

  private trySendMonster(
    bot: ParticipantState,
    wave: number,
    bridge: BotActionBridge
  ): boolean {
    if (wave < 1) return false; // Wait until wave 1 begins
    const profile = BOT_DIFFICULTY_PROFILES[this.difficulty];
    const nextInRing = this.store.getNextAliveInRing(bot.laneIndex);
    if (!nextInRing) return false;

    // Counter-send intelligence on Normal/Hard (zero cheats — purely reading target lane build!)
    let targetLane = nextInRing.laneIndex;
    let mode: 'next_ring' | 'picker' = 'next_ring';
    let preferredMonster: SendMonsterId | null = null;

    if (Math.random() < profile.counterSendIQ) {
      const targetTowers = this.lanes.getTowersInLane(targetLane);
      const targetFrostCount = targetTowers.filter((t) => t.type === 'frost').length;
      const targetSquadCount = nextInRing.squadSlots.length;

      if (targetSquadCount >= 3 && wave >= 2 && bot.gold >= SEND_CONFIG.plaguespitter.cost) {
        preferredMonster = 'plaguespitter';
      } else if (targetFrostCount === 0 && bot.gold >= SEND_CONFIG.bandit_runner.cost && wave <= 5) {
        preferredMonster = 'bandit_runner';
      } else if (wave >= 6 && bot.gold >= SEND_CONFIG.dread_behemoth.cost) {
        preferredMonster = 'dread_behemoth';
      } else if (wave >= 4 && bot.gold >= SEND_CONFIG.rift_charger.cost) {
        preferredMonster = 'rift_charger';
      }

      // Occasionally use Target Picker (+20% gold) on Hard to finish off a weakened rival
      if (this.difficulty === 'hard' && Math.random() < 0.22) {
        const weakRival = this.store
          .getAlive()
          .filter((r) => r.id !== bot.id && r.coreHp <= 10)
          .sort((a, b) => a.coreHp - b.coreHp)[0];
        if (weakRival && weakRival.laneIndex !== nextInRing.laneIndex) {
          targetLane = weakRival.laneIndex;
          mode = 'picker';
        }
      }
    }

    if (!preferredMonster) {
      const affordable = SEND_LIST.filter(
        (m) => wave >= m.minWave && bot.gold >= m.cost
      );
      if (affordable.length === 0) return false;
      // Pick one of the top 2 affordable monsters for good income scaling
      preferredMonster =
        affordable[Math.max(0, affordable.length - 1 - Math.floor(Math.random() * 2))]!.id;
    }

    return bridge.sendMonster(bot.id, preferredMonster, mode, targetLane);
  }

  private computeHeroMicro(bot: ParticipantState): HeroCommand {
    const hero = this.heroes.getHeroByLane(bot.laneIndex);
    const rallyPt = buildRallyPoint(bot.laneIndex);
    const regenPt = buildRegenPadPoint(bot.laneIndex);
    const corePt = buildCorePoint(bot.laneIndex);

    if (!hero || !hero.alive) {
      return { moveX: 0, moveZ: 0, aimX: rallyPt.x, aimZ: rallyPt.z, attack: false, castSkill: null };
    }

    const cfg = HERO_CONFIG[hero.heroId];
    const profile = BOT_DIFFICULTY_PROFILES[this.difficulty];
    const enemies = this.lanes.getEnemiesInLane(bot.laneIndex);

    // 1. Retreat to Hero Regen Sanctuary Pad when HP < 25% (stay until > 68%)
    const hpRatio = hero.hp / hero.maxHp;
    if (hpRatio < 0.25 || (hero.onRegenPad && hpRatio < 0.68)) {
      const d = dist(hero.x, hero.z, regenPt.x, regenPt.z);
      const moveX = d > 1.2 ? (regenPt.x - hero.x) / d : 0;
      const moveZ = d > 1.2 ? (regenPt.z - hero.z) / d : 0;
      // Cast Warden E defensively if ready
      const emergencyShield: SkillSlot | null =
        hero.heroId === 'warden' && hero.skillCooldowns.E <= 0 ? 'E' : null;
      return {
        moveX,
        moveZ,
        aimX: rallyPt.x,
        aimZ: rallyPt.z,
        attack: cfg.isRanged && enemies.length > 0,
        castSkill: emergencyShield,
      };
    }

    // 2. No enemies -> hold Rally Zone
    if (enemies.length === 0) {
      const d = dist(hero.x, hero.z, rallyPt.x, rallyPt.z);
      return {
        moveX: d > 1.6 ? (rallyPt.x - hero.x) / d : 0,
        moveZ: d > 1.6 ? (rallyPt.z - hero.z) / d : 0,
        aimX: rallyPt.x,
        aimZ: rallyPt.z,
        attack: false,
        castSkill: null,
      };
    }

    // 3. Chase leakers closest to Bastion Core first!
    let priorityEnemy: EnemyEntity = enemies[0]!;
    let bestCoreDist = Infinity;
    for (const e of enemies) {
      const dc = distSq(e.x, e.z, corePt.x, corePt.z);
      if (dc < bestCoreDist) {
        bestCoreDist = dc;
        priorityEnemy = e;
      }
    }

    const dToEnemy = dist(hero.x, hero.z, priorityEnemy.x, priorityEnemy.z);
    let moveX = 0;
    let moveZ = 0;

    if (cfg.isRanged) {
      // Ranged kite: stay around 8-12 units from nearest enemy
      if (dToEnemy < 6.5) {
        moveX = (regenPt.x - hero.x) / Math.max(1, dist(hero.x, hero.z, regenPt.x, regenPt.z));
        moveZ = (regenPt.z - hero.z) / Math.max(1, dist(hero.x, hero.z, regenPt.x, regenPt.z));
      } else if (dToEnemy > hero.attackRange * 0.85) {
        moveX = (priorityEnemy.x - hero.x) / Math.max(1, dToEnemy);
        moveZ = (priorityEnemy.z - hero.z) / Math.max(1, dToEnemy);
      }
    } else {
      // Melee choke hold / leaker intercept
      if (dToEnemy > hero.attackRange * 0.72) {
        moveX = (priorityEnemy.x - hero.x) / Math.max(1, dToEnemy);
        moveZ = (priorityEnemy.z - hero.z) / Math.max(1, dToEnemy);
      }
    }

    // 4. Contextual Q / E / R casting
    let castSkill: SkillSlot | null = null;
    if (Math.random() < profile.skillPrecision) {
      const nearbyCount = enemies.filter(
        (e) => distSq(priorityEnemy.x, priorityEnemy.z, e.x, e.z) <= 7.5 * 7.5
      ).length;
      const hasBoss = enemies.some((e) => e.isBoss);

      if (hero.skillCooldowns.R <= 0 && (nearbyCount >= 4 || hasBoss || priorityEnemy.progress > 0.72)) {
        castSkill = 'R';
      } else if (hero.skillCooldowns.E <= 0) {
        if (hero.heroId === 'warden' && (hpRatio < 0.75 || nearbyCount >= 3)) {
          castSkill = 'E';
        } else if (hero.heroId !== 'warden' && nearbyCount >= 2 && dToEnemy <= cfg.skills.E.range + 2) {
          castSkill = 'E';
        }
      } else if (hero.skillCooldowns.Q <= 0 && dToEnemy <= Math.max(7, cfg.skills.Q.range)) {
        castSkill = 'Q';
      }
    }

    return {
      moveX,
      moveZ,
      aimX: priorityEnemy.x,
      aimZ: priorityEnemy.z,
      attack: true,
      castSkill,
    };
  }
}
