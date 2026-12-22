import type { SquadUnitTypeId } from '../types';

export interface SquadTierStats {
  tier: 1 | 2 | 3;
  cost: number; // Recruit cost for T1, upgrade cost for T2/T3
  hp: number;
  armor: number;
  damage: number;
  attackRange: number;
  attackInterval: number;
  moveSpeed: number;
  tauntCapacity: number;
  healAmount: number;
}

export interface SquadUnitConfig {
  id: SquadUnitTypeId;
  name: string;
  shortName: string;
  role: string;
  description: string;
  colorHex: number;
  accentHex: number;
  radius: number;
  tiers: Record<1 | 2 | 3, SquadTierStats>;
}

export const SQUAD_CONFIG: Record<SquadUnitTypeId, SquadUnitConfig> = {
  iron_guard: {
    id: 'iron_guard',
    name: 'Iron Guard',
    shortName: 'Iron Guard',
    role: 'Frontline Tank',
    description: 'Taunts and body-blocks waves at the rally choke. Respawns every wave.',
    colorHex: 0x64748b,
    accentHex: 0x38bdf8,
    radius: 0.95,
    tiers: {
      1: {
        tier: 1,
        cost: 75,
        hp: 340,
        armor: 6,
        damage: 16,
        attackRange: 2.2,
        attackInterval: 1.05,
        moveSpeed: 8.4,
        tauntCapacity: 3,
        healAmount: 0,
      },
      2: {
        tier: 2,
        cost: 115,
        hp: 620,
        armor: 9,
        damage: 30,
        attackRange: 2.3,
        attackInterval: 0.95,
        moveSpeed: 8.8,
        tauntCapacity: 4,
        healAmount: 0,
      },
      3: {
        tier: 3,
        cost: 185,
        hp: 1080,
        armor: 13,
        damage: 54,
        attackRange: 2.5,
        attackInterval: 0.88,
        moveSpeed: 9.2,
        tauntCapacity: 5,
        healAmount: 0,
      },
    },
  },
  crossbowman: {
    id: 'crossbowman',
    name: 'Crossbowman',
    shortName: 'Crossbow',
    role: 'Backline Ranged DPS',
    description: 'Volleys piercing bolts safely behind Iron Guards. Respawns every wave.',
    colorHex: 0xb45309,
    accentHex: 0xfcd34d,
    radius: 0.78,
    tiers: {
      1: {
        tier: 1,
        cost: 80,
        hp: 170,
        armor: 2,
        damage: 30,
        attackRange: 15.5,
        attackInterval: 0.85,
        moveSpeed: 9.2,
        tauntCapacity: 1,
        healAmount: 0,
      },
      2: {
        tier: 2,
        cost: 125,
        hp: 290,
        armor: 3,
        damage: 58,
        attackRange: 16.5,
        attackInterval: 0.76,
        moveSpeed: 9.6,
        tauntCapacity: 1,
        healAmount: 0,
      },
      3: {
        tier: 3,
        cost: 195,
        hp: 470,
        armor: 5,
        damage: 106,
        attackRange: 17.5,
        attackInterval: 0.66,
        moveSpeed: 10.0,
        tauntCapacity: 1,
        healAmount: 0,
      },
    },
  },
  field_cleric: {
    id: 'field_cleric',
    name: 'Field Cleric',
    shortName: 'Cleric',
    role: 'Squad & Hero Healer',
    description: 'Restores HP to Iron Guards and your Hero during battle. Respawns every wave.',
    colorHex: 0x059669,
    accentHex: 0xa7f3d0,
    radius: 0.82,
    tiers: {
      1: {
        tier: 1,
        cost: 90,
        hp: 210,
        armor: 3,
        damage: 14,
        attackRange: 13.5,
        attackInterval: 1.5,
        moveSpeed: 9.0,
        tauntCapacity: 1,
        healAmount: 55,
      },
      2: {
        tier: 2,
        cost: 135,
        hp: 360,
        armor: 4,
        damage: 24,
        attackRange: 14.5,
        attackInterval: 1.35,
        moveSpeed: 9.4,
        tauntCapacity: 1,
        healAmount: 105,
      },
      3: {
        tier: 3,
        cost: 210,
        hp: 580,
        armor: 6,
        damage: 40,
        attackRange: 15.5,
        attackInterval: 1.18,
        moveSpeed: 9.8,
        tauntCapacity: 1,
        healAmount: 190,
      },
    },
  },
};

export const MERCENARY_CAPTAIN_CONFIG = {
  name: 'Mercenary Captain',
  cost: 110,
  description: 'Emergency 1-wave elite defender (no permanent slot). Scales with wave.',
  colorHex: 0xd97706,
  accentHex: 0xfef08a,
  radius: 1.15,
  getStatsForWave: (wave: number) => {
    const scale = 1 + Math.max(0, wave - 1) * 0.16;
    return {
      hp: Math.round(620 * scale),
      armor: 8 + Math.floor(wave * 0.35),
      damage: Math.round(48 * scale),
      attackRange: 2.8,
      attackInterval: 0.8,
      moveSpeed: 10.5,
      tauntCapacity: 5,
    };
  },
};

export const SQUAD_LIST: SquadUnitConfig[] = [
  SQUAD_CONFIG.iron_guard,
  SQUAD_CONFIG.crossbowman,
  SQUAD_CONFIG.field_cleric,
];
