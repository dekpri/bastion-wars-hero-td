import { BotAI, type BotActionBridge } from './BotAI';
import { BALANCE_CONFIG } from './configs/balanceConfig';
import { SEND_CONFIG } from './configs/sendConfig';
import { EconomyEngine } from './EconomyEngine';
import { HeroEngine } from './HeroEngine';
import { LaneSimulator } from './LaneSimulator';
import { MatchManager } from './MatchManager';
import { ParticipantStore } from './ParticipantStore';
import type {
  HeroUpgradeBranch,
  PlayerInputState,
  SendMonsterId,
  SimEvent,
  SimulationConfig,
  SquadUnitTypeId,
  TargetMode,
  TowerTypeId,
} from './types';

/**
 * Pure-TypeScript Simulation orchestrator (ZERO imports from Three.js or DOM).
 * Fixed-timestep (25 Hz, dt clamped <= 0.05s) with render interpolation alpha.
 * Cleanly portable to Node.js / Colyseus for multiplayer later.
 */
export class Simulation implements BotActionBridge {
  public readonly store = new ParticipantStore();
  public readonly economy: EconomyEngine;
  public readonly lanes: LaneSimulator;
  public readonly heroes: HeroEngine;
  public readonly match: MatchManager;
  public readonly botAI: BotAI;

  private accumulator = 0;
  private readonly pendingEvents: SimEvent[] = [];
  private config: SimulationConfig = {
    humanHeroId: 'warden',
    difficulty: 'normal',
  };

  constructor() {
    this.economy = new EconomyEngine(this.store);
    this.lanes = new LaneSimulator(this.store);
    this.heroes = new HeroEngine(this.store);
    this.match = new MatchManager(this.store);
    this.botAI = new BotAI(this.store, this.lanes, this.heroes, this.economy);

    this.prepareLobby(this.config);
  }

  public getConfig(): SimulationConfig {
    return { ...this.config };
  }

  public prepareLobby(config: SimulationConfig): void {
    this.config = { ...config };
    this.accumulator = 0;
    this.pendingEvents.length = 0;
    this.store.resetForSoloMatch(config.humanHeroId);
    this.lanes.reset();
    this.heroes.reset();
    this.match.resetToLobby();
    this.botAI.reset(config.difficulty);
  }

  public startNewMatch(config: SimulationConfig): void {
    this.prepareLobby(config);
    this.match.startMatch();
  }

  public callNextWaveEarly(): void {
    if (this.match.phase !== 'playing') return;
    if (this.match.waveTimer <= 3) return;
    const prevWave = this.match.wave;
    if (this.match.triggerNextWaveNow()) {
      this.onWaveTriggered(prevWave, this.match.wave);
    }
  }

  /**
   * Advances simulation with fixed timestep (25 Hz) and returns interpolation alpha [0..1].
   */
  public advanceFrame(rawDt: number, humanInput: PlayerInputState): number {
    const dt = Math.min(rawDt, BALANCE_CONFIG.maxFrameDt);

    if (this.match.phase !== 'playing') {
      return 1;
    }

    this.accumulator += dt;
    const stepDt = BALANCE_CONFIG.fixedDt;

    while (this.accumulator >= stepDt) {
      this.stepFixed(stepDt, humanInput);
      this.accumulator -= stepDt;
    }

    return Math.min(1, this.accumulator / stepDt);
  }

  private stepFixed(dt: number, humanInput: PlayerInputState): void {
    const prevWave = this.match.wave;
    const spawnedNewWave = this.match.step(dt);
    if (spawnedNewWave) {
      this.onWaveTriggered(prevWave, this.match.wave);
    }

    if (this.match.phase !== 'playing') return;

    const botCommands = this.botAI.step(dt, this.match.wave, this, this.pendingEvents);
    this.heroes.stepAll(
      dt,
      humanInput,
      botCommands,
      this.lanes,
      this.match.wave,
      this.pendingEvents
    );
    this.lanes.step(dt, this.heroes.heroes, this.match.wave, this.match.matchTime, this.pendingEvents);
    this.match.evaluateMatchOutcome();
  }

