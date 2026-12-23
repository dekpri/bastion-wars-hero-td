import * as THREE from 'three';
import { lerp } from '../core/CombatMath';
import { WAVE_ENEMY_STATS } from '../core/configs/balanceConfig';
import { SEND_CONFIG } from '../core/configs/sendConfig';
import { MERCENARY_CAPTAIN_CONFIG, SQUAD_CONFIG } from '../core/configs/squadConfig';
import type { EnemyEntity, MinionEntity, ProjectileEntity } from '../core/types';

const MAX_ENEMIES = 640;
const MAX_MINIONS = 128;
const MAX_PROJECTILES = 360;

/**
 * High-performance InstancedMesh renderer for all wave enemies, rival-sent monsters,
 * minion squads, Mercenary Captains, and projectiles across all 8 lanes.
 */
export class InstancedUnitRenderer {
  private readonly enemyBodyMesh: THREE.InstancedMesh;
  private readonly enemyHeadMesh: THREE.InstancedMesh;
  private readonly enemyCrownMesh: THREE.InstancedMesh;

  private readonly minionBodyMesh: THREE.InstancedMesh;
  private readonly minionShieldMesh: THREE.InstancedMesh;

  private readonly projectileMesh: THREE.InstancedMesh;

  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    // 1. Enemy torso + head + boss/sent crest (matte painterly fantasy materials)
    const enemyBodyGeo = new THREE.CapsuleGeometry(0.55, 0.85, 4, 8);
    const enemyBodyMat = new THREE.MeshStandardMaterial({
      roughness: 0.84,
      metalness: 0.08,
    });
    this.enemyBodyMesh = new THREE.InstancedMesh(enemyBodyGeo, enemyBodyMat, MAX_ENEMIES);
    this.enemyBodyMesh.castShadow = true;
    this.enemyBodyMesh.receiveShadow = true;
    this.enemyBodyMesh.count = 0;
    this.enemyBodyMesh.frustumCulled = false;
    scene.add(this.enemyBodyMesh);

    const enemyHeadGeo = new THREE.OctahedronGeometry(0.45, 0);
    const enemyHeadMat = new THREE.MeshStandardMaterial({
      roughness: 0.78,
      metalness: 0.12,
    });
    this.enemyHeadMesh = new THREE.InstancedMesh(enemyHeadGeo, enemyHeadMat, MAX_ENEMIES);
    this.enemyHeadMesh.count = 0;
    this.enemyHeadMesh.frustumCulled = false;
    scene.add(this.enemyHeadMesh);

    const crownGeo = new THREE.TorusGeometry(0.65, 0.11, 6, 12);
    crownGeo.rotateX(Math.PI / 2);
    const crownMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.enemyCrownMesh = new THREE.InstancedMesh(crownGeo, crownMat, MAX_ENEMIES);
    this.enemyCrownMesh.count = 0;
    this.enemyCrownMesh.frustumCulled = false;
    scene.add(this.enemyCrownMesh);

    // 2. Minion Squads + Mercenary Captains (matte tunics + forged iron/bronze shields)
    const minionBodyGeo = new THREE.CylinderGeometry(0.42, 0.58, 1.35, 8);
    const minionBodyMat = new THREE.MeshStandardMaterial({
      roughness: 0.82,
      metalness: 0.1,
    });
    this.minionBodyMesh = new THREE.InstancedMesh(minionBodyGeo, minionBodyMat, MAX_MINIONS);
    this.minionBodyMesh.castShadow = true;
    this.minionBodyMesh.receiveShadow = true;
    this.minionBodyMesh.count = 0;
    this.minionBodyMesh.frustumCulled = false;
    scene.add(this.minionBodyMesh);

    const shieldGeo = new THREE.BoxGeometry(0.85, 0.95, 0.18);
    const shieldMat = new THREE.MeshStandardMaterial({
      roughness: 0.48,
      metalness: 0.58,
    });
    this.minionShieldMesh = new THREE.InstancedMesh(shieldGeo, shieldMat, MAX_MINIONS);
    this.minionShieldMesh.count = 0;
    this.minionShieldMesh.frustumCulled = false;
    scene.add(this.minionShieldMesh);

