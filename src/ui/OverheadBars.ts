import * as THREE from 'three';
import { buildCorePoint, lerp } from '../core/CombatMath';
import type { EnemyEntity, HeroEntity, ParticipantState } from '../core/types';

interface PooledBar {
  el: HTMLDivElement;
  fill: HTMLDivElement;
  shieldFill: HTMLDivElement;
  label: HTMLDivElement;
}

/**
 * GPU-friendly DOM translate3d projected overhead bars for Heroes, Bastion Cores,
 * Rival lane banners, and Boss / damaged enemies in the active camera view.
 */
export class OverheadBars {
  private readonly container: HTMLElement;
  private readonly pool: PooledBar[] = [];
  private readonly projVec = new THREE.Vector3();

  constructor(container: HTMLElement) {
    this.container = container;
    for (let i = 0; i < 64; i++) {
      const el = document.createElement('div');
      el.className = 'oh-bar';
      el.style.display = 'none';

      const label = document.createElement('div');
      label.className = 'oh-label';
      const track = document.createElement('div');
      track.className = 'oh-track';
      const fill = document.createElement('div');
      fill.className = 'oh-fill';
      const shieldFill = document.createElement('div');
      shieldFill.className = 'oh-shield';
      track.append(fill, shieldFill);
      el.append(label, track);

      this.container.appendChild(el);
      this.pool.push({ el, fill, shieldFill, label });
    }
  }

  public update(
    camera: THREE.PerspectiveCamera,
    participants: ParticipantState[],
    heroes: HeroEntity[],
    enemies: EnemyEntity[],
    focusedLane: number,
    alpha: number,
    visible: boolean
  ): void {
    let used = 0;
    const width = window.innerWidth;
    const height = window.innerHeight;

    const place = (
      wx: number,
      wy: number,
      wz: number,
      ratio: number,
      shieldRatio: number,
      labelText: string,
      colorCss: string,
      variant: 'core' | 'hero' | 'boss' | 'enemy'
    ): void => {
      if (used >= this.pool.length) return;
      this.projVec.set(wx, wy, wz);
      this.projVec.project(camera);
      if (this.projVec.z > 1 || this.projVec.z < -1) return;

      const sx = (this.projVec.x * 0.5 + 0.5) * width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * height;
      if (sx < -80 || sx > width + 80 || sy < -40 || sy > height + 40) return;

      const bar = this.pool[used++]!;
      bar.el.style.display = 'block';
      bar.el.className = `oh-bar oh-${variant}`;
      bar.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      bar.fill.style.width = `${Math.max(0, Math.min(100, ratio * 100)).toFixed(1)}%`;
      bar.fill.style.background = colorCss;
      bar.shieldFill.style.width = `${Math.max(0, Math.min(100, shieldRatio * 100)).toFixed(1)}%`;
      bar.label.textContent = labelText;
      bar.label.style.display = labelText ? 'block' : 'none';
    };

    if (visible) {
      // 1. Bastion Core Crystal HP + Rival Name Tags
      for (const p of participants) {
        const corePt = buildCorePoint(p.laneIndex);
        const tag = p.alive
          ? `${p.isHuman ? 'YOUR CORE' : p.name} · ${p.coreHp}/${p.maxCoreHp}`
          : `${p.name} (OUT)`;
        place(
          corePt.x,
          8.6,
          corePt.z,
          p.coreHp / p.maxCoreHp,
          0,
          tag,
          p.alive ? p.faction.cssColor : '#64748b',
          'core'
        );
      }

      // 2. Living Heroes
      for (const h of heroes) {
        if (!h.alive) continue;
        const owner = participants[h.laneIndex];
        if (!owner || !owner.alive) continue;
        const hx = lerp(h.prevX, h.x, alpha);
        const hz = lerp(h.prevZ, h.z, alpha);
        place(
          hx,
          4.2,
          hz,
          h.hp / h.maxHp,
          h.shield / h.maxHp,
          owner.isHuman ? `HERO (${Math.ceil(h.hp)})` : owner.name.split(' ')[0] ?? 'BOT',
          owner.isHuman ? '#5ca653' : owner.faction.cssColor,
          'hero'
        );
      }

      // 3. Bosses & damaged/sent enemies in focused lane
      for (const e of enemies) {
        if (e.dead || e.laneIndex !== focusedLane) continue;
        if (!e.isBoss && !e.isSent && e.hp >= e.maxHp * 0.98) continue;
        const ex = lerp(e.prevX, e.x, alpha);
        const ez = lerp(e.prevZ, e.z, alpha);
        place(
          ex,
          2.6 * e.scale + 0.8,
          ez,
          e.hp / e.maxHp,
          0,
          e.isBoss ? 'BOSS' : e.isSent ? 'RIFT' : '',
          e.isBoss ? '#e5b94c' : e.isSent ? '#a8557a' : '#c94638',
          e.isBoss ? 'boss' : 'enemy'
        );
      }
    }

    for (let i = used; i < this.pool.length; i++) {
      this.pool[i]!.el.style.display = 'none';
    }
  }
}
