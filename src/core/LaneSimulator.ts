import {
  CITADEL_GEO,
  LANE_COUNT,
  buildCorePoint,
  buildLaneWaypoints,
  buildRallyPoint,
  buildRiftSpawnPoint,
  computeMitigatedDamage,
  dist,
  distSq,
  laneLocalToWorld,
  validateTowerPlacement,
  yawFromDelta,
  type PlacementValidation,
} from './CombatMath';
import {
  BALANCE_CONFIG,
  WAVE_ENEMY_STATS,
  getWaveComposition,
  getWaveStatScaling,
} from './configs/balanceConfig';
import { SEND_CONFIG } from './configs/sendConfig';
import { MERCENARY_CAPTAIN_CONFIG, SQUAD_CONFIG } from './configs/squadConfig';
import { TOWER_CONFIG } from './configs/towerConfig';
import type { ParticipantStore } from './ParticipantStore';
import type {
  EnemyEntity,
  HeroEntity,
  MinionEntity,
  ProjectileEntity,
  SendMonsterId,
  SimEvent,
  SquadUnitTypeId,
  TowerEntity,
  TowerTypeId,
  Vec2,
  WaveEnemyKind,
} from './types';

interface PendingSpawn {
  laneIndex: number;
  kind: WaveEnemyKind;
  delay: number;
  wave: number;
}

/**
 * Pure-TypeScript 8-lane TD simulator:
 * - Smooth serpentine S-curve waypoints & enemy marching with aggro/body-block math
 * - Unlimited Bloons TD-style free tower placement anywhere off-track inside lane bounds
 * - Persistent 6-slot Minion Squads (auto-respawn/heal each wave) + 1-wave Mercenary Captain
 * - Rival Send Rift spawning
 */
export class LaneSimulator {
  public readonly waypoints: Vec2[][] = [];
  public readonly towers: TowerEntity[] = [];
  public readonly enemies: EnemyEntity[] = [];
  public readonly minions: MinionEntity[] = [];
  public readonly projectiles: ProjectileEntity[] = [];

  private readonly pendingSpawns: PendingSpawn[] = [];
  private readonly store: ParticipantStore;
  private nextEntityId = 1;
  private simTime = 0;

  constructor(store: ParticipantStore) {
    this.store = store;
    this.initLanes();
  }

  private initLanes(): void {
    this.waypoints.length = 0;
    for (let lane = 0; lane < LANE_COUNT; lane++) {
      this.waypoints.push(buildLaneWaypoints(lane));
    }
  }

  public reset(): void {
    this.towers.length = 0;
    this.enemies.length = 0;
    this.minions.length = 0;
    this.projectiles.length = 0;
    this.pendingSpawns.length = 0;
    this.nextEntityId = 1;
    this.simTime = 0;
  }

  public getTowerById(towerId: number): TowerEntity | undefined {
    return this.towers.find((t) => t.id === towerId);
  }

  public getTowerAtPoint(laneIndex: number, x: number, z: number, maxRadius = 2.8): TowerEntity | undefined {
    const r2 = maxRadius * maxRadius;
    let best: TowerEntity | undefined;
    let bestD2 = r2;
    for (const t of this.towers) {
      if (t.laneIndex !== laneIndex) continue;
      const d2 = distSq(x, z, t.x, t.z);
      if (d2 <= bestD2) {
        bestD2 = d2;
        best = t;
      }
    }
    return best;
  }

  public getTowersInLane(laneIndex: number): TowerEntity[] {
    return this.towers.filter((t) => t.laneIndex === laneIndex);
  }

  public getEnemiesInLane(laneIndex: number): EnemyEntity[] {
    return this.enemies.filter((e) => !e.dead && e.laneIndex === laneIndex);
  }

  public getMinionsInLane(laneIndex: number): MinionEntity[] {
    return this.minions.filter((m) => !m.dead && m.laneIndex === laneIndex);
  }

  public checkTowerPlacement(laneIndex: number, x: number, z: number): PlacementValidation {
    const laneWaypoints = this.waypoints[laneIndex];
    if (!laneWaypoints) return { valid: false, reason: 'Invalid lane' };
    return validateTowerPlacement(laneIndex, x, z, this.getTowersInLane(laneIndex), laneWaypoints);
  }

  // ==================== PILLAR 1: FREE-PLACEMENT TOWERS ====================

  public buildTowerAt(
    participantId: string,
    laneIndex: number,
    x: number,
    z: number,
    type: TowerTypeId,
    events: SimEvent[]
  ): TowerEntity | null {
    const check = this.checkTowerPlacement(laneIndex, x, z);
    if (!check.valid) return null;

    const cost = TOWER_CONFIG[type].tiers[1].cost;
    if (!this.store.spendGold(participantId, cost)) return null;

    const tower: TowerEntity = {
      id: this.nextEntityId++,
      laneIndex,
      ownerId: participantId,
      type,
      tier: 1,
      x,
      z,
      cooldown: 0.15,
      aimYaw: 0,
      totalInvestedGold: cost,
      buffedAttackSpeed: 1,
      buffedDamage: 1,
      buffedArmor: 0,
      lastFireTime: -10,
      kills: 0,
    };
    this.towers.push(tower);

    events.push({
      type: 'tower_built',
      laneIndex,
      x,
      y: 1.5,
      z,
      colorHex: TOWER_CONFIG[type].accentHex,
      cue: 'build',
    });

    return tower;
  }

  public upgradeTowerById(
    participantId: string,
    towerId: number,
    events: SimEvent[]
  ): boolean {
    const tower = this.getTowerById(towerId);
    if (!tower || tower.ownerId !== participantId || tower.tier >= 3) return false;
    const nextTier = (tower.tier + 1) as 2 | 3;
    const cost = TOWER_CONFIG[tower.type].tiers[nextTier].cost;
    if (!this.store.spendGold(participantId, cost)) return false;

    tower.tier = nextTier;
    tower.totalInvestedGold += cost;

    events.push({
      type: 'tower_upgraded',
      laneIndex: tower.laneIndex,
      x: tower.x,
      y: 2.8,
      z: tower.z,
      colorHex: TOWER_CONFIG[tower.type].accentHex,
      cue: 'upgrade',
    });

    return true;
  }

