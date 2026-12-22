import { BALANCE_CONFIG } from './configs/balanceConfig';
import { HERO_UPGRADE_COSTS } from './configs/heroConfig';
import { SEND_CONFIG } from './configs/sendConfig';
import { MERCENARY_CAPTAIN_CONFIG, SQUAD_CONFIG } from './configs/squadConfig';
import { TOWER_CONFIG } from './configs/towerConfig';
import type { ParticipantStore } from './ParticipantStore';
import type {
  HeroEntity,
  HeroUpgradeBranch,
  SendMonsterId,
  SquadUnitTypeId,
  TargetMode,
  TowerEntity,
  TowerTypeId,
} from './types';

export interface SendCostResult {
  cost: number;
  targetLane: number;
  isTargetedSurcharge: boolean;
}

/**
 * Pure-core Single Gold Economy engine across all 4 pillars:
 * 1. Towers  2. Hero Upgrades (Gold Rank 1-5)  3. Minion Squads  4. Send Monsters & Income
 */
export class EconomyEngine {
  private readonly store: ParticipantStore;

  constructor(store: ParticipantStore) {
    this.store = store;
  }

  public getTowerBuildCost(type: TowerTypeId): number {
    return TOWER_CONFIG[type].tiers[1].cost;
  }

  public getTowerUpgradeCost(tower: TowerEntity): number | null {
    if (tower.tier >= 3) return null;
    const nextTier = (tower.tier + 1) as 2 | 3;
    return TOWER_CONFIG[tower.type].tiers[nextTier].cost;
  }

  public getTowerSellRefund(tower: TowerEntity): number {
    return Math.round(tower.totalInvestedGold * BALANCE_CONFIG.towerSellRefundRatio);
  }

  public getHeroUpgradeCost(hero: HeroEntity, branch: HeroUpgradeBranch): number | null {
    const rank =
      branch === 'weapon'
        ? hero.weaponRank
        : branch === 'vitality'
          ? hero.vitalityRank
          : hero.skillsRank;
    if (rank >= BALANCE_CONFIG.heroMaxRank) return null;
    return HERO_UPGRADE_COSTS[rank] ?? null;
  }

  public getSquadRecruitCost(unitType: SquadUnitTypeId): number {
    return SQUAD_CONFIG[unitType].tiers[1].cost;
  }

  public getSquadUpgradeCost(unitType: SquadUnitTypeId, currentTier: 1 | 2 | 3): number | null {
    if (currentTier >= 3) return null;
    const nextTier = (currentTier + 1) as 2 | 3;
    return SQUAD_CONFIG[unitType].tiers[nextTier].cost;
  }

  public getMercenaryCost(): number {
    return MERCENARY_CAPTAIN_CONFIG.cost;
  }

  public computeSendCost(
    senderLane: number,
    monsterId: SendMonsterId,
    mode: TargetMode,
    explicitTargetLane?: number
  ): SendCostResult | null {
    const cfg = SEND_CONFIG[monsterId];
    const nextInRing = this.store.getNextAliveInRing(senderLane);
    if (!nextInRing) return null;

    if (mode === 'next_ring' || explicitTargetLane === undefined || explicitTargetLane === senderLane) {
      return {
        cost: cfg.cost,
        targetLane: nextInRing.laneIndex,
        isTargetedSurcharge: false,
      };
    }

    const picked = this.store.getByLane(explicitTargetLane);
    if (!picked || !picked.alive) {
      return {
        cost: cfg.cost,
        targetLane: nextInRing.laneIndex,
        isTargetedSurcharge: false,
      };
    }

    const isSurcharge = picked.laneIndex !== nextInRing.laneIndex;
    const cost = isSurcharge
      ? Math.round(cfg.cost * (1 + BALANCE_CONFIG.targetPickerSurcharge))
      : cfg.cost;

    return {
      cost,
      targetLane: picked.laneIndex,
      isTargetedSurcharge: isSurcharge,
    };
  }

  public awardWaveIncomeAndClearBonuses(waveJustCleared: number): Array<{
    participantId: string;
    laneIndex: number;
    incomeGold: number;
    clearBonus: number;
  }> {
    const payouts: Array<{
      participantId: string;
      laneIndex: number;
      incomeGold: number;
      clearBonus: number;
    }> = [];

    const clearBonus = waveJustCleared > 0 ? BALANCE_CONFIG.waveClearBonus(waveJustCleared) : 0;

    for (const p of this.store.getAlive()) {
      const incomeGold = p.income;
      const total = incomeGold + clearBonus;
      this.store.addGold(p.id, total);
      payouts.push({
        participantId: p.id,
        laneIndex: p.laneIndex,
        incomeGold,
        clearBonus,
      });
    }

    return payouts;
  }
}
