import { BALANCE_CONFIG } from '../core/configs/balanceConfig';
import { HERO_CONFIG, HERO_LIST, HERO_UPGRADE_LABELS } from '../core/configs/heroConfig';
import { SEND_LIST } from '../core/configs/sendConfig';
import { MERCENARY_CAPTAIN_CONFIG, SQUAD_CONFIG, SQUAD_LIST } from '../core/configs/squadConfig';
import { TOWER_CONFIG, TOWER_LIST } from '../core/configs/towerConfig';
import type { Simulation } from '../core/Simulation';
import type {
  Difficulty,
  DockTab,
  GraphicsPreset,
  HeroId,
  HeroUpgradeBranch,
  SendMonsterId,
  SkillSlot,
  SquadUnitTypeId,
  TargetMode,
  TowerTypeId,
} from '../core/types';
import { ICONS } from './icons';

export interface HudCallbacks {
  onStartMatch: (heroId: HeroId, difficulty: Difficulty) => void;
  onPlayAgain: () => void;
  onCallWaveEarly: () => void;
  onPeekLane: (laneIndex: number) => void;
  onRecenter: () => void;
  onUpgradeTower: (towerId: number) => void;
  onSellTower: (towerId: number) => void;
  onUpgradeHero: (branch: HeroUpgradeBranch) => void;
  onRecruitSquad: (unitType: SquadUnitTypeId) => void;
  onUpgradeSquad: (slotIndex: number) => void;
  onHireMercenary: () => void;
  onSendMonster: (monsterId: SendMonsterId, mode: TargetMode, targetLane?: number) => void;
  onCastSkill: (slot: SkillSlot) => void;
  onCycleGraphics: () => GraphicsPreset;
  onToggleMute: () => boolean;
  onTouchJoystick: (nx: number, nz: number) => void;
  onTouchAttack: (held: boolean) => void;
  onConfirmTouchPlace: () => void;
  onSelectBlueprint: (type: TowerTypeId | null) => void;
}

export class HudController {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  private lobbyHero: HeroId = 'warden';
  private lobbyDifficulty: Difficulty = 'normal';
  private activeTab: DockTab = 'towers';
  private selectedTowerId: number | null = null;
  private selectedBlueprint: TowerTypeId | null = null;
  private sendTargetMode: TargetMode = 'next_ring';
  private explicitSendTargetLane = 1;
  private showFps = false;
  private graphicsPreset: GraphicsPreset = 'high';
  private muted = false;
  private mobileDockCollapsed = false;

  // Persistent DOM containers
  private topWrap!: HTMLDivElement;
  private peekBanner!: HTMLDivElement;
  private bottomHud!: HTMLDivElement;
  private modalLayer!: HTMLDivElement;
  private toastFeed!: HTMLDivElement;
  private fpsBox!: HTMLDivElement;
  private joystickZone!: HTMLDivElement;
  private joystickKnob!: HTMLDivElement;
  private touchActionsEl!: HTMLDivElement;
  private buyDockEl!: HTMLDivElement;
  private mobileDockToggleBtn!: HTMLButtonElement;

  // Dynamic HUD sub-regions updated without thrashing interactive controls
  private topStatsEl!: HTMLDivElement;
  private laneStripEl!: HTMLDivElement;
  private heroPanelEl!: HTMLDivElement;
  private padPopoverEl!: HTMLDivElement;
  private dockTabsEl!: HTMLDivElement;
  private dockContentEl!: HTMLDivElement;

