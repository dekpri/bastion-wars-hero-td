export type Vec2 = { x: number; z: number };

export type GraphicsPreset = 'high' | 'medium' | 'low';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type MatchPhase = 'lobby' | 'playing' | 'victory' | 'defeat';

export type HeroId = 'warden' | 'ember' | 'gale';

export type TowerTypeId = 'ballista' | 'mortar' | 'frost' | 'banner';

export type SquadUnitTypeId = 'iron_guard' | 'crossbowman' | 'field_cleric';

export type SendMonsterId =
  | 'bandit_runner'
  | 'shield_brute'
  | 'plaguespitter'
  | 'rift_charger'
  | 'dread_behemoth';

export type WaveEnemyKind =
  | 'raider'
  | 'bruiser'
  | 'wraith'
  | 'siege_golem'
  | 'boss_overlord'
  | SendMonsterId;

export type BotArchetype =
  | 'tower_architect'
  | 'hero_carry'
  | 'squad_commander'
  | 'income_saboteur';

export type HeroUpgradeBranch = 'weapon' | 'vitality' | 'skills';

export type SkillSlot = 'Q' | 'E' | 'R';

export type DockTab = 'towers' | 'hero' | 'squad' | 'send';

export type TargetMode = 'next_ring' | 'picker';

export interface FactionTheme {
  id: number;
  name: string;
  title: string;
  primaryHex: number;
  accentHex: number;
  cssColor: string;
  cssAccent: string;
}

export interface TowerEntity {
  id: number;
  laneIndex: number;
  ownerId: string;
  type: TowerTypeId;
  tier: 1 | 2 | 3;
  x: number;
  z: number;
  cooldown: number;
  aimYaw: number;
  totalInvestedGold: number;
  buffedAttackSpeed: number;
  buffedDamage: number;
  buffedArmor: number;
  lastFireTime: number;
  kills: number;
}

export interface EnemyEntity {
  id: number;
  laneIndex: number;
  kind: WaveEnemyKind;
  isSent: boolean;
  isBoss: boolean;
  senderId: string | null;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  yaw: number;
  hp: number;
  maxHp: number;
  armor: number;
  baseSpeed: number;
  damage: number;
  attackRange: number;
  attackCooldown: number;
  attackInterval: number;
  bounty: number;
  coreDamage: number;
  radius: number;
  scale: number;
  waypointIndex: number;
  progress: number; // 0 at outer spawn -> 1 at core
  engagedMinionId: number | null;
  engagedHeroLane: number | null;
  // Status debuffs
  slowPct: number;
  slowTimer: number;
  armorShred: number;
  armorShredTimer: number;
  stunTimer: number;
  markPct: number;
  markTimer: number;
  splashAntiMinion: number;
  hitFlash: number;
  dead: boolean;
}

export interface SquadSlot {
  slotIndex: number;
  unitType: SquadUnitTypeId;
  tier: 1 | 2 | 3;
  totalInvestedGold: number;
}

export interface MinionEntity {
  id: number;
  laneIndex: number;
  ownerId: string;
  slotIndex: number; // -1 for Mercenary Captain
  unitType: SquadUnitTypeId | 'mercenary_captain';
  tier: 1 | 2 | 3;
  isMercenary: boolean;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  homeX: number;
  homeZ: number;
  yaw: number;
  hp: number;
  maxHp: number;
  armor: number;
  damage: number;
  attackRange: number;
  attackInterval: number;
  attackCooldown: number;
  moveSpeed: number;
  radius: number;
  tauntCapacity: number;
  healAmount: number;
  buffedDamageMult: number;
  buffedSpeedMult: number;
  hitFlash: number;
  dead: boolean;
}

export interface HeroEntity {
  ownerId: string;
  laneIndex: number;
  heroId: HeroId;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  yaw: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  shield: number;
  shieldTimer: number;
  armor: number;
  damage: number;
  attackRange: number;
  attackInterval: number;
  attackCooldown: number;
  moveSpeed: number;
  weaponRank: number; // 1..5
  vitalityRank: number; // 1..5
  skillsRank: number; // 1..5
  skillCooldowns: Record<SkillSlot, number>;
  skillMaxCooldowns: Record<SkillSlot, number>;
  buffedDamageMult: number;
  buffedSpeedMult: number;
  // Active skill states (e.g., cyclone spin, dash)
  cycloneTimer: number;
  cycloneTickTimer: number;
  dashTimer: number;
  dashVx: number;
  dashVz: number;
  animState: 'idle' | 'run' | 'attack' | 'cast' | 'dead';
  animTimer: number;
  attackSwingTimer: number;
  respawnTimer: number;
  alive: boolean;
  onRegenPad: boolean;
}

export interface ProjectileEntity {
  id: number;
  laneIndex: number;
  ownerId: string;
  kind:
    | 'ballista_bolt'
    | 'mortar_shell'
    | 'frost_shard'
    | 'crossbow_bolt'
    | 'ember_bolt'
    | 'pyre_bolt'
    | 'plague_glob'
    | 'cleric_heal';
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  targetEnemyId: number | null;
  targetMinionId: number | null;
  speed: number;
  arcHeight: number;
  flightProgress: number;
  flightDuration: number;
  damage: number;
  splashRadius: number;
  slowPct: number;
  slowDuration: number;
  armorShred: number;
  armorShredDuration: number;
  stunDuration: number;
  colorHex: number;
  radius: number;
  isEnemyProjectile: boolean;
  done: boolean;
}

export interface ParticipantState {
  id: string;
  laneIndex: number;
  name: string;
  isHuman: boolean;
  archetype: BotArchetype | null;
  heroId: HeroId;
  faction: FactionTheme;
  gold: number;
  income: number;
  coreHp: number;
  maxCoreHp: number;
  alive: boolean;
  eliminatedAtWave: number | null;
  eliminatedAtTime: number | null;
  kills: number;
  leaksTotal: number;
  leaksLastWave: number;
  leaksThisWave: number;
  sendsSent: number;
  sendsReceived: number;
  totalGoldEarned: number;
  squadSlots: SquadSlot[];
  mercenaryBoughtWave: number;
}

export interface SimEvent {
  type:
    | 'damage'
    | 'heal'
    | 'gold'
    | 'core_hit'
    | 'tower_built'
    | 'tower_upgraded'
    | 'tower_sold'
    | 'hero_skill'
    | 'hero_death'
    | 'hero_respawn'
    | 'send_incoming'
    | 'send_dispatched'
    | 'wave_start'
    | 'wave_clear'
    | 'lane_eliminated'
    | 'vfx_burst'
    | 'audio_cue';
  laneIndex: number;
  x: number;
  y: number;
  z: number;
  amount?: number;
  text?: string;
  color?: string;
  colorHex?: number;
  radius?: number;
  cue?: string;
  skill?: SkillSlot;
  heroId?: HeroId;
  targetLane?: number;
  senderName?: string;
  monsterName?: string;
  isCrit?: boolean;
}

export interface PlayerInputState {
  moveX: number;
  moveZ: number;
  aimX: number;
  aimZ: number;
  attackHeld: boolean;
  skillQueue: SkillSlot[];
}

export interface SimulationConfig {
  humanHeroId: HeroId;
  difficulty: Difficulty;
}
