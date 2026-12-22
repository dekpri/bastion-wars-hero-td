import type { SendMonsterId } from '../types';

export interface SendMonsterConfig {
  id: SendMonsterId;
  name: string;
  shortName: string;
  cost: number;
  incomeBonus: number;
  role: string;
  description: string;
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
  splashAntiMinion: number;
  colorHex: number;
  accentHex: number;
  minWave: number;
}

export const SEND_CONFIG: Record<SendMonsterId, SendMonsterConfig> = {
  bandit_runner: {
    id: 'bandit_runner',
    name: 'Bandit Runner',
    shortName: 'Bandit',
    cost: 40,
    incomeBonus: 8,
    role: 'Fast Pressure',
    description: 'High-speed raider that punishes lanes lacking Frost slows.',
    hp: 135,
    armor: 1,
    speed: 9.2,
    damage: 14,
    attackRange: 1.9,
    attackInterval: 0.85,
    bounty: 7,
    coreDamage: 1,
    radius: 0.85,
    scale: 1.0,
    splashAntiMinion: 0,
    colorHex: 0xa855f7,
    accentHex: 0xf0abfc,
    minWave: 1,
  },
  shield_brute: {
    id: 'shield_brute',
    name: 'Shield Brute',
    shortName: 'Brute',
    cost: 80,
    incomeBonus: 18,
    role: 'Armored Tank',
    description: 'Heavy shield-bearer that absorbs Ballista shots & stalls defenses.',
    hp: 340,
    armor: 8,
    speed: 5.5,
    damage: 24,
    attackRange: 2.1,
    attackInterval: 1.2,
    bounty: 11,
    coreDamage: 1,
    radius: 1.1,
    scale: 1.32,
    splashAntiMinion: 0,
    colorHex: 0x7e22ce,
    accentHex: 0xe9d5ff,
    minWave: 1,
  },
  plaguespitter: {
    id: 'plaguespitter',
    name: 'Plaguespitter',
    shortName: 'Plague',
    cost: 130,
    incomeBonus: 32,
    role: 'Anti-Minion Splash',
    description: 'Spits corrosive acid that splashes enemy Minion Squads & Heroes.',
    hp: 380,
    armor: 4,
    speed: 6.1,
    damage: 34,
    attackRange: 8.5,
    attackInterval: 1.35,
    bounty: 13,
    coreDamage: 2,
    radius: 1.15,
    scale: 1.38,
    splashAntiMinion: 4.5,
    colorHex: 0x65a30d,
    accentHex: 0xd9f99d,
    minWave: 2,
  },
  rift_charger: {
    id: 'rift_charger',
    name: 'Rift Charger',
    shortName: 'Charger',
    cost: 200,
    incomeBonus: 55,
    role: 'Elite Bruiser',
    description: 'Void-armored juggernaut with rapid stride and crushing strikes.',
    hp: 760,
    armor: 7,
    speed: 7.4,
    damage: 46,
    attackRange: 2.4,
    attackInterval: 1.05,
    bounty: 16,
    coreDamage: 2,
    radius: 1.35,
    scale: 1.62,
    splashAntiMinion: 0,
    colorHex: 0x9333ea,
    accentHex: 0x38bdf8,
    minWave: 4,
  },
  dread_behemoth: {
    id: 'dread_behemoth',
    name: 'Dread Behemoth',
    shortName: 'Behemoth',
    cost: 350,
    incomeBonus: 100,
    role: 'Siege Titan',
    description: 'Colossal Rift terror that smashes lanes and deals 4 Core damage.',
    hp: 1750,
    armor: 11,
    speed: 4.7,
    damage: 78,
    attackRange: 2.8,
    attackInterval: 1.35,
    bounty: 18,
    coreDamage: 4,
    radius: 1.75,
    scale: 2.1,
    splashAntiMinion: 3.5,
    colorHex: 0x581c87,
    accentHex: 0xf43f5e,
    minWave: 6,
  },
};

export const SEND_LIST: SendMonsterConfig[] = [
  SEND_CONFIG.bandit_runner,
  SEND_CONFIG.shield_brute,
  SEND_CONFIG.plaguespitter,
  SEND_CONFIG.rift_charger,
  SEND_CONFIG.dread_behemoth,
];