  private lastUiHash = '';
  private lastModalPhase = '';
  private builtHeroId: HeroId | null = null;
  private heroNameEl: HTMLSpanElement | null = null;
  private heroStatusEl: HTMLSpanElement | null = null;
  private heroHpFillEl: HTMLDivElement | null = null;
  private heroShieldFillEl: HTMLDivElement | null = null;
  private skillBtns = new Map<
    SkillSlot,
    { btn: HTMLButtonElement; radial: HTMLDivElement; cdText: HTMLDivElement }
  >();

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.buildShell();
  }

  private buildShell(): void {
    this.root.innerHTML = '';

    // Top bar + 8-lane strip
    this.topWrap = document.createElement('div');
    this.topWrap.className = 'top-bar-wrap';

    const topBar = document.createElement('div');
    topBar.className = 'top-bar glass-panel hud-interactive';
    this.topStatsEl = document.createElement('div');
    this.topStatsEl.className = 'stat-cluster';
    const topRight = document.createElement('div');
    topRight.className = 'stat-cluster';
    topRight.innerHTML = `
      <button class="tiny-btn" data-act="call-wave" title="Start next wave now">Call Wave</button>
      <button class="tiny-btn" data-act="graphics" title="Switch graphics preset">GFX: HIGH</button>
      <button class="tiny-btn" data-act="fps" title="Toggle FPS & stats">FPS</button>
      <button class="tiny-btn" data-act="mute" title="Toggle audio">${ICONS.soundOn}</button>
    `;
    topBar.append(this.topStatsEl, topRight);

    this.laneStripEl = document.createElement('div');
    this.laneStripEl.className = 'lane-strip hud-interactive';

    this.peekBanner = document.createElement('div');
    this.peekBanner.className = 'peek-banner glass-panel hud-interactive';
    this.peekBanner.style.display = 'none';

    this.topWrap.append(topBar, this.laneStripEl, this.peekBanner);

    // Bottom HUD: Hero skills + 4-pillar dock
    this.bottomHud = document.createElement('div');
    this.bottomHud.className = 'bottom-hud';

    this.heroPanelEl = document.createElement('div');
    this.heroPanelEl.className = 'hero-skill-panel glass-panel hud-interactive';

    const dockWrap = document.createElement('div');
    dockWrap.className = 'dock-wrap';

    this.padPopoverEl = document.createElement('div');
    this.padPopoverEl.className = 'pad-popover glass-panel hud-interactive';
    this.padPopoverEl.style.display = 'none';

    this.mobileDockToggleBtn = document.createElement('button');
    this.mobileDockToggleBtn.className = 'mobile-dock-toggle glass-panel hud-interactive';
    this.mobileDockToggleBtn.textContent = '▲ Build / Upgrades';
    this.mobileDockToggleBtn.addEventListener('click', () => {
      this.setMobileDockCollapsed(!this.mobileDockCollapsed);
    });

    this.buyDockEl = document.createElement('div');
    this.buyDockEl.className = 'buy-dock glass-panel hud-interactive';
    this.dockTabsEl = document.createElement('div');
    this.dockTabsEl.className = 'dock-tabs';
    this.dockContentEl = document.createElement('div');
    this.dockContentEl.className = 'dock-content';
    this.buyDockEl.append(this.dockTabsEl, this.dockContentEl);

    dockWrap.append(this.padPopoverEl, this.mobileDockToggleBtn, this.buyDockEl);

    // Touch controls row sits cleanly ABOVE hero skills & dock in flex flow (zero overlap!)
    const touchRow = document.createElement('div');
    touchRow.className = 'touch-controls-row';

    this.joystickZone = document.createElement('div');
    this.joystickZone.className = 'touch-joystick-zone';
    this.joystickKnob = document.createElement('div');
    this.joystickKnob.className = 'touch-joystick-knob';
    this.joystickZone.appendChild(this.joystickKnob);
    this.bindTouchJoystick();

    this.touchActionsEl = document.createElement('div');
    this.touchActionsEl.className = 'touch-actions-cluster hud-interactive';
    this.touchActionsEl.innerHTML = `
      <button class="touch-act-btn touch-recenter-btn" data-touch-act="recenter" title="Center camera on Hero">◎</button>
      <button class="touch-act-btn touch-atk-btn" data-touch-act="attack" title="Hold to Attack">${ICONS.sword}</button>
    `;
    const atkBtn = this.touchActionsEl.querySelector<HTMLButtonElement>('[data-touch-act="attack"]')!;
    const recBtn = this.touchActionsEl.querySelector<HTMLButtonElement>('[data-touch-act="recenter"]')!;
    atkBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      atkBtn.setPointerCapture(e.pointerId);
      atkBtn.classList.add('pressed');
      this.callbacks.onTouchAttack(true);
    });
    const endAtk = () => {
      atkBtn.classList.remove('pressed');
      this.callbacks.onTouchAttack(false);
    };
    atkBtn.addEventListener('pointerup', endAtk);
    atkBtn.addEventListener('pointercancel', endAtk);
    recBtn.addEventListener('click', () => this.callbacks.onRecenter());

    touchRow.append(this.joystickZone, this.touchActionsEl);
    this.bottomHud.append(touchRow, this.heroPanelEl, dockWrap);

    // Default to compact collapsed dock on narrow screens so mobile opens with full battlefield view
    this.setMobileDockCollapsed(window.innerWidth <= 860);

    // Toast feed, FPS box, Modal layer
    this.toastFeed = document.createElement('div');
    this.toastFeed.className = 'toast-feed';

    this.fpsBox = document.createElement('div');
    this.fpsBox.className = 'fps-box glass-panel';
    this.fpsBox.style.display = 'none';

    this.modalLayer = document.createElement('div');
    this.modalLayer.style.display = 'none';

    this.root.append(
      this.topWrap,
      this.bottomHud,
      this.toastFeed,
      this.fpsBox,
      this.modalLayer
    );

    // Delegated click listener for top bar buttons
    topBar.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'call-wave') {
        this.callbacks.onCallWaveEarly();
      } else if (act === 'graphics') {
        this.graphicsPreset = this.callbacks.onCycleGraphics();
        btn.textContent = `GFX: ${this.graphicsPreset.toUpperCase()}`;
      } else if (act === 'fps') {
        this.showFps = !this.showFps;
        this.fpsBox.style.display = this.showFps ? 'block' : 'none';
      } else if (act === 'mute') {
        this.muted = this.callbacks.onToggleMute();
        btn.innerHTML = this.muted ? ICONS.soundOff : ICONS.soundOn;
      }
    });

    // Delegated clicks for lane strip
    this.laneStripEl.addEventListener('click', (e) => {
      const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-lane]');
      if (!chip) return;
      const lane = parseInt(chip.dataset.lane ?? '0', 10);
      if (this.activeTab === 'send' && this.sendTargetMode === 'picker' && lane !== 0) {
        this.explicitSendTargetLane = lane;
        this.forceRefresh();
      }
      this.callbacks.onPeekLane(lane);
    });

    // Peek banner recenter
    this.peekBanner.addEventListener('click', () => {
      this.callbacks.onRecenter();
    });

    // Skill bar clicks
    this.heroPanelEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-skill]');
      if (!btn) return;
      const slot = btn.dataset.skill as SkillSlot;
      this.callbacks.onCastSkill(slot);
    });

    // Dock tab clicks
    this.dockTabsEl.addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
      if (!tab) return;
      this.setActiveTab(tab.dataset.tab as DockTab);
    });

    // Tower inspector popover actions
    this.padPopoverEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-pad-act]');
      if (!btn) return;
      const act = btn.dataset.padAct;
      if (act === 'cancel-bp') {
        this.setSelectedBlueprint(null);
      } else if (act === 'confirm-place') {
        this.callbacks.onConfirmTouchPlace();
      } else if (this.selectedTowerId !== null) {
        if (act === 'upgrade') this.callbacks.onUpgradeTower(this.selectedTowerId);
        else if (act === 'sell') {
          this.callbacks.onSellTower(this.selectedTowerId);
          this.selectedTowerId = null;
        } else if (act === 'close') {
          this.selectedTowerId = null;
        }
      }
      this.forceRefresh();
    });

    // Dock content actions
    this.dockContentEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-buy-kind]');
      if (!btn) return;
      const kind = btn.dataset.buyKind;
      const id = btn.dataset.buyId ?? '';
      if (kind === 'tower') {
        const type = id as TowerTypeId;
        // Toggle Bloons TD placement cursor mode
        const next = this.selectedBlueprint === type ? null : type;
        this.selectedTowerId = null;
        this.setSelectedBlueprint(next);
      } else if (kind === 'hero') {
        this.callbacks.onUpgradeHero(id as HeroUpgradeBranch);
      } else if (kind === 'squad') {
        this.callbacks.onRecruitSquad(id as SquadUnitTypeId);
      } else if (kind === 'squad-up') {
        this.callbacks.onUpgradeSquad(parseInt(id, 10));
      } else if (kind === 'merc') {
        this.callbacks.onHireMercenary();
      } else if (kind === 'send-mode') {
        this.sendTargetMode = id as TargetMode;
      } else if (kind === 'send-target') {
        this.explicitSendTargetLane = parseInt(id, 10);
      } else if (kind === 'send') {
        this.callbacks.onSendMonster(
          id as SendMonsterId,
          this.sendTargetMode,
          this.explicitSendTargetLane
        );
      }
      this.forceRefresh();
    });
  }

  private bindTouchJoystick(): void {
    let activeId: number | null = null;
    const maxR = 38;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = this.joystickZone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > maxR) {
        dx = (dx / len) * maxR;
        dy = (dy / len) * maxR;
      }
      this.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.callbacks.onTouchJoystick(dx / maxR, dy / maxR);
    };

    this.joystickZone.addEventListener('pointerdown', (e) => {
      activeId = e.pointerId;
      this.joystickZone.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    this.joystickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId) return;
      updateStick(e.clientX, e.clientY);
    });
    const reset = (e: PointerEvent) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      this.joystickKnob.style.transform = 'translate(0px, 0px)';
      this.callbacks.onTouchJoystick(0, 0);
    };
    this.joystickZone.addEventListener('pointerup', reset);
    this.joystickZone.addEventListener('pointercancel', reset);
  }

  public setActiveTab(tab: DockTab): void {
    this.activeTab = tab;
    if (tab !== 'towers') {
      this.setSelectedBlueprint(null);
    }
    this.forceRefresh();
  }

  public setSelectedTower(towerId: number | null): void {
    this.selectedTowerId = towerId;
    if (towerId !== null) {
      this.selectedBlueprint = null;
      this.callbacks.onSelectBlueprint(null);
    }
    this.forceRefresh();
  }

  public getSelectedTower(): number | null {
    return this.selectedTowerId;
  }

  private setMobileDockCollapsed(collapsed: boolean): void {
    this.mobileDockCollapsed = collapsed;
    this.buyDockEl.classList.toggle('mobile-collapsed', collapsed);
    this.mobileDockToggleBtn.textContent = collapsed
      ? '▲ Build / Upgrades'
      : '▼ Hide Build Dock';
    this.bottomHud.classList.toggle('mobile-dock-open', !collapsed);
  }

  public setSelectedBlueprint(type: TowerTypeId | null): void {
    this.selectedBlueprint = type;
    if (type !== null) {
      this.activeTab = 'towers';
      this.selectedTowerId = null;
      if (window.innerWidth <= 860) {
        this.setMobileDockCollapsed(true);
      }
    }
    this.bottomHud.classList.toggle('mobile-placing', type !== null);
    this.callbacks.onSelectBlueprint(type);
    this.forceRefresh();
  }

  public getSelectedBlueprint(): TowerTypeId | null {
    return this.selectedBlueprint;
  }

  public forceRefresh(): void {
    this.lastUiHash = '';
  }

  public pushToast(message: string, variant: 'info' | 'danger' | 'success' = 'info'): void {
    const el = document.createElement('div');
    el.className = `toast-item ${variant}`;
    el.textContent = message;
    this.toastFeed.prepend(el);
    while (this.toastFeed.children.length > 4) {
      this.toastFeed.lastElementChild?.remove();
    }
    window.setTimeout(() => {
      el.remove();
    }, 4200);
  }

  public updateFps(fps: number, drawCalls: number, enemyCount: number): void {
    if (!this.showFps) return;
    this.fpsBox.innerHTML = `FPS: ${Math.round(fps)}<br/>Draw Calls: ${drawCalls}<br/>Units: ${enemyCount}<br/>GFX: ${this.graphicsPreset.toUpperCase()}`;
  }

  public setGraphicsLabel(preset: GraphicsPreset): void {
    this.graphicsPreset = preset;
    const btn = this.topWrap.querySelector<HTMLButtonElement>('[data-act="graphics"]');
    if (btn) btn.textContent = `GFX: ${preset.toUpperCase()}`;
  }

  public update(sim: Simulation, peekLane: number | null): void {
    const snap = sim.match.getSnapshot();
    const isPlaying = snap.phase === 'playing';

    this.topWrap.style.display = isPlaying ? 'flex' : 'none';
    this.bottomHud.style.display = isPlaying ? 'flex' : 'none';
    this.joystickZone.style.visibility = isPlaying ? 'visible' : 'hidden';
    this.touchActionsEl.style.visibility = isPlaying ? 'visible' : 'hidden';

    // Handle Lobby / Victory / Defeat modals cleanly without rebuilding every frame
    if (snap.phase !== this.lastModalPhase) {
      this.lastModalPhase = snap.phase;
      if (snap.phase === 'lobby') {
        this.renderLobbyModal();
      } else if (snap.phase === 'victory' || snap.phase === 'defeat') {
        this.renderEndModal(sim);
      } else {
        this.modalLayer.style.display = 'none';
      }
    }

    if (!isPlaying) return;

    const human = sim.store.getHuman();
    const hero = sim.heroes.getHeroByLane(0)!;
    const participants = sim.store.getAll();

    // Update live skill bar & top counters every frame for smooth conic cooldowns
    const waveLabel =
      snap.wave === 0
        ? 'PREP'
        : snap.isSuddenDeath
          ? `W${snap.wave} SUDDEN DEATH`
          : snap.isBossWave
            ? `W${snap.wave} BOSS`
            : `WAVE ${snap.wave}/20`;
    const waveCls = snap.isSuddenDeath
      ? 'stat-wave sudden-death'
      : snap.isBossWave
        ? 'stat-wave boss'
        : 'stat-wave';

    this.topStatsEl.innerHTML = `
      <div class="stat-pill ${waveCls}">${ICONS.wave} ${waveLabel} · ${Math.ceil(snap.waveTimer)}s</div>
      <div class="stat-pill stat-core">${ICONS.core} ${human.coreHp}/${human.maxCoreHp}</div>
      <div class="stat-pill stat-gold">${ICONS.gold} ${Math.floor(human.gold)}g</div>
      <div class="stat-pill stat-income">${ICONS.income} +${human.income}/w</div>
    `;

    // Peek banner
    if (peekLane !== null && peekLane !== 0) {
      const peekP = sim.store.getByLane(peekLane);
      this.peekBanner.style.display = 'flex';
      this.peekBanner.innerHTML = `${ICONS.eye} Peeking Lane ${peekLane + 1}: ${peekP?.name ?? ''} · Click or press SPACE to return`;
    } else {
      this.peekBanner.style.display = 'none';
    }

    // Update Hero Vitals & radial conic-gradient Q/E/R cooldowns in-place (zero DOM thrash)
    const heroCfg = HERO_CONFIG[hero.heroId];
    if (this.builtHeroId !== hero.heroId) {
      this.builtHeroId = hero.heroId;
      this.skillBtns.clear();
      this.heroPanelEl.innerHTML = `
        <div class="hero-vitals-head">
          <span data-hero-name style="color:${heroCfg.cssColor}">${heroCfg.name}</span>
          <span data-hero-status></span>
        </div>
        <div class="hero-hp-bar">
          <div class="hero-hp-fill" data-hero-hp></div>
          <div class="hero-shield-fill" data-hero-shield></div>
        </div>
        <div class="skill-row">
          ${(['Q', 'E', 'R'] as SkillSlot[])
            .map((slot) => {
              const meta = heroCfg.skills[slot];
              return `
                <button class="skill-btn" data-skill="${slot}" title="${meta.name}: ${meta.description}">
                  <span class="skill-key">${slot}</span>
                  <span class="skill-name">${meta.name}</span>
                  <div class="skill-cd-radial" data-radial="${slot}" style="display:none"></div>
                  <div class="skill-cd-text" data-cdtext="${slot}" style="display:none"></div>
                </button>
              `;
            })
            .join('')}
        </div>
      `;
      this.heroNameEl = this.heroPanelEl.querySelector<HTMLSpanElement>('[data-hero-name]');
      this.heroStatusEl = this.heroPanelEl.querySelector<HTMLSpanElement>('[data-hero-status]');
      this.heroHpFillEl = this.heroPanelEl.querySelector<HTMLDivElement>('[data-hero-hp]');
      this.heroShieldFillEl = this.heroPanelEl.querySelector<HTMLDivElement>('[data-hero-shield]');
      for (const slot of ['Q', 'E', 'R'] as SkillSlot[]) {
        const btn = this.heroPanelEl.querySelector<HTMLButtonElement>(`[data-skill="${slot}"]`);
        const radial = this.heroPanelEl.querySelector<HTMLDivElement>(`[data-radial="${slot}"]`);
        const cdText = this.heroPanelEl.querySelector<HTMLDivElement>(`[data-cdtext="${slot}"]`);
        if (btn && radial && cdText) {
          this.skillBtns.set(slot, { btn, radial, cdText });
        }
      }
    }

    const hpPct = (hero.hp / hero.maxHp) * 100;
    const shieldPct = Math.min(100, (hero.shield / hero.maxHp) * 100);
    const statusText = !hero.alive
      ? `Respawning in ${Math.ceil(hero.respawnTimer)}s`
      : hero.onRegenPad
        ? 'SANCTUARY REGEN'
        : `${Math.ceil(hero.hp)} / ${hero.maxHp} HP`;

    if (this.heroNameEl) {
      this.heroNameEl.textContent = heroCfg.name;
      this.heroNameEl.style.color = heroCfg.cssColor;
    }
    if (this.heroStatusEl) {
      this.heroStatusEl.textContent = statusText;
      this.heroStatusEl.style.color = !hero.alive
        ? '#f43f5e'
        : hero.onRegenPad
          ? '#34d399'
          : '#cbd5e1';
    }
    if (this.heroHpFillEl) this.heroHpFillEl.style.width = `${hpPct.toFixed(1)}%`;
    if (this.heroShieldFillEl) this.heroShieldFillEl.style.width = `${shieldPct.toFixed(1)}%`;

    for (const slot of ['Q', 'E', 'R'] as SkillSlot[]) {
      const refs = this.skillBtns.get(slot);
      if (!refs) continue;
      const cd = hero.skillCooldowns[slot];
      const maxCd = Math.max(0.1, hero.skillMaxCooldowns[slot]);
      const onCd = cd > 0.05;
      refs.btn.classList.toggle('on-cd', onCd);
      if (onCd) {
        const deg = Math.round(Math.min(1, cd / maxCd) * 360);
        refs.radial.style.display = 'block';
        refs.radial.style.background = `conic-gradient(rgba(5,9,18,0.82) ${deg}deg, transparent ${deg}deg)`;
        refs.cdText.style.display = 'flex';
        refs.cdText.textContent = cd.toFixed(1);
      } else {
        refs.radial.style.display = 'none';
        refs.cdText.style.display = 'none';
      }
    }

    // Build a cheap state hash for the lane strip & 4-pillar dock so we only re-render DOM when values actually change
    const nextInRing = sim.store.getNextAliveInRing(0);
    const effectiveSendLane =
      this.sendTargetMode === 'picker' &&
      sim.store.getByLane(this.explicitSendTargetLane)?.alive
        ? this.explicitSendTargetLane
        : (nextInRing?.laneIndex ?? 1);

    const selectedTower =
      this.selectedTowerId !== null ? sim.lanes.getTowerById(this.selectedTowerId) : undefined;
    if (this.selectedTowerId !== null && !selectedTower) {
      this.selectedTowerId = null;
    }

    const humanTowerCount = sim.lanes.getTowersInLane(0).length;
    const hash = [
      Math.floor(human.gold / 5),
      human.income,
      snap.wave,
      this.activeTab,
      this.selectedTowerId,
      selectedTower?.tier ?? 0,
      humanTowerCount,
      this.selectedBlueprint,
      this.sendTargetMode,
      effectiveSendLane,
      peekLane,
      hero.weaponRank,
      hero.vitalityRank,
      hero.skillsRank,
      human.squadSlots.map((s) => `${s.unitType}${s.tier}`).join(','),
      human.mercenaryBoughtWave,
      participants.map((p) => `${p.coreHp}:${p.alive ? 1 : 0}`).join('|'),
    ].join('#');

    if (hash === this.lastUiHash) return;
    this.lastUiHash = hash;

    // 1. Render 8-Lane Rival Strip
    this.laneStripEl.innerHTML = participants
      .map((p) => {
        const hpW = Math.round((p.coreHp / p.maxCoreHp) * 100);
        const cls = [
          'lane-chip',
          p.isHuman ? 'is-self' : '',
          !p.alive ? 'is-dead' : '',
          peekLane === p.laneIndex ? 'is-peeking' : '',
          !p.isHuman && p.alive && effectiveSendLane === p.laneIndex ? 'is-send-target' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const tag =
          !p.isHuman && p.alive && effectiveSendLane === p.laneIndex
            ? this.sendTargetMode === 'picker'
              ? 'TARGET +20%'
              : 'NEXT SEND'
            : p.isHuman
              ? 'YOU [1]'
              : `LANE ${p.laneIndex + 1} [${p.laneIndex + 1}]`;
        return `
          <div class="${cls}" data-lane="${p.laneIndex}" title="Click or press ${p.laneIndex + 1} to peek ${p.name}">
            <div class="lane-chip-head">
              <span class="lane-dot" style="background:${p.faction.cssColor}"></span>
              <span class="lane-chip-name">${p.isHuman ? 'YOU' : p.name.split(' ')[0]}</span>
              <span class="lane-chip-hp">${p.coreHp}</span>
            </div>
            <div class="lane-chip-bar">
              <div class="lane-chip-bar-fill" style="width:${hpW}%;background:${p.faction.cssColor}"></div>
            </div>
            <div class="lane-chip-badges">
              <span>${tag}</span>
              <span>+${p.income}</span>
            </div>
          </div>
        `;
      })
      .join('');

    // 2. Render Selected Tower Inspector OR Active Placement Mode Hint
    if (selectedTower) {
      this.padPopoverEl.style.display = 'flex';
      const cfg = TOWER_CONFIG[selectedTower.type];
      const stats = cfg.tiers[selectedTower.tier];
      const upCost = sim.economy.getTowerUpgradeCost(selectedTower);
      const sellVal = sim.economy.getTowerSellRefund(selectedTower);
      this.padPopoverEl.innerHTML = `
        <div>
          <div class="pad-popover-title">${cfg.name} · Tier ${selectedTower.tier}</div>
          <div class="pad-popover-sub">${cfg.role} · Range ${stats.range} · Kills: ${selectedTower.kills}${selectedTower.buffedDamage > 1 ? ' · BANNER BUFFED' : ''}</div>
        </div>
        <div class="stat-cluster">
          ${
            upCost !== null
              ? `<button class="tiny-btn" data-pad-act="upgrade" ${human.gold < upCost ? 'disabled' : ''}>Upgrade T${selectedTower.tier + 1} (${upCost}g)</button>`
              : `<span class="cost-badge">MAX T3</span>`
          }
          <button class="tiny-btn" data-pad-act="sell">Sell (+${sellVal}g)</button>
          <button class="tiny-btn" data-pad-act="close">✕</button>
        </div>
      `;
    } else if (this.selectedBlueprint) {
      const cfg = TOWER_CONFIG[this.selectedBlueprint];
      this.padPopoverEl.style.display = 'flex';
      this.padPopoverEl.innerHTML = `
        <div>
          <div class="pad-popover-title">Placing ${cfg.name} (${cfg.tiers[1].cost}g)</div>
          <div class="pad-popover-sub">Tap or drag inside bends to aim · Cover 2–3 passes at once!</div>
        </div>
        <div class="stat-cluster">
          <button class="tiny-btn confirm-place-btn" data-pad-act="confirm-place">✓ Place Here</button>
          <button class="tiny-btn" data-pad-act="cancel-bp">Cancel</button>
        </div>
      `;
    } else {
      this.padPopoverEl.style.display = 'none';
    }

    // 3. Render 4-Pillar Dock Tabs
    const tabs: Array<{ id: DockTab; label: string; icon: string }> = [
      { id: 'towers', label: `Towers (${humanTowerCount})`, icon: ICONS.ballista },
      { id: 'hero', label: 'Hero', icon: ICONS.sword },
      { id: 'squad', label: `Squad (${human.squadSlots.length}/6)`, icon: ICONS.iron_guard },
      { id: 'send', label: 'Send (+Inc)', icon: ICONS.send },
    ];
    this.dockTabsEl.innerHTML = tabs
      .map(
        (t) =>
          `<button class="dock-tab ${this.activeTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.icon} ${t.label}</button>`
      )
      .join('');

    // 4. Render Active Pillar Content
    if (this.activeTab === 'towers') {
      this.dockContentEl.innerHTML = TOWER_LIST.map((t) => {
        const cost = t.tiers[1].cost;
        const canAfford = human.gold >= cost;
        const isBp = this.selectedBlueprint === t.id;
        return `
          <button class="buy-card ${isBp ? 'selected-blueprint' : ''}" data-buy-kind="tower" data-buy-id="${t.id}" ${!canAfford && !isBp ? 'disabled' : ''}>
            <div class="buy-card-top">
              <span class="buy-card-icon">${ICONS[t.id]} ${t.shortName}</span>
              <span class="cost-badge">${cost}g</span>
            </div>
            <div class="buy-card-desc">${isBp ? 'Tap map to place · Cancel to exit' : t.role}</div>
          </button>
        `;
      }).join('');
    } else if (this.activeTab === 'hero') {
      const branches: Array<{ id: HeroUpgradeBranch; rank: number; icon: string }> = [
        { id: 'weapon', rank: hero.weaponRank, icon: ICONS.sword },
        { id: 'vitality', rank: hero.vitalityRank, icon: ICONS.heart },
        { id: 'skills', rank: hero.skillsRank, icon: ICONS.spark },
      ];
      this.dockContentEl.innerHTML = branches
        .map((b) => {
          const cost = sim.economy.getHeroUpgradeCost(hero, b.id);
          const meta = HERO_UPGRADE_LABELS[b.id];
          const disabled = cost === null || human.gold < cost;
          return `
            <button class="buy-card" data-buy-kind="hero" data-buy-id="${b.id}" ${disabled ? 'disabled' : ''}>
              <div class="buy-card-top">
                <span class="buy-card-icon">${b.icon} ${meta.name}</span>
                <span class="cost-badge">${cost !== null ? `${cost}g` : 'MAX'}</span>
              </div>
              <div class="buy-card-desc">Rank ${b.rank}/${BALANCE_CONFIG.heroMaxRank} · ${meta.statLine}</div>
            </button>
          `;
        })
        .join('');
    } else if (this.activeTab === 'squad') {
      const rosterHtml =
        human.squadSlots.length > 0
          ? `<div class="squad-roster-row">
              ${human.squadSlots
                .map((slot) => {
                  const cfg = SQUAD_CONFIG[slot.unitType];
                  const upCost = sim.economy.getSquadUpgradeCost(slot.unitType, slot.tier);
                  return `<button class="squad-slot-chip" data-buy-kind="squad-up" data-buy-id="${slot.slotIndex}" ${upCost === null || human.gold < upCost ? 'disabled' : ''}>
                    ${cfg.shortName} T${slot.tier} ${upCost !== null ? `→ T${slot.tier + 1} (${upCost}g)` : 'MAX'}
                  </button>`;
                })
                .join('')}
            </div>`
          : '';

      const full = human.squadSlots.length >= BALANCE_CONFIG.maxSquadSlots;
      const unitsHtml = SQUAD_LIST.map((u) => {
        const cost = u.tiers[1].cost;
        const disabled = full || human.gold < cost;
        return `
          <button class="buy-card" data-buy-kind="squad" data-buy-id="${u.id}" ${disabled ? 'disabled' : ''}>
            <div class="buy-card-top">
              <span class="buy-card-icon">${ICONS[u.id]} ${u.shortName}</span>
              <span class="cost-badge">${cost}g</span>
            </div>
            <div class="buy-card-desc">${u.role} · Respawns/wave</div>
          </button>
        `;
      }).join('');

      const mercUsed = human.mercenaryBoughtWave === Math.max(1, snap.wave);
      const mercCost = MERCENARY_CAPTAIN_CONFIG.cost;
      const mercHtml = `
        <button class="buy-card" data-buy-kind="merc" data-buy-id="merc" ${mercUsed || human.gold < mercCost ? 'disabled' : ''}>
          <div class="buy-card-top">
            <span class="buy-card-icon">${ICONS.mercenary} Merc Captain</span>
            <span class="cost-badge">${mercUsed ? 'ACTIVE' : `${mercCost}g`}</span>
          </div>
          <div class="buy-card-desc">1-wave elite defender (no slot)</div>
        </button>
      `;

      this.dockContentEl.innerHTML = rosterHtml + unitsHtml + mercHtml;
    } else {
      // Pillar 4: Send Monsters + Hybrid Targeting toggle + Income Preview
      const aliveRivals = participants.filter((p) => !p.isHuman && p.alive);
      const pickerPills =
        this.sendTargetMode === 'picker'
          ? aliveRivals
              .map(
                (r) =>
                  `<button class="tiny-btn" style="${r.laneIndex === effectiveSendLane ? 'border-color:#d6b269;background:#5e3922;color:#f5ebd6' : ''}" data-buy-kind="send-target" data-buy-id="${r.laneIndex}">L${r.laneIndex + 1} ${r.name.split(' ')[0]}</button>`
              )
              .join('')
          : `<span style="font-size:11px;color:#d8c8ad">Sending clockwise to <strong style="color:#f0d38c">Lane ${effectiveSendLane + 1} (${sim.store.getByLane(effectiveSendLane)?.name ?? ''})</strong></span>`;

      const controlsHtml = `
        <div class="send-controls-row">
          <div class="mode-toggle-group">
            <button class="tiny-btn" style="${this.sendTargetMode === 'next_ring' ? 'border-color:#8fd17e;color:#c9f2bd;background:#263a21' : ''}" data-buy-kind="send-mode" data-buy-id="next_ring">Next-in-Ring (Free)</button>
            <button class="tiny-btn" style="${this.sendTargetMode === 'picker' ? 'border-color:#d6b269;color:#f5ebd6;background:#5e3922' : ''}" data-buy-kind="send-mode" data-buy-id="picker">Target Picker (+20%)</button>
          </div>
          <div class="mode-toggle-group">${pickerPills}</div>
        </div>
      `;

      const cardsHtml = SEND_LIST.map((m) => {
        const quote = sim.economy.computeSendCost(
          0,
          m.id,
          this.sendTargetMode,
          this.explicitSendTargetLane
        );
        const cost = quote?.cost ?? m.cost;
        const canAfford = !!quote && human.gold >= cost;
        return `
          <button class="buy-card" data-buy-kind="send" data-buy-id="${m.id}" ${!canAfford ? 'disabled' : ''}>
            <div class="buy-card-top">
              <span class="buy-card-icon">${ICONS.send} ${m.shortName}</span>
              <span class="cost-badge">${cost}g</span>
            </div>
            <div class="buy-card-top">
              <span class="buy-card-desc">${m.role}</span>
              <span class="inc-badge">+${m.incomeBonus} inc</span>
            </div>
          </button>
        `;
      }).join('');

      this.dockContentEl.innerHTML = controlsHtml + cardsHtml;
    }
  }

  private renderLobbyModal(): void {
    this.modalLayer.style.display = 'block';
    this.modalLayer.innerHTML = `
      <div class="modal-backdrop">
        <div class="lobby-card">
          <div>
            <h1 class="lobby-title">Bastion Wars: Hero TD</h1>
            <p class="lobby-subtitle">8-Combatant Radial Citadel · Solo 1v7 · Single Gold 4-Pillar Economy (Towers · Hero Ranks · Squads · Rival Sends)</p>
          </div>

          <div class="hero-picker-grid">
            ${HERO_LIST.map(
              (h) => `
              <button class="hero-pick-card ${this.lobbyHero === h.id ? 'selected' : ''}" data-pick-hero="${h.id}">
                <div class="hero-pick-head">
                  <div class="hero-pick-icon" style="color:${h.cssColor}">${ICONS[h.id]}</div>
                  <div>
                    <div style="font-weight:800;font-size:15px">${h.name}</div>
                    <div style="font-size:11px;color:${h.cssColor};font-weight:700">${h.archetype}</div>
                  </div>
                </div>
                <div style="font-size:11px;color:#c2b298;line-height:1.35">${h.description}</div>
                <div class="hero-pick-skills">
                  <div><strong style="color:#f0d38c">Q:</strong> ${h.skills.Q.name}</div>
                  <div><strong style="color:#f0d38c">E:</strong> ${h.skills.E.name}</div>
                  <div><strong style="color:#f0d38c">R:</strong> ${h.skills.R.name}</div>
                </div>
              </button>
            `
            ).join('')}
          </div>

          <div class="lobby-footer">
            <div class="diff-group">
              <span style="font-size:12px;font-weight:700;color:#c2b298">BOT AI:</span>
              ${(['easy', 'normal', 'hard'] as Difficulty[])
                .map(
                  (d) =>
                    `<button class="diff-btn ${this.lobbyDifficulty === d ? 'active' : ''}" data-pick-diff="${d}">${d.toUpperCase()}</button>`
                )
                .join('')}
            </div>
            <button class="start-cta" data-start-now="1">Start Now</button>
          </div>
          <div style="font-size:11px;color:#a8987e;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px">
            <span>Controls: WASD Move · Pick Tower & Click Anywhere Off-Road to Build · LMB Attack · Q / E / R Skills</span>
            <span>Keys 1–8 Peek Lanes · SPACE Recenter · Scroll Zoom · RMB/Esc Cancel Build</span>
          </div>
        </div>
      </div>
    `;

    this.modalLayer.onclick = (e) => {
      const target = e.target as HTMLElement;
      const heroBtn = target.closest<HTMLElement>('[data-pick-hero]');
      if (heroBtn) {
        this.lobbyHero = heroBtn.dataset.pickHero as HeroId;
        this.renderLobbyModal();
        return;
      }
      const diffBtn = target.closest<HTMLElement>('[data-pick-diff]');
      if (diffBtn) {
        this.lobbyDifficulty = diffBtn.dataset.pickDiff as Difficulty;
        this.renderLobbyModal();
        return;
      }
      if (target.closest('[data-start-now]')) {
        this.callbacks.onStartMatch(this.lobbyHero, this.lobbyDifficulty);
      }
    };
  }

  private renderEndModal(sim: Simulation): void {
    const snap = sim.match.getSnapshot();
    const human = sim.store.getHuman();
    const isVictory = snap.phase === 'victory';
    const mins = Math.floor(snap.matchTime / 60);
    const secs = Math.floor(snap.matchTime % 60)
      .toString()
      .padStart(2, '0');

    this.modalLayer.style.display = 'block';
    this.modalLayer.innerHTML = `
      <div class="modal-backdrop">
        <div class="lobby-card" style="max-width:620px;text-align:center">
          <h1 class="lobby-title" style="${!isVictory ? 'background:linear-gradient(180deg,#fecdd3,#f43f5e);-webkit-background-clip:text;-webkit-text-fill-color:transparent' : ''}">
            ${isVictory ? 'CITADEL VICTORY' : 'BASTION FALLEN'}
          </h1>
          <p class="lobby-subtitle">
            ${
              isVictory
                ? 'Last Bastion Standing! You outlasted all 7 rival commanders.'
                : `Finished #${snap.humanPlacement} of 8 on Wave ${snap.wave} (${mins}:${secs}).`
            }
          </p>
          <div class="end-stats-grid">
            <div class="end-stat-box">
              <div class="end-stat-val">Wave ${snap.wave}</div>
              <div class="end-stat-lbl">Survived (${mins}:${secs})</div>
            </div>
            <div class="end-stat-box">
              <div class="end-stat-val">${human.kills}</div>
              <div class="end-stat-lbl">Monsters Slain</div>
            </div>
            <div class="end-stat-box">
              <div class="end-stat-val">+${human.income}/w</div>
              <div class="end-stat-lbl">Final Income</div>
            </div>
            <div class="end-stat-box">
              <div class="end-stat-val">${human.sendsSent}</div>
              <div class="end-stat-lbl">Rift Sends</div>
            </div>
          </div>
          <div style="margin-top:8px">
            <button class="start-cta" data-play-again="1">Play Again</button>
          </div>
        </div>
      </div>
    `;

    this.modalLayer.onclick = (e) => {
      if ((e.target as HTMLElement).closest('[data-play-again]')) {
        this.callbacks.onPlayAgain();
      }
    };
  }
}
