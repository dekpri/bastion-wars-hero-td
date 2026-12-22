import type { HeroId, HeroUpgradeBranch, SkillSlot } from '../types';

export interface HeroSkillMeta {
  slot: SkillSlot;
  name: string;
  description: string;
  cooldown: number;
  range: number;
  radius: number;
  basePower: number;
  colorHex: number;
}

export interface HeroConfigEntry {
  id: HeroId;
  name: string;
  archetype: string;
  description: string;
  isRanged: boolean;
  primaryColorHex: number;
  accentColorHex: number;
  cssColor: string;
  baseHp: number;
  baseArmor: number;
  baseDamage: number;
  attackRange: number;
  attackInterval: number;
  moveSpeed: number;
  skills: Record<SkillSlot, HeroSkillMeta>;
}

export const HERO_UPGRADE_COSTS: Record<number, number> = {
  // Rank 1 -> 2, 2 -> 3, 3 -> 4, 4 -> 5
  1: 95,
  2: 155,
  3: 230,
  4: 330,
};

export const HERO_UPGRADE_LABELS: Record<
  HeroUpgradeBranch,
  { name: string; statLine: string }
> = {
  weapon: {
    name: 'Weapon Rank',
    statLine: '+30% Attack DMG & +10% Attack Speed per rank',
  },
  vitality: {
    name: 'Vitality Rank',
    statLine: '+28% Max HP, +2 Armor & Faster Regen per rank',
  },
  skills: {
    name: 'Skill Rank',
    statLine: '+28% Skill Power & -8% Cooldowns per rank',
  },
};

export const HERO_CONFIG: Record<HeroId, HeroConfigEntry> = {
  warden: {
    id: 'warden',
    name: 'Bastion Warden',
    archetype: 'Melee Bruiser',
    description: 'Armored juggernaut who holds chokes, stuns waves, and shields allies.',
    isRanged: false,
    primaryColorHex: 0x3b82f6,
    accentColorHex: 0xfacc15,
    cssColor: '#60a5fa',
    baseHp: 680,
    baseArmor: 7,
    baseDamage: 46,
    attackRange: 3.4,
    attackInterval: 0.78,
    moveSpeed: 12.2,
    skills: {
      Q: {
        slot: 'Q',
        name: 'Shield Slam',
        description: 'Cone shockwave dealing heavy damage and stunning enemies for 1.6s.',
        cooldown: 6.5,
        range: 6.5,
        radius: 5.5,
        basePower: 95,
        colorHex: 0x60a5fa,
      },
      E: {
        slot: 'E',
        name: 'Rallying Guard',
        description: 'Grants massive absorb shield and heals nearby friendly minions.',
        cooldown: 11.0,
        range: 0,
        radius: 12.5,
        basePower: 220,
        colorHex: 0xfacc15,
      },
      R: {
        slot: 'R',
        name: 'Judgment Hammer',
        description: 'Calls down a radiant citadel hammer smashing a huge area & shredding armor.',
        cooldown: 22.0,
        range: 14,
        radius: 8.5,
        basePower: 280,
        colorHex: 0xfde047,
      },
    },
  },
  ember: {
    id: 'ember',
    name: 'Ember Weaver',
    archetype: 'Ranged Mage',
    description: 'Pyromancer who incinerates clusters from afar with explosive AoE.',
    isRanged: true,
    primaryColorHex: 0xf97316,
    accentColorHex: 0xfef08a,
    cssColor: '#fb923c',
    baseHp: 460,
    baseArmor: 3,
    baseDamage: 42,
    attackRange: 14.5,
    attackInterval: 0.72,
    moveSpeed: 12.8,
    skills: {
      Q: {
        slot: 'Q',
        name: 'Pyre Bolt',
        description: 'Launches an explosive fire orb scorching all foes in a blast.',
        cooldown: 5.0,
        range: 20,
        radius: 5.2,
        basePower: 115,
        colorHex: 0xf97316,
      },
      E: {
        slot: 'E',
        name: 'Flame Snare',
        description: 'Ignites a rune ring that slows by 50% and burns trapped foes.',
        cooldown: 10.5,
        range: 18,
        radius: 6.8,
        basePower: 85,
        colorHex: 0xf43f5e,
      },
      R: {
        slot: 'R',
        name: 'Solar Nova',
        description: 'Detonates a blinding solar star dealing devastating lane-wide AoE.',
        cooldown: 21.0,
        range: 20,
        radius: 10.0,
        basePower: 325,
        colorHex: 0xfef08a,
      },
    },
  },
  gale: {
    id: 'gale',
    name: 'Gale Striker',
    archetype: 'Fast Skirmisher',
    description: 'Hyper-mobile blademaster who intercepts leakers and shreds bosses.',
    isRanged: false,
    primaryColorHex: 0x14b8a6,
    accentColorHex: 0xa7f3d0,
    cssColor: '#2dd4bf',
    baseHp: 540,
    baseArmor: 4,
    baseDamage: 40,
    attackRange: 3.1,
    attackInterval: 0.52,
    moveSpeed: 15.2,
    skills: {
      Q: {
        slot: 'Q',
        name: 'Twin Dash',
        description: 'Dashes forward in a gale burst, slicing all enemies along the path.',
        cooldown: 4.5,
        range: 11,
        radius: 4.0,
        basePower: 105,
        colorHex: 0x2dd4bf,
      },
      E: {
        slot: 'E',
        name: 'Tempest Mark',
        description: 'Marks nearby enemies so they take +35% damage from ALL sources for 5s.',
        cooldown: 9.5,
        range: 11,
        radius: 7.5,
        basePower: 65,
        colorHex: 0x38bdf8,
      },
      R: {
        slot: 'R',
        name: 'Blade Cyclone',
        description: 'Unleashes a 3.2s whirling storm of blades slicing everything nearby.',
        cooldown: 19.0,
        range: 0,
        radius: 6.8,
        basePower: 62, // per tick (8 ticks over 3.2s)
        colorHex: 0x5eead4,
      },
    },
  },
};

export const HERO_LIST: HeroConfigEntry[] = [
  HERO_CONFIG.warden,
  HERO_CONFIG.ember,
  HERO_CONFIG.gale,
];