  public sellTowerById(
    participantId: string,
    towerId: number,
    events: SimEvent[]
  ): number {
    const idx = this.towers.findIndex((t) => t.id === towerId);
    if (idx < 0) return 0;
    const tower = this.towers[idx]!;
    if (tower.ownerId !== participantId) return 0;

    const refund = Math.round(tower.totalInvestedGold * BALANCE_CONFIG.towerSellRefundRatio);
    this.store.addGold(participantId, refund);
    this.towers.splice(idx, 1);

    events.push({
      type: 'tower_sold',
      laneIndex: tower.laneIndex,
      x: tower.x,
      y: 2.0,
      z: tower.z,
      amount: refund,
      text: `+${refund}g`,
      color: '#ffd166',
      cue: 'coin',
    });

    return refund;
  }

  // ==================== PILLAR 3: MINION SQUADS ====================

  private getSlotFormationPosition(
    laneIndex: number,
    slotIndex: number,
    unitType: SquadUnitTypeId | 'mercenary_captain'
  ): Vec2 {
    const baseR = CITADEL_GEO.rallyZoneLocal.r;
    if (unitType === 'mercenary_captain') {
      return laneLocalToWorld(laneIndex, baseR + 2.2, 0);
    }
    const isFront = unitType === 'iron_guard';
    const rowR = isFront
      ? baseR + 1.0
      : unitType === 'crossbowman'
        ? baseR - 2.6
        : baseR - 4.0;
    const offsets = [-3.0, 0, 3.0, -1.8, 1.8, -4.0];
    const lat = offsets[slotIndex % offsets.length] ?? 0;
    return laneLocalToWorld(laneIndex, rowR, lat);
  }

  public recruitSquadUnit(
    participantId: string,
    unitType: SquadUnitTypeId,
    events: SimEvent[]
  ): boolean {
    const p = this.store.getById(participantId);
    if (!p || !p.alive || p.squadSlots.length >= BALANCE_CONFIG.maxSquadSlots) return false;
    const cost = SQUAD_CONFIG[unitType].tiers[1].cost;
    if (!this.store.spendGold(participantId, cost)) return false;

    const slotIndex = p.squadSlots.length;
    p.squadSlots.push({
      slotIndex,
      unitType,
      tier: 1,
      totalInvestedGold: cost,
    });
    this.spawnMinionFromSlot(p.id, p.laneIndex, slotIndex, unitType, 1);

    const rally = buildRallyPoint(p.laneIndex);
    events.push({
      type: 'vfx_burst',
      laneIndex: p.laneIndex,
      x: rally.x,
      y: 1.0,
      z: rally.z,
      colorHex: SQUAD_CONFIG[unitType].accentHex,
      radius: 2.5,
      cue: 'build',
    });
    return true;
  }

  public upgradeSquadSlot(
    participantId: string,
    slotIndex: number,
    events: SimEvent[]
  ): boolean {
    const p = this.store.getById(participantId);
    if (!p || !p.alive) return false;
    const slot = p.squadSlots[slotIndex];
    if (!slot || slot.tier >= 3) return false;

    const nextTier = (slot.tier + 1) as 2 | 3;
    const cost = SQUAD_CONFIG[slot.unitType].tiers[nextTier].cost;
    if (!this.store.spendGold(participantId, cost)) return false;

    slot.tier = nextTier;
    slot.totalInvestedGold += cost;

    const existing = this.minions.find(
      (m) => m.ownerId === participantId && m.slotIndex === slotIndex && !m.dead
    );
    const stats = SQUAD_CONFIG[slot.unitType].tiers[nextTier];
    if (existing) {
      existing.tier = nextTier;
      existing.maxHp = stats.hp;
      existing.hp = stats.hp;
      existing.armor = stats.armor;
      existing.damage = stats.damage;
      existing.attackRange = stats.attackRange;
      existing.attackInterval = stats.attackInterval;
      existing.moveSpeed = stats.moveSpeed;
      existing.tauntCapacity = stats.tauntCapacity;
      existing.healAmount = stats.healAmount;
      events.push({
        type: 'vfx_burst',
        laneIndex: p.laneIndex,
        x: existing.x,
        y: 1.5,
        z: existing.z,
        colorHex: 0xffd166,
        radius: 2.6,
        cue: 'upgrade',
      });
    } else {
      this.spawnMinionFromSlot(p.id, p.laneIndex, slotIndex, slot.unitType, nextTier);
    }
    return true;
  }

  public hireMercenaryCaptain(
    participantId: string,
    currentWave: number,
    events: SimEvent[]
  ): boolean {
    const p = this.store.getById(participantId);
    if (!p || !p.alive) return false;
    if (p.mercenaryBoughtWave === currentWave) return false;
    const cost = MERCENARY_CAPTAIN_CONFIG.cost;
    if (!this.store.spendGold(participantId, cost)) return false;

    p.mercenaryBoughtWave = currentWave;
    const stats = MERCENARY_CAPTAIN_CONFIG.getStatsForWave(Math.max(1, currentWave));
    const home = this.getSlotFormationPosition(p.laneIndex, -1, 'mercenary_captain');
    this.minions.push({
      id: this.nextEntityId++,
      laneIndex: p.laneIndex,
      ownerId: p.id,
      slotIndex: -1,
      unitType: 'mercenary_captain',
      tier: 3,
      isMercenary: true,
      x: home.x,
      z: home.z,
      prevX: home.x,
      prevZ: home.z,
      homeX: home.x,
      homeZ: home.z,
      yaw: 0,
      hp: stats.hp,
      maxHp: stats.hp,
      armor: stats.armor,
      damage: stats.damage,
      attackRange: stats.attackRange,
      attackInterval: stats.attackInterval,
      attackCooldown: 0,
      moveSpeed: stats.moveSpeed,
      radius: MERCENARY_CAPTAIN_CONFIG.radius,
      tauntCapacity: stats.tauntCapacity,
      healAmount: 0,
      buffedDamageMult: 1,
      buffedSpeedMult: 1,
      hitFlash: 0,
      dead: false,
    });

    events.push({
      type: 'vfx_burst',
      laneIndex: p.laneIndex,
      x: home.x,
      y: 1.5,
      z: home.z,
      colorHex: MERCENARY_CAPTAIN_CONFIG.accentHex,
      radius: 4.0,
      cue: 'horn',
    });
    return true;
  }

