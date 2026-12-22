import type { BotArchetype, Difficulty, HeroId } from '../types';

export interface BotArchetypeWeights {
  archetype: BotArchetype;
  label: string;
  towerWeight: number;
  heroWeight: number;
  squadWeight: number;
  sendWeight: number;
  preferredHeroes: HeroId[];
}

export const BOT_ARCHETYPES: Record<BotArchetype, BotArchetypeWeights> = {
  tower_architect: {
    archetype: 'tower_architect',
    label: 'Tower Architect',
    towerWeight: 0.55,
    heroWeight: 0.2,
    squadWeight: 0.1,
    sendWeight: 0.15,
    preferredHeroes: ['ember', 'warden'],
  },
  hero_carry: {
    archetype: 'hero_carry',
    label: 'Hero Carry',
    towerWeight: 0.25,
    heroWeight: 0.5,
    squadWeight: 0.1,
    sendWeight: 0.15,
    preferredHeroes: ['gale', 'warden', 'ember'],
  },
  squad_commander: {
    archetype: 'squad_commander',
    label: 'Squad Commander',
    towerWeight: 0.25,
    heroWeight: 0.15,
    squadWeight: 0.45,
    sendWeight: 0.15,
    preferredHeroes: ['warden', 'ember'],
  },
  income_saboteur: {
    archetype: 'income_saboteur',
    label: 'Income Saboteur',
    towerWeight: 0.3,
    heroWeight: 0.15,
    squadWeight: 0.15,
    sendWeight: 0.4,
    preferredHeroes: ['gale', 'ember'],
  },
};

// Default 7-bot mix for lanes 1..7:
// 2 Tower Architect, 2 Hero Carry, 2 Squad Commander, 1 Income Saboteur
export const DEFAULT_BOT_ROSTER: Array<{
  name: string;
  archetype: BotArchetype;
  heroId: HeroId;
}> = [
  { name: 'Vex Ironwall', archetype: 'tower_architect', heroId: 'ember' },
  { name: 'Kael Stormblade', archetype: 'hero_carry', heroId: 'gale' },
  { name: 'Orin Shieldborn', archetype: 'squad_commander', heroId: 'warden' },
  { name: 'Nyx Riftweaver', archetype: 'income_saboteur', heroId: 'ember' },
  { name: 'Talia Bastion', archetype: 'tower_architect', heroId: 'warden' },
  { name: 'Draven Ashfury', archetype: 'hero_carry', heroId: 'warden' },
  { name: 'Lyra Dawnmarch', archetype: 'squad_commander', heroId: 'gale' },
];

export interface DifficultyProfile {
  econInterval: number;
  microInterval: number;
  skillPrecision: number; // probability to use optimal timing
  counterSendIQ: number; // 0 = random/basic, 0.5 = good, 1 = smart counter-sends
  reserveGoldRatio: number; // slight delay on Easy so humans have breathing room
}

export const BOT_DIFFICULTY_PROFILES: Record<Difficulty, DifficultyProfile> = {
  easy: {
    econInterval: 0.72,
    microInterval: 0.38,
    skillPrecision: 0.45,
    counterSendIQ: 0.15,
    reserveGoldRatio: 0.22,
  },
  normal: {
    econInterval: 0.38,
    microInterval: 0.22,
    skillPrecision: 0.78,
    counterSendIQ: 0.6,
    reserveGoldRatio: 0.06,
  },
  hard: {
    econInterval: 0.28,
    microInterval: 0.16,
    skillPrecision: 0.96,
    counterSendIQ: 1.0,
    reserveGoldRatio: 0.0,
  },
};
