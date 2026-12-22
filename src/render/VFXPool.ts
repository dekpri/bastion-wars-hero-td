import * as THREE from 'three';

interface RingBurst {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  duration: number;
  maxScale: number;
}

interface SphereBurst {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  duration: number;
  maxScale: number;
}

interface PillarBurst {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  duration: number;
  radius: number;
}

/**
 * Zero-allocation object-pooled 3D VFX system for shockwaves, explosions,
 * frost shatters, tower builds, rift arrivals, and hero ultimates.
 */
export class VFXPool {
  private readonly rings: RingBurst[] = [];
  private readonly spheres: SphereBurst[] = [];
  private readonly pillars: PillarBurst[] = [];

  constructor(scene: THREE.Scene) {
    const ringGeo = new THREE.RingGeometry(0.58, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 64; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.rings.push({ mesh, mat, active: false, age: 0, duration: 0.5, maxScale: 4 });
    }

    const sphereGeo = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.spheres.push({ mesh, mat, active: false, age: 0, duration: 0.4, maxScale: 2.5 });
    }

    const pillarGeo = new THREE.CylinderGeometry(1, 1, 18, 16, 1, true);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(pillarGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.pillars.push({ mesh, mat, active: false, age: 0, duration: 0.65, radius: 4 });
    }
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    radius = 3.0,
    withPillar = false
  ): void {
    // 1. Expanding ground shockwave ring
    const ring = this.rings.find((r) => !r.active) ?? this.rings[0]!;
    ring.active = true;
    ring.age = 0;
    ring.duration = Math.min(0.75, 0.35 + radius * 0.04);
    ring.maxScale = Math.max(1.4, radius);
    ring.mat.color.setHex(colorHex);
    ring.mat.opacity = 0.9;
    ring.mesh.position.set(x, 0.35, z);
    ring.mesh.scale.setScalar(0.35);
    ring.mesh.visible = true;

    // 2. Energy flash sphere
    const sph = this.spheres.find((s) => !s.active) ?? this.spheres[0]!;
    sph.active = true;
    sph.age = 0;
    sph.duration = 0.32;
    sph.maxScale = Math.max(0.9, radius * 0.48);
    sph.mat.color.setHex(colorHex);
    sph.mat.opacity = 0.85;
    sph.mesh.position.set(x, Math.max(0.8, y), z);
    sph.mesh.scale.setScalar(0.25);
    sph.mesh.visible = true;

    // 3. Optional vertical arcane pillar (Ultimates, Rift arrivals, Core hits)
    if (withPillar) {
      const pil = this.pillars.find((p) => !p.active) ?? this.pillars[0]!;
      pil.active = true;
      pil.age = 0;
      pil.duration = 0.6;
      pil.radius = Math.max(1.8, radius * 0.45);
      pil.mat.color.setHex(colorHex);
      pil.mat.opacity = 0.72;
      pil.mesh.position.set(x, 9, z);
      pil.mesh.scale.set(pil.radius, 1, pil.radius);
      pil.mesh.visible = true;
    }
  }

  public update(dt: number): void {
    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      const t = r.age / r.duration;
      if (t >= 1) {
        r.active = false;
        r.mesh.visible = false;
      } else {
        const eased = 1 - Math.pow(1 - t, 3);
        r.mesh.scale.setScalar(0.35 + eased * r.maxScale);
        r.mat.opacity = (1 - t) * 0.88;
      }
    }

    for (const s of this.spheres) {
      if (!s.active) continue;
      s.age += dt;
      const t = s.age / s.duration;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const eased = 1 - Math.pow(1 - t, 2);
        s.mesh.scale.setScalar(0.25 + eased * s.maxScale);
        s.mat.opacity = (1 - t) * 0.75;
      }
    }

    for (const p of this.pillars) {
      if (!p.active) continue;
      p.age += dt;
      const t = p.age / p.duration;
      if (t >= 1) {
        p.active = false;
        p.mesh.visible = false;
      } else {
        const shrink = 1 - t * 0.7;
        p.mesh.scale.set(p.radius * shrink, 1, p.radius * shrink);
        p.mat.opacity = (1 - t) * 0.65;
      }
    }
  }
}