  private spawnMinionFromSlot(
    ownerId: string,
    laneIndex: number,
    slotIndex: number,
    unitType: SquadUnitTypeId,
    tier: 1 | 2 | 3
  ): void {
    const cfg = SQUAD_CONFIG[unitType];
    const stats = cfg.tiers[tier];
    const home = this.getSlotFormationPosition(laneIndex, slotIndex, unitType);

    this.minions.push({
      id: this.nextEntityId++,
      laneIndex,
      ownerId,
      slotIndex,
      unitType,
      tier,
      isMercenary: false,
      x: home.x,
      z: home.z,
      prevX: home.x,
      prevZ: home.z,
      homeX: home.x,
      homeZ: home.z,
      yaw: 0,
      hp: stats.hp,
      maxHp: stats.hp,
      armor: stats.armor,
      damage: stats.damage,
      attackRange: stats.attackRange,
      attackInterval: stats.attackInterval,
      attackCooldown: 0,
      moveSpeed: stats.moveSpeed,
      radius: cfg.radius,
      tauntCapacity: stats.tauntCapacity,
      healAmount: stats.healAmount,
      buffedDamageMult: 1,
      buffedSpeedMult: 1,
      hitFlash: 0,
      dead: false,
    });
  }

  public refreshSquadsForNewWave(): void {
    for (let i = this.minions.length - 1; i >= 0; i--) {
      const m = this.minions[i]!;
      if (m.dead || m.isMercenary) {
        this.minions.splice(i, 1);
      }
    }

    for (const p of this.store.getAlive()) {
      for (const slot of p.squadSlots) {
        const aliveMinion = this.minions.find(
          (m) => m.ownerId === p.id && m.slotIndex === slot.slotIndex && !m.dead
        );
        if (aliveMinion) {
          aliveMinion.hp = aliveMinion.maxHp;
        } else {
          this.spawnMinionFromSlot(p.id, p.laneIndex, slot.slotIndex, slot.unitType, slot.tier);
        }
      }
    }
  }

  // ==================== WAVE & RIVAL SEND SPAWNING ====================

  public queueSynchronizedWave(wave: number, events: SimEvent[]): void {
    this.refreshSquadsForNewWave();

    const composition = getWaveComposition(wave);
    for (const p of this.store.getAlive()) {
      let delayCursor = 0.25;
      for (const entry of composition) {
        for (let i = 0; i < entry.count; i++) {
          this.pendingSpawns.push({
            laneIndex: p.laneIndex,
            kind: entry.kind,
            delay: delayCursor,
            wave,
          });
          delayCursor += entry.spawnInterval;
        }
      }
    }

    events.push({
      type: 'wave_start',
      laneIndex: 0,
      x: 0,
      y: 0,
      z: 0,
      amount: wave,
      cue: wave % BALANCE_CONFIG.bossWaveEvery === 0 ? 'boss_horn' : 'wave_horn',
    });
  }

  public spawnSentMonster(
    senderId: string,
    targetLane: number,
    monsterId: SendMonsterId,
    currentWave: number,
    events: SimEvent[]
  ): void {
    const target = this.store.getByLane(targetLane);
    const sender = this.store.getById(senderId);
    if (!target || !target.alive || !sender) return;

    const cfg = SEND_CONFIG[monsterId];
    const scale = getWaveStatScaling(Math.max(1, currentWave));
    const riftPt = buildRiftSpawnPoint(targetLane);
    const jitterX = (Math.random() - 0.5) * 1.4;
    const jitterZ = (Math.random() - 0.5) * 1.4;

    // Join nearest outer bend waypoint from Rift
    const wps = this.waypoints[targetLane]!;
    let joinIdx = 1;
    let bestD2 = Infinity;
    for (let i = 1; i < Math.min(wps.length, 14); i++) {
      const d2 = distSq(riftPt.x, riftPt.z, wps[i]!.x, wps[i]!.z);
      if (d2 < bestD2) {
        bestD2 = d2;
        joinIdx = i;
      }
    }

    const enemy: EnemyEntity = {
      id: this.nextEntityId++,
      laneIndex: targetLane,
      kind: monsterId,
      isSent: true,
      isBoss: monsterId === 'dread_behemoth',
      senderId,
      x: riftPt.x + jitterX,
      z: riftPt.z + jitterZ,
      prevX: riftPt.x + jitterX,
      prevZ: riftPt.z + jitterZ,
      yaw: 0,
      hp: Math.round(cfg.hp * (0.9 + scale.hpMult * 0.65)),
      maxHp: Math.round(cfg.hp * (0.9 + scale.hpMult * 0.65)),
      armor: cfg.armor + Math.floor(scale.armorBonus * 0.6),
      baseSpeed: cfg.speed * Math.min(1.25, scale.speedMult) * CITADEL_GEO.windingSpeedMultiplier,
      damage: Math.round(cfg.damage * (0.9 + scale.dmgMult * 0.35)),
      attackRange: cfg.attackRange,
      attackCooldown: 0,
      attackInterval: cfg.attackInterval,
      bounty: cfg.bounty,
      coreDamage: cfg.coreDamage,
      radius: cfg.radius,
      scale: cfg.scale,
      waypointIndex: joinIdx,
      progress: joinIdx / Math.max(1, wps.length),
      engagedMinionId: null,
      engagedHeroLane: null,
      slowPct: 0,
      slowTimer: 0,
      armorShred: 0,
      armorShredTimer: 0,
      stunTimer: 0,
      markPct: 0,
      markTimer: 0,
      splashAntiMinion: cfg.splashAntiMinion,
      hitFlash: 0,
      dead: false,
    };

    this.enemies.push(enemy);
    sender.sendsSent += 1;
    target.sendsReceived += 1;

    events.push({
      type: 'send_incoming',
      laneIndex: targetLane,
      x: riftPt.x,
      y: 2.5,
      z: riftPt.z,
      colorHex: 0xd946ef,
      radius: 4.0,
      senderName: sender.name,
      monsterName: cfg.name,
      cue: targetLane === 0 ? 'rift_alarm' : undefined,
    });
  }

