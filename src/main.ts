import './ui/styles.css';
import { lerp } from './core/CombatMath';
import { TOWER_CONFIG } from './core/configs/towerConfig';
import { Simulation } from './core/Simulation';
import type { GraphicsPreset } from './core/types';
import { CameraRig } from './render/CameraRig';
import { HeroRigBuilder } from './render/HeroRigBuilder';
import { InstancedUnitRenderer } from './render/InstancedUnitRenderer';
import { SceneManager } from './render/SceneManager';
import { TowerMeshBuilder } from './render/TowerMeshBuilder';
import { VFXPool } from './render/VFXPool';
import { AudioEngine } from './systems/AudioEngine';
import { InputController } from './systems/InputController';
import { FloatingDamagePool } from './ui/FloatingDamagePool';
import { HudController } from './ui/HudController';
import { OverheadBars } from './ui/OverheadBars';
import { WorldBuilder } from './world/WorldBuilder';

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const worldOverlay = document.getElementById('world-overlay') as HTMLDivElement;
  const damageLayer = document.getElementById('damage-layer') as HTMLDivElement;
  const hudRoot = document.getElementById('hud-root') as HTMLDivElement;

  const sim = new Simulation();
  const sceneManager = new SceneManager(canvas);
  const world = new WorldBuilder(sceneManager.scene);
  const unitRenderer = new InstancedUnitRenderer(sceneManager.scene);
  const towerRenderer = new TowerMeshBuilder(sceneManager.scene, world.textures);
  const heroRenderer = new HeroRigBuilder(sceneManager.scene);
  const vfx = new VFXPool(sceneManager.scene);
  const cameraRig = new CameraRig(sceneManager.camera);
  const audio = new AudioEngine();
  const overheadBars = new OverheadBars(worldOverlay);
  const damagePool = new FloatingDamagePool(damageLayer);

  const presets: GraphicsPreset[] = ['high', 'medium', 'low'];
  const isTouchDevice =
    window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 860;

  const tryPlaceArmedTower = (x: number, z: number): boolean => {
    const bp = hud.getSelectedBlueprint();
    if (!bp) return false;
    const check = sim.lanes.checkTowerPlacement(0, x, z);
    if (!check.valid) {
      hud.pushToast(check.reason ?? 'Invalid placement spot.', 'danger');
      return true;
    }
    const cost = TOWER_CONFIG[bp].tiers[1].cost;
    const human = sim.store.getHuman();
    if (human.gold < cost) {
      hud.pushToast(`Need ${cost}g to build ${TOWER_CONFIG[bp].name}.`, 'danger');
      return true;
    }
    if (sim.buildTowerAt('p0', x, z, bp)) {
      if (sim.store.getHuman().gold < cost) {
        hud.setSelectedBlueprint(null);
      } else {
        hud.forceRefresh();
      }
    }
    return true;
  };

  const hud = new HudController(hudRoot, {
    onStartMatch: (heroId, difficulty) => {
      audio.unlock();
      audio.playCue('wave_horn');
      towerRenderer.clear();
      heroRenderer.clear();
      sim.startNewMatch({ humanHeroId: heroId, difficulty });
      cameraRig.recenterOnHero();
      hud.setSelectedTower(null);
      hud.setSelectedBlueprint(null);
      hud.pushToast(
        'Pick any Tower in the dock & place freely inside the winding bends so 1 tower covers multiple passes!',
        'info'
      );
    },
    onPlayAgain: () => {
      audio.unlock();
      towerRenderer.clear();
      heroRenderer.clear();
      sim.prepareLobby(sim.getConfig());
      hud.setSelectedTower(null);
      hud.setSelectedBlueprint(null);
    },
    onCallWaveEarly: () => {
      audio.unlock();
      sim.callNextWaveEarly();
    },
    onPeekLane: (laneIndex) => {
      cameraRig.peekLane(laneIndex);
      if (laneIndex !== 0) {
        hud.setSelectedBlueprint(null);
      }
      hud.forceRefresh();
    },
    onRecenter: () => {
      cameraRig.recenterOnHero();
      hud.forceRefresh();
    },
    onUpgradeTower: (towerId) => {
      audio.unlock();
      if (!sim.upgradeTowerById('p0', towerId)) {
        hud.pushToast('Not enough Gold to upgrade tower.', 'danger');
      }
    },
    onSellTower: (towerId) => {
      audio.unlock();
      sim.sellTowerById('p0', towerId);
    },
    onUpgradeHero: (branch) => {
      audio.unlock();
      sim.upgradeHero('p0', branch);
    },
    onRecruitSquad: (unitType) => {
      audio.unlock();
      sim.recruitSquad('p0', unitType);
    },
    onUpgradeSquad: (slotIndex) => {
      audio.unlock();
      sim.upgradeSquad('p0', slotIndex);
    },
    onHireMercenary: () => {
      audio.unlock();
      if (sim.hireMercenary('p0')) {
        hud.pushToast('Mercenary Captain deployed to your Rally Zone for this wave!', 'success');
      }
    },
    onSendMonster: (monsterId, mode, targetLane) => {
      audio.unlock();
      sim.sendMonster('p0', monsterId, mode, targetLane);
    },
    onCastSkill: (slot) => {
      input.queueSkill(slot);
    },
    onCycleGraphics: () => {
      const idx = (presets.indexOf(sceneManager.getGraphicsPreset()) + 1) % presets.length;
      const next = presets[idx]!;
      sceneManager.setGraphicsPreset(next);
      return next;
    },
    onToggleMute: () => {
      audio.unlock();
      return audio.toggleMute();
    },
    onTouchJoystick: (nx, nz) => {
      input.setTouchJoystick(nx, nz);
    },
    onTouchAttack: (held) => {
      input.setTouchAttack(held);
    },
    onConfirmTouchPlace: () => {
      if (sim.match.phase !== 'playing') return;
      tryPlaceArmedTower(input.cursorWorldX, input.cursorWorldZ);
    },
    onSelectBlueprint: (type) => {
      if (type !== null) {
        if (cameraRig.getPeekLane() !== null) {
          cameraRig.recenterOnHero();
        }
        // On touch devices, spawn the initial Ghost + Range Circle right near an inner bend pocket
        // so the player immediately sees it and can drag or tap "Place Here"
        if (isTouchDevice) {
          const hero = sim.heroes.getHeroByLane(0);
          input.isTouchPlacing = true;
          input.setGhostWorldPos((hero?.x ?? 0) + 5.5, (hero?.z ?? -70) - 6.0);
        }
      } else {
        input.isTouchPlacing = false;
      }
    },
  });

  if (isTouchDevice) {
    sceneManager.setGraphicsPreset('medium');
    hud.setGraphicsLabel('medium');
  }

  const input = new InputController(
    canvas,
    sceneManager.camera,
    world.groundPlane,
    {
      onGroundClick: (x, z) => {
        if (sim.match.phase !== 'playing') return false;
        const bp = hud.getSelectedBlueprint();

        // 1. Bloons TD-style free placement mode!
        if (bp) {
          return tryPlaceArmedTower(x, z);
        }

        // 2. Select an existing placed tower to inspect range / upgrade / sell
        const clickedTower = sim.lanes.getTowerAtPoint(0, x, z, 3.4);
        if (clickedTower) {
          hud.setSelectedTower(clickedTower.id);
          return true;
        }

        // 3. Clicking empty ground closes inspector and lets Hero attack toward cursor
        if (hud.getSelectedTower() !== null) {
          hud.setSelectedTower(null);
        }
        return false;
      },
      onTouchDragGhost: (x, z) => {
        input.setGhostWorldPos(x, z);
      },
      onCancelPlacement: () => {
        if (hud.getSelectedBlueprint() !== null) {
          hud.setSelectedBlueprint(null);
        } else if (hud.getSelectedTower() !== null) {
          hud.setSelectedTower(null);
        }
      },
      onRecenter: () => {
        cameraRig.recenterOnHero();
        hud.forceRefresh();
      },
      onPeekLane: (laneIndex) => {
        cameraRig.peekLane(laneIndex);
        if (laneIndex !== 0) {
          hud.setSelectedBlueprint(null);
        }
        hud.forceRefresh();
      },
      onSelectDockTab: (tab) => {
        hud.setActiveTab(tab);
      },
      onZoom: (delta) => {
        cameraRig.adjustZoom(delta);
      },
      onUserInteraction: () => {
        audio.unlock();
      },
    }
  );

  let lastTime = performance.now();
  let elapsed = 0;
  let fpsAccum = 0;
  let fpsFrames = 0;
  let currentFps = 60;

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const rawDt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    elapsed += rawDt;

    fpsAccum += rawDt;
    fpsFrames += 1;
    if (fpsAccum >= 0.4) {
      currentFps = fpsFrames / fpsAccum;
      fpsAccum = 0;
      fpsFrames = 0;
      hud.updateFps(
        currentFps,
        sceneManager.renderer.info.render.calls,
        sim.lanes.enemies.length
      );
    }

    // 1. Poll controls & advance fixed-timestep simulation
    const armedBp = sim.match.phase === 'playing' ? hud.getSelectedBlueprint() : null;
    input.updateMovementVector();
    input.updateHoverRaycast(armedBp !== null);
    const alpha = sim.advanceFrame(rawDt, input.state);

    // 2. Drain pure-core events into VFX, Audio, Camera Shake, and Floating Numbers
    const events = sim.drainEvents();
    for (const ev of events) {
      if (ev.cue) audio.playCue(ev.cue);

      if (ev.type === 'damage' || ev.type === 'gold' || ev.type === 'heal') {
        damagePool.spawn(ev.x, ev.y, ev.z, ev.text ?? '', ev.color ?? '#fff', !!ev.isCrit);
      } else if (ev.type === 'core_hit') {
        world.flashCore(ev.laneIndex);
        vfx.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex ?? 0xef4444, ev.radius ?? 4.5, true);
        if (ev.laneIndex === 0) {
          cameraRig.addTrauma(0.55);
          damagePool.spawn(ev.x, ev.y + 1.5, ev.z, ev.text ?? '-1 CORE', '#ff4d6d', true);
        }
      } else if (ev.type === 'tower_built' || ev.type === 'tower_upgraded') {
        vfx.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex ?? 0xffd166, 3.2, false);
      } else if (ev.type === 'tower_sold') {
        damagePool.spawn(ev.x, ev.y, ev.z, ev.text ?? '', '#ffd166', true);
      } else if (ev.type === 'hero_skill') {
        const isUlt = ev.skill === 'R';
        vfx.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex ?? 0x38bdf8, ev.radius ?? 5, isUlt);
        if (ev.laneIndex === 0 && isUlt) {
          cameraRig.addTrauma(0.42);
        }
      } else if (ev.type === 'vfx_burst') {
        vfx.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex ?? 0xf97316, ev.radius ?? 2.5, false);
      } else if (ev.type === 'send_incoming') {
        world.pulseRift(ev.laneIndex);
        vfx.spawnBurst(ev.x, ev.y, ev.z, 0xd946ef, 4.2, true);
        if (ev.laneIndex === 0) {
          hud.pushToast(
            `RIFT ALERT: ${ev.senderName} sent ${ev.monsterName} to your lane!`,
            'danger'
          );
        }
      } else if (ev.type === 'send_dispatched') {
        hud.pushToast(
          `Sent ${ev.monsterName} → Lane ${(ev.targetLane ?? 0) + 1} (+${ev.amount} income/w)`,
          'success'
        );
      } else if (ev.type === 'wave_clear' && ev.text) {
        hud.pushToast(ev.text, 'success');
      } else if (ev.type === 'wave_start' && ev.amount) {
        const isBoss = ev.amount % 5 === 0;
        hud.pushToast(
          isBoss
            ? `BOSS WAVE ${ev.amount} INCOMING!`
            : ev.amount >= 21
              ? `SUDDEN DEATH WAVE ${ev.amount}!`
              : `Wave ${ev.amount} has begun!`,
          isBoss || ev.amount >= 21 ? 'danger' : 'info'
        );
      } else if (ev.type === 'lane_eliminated') {
        vfx.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex ?? 0xef4444, 10, true);
        hud.pushToast(ev.text ?? 'A rival bastion has fallen!', 'info');
      } else if (ev.type === 'hero_death' || ev.type === 'hero_respawn') {
        vfx.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex ?? 0x34d399, 4.0, true);
      }
    }

    // 3. Sync 3D renderers & Bloons TD placement ghost + range circles
    const participants = sim.store.getAll();
    const coreRatios = participants.map((p) => (p.alive ? p.coreHp / p.maxCoreHp : 0));

    world.update(elapsed, rawDt, coreRatios);
    towerRenderer.sync(sim.lanes.towers, elapsed);

    if (armedBp && input.cursorOnGround && cameraRig.getPeekLane() === null) {
      const check = sim.lanes.checkTowerPlacement(0, input.cursorWorldX, input.cursorWorldZ);
      const canAfford = sim.store.getHuman().gold >= TOWER_CONFIG[armedBp].tiers[1].cost;
      towerRenderer.updatePlacementGhost(
        input.cursorWorldX,
        input.cursorWorldZ,
        armedBp,
        check.valid,
        canAfford
      );
    } else {
      towerRenderer.updatePlacementGhost(0, 0, null, false, false);
    }

    const selTowerId = hud.getSelectedTower();
    const selTower =
      selTowerId !== null && sim.match.phase === 'playing'
        ? sim.lanes.getTowerById(selTowerId)
        : undefined;
    towerRenderer.updateSelectedTowerRange(selTower);

    heroRenderer.sync(sim.heroes.heroes, alpha, elapsed);
    unitRenderer.sync(sim.lanes.enemies, sim.lanes.minions, sim.lanes.projectiles, alpha, elapsed);
    vfx.update(rawDt);

    // 4. Update Camera Rig
    const humanHero = sim.heroes.getHeroByLane(0)!;
    const hx = lerp(humanHero.prevX, humanHero.x, alpha);
    const hz = lerp(humanHero.prevZ, humanHero.z, alpha);
    cameraRig.update(rawDt, elapsed, hx, hz, sim.match.phase === 'lobby');

    // 5. Render WebGL + EffectComposer
    sceneManager.render(elapsed);

    // 6. Update projected DOM overlays & HUD
    const focusedLane = cameraRig.getPeekLane() ?? 0;
    overheadBars.update(
      sceneManager.camera,
      participants,
      sim.heroes.heroes,
      sim.lanes.enemies,
      focusedLane,
      alpha,
      sim.match.phase === 'playing'
    );
    damagePool.update(rawDt, sceneManager.camera);
    hud.update(sim, cameraRig.getPeekLane());
  }

  requestAnimationFrame(frame);
}

bootstrap();
