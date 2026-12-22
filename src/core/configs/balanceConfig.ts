import type { FactionTheme, WaveEnemyKind } from '../types';

export const BALANCE_CONFIG = {
  simHz: 25,
  fixedDt: 1 / 25,
  maxFrameDt: 0.05,

  // Economy & Core
  startGold: 250,
  baseIncome: 40,
  startCoreHp: 25,
  towerSellRefundRatio: 0.7,
  targetPickerSurcharge: 0.2, // +20% Gold to target any living rival

  // Wave cadence (~35–40s per wave, target match 12–15 min)
  initialPrepSeconds: 12,
  waveIntervalSeconds: 36,
  bossWaveEvery: 5,
  suddenDeathStartWave: 21, // Escalates after Wave 20 (~min 12)
  maxNormalWaves: 20,

  // Wave clear bonus
  waveClearBonus: (wave: number): number => 50 + wave * 12,

  // Hero regen sanctuary & respawn
  heroRegenPerSecPct: 0.14,
  heroBaseRespawnSeconds: 8,
  heroRespawnWaveScale: 0.4,
  heroMaxRank: 5,

  // Squads
  maxSquadSlots: 6,
  mercenaryCost: 110,
  squadSellRefundRatio: 0.65,
} as const;

export interface WaveCompositionEntry {
  kind: WaveEnemyKind;
  count: number;
  spawnInterval: number;
}

export interface EnemyBaseStats {
  kind: WaveEnemyKind;
  name: string;
  hp: number;
  armor: number;
  speed: number;
  damage: number;
  attackRange: number;
  attackInterval: number;
  bounty: number;
  coreDamage: number;
  radius: number;
  scale: number;
  colorHex: number;
  accentHex: number;
  splashAntiMinion?: number;
  isBoss?: boolean;
}

export const WAVE_ENEMY_STATS: Record<
  'raider' | 'bruiser' | 'wraith' | 'siege_golem' | 'boss_overlord',
  EnemyBaseStats
> = {
  raider: {
    kind: 'raider',
    name: 'Ash Raider',
    hp: 92,
    armor: 1,
    speed: 6.4,
    damage: 11,
    attackRange: 1.8,
    attackInterval: 1.0,
    bounty: 6,
    coreDamage: 1,
    radius: 0.85,
    scale: 0.95,
    colorHex: 0xc24a38,
    accentHex: 0xff8c5a,
  },
  bruiser: {
    kind: 'bruiser',
    name: 'Obsidian Mauler',
    hp: 195,
    armor: 4,
    speed: 4.9,
    damage: 19,
    attackRange: 2.0,
    attackInterval: 1.25,
    bounty: 10,
    coreDamage: 1,
    radius: 1.05,
    scale: 1.22,
    colorHex: 0x6f5048,
    accentHex: 0xf4a259,
  },
  wraith: {
    kind: 'wraith',
    name: 'Gloom Wraith',
    hp: 120,
    armor: 2,
    speed: 7.7,
    damage: 15,
    attackRange: 2.0,
    attackInterval: 0.9,
    bounty: 9,
    coreDamage: 1,
    radius: 0.85,
    scale: 1.0,
    colorHex: 0x5c3e8f,
    accentHex: 0x9ef0ff,
  },
  siege_golem: {
    kind: 'siege_golem',
    name: 'Basalt Siege Golem',
    hp: 360,
    armor: 7,
    speed: 4.1,
    damage: 32,
    attackRange: 2.3,
    attackInterval: 1.5,
    bounty: 16,
    coreDamage: 2,
    radius: 1.35,
    scale: 1.55,
    colorHex: 0x4b5563,
    accentHex: 0xf59e0b,
  },
  boss_overlord: {
    kind: 'boss_overlord',
    name: 'Cataclysm Overlord',
    hp: 1450,
    armor: 9,
    speed: 4.4,
    damage: 56,
    attackRange: 2.7,
    attackInterval: 1.35,
    bounty: 18,
    coreDamage: 5,
    radius: 1.85,
    scale: 2.25,
    colorHex: 0x8b1e3f,
    accentHex: 0xffd166,
    isBoss: true,
  },
};