  private spawnWaveEnemy(laneIndex: number, kind: WaveEnemyKind, wave: number): void {
    const owner = this.store.getByLane(laneIndex);
    if (!owner || !owner.alive) return;

    const base =
      kind in WAVE_ENEMY_STATS
        ? WAVE_ENEMY_STATS[kind as keyof typeof WAVE_ENEMY_STATS]
        : WAVE_ENEMY_STATS.raider;
    const scale = getWaveStatScaling(wave);
    const startPt = this.waypoints[laneIndex]![0]!;
    const jitter = (Math.random() - 0.5) * 2.2;
    const perpX = -Math.sin(-Math.PI / 2 + (laneIndex * Math.PI * 2) / LANE_COUNT);
    const perpZ = Math.cos(-Math.PI / 2 + (laneIndex * Math.PI * 2) / LANE_COUNT);
    const sx = startPt.x + perpX * jitter;
    const sz = startPt.z + perpZ * jitter;

    this.enemies.push({
      id: this.nextEntityId++,
      laneIndex,
      kind: base.kind,
      isSent: false,
      isBoss: !!base.isBoss,
      senderId: null,
      x: sx,
      z: sz,
      prevX: sx,
      prevZ: sz,
      yaw: 0,
      hp: Math.round(base.hp * scale.hpMult),
      maxHp: Math.round(base.hp * scale.hpMult),
      armor: base.armor + scale.armorBonus,
      baseSpeed: base.speed * scale.speedMult * CITADEL_GEO.windingSpeedMultiplier,
      damage: Math.round(base.damage * scale.dmgMult),
      attackRange: base.attackRange,
      attackCooldown: 0,
      attackInterval: base.attackInterval,
      bounty: Math.min(18, base.bounty + scale.bountyBonus),
      coreDamage: base.coreDamage,
      radius: base.radius,
      scale: base.scale,
      waypointIndex: 1,
      progress: 0,
      engagedMinionId: null,
      engagedHeroLane: null,
      slowPct: 0,
      slowTimer: 0,
      armorShred: 0,
      armorShredTimer: 0,
      stunTimer: 0,
      markPct: 0,
      markTimer: 0,
      splashAntiMinion: base.splashAntiMinion ?? 0,
      hitFlash: 0,
      dead: false,
    });
  }

