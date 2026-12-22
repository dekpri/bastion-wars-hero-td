import * as THREE from 'three';

interface FloatingItem {
  el: HTMLDivElement;
  active: boolean;
  wx: number;
  wy: number;
  wz: number;
  age: number;
  duration: number;
  driftX: number;
}

/**
 * Pooled GPU-accelerated translate3d floating combat numbers for Damage, Crits,
 * Gold bounties (+12g), Heals (+55), and Core damage alerts.
 */
export class FloatingDamagePool {
  private readonly items: FloatingItem[] = [];
  private readonly projVec = new THREE.Vector3();

  constructor(container: HTMLElement) {
    for (let i = 0; i < 48; i++) {
      const el = document.createElement('div');
      el.className = 'flt-num';
      el.style.display = 'none';
      container.appendChild(el);
      this.items.push({
        el,
        active: false,
        wx: 0,
        wy: 0,
        wz: 0,
        age: 0,
        duration: 0.85,
        driftX: 0,
      });
    }
  }

  public spawn(
    wx: number,
    wy: number,
    wz: number,
    text: string,
    color: string,
    isBig = false
  ): void {
    const item = this.items.find((it) => !it.active) ?? this.items[0]!;
    item.active = true;
    item.wx = wx;
    item.wy = wy;
    item.wz = wz;
    item.age = 0;
    item.duration = isBig ? 1.1 : 0.8;
    item.driftX = (Math.random() - 0.5) * 28;
    item.el.textContent = text;
    item.el.style.color = color;
    item.el.className = isBig ? 'flt-num flt-big' : 'flt-num';
    item.el.style.display = 'block';
    item.el.style.opacity = '1';
  }

  public update(dt: number, camera: THREE.PerspectiveCamera): void {
    const width = window.innerWidth;
    const height = window.innerHeight;

    for (const item of this.items) {
      if (!item.active) continue;
      item.age += dt;
      const t = item.age / item.duration;
      if (t >= 1) {
        item.active = false;
        item.el.style.display = 'none';
        continue;
      }

      this.projVec.set(item.wx, item.wy + t * 2.6, item.wz);
      this.projVec.project(camera);
      if (this.projVec.z > 1 || this.projVec.z < -1) {
        item.el.style.opacity = '0';
        continue;
      }

      const sx = (this.projVec.x * 0.5 + 0.5) * width + item.driftX * t;
      const sy = (-this.projVec.y * 0.5 + 0.5) * height - t * 26;
      const scale = t < 0.18 ? 0.8 + (t / 0.18) * 0.35 : 1.15 - (t - 0.18) * 0.25;

      item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(2)})`;
      item.el.style.opacity = `${Math.max(0, 1 - Math.pow(t, 2.2)).toFixed(2)}`;
    }
  }
}