    // 3. Projectiles (crisp bolts, iron mortar shells, frost shards, fire orbs)
    const projGeo = new THREE.OctahedronGeometry(0.46, 1);
    const projMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x3a2a14,
      emissiveIntensity: 0.4,
      roughness: 0.42,
      metalness: 0.35,
    });
    this.projectileMesh = new THREE.InstancedMesh(projGeo, projMat, MAX_PROJECTILES);
    this.projectileMesh.count = 0;
    this.projectileMesh.frustumCulled = false;
    scene.add(this.projectileMesh);
  }

  public sync(
    enemies: EnemyEntity[],
    minions: MinionEntity[],
    projectiles: ProjectileEntity[],
    alpha: number,
    time: number
  ): void {
    // --- Sync Enemies ---
    let eCount = 0;
    let cCount = 0;
    for (let i = 0; i < enemies.length && eCount < MAX_ENEMIES; i++) {
      const e = enemies[i]!;
      if (e.dead) continue;

      const x = lerp(e.prevX, e.x, alpha);
      const z = lerp(e.prevZ, e.z, alpha);
      const bob = Math.abs(Math.sin(time * 7.5 + e.id)) * 0.22 * e.scale;
      const s = e.scale;

      // Body
      this.dummy.position.set(x, 0.95 * s + bob, z);
      this.dummy.rotation.set(0, e.yaw, 0);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.enemyBodyMesh.setMatrixAt(eCount, this.dummy.matrix);

      // Head
      this.dummy.position.set(x, 1.85 * s + bob * 1.15, z);
      this.dummy.rotation.set(0, e.yaw + (e.stunTimer > 0 ? time * 8 : 0), 0);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.enemyHeadMesh.setMatrixAt(eCount, this.dummy.matrix);

      // Color resolution (hit flash / slow chill / base faction)
      const baseHex = this.getEnemyPrimaryColor(e);
      const accentHex = this.getEnemyAccentColor(e);
      this.color.setHex(baseHex);
      if (e.slowTimer > 0) {
        this.color.lerp(new THREE.Color(0x38bdf8), 0.45);
      }
      if (e.hitFlash > 0) {
        this.color.lerp(new THREE.Color(0xffffff), e.hitFlash * 0.75);
      }
      this.enemyBodyMesh.setColorAt(eCount, this.color);

      this.color.setHex(accentHex);
      if (e.markTimer > 0) {
        this.color.setHex(0x2dd4bf);
      }
      this.enemyHeadMesh.setColorAt(eCount, this.color);

      // Rift-sent purple halo or Boss golden ring
      if (e.isSent || e.isBoss || e.markTimer > 0) {
        this.dummy.position.set(x, 0.32, z);
        this.dummy.rotation.set(0, time * 2.5, 0);
        const rs = s * (e.isBoss ? 1.55 : 1.15);
        this.dummy.scale.set(rs, rs, rs);
        this.dummy.updateMatrix();
        this.enemyCrownMesh.setMatrixAt(cCount, this.dummy.matrix);
        this.color.setHex(
          e.markTimer > 0 ? 0x2dd4bf : e.isBoss ? 0xfacc15 : 0xd946ef
        );
        this.enemyCrownMesh.setColorAt(cCount, this.color);
        cCount++;
      }

      eCount++;
    }
    this.enemyBodyMesh.count = eCount;
    this.enemyHeadMesh.count = eCount;
    this.enemyCrownMesh.count = cCount;
    this.enemyBodyMesh.instanceMatrix.needsUpdate = true;
    this.enemyHeadMesh.instanceMatrix.needsUpdate = true;
    this.enemyCrownMesh.instanceMatrix.needsUpdate = true;
    if (this.enemyBodyMesh.instanceColor) this.enemyBodyMesh.instanceColor.needsUpdate = true;
    if (this.enemyHeadMesh.instanceColor) this.enemyHeadMesh.instanceColor.needsUpdate = true;
    if (this.enemyCrownMesh.instanceColor) this.enemyCrownMesh.instanceColor.needsUpdate = true;

    // --- Sync Minions ---
    let mCount = 0;
    for (let i = 0; i < minions.length && mCount < MAX_MINIONS; i++) {
      const m = minions[i]!;
      if (m.dead) continue;

      const x = lerp(m.prevX, m.x, alpha);
      const z = lerp(m.prevZ, m.z, alpha);
      const scale = m.isMercenary ? 1.45 : 0.85 + (m.tier - 1) * 0.16;
      const bob = Math.abs(Math.sin(time * 6 + m.id)) * 0.12;

      this.dummy.position.set(x, 0.72 * scale + bob, z);
      this.dummy.rotation.set(0, m.yaw, 0);
      this.dummy.scale.set(scale, scale, scale);
      this.dummy.updateMatrix();
      this.minionBodyMesh.setMatrixAt(mCount, this.dummy.matrix);

      // Shield / weapon prop in front
      const fx = Math.sin(m.yaw) * 0.62 * scale;
      const fz = Math.cos(m.yaw) * 0.62 * scale;
      this.dummy.position.set(x + fx, 0.85 * scale + bob, z + fz);
      this.dummy.rotation.set(0, m.yaw, 0);
      if (m.unitType === 'crossbowman') {
        this.dummy.scale.set(0.7 * scale, 0.3 * scale, 1.3 * scale);
      } else if (m.unitType === 'field_cleric') {
        this.dummy.scale.set(0.28 * scale, 1.5 * scale, 0.28 * scale);
      } else {
        this.dummy.scale.set(scale, scale, scale);
      }
      this.dummy.updateMatrix();
      this.minionShieldMesh.setMatrixAt(mCount, this.dummy.matrix);

      const primary =
        m.unitType === 'mercenary_captain'
          ? MERCENARY_CAPTAIN_CONFIG.colorHex
          : SQUAD_CONFIG[m.unitType].colorHex;
      const accent =
        m.unitType === 'mercenary_captain'
          ? MERCENARY_CAPTAIN_CONFIG.accentHex
          : SQUAD_CONFIG[m.unitType].accentHex;

      this.color.setHex(primary);
      if (m.hitFlash > 0) this.color.lerp(new THREE.Color(0xffffff), m.hitFlash * 0.7);
      this.minionBodyMesh.setColorAt(mCount, this.color);

      this.color.setHex(accent);
      this.minionShieldMesh.setColorAt(mCount, this.color);
      mCount++;
    }
    this.minionBodyMesh.count = mCount;
    this.minionShieldMesh.count = mCount;
    this.minionBodyMesh.instanceMatrix.needsUpdate = true;
    this.minionShieldMesh.instanceMatrix.needsUpdate = true;
    if (this.minionBodyMesh.instanceColor) this.minionBodyMesh.instanceColor.needsUpdate = true;
    if (this.minionShieldMesh.instanceColor) this.minionShieldMesh.instanceColor.needsUpdate = true;

    // --- Sync Projectiles ---
    let pCount = 0;
    for (let i = 0; i < projectiles.length && pCount < MAX_PROJECTILES; i++) {
      const p = projectiles[i]!;
      if (p.done) continue;
      const x = lerp(p.prevX, p.x, alpha);
      const y = lerp(p.prevY, p.y, alpha);
      const z = lerp(p.prevZ, p.z, alpha);

      this.dummy.position.set(x, y, z);
      const yaw = Math.atan2(p.targetX - p.startX, p.targetZ - p.startZ);
      this.dummy.rotation.set(0, yaw, 0);
      if (p.kind === 'ballista_bolt' || p.kind === 'crossbow_bolt') {
        this.dummy.scale.set(p.radius * 0.7, p.radius * 0.7, p.radius * 3.4);
      } else {
        this.dummy.scale.set(p.radius * 1.4, p.radius * 1.4, p.radius * 1.4);
      }
      this.dummy.updateMatrix();
      this.projectileMesh.setMatrixAt(pCount, this.dummy.matrix);
      this.color.setHex(p.colorHex);
      this.projectileMesh.setColorAt(pCount, this.color);
      pCount++;
    }
    this.projectileMesh.count = pCount;
    this.projectileMesh.instanceMatrix.needsUpdate = true;
    if (this.projectileMesh.instanceColor) this.projectileMesh.instanceColor.needsUpdate = true;
  }

  private getEnemyPrimaryColor(e: EnemyEntity): number {
    if (e.kind in SEND_CONFIG) {
      return SEND_CONFIG[e.kind as keyof typeof SEND_CONFIG].colorHex;
    }
    return WAVE_ENEMY_STATS[e.kind as keyof typeof WAVE_ENEMY_STATS]?.colorHex ?? 0xc24a38;
  }

  private getEnemyAccentColor(e: EnemyEntity): number {
    if (e.kind in SEND_CONFIG) {
      return SEND_CONFIG[e.kind as keyof typeof SEND_CONFIG].accentHex;
    }
    return WAVE_ENEMY_STATS[e.kind as keyof typeof WAVE_ENEMY_STATS]?.accentHex ?? 0xff8c5a;
  }
}