  public clearEliminatedLane(laneIndex: number): void {
    for (const e of this.enemies) {
      if (e.laneIndex === laneIndex) e.dead = true;
    }
    for (const m of this.minions) {
      if (m.laneIndex === laneIndex) m.dead = true;
    }
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      if (this.pendingSpawns[i]!.laneIndex === laneIndex) {
        this.pendingSpawns.splice(i, 1);
      }
    }
  }

  // ==================== FIXED TIMESTEP SIMULATION ====================

  public step(
    dt: number,
    heroes: HeroEntity[],
    wave: number,
    matchTime: number,
    events: SimEvent[]
  ): void {
    this.simTime += dt;

    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      const sp = this.pendingSpawns[i]!;
      sp.delay -= dt;
      if (sp.delay <= 0) {
        this.spawnWaveEnemy(sp.laneIndex, sp.kind, sp.wave);
        this.pendingSpawns.splice(i, 1);
      }
    }

    this.applyBannerAuras(heroes);
    this.stepTowers(dt, events);
    this.stepMinions(dt, heroes, events);
    this.stepEnemies(dt, heroes, wave, matchTime, events);
    this.stepProjectiles(dt, heroes, events);
    this.compactArrays();
  }

  private applyBannerAuras(heroes: HeroEntity[]): void {
    for (const t of this.towers) {
      t.buffedDamage = 1;
      t.buffedAttackSpeed = 1;
      t.buffedArmor = 0;
    }
    for (const m of this.minions) {
      m.buffedDamageMult = 1;
      m.buffedSpeedMult = 1;
    }
    for (const h of heroes) {
      h.buffedDamageMult = 1;
      h.buffedSpeedMult = 1;
    }

    for (const banner of this.towers) {
      if (banner.type !== 'banner') continue;
      const stats = TOWER_CONFIG.banner.tiers[banner.tier];
      const r2 = stats.auraRadius * stats.auraRadius;

      for (const other of this.towers) {
        if (other.laneIndex !== banner.laneIndex || other.id === banner.id) continue;
        if (distSq(banner.x, banner.z, other.x, other.z) <= r2) {
          other.buffedDamage = Math.max(other.buffedDamage, 1 + stats.auraDamageBonus);
          other.buffedAttackSpeed = Math.max(
            other.buffedAttackSpeed,
            1 + stats.auraAttackSpeedBonus
          );
        }
      }

      for (const m of this.minions) {
        if (m.dead || m.laneIndex !== banner.laneIndex) continue;
        if (distSq(banner.x, banner.z, m.x, m.z) <= r2) {
          m.buffedDamageMult = Math.max(m.buffedDamageMult, 1 + stats.auraDamageBonus);
          m.buffedSpeedMult = Math.max(m.buffedSpeedMult, 1 + stats.auraAttackSpeedBonus);
        }
      }

      const hero = heroes[banner.laneIndex];
      if (hero && hero.alive && distSq(banner.x, banner.z, hero.x, hero.z) <= r2) {
        hero.buffedDamageMult = Math.max(hero.buffedDamageMult, 1 + stats.auraDamageBonus);
        hero.buffedSpeedMult = Math.max(hero.buffedSpeedMult, 1 + stats.auraAttackSpeedBonus);
      }
    }
  }

  private stepTowers(dt: number, events: SimEvent[]): void {
    for (const tower of this.towers) {
      if (tower.type === 'banner') continue;
      const owner = this.store.getById(tower.ownerId);
      if (!owner || !owner.alive) continue;

      if (tower.cooldown > 0) {
        tower.cooldown -= dt * tower.buffedAttackSpeed;
      }
      if (tower.cooldown > 0) continue;

      const cfg = TOWER_CONFIG[tower.type];
      const stats = cfg.tiers[tower.tier];
      const rangeSq = stats.range * stats.range;

      let best: EnemyEntity | null = null;
      let bestScore = -1;

      for (const e of this.enemies) {
        if (e.dead || e.laneIndex !== tower.laneIndex) continue;
        if (distSq(tower.x, tower.z, e.x, e.z) > rangeSq) continue;

        let score = e.progress * 100;
        if (tower.type === 'ballista') {
          score += (e.isBoss ? 80 : 0) + e.hp * 0.02;
        } else if (tower.type === 'frost') {
          score += e.slowTimer <= 0.2 ? 35 : 0;
        }
        if (score > bestScore) {
          bestScore = score;
          best = e;
        }
      }

      if (!best) continue;

      tower.cooldown = stats.attackInterval;
      tower.aimYaw = yawFromDelta(best.x - tower.x, best.z - tower.z);
      tower.lastFireTime = this.simTime;

      const d = Math.max(1, dist(tower.x, tower.z, best.x, best.z));
      const flightDuration = Math.max(0.08, d / cfg.projectileSpeed);
      const kind =
        tower.type === 'ballista'
          ? 'ballista_bolt'
          : tower.type === 'mortar'
            ? 'mortar_shell'
            : 'frost_shard';

      this.projectiles.push({
        id: this.nextEntityId++,
        laneIndex: tower.laneIndex,
        ownerId: tower.ownerId,
        kind,
        x: tower.x,
        y: 4.5,
        z: tower.z,
        prevX: tower.x,
        prevY: 4.5,
        prevZ: tower.z,
        startX: tower.x,
        startZ: tower.z,
        targetX: best.x,
        targetZ: best.z,
        targetEnemyId: best.id,
        targetMinionId: null,
        speed: cfg.projectileSpeed,
        arcHeight: tower.type === 'mortar' ? 9.5 : 1.0,
        flightProgress: 0,
        flightDuration,
        damage: Math.round(stats.damage * tower.buffedDamage),
        splashRadius: stats.splashRadius,
        slowPct: stats.slowPct,
        slowDuration: stats.slowDuration,
        armorShred: stats.armorShred,
        armorShredDuration: stats.armorShredDuration,
        stunDuration: 0,
        colorHex: cfg.accentHex,
        radius: tower.type === 'mortar' ? 0.55 : 0.34,
        isEnemyProjectile: false,
        done: false,
      });

      if (tower.laneIndex === 0) {
        events.push({
          type: 'audio_cue',
          laneIndex: 0,
          x: tower.x,
          y: 4,
          z: tower.z,
          cue:
            tower.type === 'ballista'
              ? 'ballista'
              : tower.type === 'mortar'
                ? 'mortar_fire'
                : 'frost',
        });
      }
    }
  }

  private stepMinions(dt: number, heroes: HeroEntity[], events: SimEvent[]): void {
    for (const m of this.minions) {
      if (m.dead) continue;
      m.prevX = m.x;
      m.prevZ = m.z;
      if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt * 4);
      if (m.attackCooldown > 0) m.attackCooldown -= dt * m.buffedSpeedMult;

      if (m.unitType === 'field_cleric' && m.attackCooldown <= 0) {
        let bestAlly: { x: number; z: number; ratio: number; heal: () => void } | null = null;
        const healRangeSq = m.attackRange * m.attackRange;

        const hero = heroes[m.laneIndex];
        if (
          hero &&
          hero.alive &&
          hero.hp < hero.maxHp * 0.92 &&
          distSq(m.x, m.z, hero.x, hero.z) <= healRangeSq
        ) {
          bestAlly = {
            x: hero.x,
            z: hero.z,
            ratio: hero.hp / hero.maxHp,
            heal: () => {
              const amount = Math.min(hero.maxHp - hero.hp, Math.round(m.healAmount * m.buffedDamageMult));
              hero.hp += amount;
              if (m.laneIndex === 0 && amount > 0) {
                events.push({
                  type: 'heal',
                  laneIndex: 0,
                  x: hero.x,
                  y: 2.8,
                  z: hero.z,
                  amount,
                  text: `+${amount}`,
                  color: '#4ade80',
                });
              }
            },
          };
        }

        for (const ally of this.minions) {
          if (ally.dead || ally.laneIndex !== m.laneIndex) continue;
          if (ally.hp >= ally.maxHp * 0.94) continue;
          if (distSq(m.x, m.z, ally.x, ally.z) > healRangeSq) continue;
          const r = ally.hp / ally.maxHp;
          if (!bestAlly || r < bestAlly.ratio) {
            bestAlly = {
              x: ally.x,
              z: ally.z,
              ratio: r,
              heal: () => {
                const amount = Math.min(
                  ally.maxHp - ally.hp,
                  Math.round(m.healAmount * m.buffedDamageMult)
                );
                ally.hp += amount;
              },
            };
          }
        }

        if (bestAlly) {
          bestAlly.heal();
          m.yaw = yawFromDelta(bestAlly.x - m.x, bestAlly.z - m.z);
          m.attackCooldown = m.attackInterval;
          this.projectiles.push({
            id: this.nextEntityId++,
            laneIndex: m.laneIndex,
            ownerId: m.ownerId,
            kind: 'cleric_heal',
            x: m.x,
            y: 1.8,
            z: m.z,
            prevX: m.x,
            prevY: 1.8,
            prevZ: m.z,
            startX: m.x,
            startZ: m.z,
            targetX: bestAlly.x,
            targetZ: bestAlly.z,
            targetEnemyId: null,
            targetMinionId: null,
            speed: 26,
            arcHeight: 2.5,
            flightProgress: 0,
            flightDuration: 0.25,
            damage: 0,
            splashRadius: 0,
            slowPct: 0,
            slowDuration: 0,
            armorShred: 0,
            armorShredDuration: 0,
            stunDuration: 0,
            colorHex: 0x4ade80,
            radius: 0.35,
            isEnemyProjectile: false,
            done: false,
          });
          continue;
        }
      }

      const leashRange = m.unitType === 'crossbowman' || m.unitType === 'field_cleric' ? m.attackRange + 3 : 18;
      let target: EnemyEntity | null = null;
      let bestDistSq = leashRange * leashRange;

      for (const e of this.enemies) {
        if (e.dead || e.laneIndex !== m.laneIndex) continue;
        const d2 = distSq(m.homeX, m.homeZ, e.x, e.z);
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          target = e;
        }
      }

      if (target) {
        const d = dist(m.x, m.z, target.x, target.z);
        m.yaw = yawFromDelta(target.x - m.x, target.z - m.z);

        if (d <= m.attackRange + target.radius) {
          if (m.attackCooldown <= 0) {
            m.attackCooldown = m.attackInterval;
            const dmg = Math.round(m.damage * m.buffedDamageMult);
            if (m.attackRange > 4) {
              this.projectiles.push({
                id: this.nextEntityId++,
                laneIndex: m.laneIndex,
                ownerId: m.ownerId,
                kind: 'crossbow_bolt',
                x: m.x,
                y: 1.6,
                z: m.z,
                prevX: m.x,
                prevY: 1.6,
                prevZ: m.z,
                startX: m.x,
                startZ: m.z,
                targetX: target.x,
                targetZ: target.z,
                targetEnemyId: target.id,
                targetMinionId: null,
                speed: 40,
                arcHeight: 0.8,
                flightProgress: 0,
                flightDuration: Math.max(0.08, d / 40),
                damage: dmg,
                splashRadius: 0,
                slowPct: 0,
                slowDuration: 0,
                armorShred: 0,
                armorShredDuration: 0,
                stunDuration: 0,
                colorHex: 0xfcd34d,
                radius: 0.25,
                isEnemyProjectile: false,
                done: false,
              });
            } else {
              this.damageEnemy(target, dmg, m.ownerId, events, false);
            }
          }
        } else if (m.unitType === 'iron_guard' || m.unitType === 'mercenary_captain') {
          const step = Math.min(d - m.attackRange * 0.7, m.moveSpeed * dt);
          if (step > 0) {
            m.x += ((target.x - m.x) / d) * step;
            m.z += ((target.z - m.z) / d) * step;
          }
        }
      } else {
        const dHome = dist(m.x, m.z, m.homeX, m.homeZ);
        if (dHome > 0.35) {
          const step = Math.min(dHome, m.moveSpeed * dt);
          m.x += ((m.homeX - m.x) / dHome) * step;
          m.z += ((m.homeZ - m.z) / dHome) * step;
          m.yaw = yawFromDelta(m.homeX - m.x, m.homeZ - m.z);
        }
      }
    }
  }

  private stepEnemies(
    dt: number,
    heroes: HeroEntity[],
    wave: number,
    matchTime: number,
    events: SimEvent[]
  ): void {
    const minionTauntLoad = new Map<number, number>();
    for (const e of this.enemies) {
      if (!e.dead && e.engagedMinionId !== null) {
        minionTauntLoad.set(e.engagedMinionId, (minionTauntLoad.get(e.engagedMinionId) ?? 0) + 1);
      }
    }

    for (const e of this.enemies) {
      if (e.dead) continue;
      e.prevX = e.x;
      e.prevZ = e.z;

      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 4);
      if (e.attackCooldown > 0) e.attackCooldown -= dt;
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) e.slowPct = 0;
      }
      if (e.armorShredTimer > 0) {
        e.armorShredTimer -= dt;
        if (e.armorShredTimer <= 0) e.armorShred = 0;
      }
      if (e.markTimer > 0) {
        e.markTimer -= dt;
        if (e.markTimer <= 0) e.markPct = 0;
      }
      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        continue;
      }

      let targetMinion: MinionEntity | null = null;
      if (e.engagedMinionId !== null) {
        const existing = this.minions.find(
          (m) => m.id === e.engagedMinionId && !m.dead && m.laneIndex === e.laneIndex
        );
        if (existing && distSq(e.x, e.z, existing.x, existing.z) <= 10.5 * 10.5) {
          targetMinion = existing;
        } else {
          e.engagedMinionId = null;
        }
      }

      if (!targetMinion) {
        let bestD2 = (e.attackRange > 4 ? e.attackRange + 2 : 5.8) ** 2;
        for (const m of this.minions) {
          if (m.dead || m.laneIndex !== e.laneIndex) continue;
          const load = minionTauntLoad.get(m.id) ?? 0;
          if (load >= m.tauntCapacity && e.attackRange <= 4) continue;
          const d2 = distSq(e.x, e.z, m.x, m.z);
          if (d2 < bestD2) {
            bestD2 = d2;
            targetMinion = m;
          }
        }
        if (targetMinion) {
          e.engagedMinionId = targetMinion.id;
          minionTauntLoad.set(targetMinion.id, (minionTauntLoad.get(targetMinion.id) ?? 0) + 1);
        }
      }

      const laneHero = heroes[e.laneIndex];
      let engageHero = false;
      if (
        !targetMinion &&
        laneHero &&
        laneHero.alive &&
        distSq(e.x, e.z, laneHero.x, laneHero.z) <= Math.max(4.0, e.attackRange + 1.2) ** 2
      ) {
        engageHero = true;
      }

      const speed = e.baseSpeed * (1 - e.slowPct);

      if (targetMinion) {
        const d = dist(e.x, e.z, targetMinion.x, targetMinion.z);
        e.yaw = yawFromDelta(targetMinion.x - e.x, targetMinion.z - e.z);
        if (d <= e.attackRange + targetMinion.radius) {
          if (e.attackCooldown <= 0) {
            e.attackCooldown = e.attackInterval;
            this.enemyStrikeMinion(e, targetMinion, laneHero, events);
          }
        } else {
          const step = Math.min(d - e.attackRange * 0.8, speed * dt);
          if (step > 0) {
            e.x += ((targetMinion.x - e.x) / d) * step;
            e.z += ((targetMinion.z - e.z) / d) * step;
          }
        }
        continue;
      }

      if (engageHero && laneHero) {
        const d = dist(e.x, e.z, laneHero.x, laneHero.z);
        e.yaw = yawFromDelta(laneHero.x - e.x, laneHero.z - e.z);
        if (d <= e.attackRange + 1.05) {
          if (e.attackCooldown <= 0) {
            e.attackCooldown = e.attackInterval;
            this.damageHero(laneHero, e.damage, events);
          }
        } else {
          const step = Math.min(d - e.attackRange * 0.85, speed * dt);
          if (step > 0) {
            e.x += ((laneHero.x - e.x) / d) * step;
            e.z += ((laneHero.z - e.z) / d) * step;
          }
        }
        continue;
      }

      // March smoothly through curved serpentine waypoints (carry over excess step across short curve segments)
      const laneWps = this.waypoints[e.laneIndex]!;
      let remainingStep = speed * dt;
      while (remainingStep > 0) {
        const wp = laneWps[e.waypointIndex];
        if (!wp) {
          this.leakEnemyIntoCore(e, wave, matchTime, events);
          remainingStep = 0;
          break;
        }
        const dWp = dist(e.x, e.z, wp.x, wp.z);
        if (dWp <= remainingStep + 0.15) {
          e.x = wp.x;
          e.z = wp.z;
          remainingStep -= dWp;
          e.waypointIndex += 1;
          if (e.waypointIndex >= laneWps.length) {
            this.leakEnemyIntoCore(e, wave, matchTime, events);
            remainingStep = 0;
            break;
          }
        } else {
          e.x += ((wp.x - e.x) / dWp) * remainingStep;
          e.z += ((wp.z - e.z) / dWp) * remainingStep;
          e.yaw = yawFromDelta(wp.x - e.x, wp.z - e.z);
          remainingStep = 0;
        }
      }

      if (!e.dead) {
        e.progress = Math.min(1, e.waypointIndex / Math.max(1, laneWps.length));
      }
    }
  }

  private enemyStrikeMinion(
    enemy: EnemyEntity,
    target: MinionEntity,
    hero: HeroEntity | undefined,
    events: SimEvent[]
  ): void {
    if (enemy.splashAntiMinion > 0) {
      const r2 = enemy.splashAntiMinion * enemy.splashAntiMinion;
      for (const m of this.minions) {
        if (m.dead || m.laneIndex !== enemy.laneIndex) continue;
        if (distSq(target.x, target.z, m.x, m.z) <= r2) {
          const dmg = computeMitigatedDamage(enemy.damage, m.armor);
          m.hp -= dmg;
          m.hitFlash = 1;
          if (m.hp <= 0) m.dead = true;
        }
      }
      if (hero && hero.alive && distSq(target.x, target.z, hero.x, hero.z) <= r2) {
        this.damageHero(hero, enemy.damage * 0.75, events);
      }
      events.push({
        type: 'vfx_burst',
        laneIndex: enemy.laneIndex,
        x: target.x,
        y: 1.0,
        z: target.z,
        colorHex: 0x84cc16,
        radius: enemy.splashAntiMinion,
      });
    } else {
      const dmg = computeMitigatedDamage(enemy.damage, target.armor);
      target.hp -= dmg;
      target.hitFlash = 1;
      if (target.hp <= 0) {
        target.dead = true;
      }
    }
  }

  public damageHero(hero: HeroEntity, rawDamage: number, events: SimEvent[]): void {
    if (!hero.alive) return;
    let dmg = computeMitigatedDamage(rawDamage, hero.armor);
    if (hero.shield > 0) {
      const absorbed = Math.min(hero.shield, dmg);
      hero.shield -= absorbed;
      dmg -= absorbed;
    }
    if (dmg <= 0) return;

    hero.hp -= dmg;
    if (hero.hp <= 0) {
      hero.hp = 0;
      hero.alive = false;
      hero.animState = 'dead';
      hero.cycloneTimer = 0;
      hero.respawnTimer = BALANCE_CONFIG.heroBaseRespawnSeconds;
      events.push({
        type: 'hero_death',
        laneIndex: hero.laneIndex,
        x: hero.x,
        y: 1.8,
        z: hero.z,
        colorHex: 0xef4444,
        radius: 4.5,
        cue: hero.laneIndex === 0 ? 'hero_death' : undefined,
      });
    }
  }

  private leakEnemyIntoCore(
    e: EnemyEntity,
    wave: number,
    matchTime: number,
    events: SimEvent[]
  ): void {
    e.dead = true;
    const owner = this.store.getByLane(e.laneIndex);
    if (!owner || !owner.alive) return;

    const corePt = buildCorePoint(e.laneIndex);
    const eliminated = this.store.applyCoreDamage(owner.id, e.coreDamage, wave, matchTime);

    events.push({
      type: 'core_hit',
      laneIndex: e.laneIndex,
      x: corePt.x,
      y: 4.5,
      z: corePt.z,
      amount: e.coreDamage,
      text: `-${e.coreDamage} CORE`,
      color: '#ff4d6d',
      colorHex: 0xef4444,
      radius: 4.5,
      cue: e.laneIndex === 0 ? 'core_hit' : undefined,
    });

    if (eliminated) {
      this.clearEliminatedLane(e.laneIndex);
      events.push({
        type: 'lane_eliminated',
        laneIndex: e.laneIndex,
        x: corePt.x,
        y: 5.0,
        z: corePt.z,
        text: `${owner.name} ELIMINATED`,
        colorHex: owner.faction.primaryHex,
        radius: 10,
        cue: 'lane_eliminated',
      });
    }
  }

  private stepProjectiles(dt: number, _heroes: HeroEntity[], events: SimEvent[]): void {
    for (const p of this.projectiles) {
      if (p.done) continue;
      p.prevX = p.x;
      p.prevY = p.y;
      p.prevZ = p.z;

      if (p.targetEnemyId !== null) {
        const liveTarget = this.enemies.find((e) => e.id === p.targetEnemyId && !e.dead);
        if (liveTarget) {
          p.targetX = liveTarget.x;
          p.targetZ = liveTarget.z;
        }
      }

      p.flightProgress += dt / Math.max(0.05, p.flightDuration);
      const t = Math.min(1, p.flightProgress);
      p.x = p.startX + (p.targetX - p.startX) * t;
      p.z = p.startZ + (p.targetZ - p.startZ) * t;
      p.y = 1.6 + Math.sin(t * Math.PI) * p.arcHeight + (1 - t) * 2.0;

      if (t >= 1) {
        p.done = true;
        if (p.kind === 'cleric_heal') continue;
        this.resolveProjectileImpact(p, events);
      }
    }
  }

  private resolveProjectileImpact(p: ProjectileEntity, events: SimEvent[]): void {
    if (p.splashRadius > 0) {
      const r2 = p.splashRadius * p.splashRadius;
      for (const e of this.enemies) {
        if (e.dead || e.laneIndex !== p.laneIndex) continue;
        if (distSq(p.targetX, p.targetZ, e.x, e.z) <= r2) {
          this.applyDebuffs(e, p.slowPct, p.slowDuration, p.armorShred, p.armorShredDuration, p.stunDuration);
          this.damageEnemy(e, p.damage, p.ownerId, events, false);
        }
      }
      events.push({
        type: 'vfx_burst',
        laneIndex: p.laneIndex,
        x: p.targetX,
        y: 0.8,
        z: p.targetZ,
        colorHex: p.colorHex,
        radius: p.splashRadius,
        cue: p.laneIndex === 0 && p.kind === 'mortar_shell' ? 'mortar_hit' : undefined,
      });
    } else if (p.targetEnemyId !== null) {
      const target = this.enemies.find((e) => e.id === p.targetEnemyId && !e.dead);
      if (target) {
        this.applyDebuffs(
          target,
          p.slowPct,
          p.slowDuration,
          p.armorShred,
          p.armorShredDuration,
          p.stunDuration
        );
        this.damageEnemy(target, p.damage, p.ownerId, events, false);
      }
    }
  }

  public applyDebuffs(
    enemy: EnemyEntity,
    slowPct: number,
    slowDuration: number,
    armorShred: number,
    armorShredDuration: number,
    stunDuration: number,
    markPct = 0,
    markDuration = 0
  ): void {
    if (slowPct > 0 && slowDuration > 0) {
      enemy.slowPct = Math.max(enemy.slowPct, slowPct);
      enemy.slowTimer = Math.max(enemy.slowTimer, slowDuration);
    }
    if (armorShred > 0 && armorShredDuration > 0) {
      enemy.armorShred = Math.max(enemy.armorShred, armorShred);
      enemy.armorShredTimer = Math.max(enemy.armorShredTimer, armorShredDuration);
    }
    if (stunDuration > 0) {
      const resistance = enemy.isBoss ? 0.35 : 1.0;
      enemy.stunTimer = Math.max(enemy.stunTimer, stunDuration * resistance);
    }
    if (markPct > 0 && markDuration > 0) {
      enemy.markPct = Math.max(enemy.markPct, markPct);
      enemy.markTimer = Math.max(enemy.markTimer, markDuration);
    }
  }

  public damageEnemy(
    enemy: EnemyEntity,
    rawDamage: number,
    attackerOwnerId: string,
    events: SimEvent[],
    isHeroHit: boolean
  ): number {
    if (enemy.dead) return 0;
    const effectiveArmor = enemy.armor - enemy.armorShred;
    const dmg = Math.round(computeMitigatedDamage(rawDamage, effectiveArmor, enemy.markPct));
    enemy.hp -= dmg;
    enemy.hitFlash = 1.0;

    if (enemy.laneIndex === 0 && (isHeroHit || dmg >= 38)) {
      events.push({
        type: 'damage',
        laneIndex: 0,
        x: enemy.x,
        y: 2.2 * enemy.scale,
        z: enemy.z,
        amount: dmg,
        text: `${dmg}`,
        color: isHeroHit ? '#fef08a' : '#f8fafc',
        isCrit: dmg >= 140,
      });
    }

    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.dead = true;
      const owner = this.store.getById(attackerOwnerId) ?? this.store.getByLane(enemy.laneIndex);
      if (owner && owner.alive) {
        this.store.addGold(owner.id, enemy.bounty);
        owner.kills += 1;
        if (owner.laneIndex === 0) {
          events.push({
            type: 'gold',
            laneIndex: 0,
            x: enemy.x,
            y: 2.5,
            z: enemy.z,
            amount: enemy.bounty,
            text: `+${enemy.bounty}g`,
            color: '#ffd166',
          });
        }
      }
      events.push({
        type: 'vfx_burst',
        laneIndex: enemy.laneIndex,
        x: enemy.x,
        y: 1.0,
        z: enemy.z,
        colorHex: enemy.isSent ? 0xd946ef : 0xf97316,
        radius: enemy.isBoss ? 5.2 : 1.8,
      });
    }
    return dmg;
  }

  public spawnHeroProjectile(
    laneIndex: number,
    ownerId: string,
    kind: 'ember_bolt' | 'pyre_bolt',
    startX: number,
    startZ: number,
    targetX: number,
    targetZ: number,
    targetEnemyId: number | null,
    damage: number,
    splashRadius: number,
    colorHex: number
  ): void {
    const d = Math.max(1, dist(startX, startZ, targetX, targetZ));
    const speed = kind === 'pyre_bolt' ? 34 : 42;
    this.projectiles.push({
      id: this.nextEntityId++,
      laneIndex,
      ownerId,
      kind,
      x: startX,
      y: 2.2,
      z: startZ,
      prevX: startX,
      prevY: 2.2,
      prevZ: startZ,
      startX,
      startZ,
      targetX,
      targetZ,
      targetEnemyId,
      targetMinionId: null,
      speed,
      arcHeight: kind === 'pyre_bolt' ? 2.2 : 0.6,
      flightProgress: 0,
      flightDuration: Math.max(0.08, d / speed),
      damage,
      splashRadius,
      slowPct: 0,
      slowDuration: 0,
      armorShred: 0,
      armorShredDuration: 0,
      stunDuration: 0,
      colorHex,
      radius: kind === 'pyre_bolt' ? 0.58 : 0.32,
      isEnemyProjectile: false,
      done: false,
    });
  }

  private compactArrays(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i]!.dead) this.enemies.splice(i, 1);
    }
    for (let i = this.minions.length - 1; i >= 0; i--) {
      if (this.minions[i]!.dead) this.minions.splice(i, 1);
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i]!.done) this.projectiles.splice(i, 1);
    }
  }
}