export function getWaveComposition(wave: number): WaveCompositionEntry[] {
  const isBoss = wave % BALANCE_CONFIG.bossWaveEvery === 0;
  const suddenDeathExtra =
    wave >= BALANCE_CONFIG.suddenDeathStartWave ? (wave - BALANCE_CONFIG.suddenDeathStartWave + 1) * 3 : 0;

  if (isBoss) {
    const escortCount = 6 + Math.floor(wave * 0.5) + suddenDeathExtra;
    const bossCount = wave >= BALANCE_CONFIG.suddenDeathStartWave ? 2 : 1;
    return [
      { kind: 'bruiser', count: Math.floor(escortCount * 0.5), spawnInterval: 0.85 },
      { kind: 'boss_overlord', count: bossCount, spawnInterval: 2.6 },
      { kind: 'wraith', count: Math.ceil(escortCount * 0.5), spawnInterval: 0.7 },
    ];
  }

  const pattern = wave % 4;
  const baseCount = 8 + Math.floor(wave * 1.15) + suddenDeathExtra;

  if (pattern === 1) {
    return [
      { kind: 'raider', count: baseCount, spawnInterval: 0.65 },
      { kind: 'bruiser', count: Math.max(2, Math.floor(wave * 0.4)), spawnInterval: 0.9 },
    ];
  }
  if (pattern === 2) {
    return [
      { kind: 'bruiser', count: Math.floor(baseCount * 0.6), spawnInterval: 0.85 },
      { kind: 'raider', count: Math.floor(baseCount * 0.5), spawnInterval: 0.6 },
    ];
  }
  if (pattern === 3) {
    return [
      { kind: 'wraith', count: Math.floor(baseCount * 0.85), spawnInterval: 0.58 },
      { kind: 'siege_golem', count: Math.max(1, Math.floor(wave / 3)), spawnInterval: 1.4 },
    ];
  }
  return [
    { kind: 'siege_golem', count: Math.max(2, Math.floor(wave * 0.35)), spawnInterval: 1.2 },
    { kind: 'raider', count: Math.floor(baseCount * 0.6), spawnInterval: 0.55 },
    { kind: 'wraith', count: Math.floor(baseCount * 0.35), spawnInterval: 0.65 },
  ];
}

export function getWaveStatScaling(wave: number): {
  hpMult: number;
  dmgMult: number;
  speedMult: number;
  armorBonus: number;
  bountyBonus: number;
} {
  const w = Math.max(1, wave) - 1;
  const sd = Math.max(0, wave - BALANCE_CONFIG.suddenDeathStartWave + 1);
  return {
    hpMult: Math.pow(1.215, w) * Math.pow(1.3, sd),
    dmgMult: (1 + w * 0.14) * (1 + sd * 0.28),
    speedMult: Math.min(1.5, 1 + w * 0.014 + sd * 0.045),
    armorBonus: Math.floor(w * 0.4) + sd * 2,
    bountyBonus: Math.min(8, Math.floor(w * 0.35)),
  };
}

export const FACTION_THEMES: FactionTheme[] = [
  {
    id: 0,
    name: 'Solaris Vanguard',
    title: 'YOU',
    primaryHex: 0x2ec4b6,
    accentHex: 0xffd166,
    cssColor: '#2ec4b6',
    cssAccent: '#ffd166',
  },
  {
    id: 1,
    name: 'Crimson Forge',
    title: 'BOT 2',
    primaryHex: 0xe63946,
    accentHex: 0xff9f1c,
    cssColor: '#e63946',
    cssAccent: '#ff9f1c',
  },
  {
    id: 2,
    name: 'Cobalt Spire',
    title: 'BOT 3',
    primaryHex: 0x3a86ff,
    accentHex: 0x90e0ef,
    cssColor: '#3a86ff',
    cssAccent: '#90e0ef',
  },
  {
    id: 3,
    name: 'Verdant Ward',
    title: 'BOT 4',
    primaryHex: 0x38b000,
    accentHex: 0xccff33,
    cssColor: '#38b000',
    cssAccent: '#ccff33',
  },
  {
    id: 4,
    name: 'Amethyst Veil',
    title: 'BOT 5',
    primaryHex: 0x9b5de5,
    accentHex: 0xf15bb5,
    cssColor: '#9b5de5',
    cssAccent: '#f15bb5',
  },
  {
    id: 5,
    name: 'Amber Citadel',
    title: 'BOT 6',
    primaryHex: 0xf77f00,
    accentHex: 0xfcbf49,
    cssColor: '#f77f00',
    cssAccent: '#fcbf49',
  },
  {
    id: 6,
    name: 'Frost Crown',
    title: 'BOT 7',
    primaryHex: 0x4cc9f0,
    accentHex: 0xe0fbfc,
    cssColor: '#4cc9f0',
    cssAccent: '#e0fbfc',
  },
  {
    id: 7,
    name: 'Rose Bastion',
    title: 'BOT 8',
    primaryHex: 0xff4d6d,
    accentHex: 0xffccd5,
    cssColor: '#ff4d6d',
    cssAccent: '#ffccd5',
  },
];
