import { BALANCE_CONFIG } from './configs/balanceConfig';
import type { ParticipantStore } from './ParticipantStore';
import type { MatchPhase } from './types';

export interface MatchSnapshot {
  phase: MatchPhase;
  wave: number;
  waveTimer: number;
  matchTime: number;
  isSuddenDeath: boolean;
  isBossWave: boolean;
  aliveCount: number;
  winnerId: string | null;
  humanPlacement: number;
}

/**
 * Decoupled match lifecycle & wave cadence manager.
 * Reusable across Bastion Wars TD and a future Hero Arena mode.
 */
export class MatchManager {
  public phase: MatchPhase = 'lobby';
  public wave = 0;
  public waveTimer: number = BALANCE_CONFIG.initialPrepSeconds;
  public matchTime = 0;
  public winnerId: string | null = null;
  public humanPlacement = 1;

  private readonly store: ParticipantStore;

  constructor(store: ParticipantStore) {
    this.store = store;
  }

  public resetToLobby(): void {
    this.phase = 'lobby';
    this.wave = 0;
    this.waveTimer = BALANCE_CONFIG.initialPrepSeconds;
    this.matchTime = 0;
    this.winnerId = null;
    this.humanPlacement = 1;
  }

  public startMatch(): void {
    this.phase = 'playing';
    this.wave = 0;
    this.waveTimer = BALANCE_CONFIG.initialPrepSeconds;
    this.matchTime = 0;
    this.winnerId = null;
    this.humanPlacement = 1;
  }

  public get isSuddenDeath(): boolean {
    return this.wave >= BALANCE_CONFIG.suddenDeathStartWave;
  }

  public get isBossWave(): boolean {
    return this.wave > 0 && this.wave % BALANCE_CONFIG.bossWaveEvery === 0;
  }

  /**
   * Steps the match timer. Returns true when a new synchronized wave should spawn.
   */
  public step(dt: number): boolean {
    if (this.phase !== 'playing') return false;

    this.matchTime += dt;
    this.evaluateMatchOutcome();
    if (this.phase !== 'playing') return false;

    this.waveTimer -= dt;
    if (this.waveTimer <= 0) {
      this.wave += 1;
      this.waveTimer = BALANCE_CONFIG.waveIntervalSeconds;
      return true;
    }
    return false;
  }

  /**
   * Forces the next wave immediately (useful if the player clicks "Call Wave Early" or starts).
   */
  public triggerNextWaveNow(): boolean {
    if (this.phase !== 'playing') return false;
    this.wave += 1;
    this.waveTimer = BALANCE_CONFIG.waveIntervalSeconds;
    return true;
  }

  public evaluateMatchOutcome(): void {
    if (this.phase !== 'playing') return;
    const human = this.store.getHuman();
    const alive = this.store.getAlive();

    if (!human.alive) {
      this.phase = 'defeat';
      this.humanPlacement = alive.length + 1;
      if (alive.length === 1) {
        this.winnerId = alive[0]!.id;
      }
      return;
    }

    if (alive.length <= 1 && human.alive) {
      this.phase = 'victory';
      this.winnerId = human.id;
      this.humanPlacement = 1;
    }
  }

  public getSnapshot(): MatchSnapshot {
    const alive = this.store.getAlive();
    return {
      phase: this.phase,
      wave: this.wave,
      waveTimer: Math.max(0, this.waveTimer),
      matchTime: this.matchTime,
      isSuddenDeath: this.isSuddenDeath,
      isBossWave: this.isBossWave,
      aliveCount: alive.length,
      winnerId: this.winnerId,
      humanPlacement: this.humanPlacement,
    };
  }
}
