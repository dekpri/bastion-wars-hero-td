import { BALANCE_CONFIG, FACTION_THEMES } from './configs/balanceConfig';
import { DEFAULT_BOT_ROSTER } from './configs/botConfig';
import type { HeroId, ParticipantState } from './types';

/**
 * Decoupled participant state store (zero dependency on TD lane geometry or rendering).
 * Designed to be directly reusable in both Bastion Wars TD and a future Hero Arena mode.
 */
export class ParticipantStore {
  private readonly participants = new Map<string, ParticipantState>();
  private readonly byLane = new Map<number, ParticipantState>();

  resetForSoloMatch(humanHeroId: HeroId): void {
    this.participants.clear();
    this.byLane.clear();

    const humanTheme = FACTION_THEMES[0]!;
    const human: ParticipantState = {
      id: 'p0',
      laneIndex: 0,
      name: 'Commander',
      isHuman: true,
      archetype: null,
      heroId: humanHeroId,
      faction: humanTheme,
      gold: BALANCE_CONFIG.startGold,
      income: BALANCE_CONFIG.baseIncome,
      coreHp: BALANCE_CONFIG.startCoreHp,
      maxCoreHp: BALANCE_CONFIG.startCoreHp,
      alive: true,
      eliminatedAtWave: null,
      eliminatedAtTime: null,
      kills: 0,
      leaksTotal: 0,
      leaksLastWave: 0,
      leaksThisWave: 0,
      sendsSent: 0,
      sendsReceived: 0,
      totalGoldEarned: BALANCE_CONFIG.startGold,
      squadSlots: [],
      mercenaryBoughtWave: -1,
    };
    this.participants.set(human.id, human);
    this.byLane.set(0, human);

    for (let i = 0; i < DEFAULT_BOT_ROSTER.length; i++) {
      const laneIndex = i + 1;
      const botSpec = DEFAULT_BOT_ROSTER[i]!;
      const theme = FACTION_THEMES[laneIndex]!;
      const bot: ParticipantState = {
        id: `p${laneIndex}`,
        laneIndex,
        name: botSpec.name,
        isHuman: false,
        archetype: botSpec.archetype,
        heroId: botSpec.heroId,
        faction: theme,
        gold: BALANCE_CONFIG.startGold,
        income: BALANCE_CONFIG.baseIncome,
        coreHp: BALANCE_CONFIG.startCoreHp,
        maxCoreHp: BALANCE_CONFIG.startCoreHp,
        alive: true,
        eliminatedAtWave: null,
        eliminatedAtTime: null,
        kills: 0,
        leaksTotal: 0,
        leaksLastWave: 0,
        leaksThisWave: 0,
        sendsSent: 0,
        sendsReceived: 0,
        totalGoldEarned: BALANCE_CONFIG.startGold,
        squadSlots: [],
        mercenaryBoughtWave: -1,
      };
      this.participants.set(bot.id, bot);
      this.byLane.set(laneIndex, bot);
    }
  }

  getById(id: string): ParticipantState | undefined {
    return this.participants.get(id);
  }

  getByLane(laneIndex: number): ParticipantState | undefined {
    return this.byLane.get(laneIndex);
  }

  getHuman(): ParticipantState {
    const p = this.byLane.get(0);
    if (!p) throw new Error('ParticipantStore not initialized');
    return p;
  }

  getAll(): ParticipantState[] {
    return Array.from(this.byLane.values()).sort((a, b) => a.laneIndex - b.laneIndex);
  }

  getAlive(): ParticipantState[] {
    return this.getAll().filter((p) => p.alive);
  }

  getNextAliveInRing(fromLane: number): ParticipantState | null {
    for (let step = 1; step < 8; step++) {
      const candidate = this.byLane.get((fromLane + step) % 8);
      if (candidate && candidate.alive) {
        return candidate;
      }
    }
    return null;
  }

  canAfford(id: string, amount: number): boolean {
    const p = this.participants.get(id);
    return !!p && p.alive && p.gold >= amount;
  }

  spendGold(id: string, amount: number): boolean {
    const p = this.participants.get(id);
    if (!p || !p.alive || p.gold < amount) return false;
    p.gold -= amount;
    return true;
  }

  addGold(id: string, amount: number): void {
    const p = this.participants.get(id);
    if (!p || !p.alive || amount <= 0) return;
    p.gold += amount;
    p.totalGoldEarned += amount;
  }

  addIncome(id: string, bonus: number): void {
    const p = this.participants.get(id);
    if (!p || !p.alive) return;
    p.income += bonus;
  }

  applyCoreDamage(id: string, damage: number, wave: number, matchTime: number): boolean {
    const p = this.participants.get(id);
    if (!p || !p.alive) return false;
    p.coreHp = Math.max(0, p.coreHp - damage);
    p.leaksTotal += 1;
    p.leaksThisWave += 1;
    if (p.coreHp <= 0) {
      p.alive = false;
      p.eliminatedAtWave = wave;
      p.eliminatedAtTime = matchTime;
      return true; // Newly eliminated
    }
    return false;
  }

  rolloverWaveLeaks(): void {
    for (const p of this.participants.values()) {
      p.leaksLastWave = p.leaksThisWave;
      p.leaksThisWave = 0;
    }
  }
}
