import type { TowerTypeId } from '../types';

export interface TowerTierStats {
  tier: 1 | 2 | 3;
  cost: number; // Build cost for T1, upgrade cost for T2/T3
  damage: number;
  range: number;
  attackInterval: number; // 0 for aura-only tower
  splashRadius: number;
  slowPct: number;
  slowDuration: number;
  armorShred: number;
  armorShredDuration: number;
  auraRadius: number;
  auraDamageBonus: number; // e.g. 0.18 = +18% dmg
  auraAttackSpeedBonus: number; // e.g. 0.16 = +16% attack speed
  auraArmorBonus: number;
}

export interface TowerConfigEntry {
  id: TowerTypeId;
  name: string;
  shortName: string;
  role: string;
  description: string;
  colorHex: number;
  accentHex: number;
  projectileSpeed: number;
  tiers: Record<1 | 2 | 3, TowerTierStats>;
}

export const TOWER_CONFIG: Record<TowerTypeId, TowerConfigEntry> = {
  ballista: {
    id: 'ballista',
    name: 'Ballista Spire',
    shortName: 'Ballista',
    role: 'Anti-Boss / Single DPS',
    description: 'High-velocity piercing bolts that shred bosses & heavy armor.',
    colorHex: 0xd4a359,
    accentHex: 0xffe08a,
    projectileSpeed: 54,
    tiers: {
      1: {
        tier: 1,
        cost: 80,
        damage: 42,
        range: 27,
        attackInterval: 0.78,
        splashRadius: 0,
        slowPct: 0,
        slowDuration: 0,
        armorShred: 0,
        armorShredDuration: 0,
        auraRadius: 0,
        auraDamageBonus: 0,
        auraAttackSpeedBonus: 0,
        auraArmorBonus: 0,
      },
      2: {
        tier: 2,
        cost: 125,
        damage: 86,
        range: 29.5,
        attackInterval: 0.68,
        splashRadius: 0,
        slowPct: 0,
        slowDuration: 0,
        armorShred: 0,
        armorShredDuration: 0,
        auraRadius: 0,
        auraDamageBonus: 0,
        auraAttackSpeedBonus: 0,
        auraArmorBonus: 0,
      },
      3: {
        tier: 3,
        cost: 210,
        damage: 168,
        range: 32,
        attackInterval: 0.56,
        splashRadius: 0,
        slowPct: 0,
        slowDuration: 0,
        armorShred: 0,
        armorShredDuration: 0,
        auraRadius: 0,
        auraDamageBonus: 0,
        auraAttackSpeedBonus: 0,
        auraArmorBonus: 0,
      },
    },
  },
  mortar: {
    id: 'mortar',
    name: 'Mortar Keep',
    shortName: 'Mortar',
    role: 'Splash AoE / Anti-Swarm',
    description: 'Lobbed alchemical shells dealing heavy splash damage to packs.',
    colorHex: 0xc95f3c,
    accentHex: 0xff8a4c,
    projectileSpeed: 28,
    tiers: {
      1: {
        tier: 1,
        cost: 100,
        damage: 54,
        range: 28,
        attackInterval: 1.85,
        splashRadius: 5.8,
        slowPct: 0,
        slowDuration: 0,
        armorShred: 0,
        armorShredDuration: 0,
        auraRadius: 0,
        auraDamageBonus: 0,
        auraAttackSpeedBonus: 0,
        auraArmorBonus: 0,
      },
      2: {
        tier: 2,
        cost: 150,
        damage: 108,
        range: 30,
        attackInterval: 1.65,
        splashRadius: 6.8,
        slowPct: 0,
        slowDuration: 0,
        armorShred: 0,
        armorShredDuration: 0,
        auraRadius: 0,
        auraDamageBonus: 0,
        auraAttackSpeedBonus: 0,
        auraArmorBonus: 0,
      },
      3: {
        tier: 3,
        cost: 240,
        damage: 205,
        range: 33,
        attackInterval: 1.45,
        splashRadius: 8.0,
        slowPct: 0,
        slowDuration: 0,
        armorShred: 0,
        armorShredDuration: 0,
        auraRadius: 0,
        auraDamageBonus: 0,
        auraAttackSpeedBonus: 0,
        auraArmorBonus: 0,
      },
    },
  },
  frost: {
    id: 'frost',
    name: 'Frost Obelisk',
    shortName: 'Frost',
    role: 'AoE Slow + Armor Shred',
    description: 'Chills waves in an area while shattering enemy armor.',
    colorHex: 0x3eb9e6,
    accentHex: 0xb7f4ff,
    projectileSpeed: 36,
    tiers: {
      1: {
        tier: 1,
        cost: 90,
        damage: 24,
        range: 22,
        attackInterval: 1.15,
        splashRadius: 5.5,
        slowPct: 0.3,
        slowDuration: 2.6,
        armorShred: 3,
        armorShredDuration: 3.5,
        auraRadius: 0,
        auraDamageBonus: 0,
        auraAttackSpeedBonus: 0,
        auraArmorBonus: 0,
      },
      2: {
        tier: 2,
        cost: 135,
        damage: 48,
        range: 24,
        attackInterval: 1.0,
        splashRadius: 6.5,
        slowPct: 0.42,
        slowDuration: 3.0,
        armorShred: 6,
        armorShredDuration: 4.0,
        auraRadius: 0,
        auraDamageBonus: 0,
        auraAttackSpeedBonus: 0,
        auraArmorBonus: 0,
      },
      3: {
        tier: 3,
        cost: 215,
        damage: 92,
        range: 26,
        attackInterval: 0.88,
        splashRadius: 7.5,
        slowPct: 0.54,
        slowDuration: 3.4,
        armorShred: 10,
        armorShredDuration: 4.5,
        auraRadius: 0,
        auraDamageBonus: 0,
        auraAttackSpeedBonus: 0,
        auraArmorBonus: 0,
      },
    },
  },
  banner: {
    id: 'banner',
    name: 'War Banner Shrine',
    shortName: 'Banner',
    role: 'Tri-Pillar Aura Buff',
    description: 'Zero attack; empowers nearby Towers, Hero, AND Minions.',
    colorHex: 0xf4c430,
    accentHex: 0xfff3b0,
    projectileSpeed: 0,
    tiers: {
      1: {
        tier: 1,
        cost: 110,
        damage: 0,
        range: 22,
        attackInterval: 0,
        splashRadius: 0,
        slowPct: 0,
        slowDuration: 0,
        armorShred: 0,
        armorShredDuration: 0,
        auraRadius: 22,
        auraDamageBonus: 0.18,
        auraAttackSpeedBonus: 0.15,
        auraArmorBonus: 2,
      },
      2: {
        tier: 2,
        cost: 155,
        damage: 0,
        range: 25,
        attackInterval: 0,
        splashRadius: 0,
        slowPct: 0,
        slowDuration: 0,
        armorShred: 0,
        armorShredDuration: 0,
        auraRadius: 25,
        auraDamageBonus: 0.3,
        auraAttackSpeedBonus: 0.25,
        auraArmorBonus: 4,
      },
      3: {
        tier: 3,
        cost: 235,
        damage: 0,
        range: 28,
        attackInterval: 0,
        splashRadius: 0,
        slowPct: 0,
        slowDuration: 0,
        armorShred: 0,
        armorShredDuration: 0,
        auraRadius: 28,
        auraDamageBonus: 0.45,
        auraAttackSpeedBonus: 0.38,
        auraArmorBonus: 7,
      },
    },
  },
};

export const TOWER_LIST: TowerConfigEntry[] = [
  TOWER_CONFIG.ballista,
  TOWER_CONFIG.mortar,
  TOWER_CONFIG.frost,
  TOWER_CONFIG.banner,
];