  private onWaveTriggered(prevWave: number, newWave: number): void {
    if (prevWave > 0) {
      this.store.rolloverWaveLeaks();
      const payouts = this.economy.awardWaveIncomeAndClearBonuses(prevWave);
      const humanPayout = payouts.find((p) => p.laneIndex === 0);
      if (humanPayout) {
        const total = humanPayout.incomeGold + humanPayout.clearBonus;
        this.pendingEvents.push({
          type: 'wave_clear',
          laneIndex: 0,
          x: 0,
          y: 0,
          z: 0,
          amount: total,
          text: `Wave ${prevWave} Cleared! +${humanPayout.incomeGold}g Income + ${humanPayout.clearBonus}g Bonus`,
          cue: 'wave_clear',
        });
      }
    }
    this.lanes.queueSynchronizedWave(newWave, this.pendingEvents);
  }

  public drainEvents(): SimEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const copy = this.pendingEvents.slice();
    this.pendingEvents.length = 0;
    return copy;
  }

  // ==================== 4-PILLAR MULTIPLAYER-READY ACTION API ====================

  public buildTowerAt(
    participantId: string,
    x: number,
    z: number,
    type: TowerTypeId
  ): boolean {
    if (this.match.phase !== 'playing') return false;
    const p = this.store.getById(participantId);
    if (!p || !p.alive) return false;
    return this.lanes.buildTowerAt(participantId, p.laneIndex, x, z, type, this.pendingEvents) !== null;
  }

  public upgradeTowerById(participantId: string, towerId: number): boolean {
    if (this.match.phase !== 'playing') return false;
    const p = this.store.getById(participantId);
    if (!p || !p.alive) return false;
    return this.lanes.upgradeTowerById(participantId, towerId, this.pendingEvents);
  }

  public sellTowerById(participantId: string, towerId: number): number {
    if (this.match.phase !== 'playing') return 0;
    const p = this.store.getById(participantId);
    if (!p || !p.alive) return 0;
    return this.lanes.sellTowerById(participantId, towerId, this.pendingEvents);
  }

  public upgradeHero(participantId: string, branch: HeroUpgradeBranch): boolean {
    if (this.match.phase !== 'playing') return false;
    return this.heroes.upgradeHero(participantId, branch, this.pendingEvents);
  }

  public recruitSquad(participantId: string, unitType: SquadUnitTypeId): boolean {
    if (this.match.phase !== 'playing') return false;
    return this.lanes.recruitSquadUnit(participantId, unitType, this.pendingEvents);
  }

  public upgradeSquad(participantId: string, slotIndex: number): boolean {
    if (this.match.phase !== 'playing') return false;
    return this.lanes.upgradeSquadSlot(participantId, slotIndex, this.pendingEvents);
  }

  public hireMercenary(participantId: string): boolean {
    if (this.match.phase !== 'playing') return false;
    return this.lanes.hireMercenaryCaptain(
      participantId,
      Math.max(1, this.match.wave),
      this.pendingEvents
    );
  }

  public sendMonster(
    participantId: string,
    monsterId: SendMonsterId,
    mode: TargetMode,
    explicitTargetLane?: number
  ): boolean {
    if (this.match.phase !== 'playing') return false;
    const sender = this.store.getById(participantId);
    if (!sender || !sender.alive) return false;

    const quote = this.economy.computeSendCost(
      sender.laneIndex,
      monsterId,
      mode,
      explicitTargetLane
    );
    if (!quote) return false;

    if (!this.store.spendGold(participantId, quote.cost)) return false;

    const cfg = SEND_CONFIG[monsterId];
    this.store.addIncome(participantId, cfg.incomeBonus);

    this.lanes.spawnSentMonster(
      participantId,
      quote.targetLane,
      monsterId,
      Math.max(1, this.match.wave),
      this.pendingEvents
    );

    if (sender.isHuman) {
      this.pendingEvents.push({
        type: 'send_dispatched',
        laneIndex: sender.laneIndex,
        x: 0,
        y: 0,
        z: 0,
        amount: cfg.incomeBonus,
        targetLane: quote.targetLane,
        monsterName: cfg.name,
        cue: 'send_dispatch',
      });
    }

    return true;
  }
}
