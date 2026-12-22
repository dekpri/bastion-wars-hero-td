import * as THREE from 'three';
import { TOWER_CONFIG } from '../core/configs/towerConfig';
import type { TowerEntity, TowerTypeId } from '../core/types';
import { createAuraRingMaterial } from '../world/shaders';
import type { ProceduralTextureSet } from '../world/textures';

interface TowerVisualInstance {
  id: number;
  type: TowerTypeId;
  tier: 1 | 2 | 3;
  root: THREE.Group;
  turret: THREE.Group;
  crystal?: THREE.Mesh;
  auraMat?: THREE.ShaderMaterial;
  auraMesh?: THREE.Mesh;
}

/**
 * Builds distinct stylized 3D meshes for all 4 Tower Types across Tiers 1-3:
 * - Ballista Spire: Twin-arm rotating crossbow turret on stone spire
 * - Mortar Keep: Heavy armored bastion with elevating alchemical mortar barrel
 * - Frost Obelisk: Floating cryo-crystal spire with orbiting frost shards
 * - War Banner Shrine: Golden heraldic standard + custom GLSL Aura Ring shader
 */
export class TowerMeshBuilder {
  private readonly scene: THREE.Scene;
  private readonly visuals = new Map<number, TowerVisualInstance>();
  private readonly stoneMat: THREE.MeshStandardMaterial;
  private readonly brassMat: THREE.MeshStandardMaterial;
  private readonly darkMetalMat: THREE.MeshStandardMaterial;

  // Bloons TD-style live placement ghost & range rings
  private readonly ghostGroup = new THREE.Group();
  private readonly ghostFootprintMat: THREE.MeshBasicMaterial;
  private readonly ghostRangeFillMat: THREE.MeshBasicMaterial;
  private readonly ghostRangeBorderMat: THREE.MeshBasicMaterial;
  private readonly ghostBodyMat: THREE.MeshBasicMaterial;
  private readonly ghostRangeFill: THREE.Mesh;
  private readonly ghostRangeBorder: THREE.Mesh;

  private readonly selectedRingGroup = new THREE.Group();
  private readonly selectedRangeFill: THREE.Mesh;
  private readonly selectedRangeBorder: THREE.Mesh;

  constructor(scene: THREE.Scene, textures: ProceduralTextureSet) {
    this.scene = scene;
    this.stoneMat = new THREE.MeshStandardMaterial({
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.2,
      roughness: 0.78,
      metalness: 0.16,
    });
    this.brassMat = new THREE.MeshStandardMaterial({
      map: textures.brassAlbedo,
      roughnessMap: textures.brassRoughness,
      roughness: 0.3,
      metalness: 0.85,
    });
    this.darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x2a3142,
      roughness: 0.45,
      metalness: 0.72,
    });

    // Build Bloons TD placement ghost hologram + footprint + range circle
    this.ghostFootprintMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ghostRangeFillMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ghostRangeBorderMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ghostBodyMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.55,
      wireframe: false,
    });

    const footprint = new THREE.Mesh(
      new THREE.CircleGeometry(1.95, 24),
      this.ghostFootprintMat
    );
    footprint.rotation.x = -Math.PI / 2;
    footprint.position.y = 0.28;

    const ghostTowerBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.85, 1.4, 8),
      this.ghostBodyMat
    );
    ghostTowerBase.position.y = 0.95;
    const ghostTowerTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 1.25, 2.2, 8),
      this.ghostBodyMat
    );
    ghostTowerTop.position.y = 2.6;

    this.ghostRangeFill = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48),
      this.ghostRangeFillMat
    );
    this.ghostRangeFill.rotation.x = -Math.PI / 2;
    this.ghostRangeFill.position.y = 0.3;

    this.ghostRangeBorder = new THREE.Mesh(
      new THREE.RingGeometry(0.975, 1.0, 64),
      this.ghostRangeBorderMat
    );
    this.ghostRangeBorder.rotation.x = -Math.PI / 2;
    this.ghostRangeBorder.position.y = 0.32;

    this.ghostGroup.add(
      footprint,
      ghostTowerBase,
      ghostTowerTop,
      this.ghostRangeFill,
      this.ghostRangeBorder
    );
    this.ghostGroup.visible = false;
    scene.add(this.ghostGroup);

    // Selected placed tower range indicator
    this.selectedRangeFill = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.selectedRangeFill.rotation.x = -Math.PI / 2;
    this.selectedRangeFill.position.y = 0.31;

    this.selectedRangeBorder = new THREE.Mesh(
      new THREE.RingGeometry(0.975, 1.0, 64),
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.selectedRangeBorder.rotation.x = -Math.PI / 2;
    this.selectedRangeBorder.position.y = 0.33;

    this.selectedRingGroup.add(this.selectedRangeFill, this.selectedRangeBorder);
    this.selectedRingGroup.visible = false;
    scene.add(this.selectedRingGroup);
  }

  public updatePlacementGhost(
    x: number,
    z: number,
    type: TowerTypeId | null,
    valid: boolean,
    canAfford: boolean
  ): void {
    if (!type) {
      this.ghostGroup.visible = false;
      return;
    }
    const range = TOWER_CONFIG[type].tiers[1].range;
    const ok = valid && canAfford;
    const color = ok ? 0x34d399 : 0xf43f5e;
    const fillCol = ok ? (type === 'banner' ? 0xfacc15 : 0x38bdf8) : 0xf43f5e;

    this.ghostGroup.visible = true;
    this.ghostGroup.position.set(x, 0, z);
    this.ghostRangeFill.scale.setScalar(range);
    this.ghostRangeBorder.scale.setScalar(range);
    this.ghostFootprintMat.color.setHex(color);
    this.ghostBodyMat.color.setHex(color);
    this.ghostRangeBorderMat.color.setHex(color);
    this.ghostRangeFillMat.color.setHex(fillCol);
  }

  public updateSelectedTowerRange(tower: TowerEntity | undefined): void {
    if (!tower) {
      this.selectedRingGroup.visible = false;
      return;
    }
    const range = TOWER_CONFIG[tower.type].tiers[tower.tier].range;
    this.selectedRingGroup.visible = true;
    this.selectedRingGroup.position.set(tower.x, 0, tower.z);
    this.selectedRangeFill.scale.setScalar(range);
    this.selectedRangeBorder.scale.setScalar(range);
  }

  public sync(towers: TowerEntity[], time: number): void {
    const activeIds = new Set<number>();

    for (const tower of towers) {
      activeIds.add(tower.id);
      let vis = this.visuals.get(tower.id);

      if (!vis || vis.tier !== tower.tier || vis.type !== tower.type) {
        if (vis) {
          this.scene.remove(vis.root);
          vis.auraMat?.dispose();
        }
        vis = this.createTowerMesh(tower);
        this.visuals.set(tower.id, vis);
        this.scene.add(vis.root);
      }

      vis.root.position.set(tower.x, 0.05, tower.z);

      // Turret tracking & subtle recoil on fire
      if (tower.type === 'ballista' || tower.type === 'mortar') {
        vis.turret.rotation.y = tower.aimYaw;
        const sinceFire = Math.max(0, time - tower.lastFireTime);
        const recoil = sinceFire < 0.2 ? Math.sin((sinceFire / 0.2) * Math.PI) * 0.45 : 0;
        vis.turret.position.z = -Math.cos(tower.aimYaw) * recoil * 0.1;
        vis.turret.scale.setScalar(1 + recoil * 0.08);
      } else if (tower.type === 'frost' && vis.crystal) {
        vis.crystal.rotation.y = time * 1.4 + tower.id;
        vis.crystal.position.y = 4.6 + Math.sin(time * 2.8 + tower.id) * 0.35;
        vis.turret.rotation.y = -time * 0.9;
      } else if (tower.type === 'banner') {
        vis.turret.rotation.y = Math.sin(time * 1.5 + tower.id) * 0.14;
        if (vis.auraMat && vis.auraMat.uniforms.uTime) {
          vis.auraMat.uniforms.uTime.value = time;
        }
      }
    }

    // Remove visuals for sold towers
    for (const [id, vis] of this.visuals) {
      if (!activeIds.has(id)) {
        this.scene.remove(vis.root);
        vis.auraMat?.dispose();
        this.visuals.delete(id);
      }
    }
  }

  public clear(): void {
    for (const vis of this.visuals.values()) {
      this.scene.remove(vis.root);
      vis.auraMat?.dispose();
    }
    this.visuals.clear();
  }

  private createTowerMesh(tower: TowerEntity): TowerVisualInstance {
    const cfg = TOWER_CONFIG[tower.type];
    const stats = cfg.tiers[tower.tier];
    const root = new THREE.Group();
    const turret = new THREE.Group();
    const tierScale = 1 + (tower.tier - 1) * 0.14;

    const accentMat = new THREE.MeshStandardMaterial({
      color: cfg.colorHex,
      emissive: cfg.accentHex,
      emissiveIntensity: 0.7 + tower.tier * 0.35,
      roughness: 0.25,
      metalness: 0.55,
    });

    // Shared octagonal fortified base
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.9 * tierScale, 2.35 * tierScale, 1.35, 8),
      this.stoneMat
    );
    plinth.position.y = 0.68;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    root.add(plinth);

    // Tier indicator chevrons / golden rings around base
    for (let t = 0; t < tower.tier; t++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry((2.1 - t * 0.18) * tierScale, 0.09, 6, 20),
        this.brassMat
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.45 + t * 0.42;
      root.add(ring);
    }

    let crystal: THREE.Mesh | undefined;
    let auraMat: THREE.ShaderMaterial | undefined;
    let auraMesh: THREE.Mesh | undefined;

    if (tower.type === 'ballista') {
      const column = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15 * tierScale, 1.55 * tierScale, 2.4, 8),
        this.stoneMat
      );
      column.position.y = 2.4;
      column.castShadow = true;
      root.add(column);

      turret.position.y = 3.85;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.6, 2.8), this.darkMetalMat);
      body.castShadow = true;
      const bowLeft = new THREE.Mesh(new THREE.BoxGeometry(2.4 * tierScale, 0.24, 0.32), this.brassMat);
      bowLeft.position.set(0, 0.15, 0.85);
      bowLeft.rotation.y = 0.15;
      const boltRail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 2.9), accentMat);
      boltRail.position.set(0, 0.35, 0.4);
      turret.add(body, bowLeft, boltRail);

      if (tower.tier >= 2) {
        const twinBow = new THREE.Mesh(new THREE.BoxGeometry(2.1 * tierScale, 0.2, 0.26), this.brassMat);
        twinBow.position.set(0, 0.5, 0.3);
        turret.add(twinBow);
      }
      root.add(turret);
    } else if (tower.type === 'mortar') {
      const bastion = new THREE.Mesh(
        new THREE.CylinderGeometry(1.65 * tierScale, 1.95 * tierScale, 2.2, 8),
        this.stoneMat
      );
      bastion.position.y = 2.25;
      bastion.castShadow = true;
      root.add(bastion);

      turret.position.y = 3.5;
      const cradle = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 1.6), this.darkMetalMat);
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62 * tierScale, 0.82 * tierScale, 2.35, 12),
        this.darkMetalMat
      );
      barrel.rotation.x = Math.PI / 3.2;
      barrel.position.set(0, 0.75, 0.45);
      barrel.castShadow = true;
      const muzzleGlow = new THREE.Mesh(
        new THREE.TorusGeometry(0.62 * tierScale, 0.12, 8, 16),
        accentMat
      );
      muzzleGlow.rotation.x = Math.PI / 3.2 + Math.PI / 2;
      muzzleGlow.position.set(0, 1.4, 1.45);
      turret.add(cradle, barrel, muzzleGlow);
      root.add(turret);
    } else if (tower.type === 'frost') {
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65 * tierScale, 1.45 * tierScale, 2.6, 6),
        this.stoneMat
      );
      spire.position.y = 2.4;
      spire.castShadow = true;
      root.add(spire);

      crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.05 * tierScale, 0), accentMat);
      crystal.scale.set(0.8, 1.65, 0.8);
      crystal.position.y = 4.6;
      crystal.castShadow = true;
      root.add(crystal);

      // Orbiting frost shards
      turret.position.y = 4.2;
      const shardCount = 2 + tower.tier;
      for (let i = 0; i < shardCount; i++) {
        const a = (i / shardCount) * Math.PI * 2;
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), accentMat);
        shard.position.set(Math.cos(a) * 1.8, (i % 2) * 0.4, Math.sin(a) * 1.8);
        turret.add(shard);
      }
      root.add(turret);
    } else {
      // War Banner Shrine + glowing GLSL Aura Ring
      const altar = new THREE.Mesh(
        new THREE.CylinderGeometry(1.3 * tierScale, 1.75 * tierScale, 1.6, 8),
        this.stoneMat
      );
      altar.position.y = 1.9;
      altar.castShadow = true;
      root.add(altar);

      turret.position.y = 2.6;
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 4.4 * tierScale, 8), this.brassMat);
      staff.position.y = 2.0;
      const crossBar = new THREE.Mesh(new THREE.BoxGeometry(2.4 * tierScale, 0.2, 0.2), this.brassMat);
      crossBar.position.y = 3.7 * tierScale;
      const bannerCloth = new THREE.Mesh(
        new THREE.PlaneGeometry(1.9 * tierScale, 2.7 * tierScale),
        new THREE.MeshStandardMaterial({
          color: cfg.colorHex,
          emissive: cfg.colorHex,
          emissiveIntensity: 0.65,
          roughness: 0.45,
          side: THREE.DoubleSide,
        })
      );
      bannerCloth.position.set(0, 2.35 * tierScale, 0.14);
      const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.52 * tierScale, 0), accentMat);
      finial.position.y = 4.35 * tierScale;
      turret.add(staff, crossBar, bannerCloth, finial);
      root.add(turret);

      // Ground Aura Ring showing exact Tri-Pillar buff radius
      auraMat = createAuraRingMaterial(cfg.colorHex);
      auraMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(stats.auraRadius * 2, stats.auraRadius * 2),
        auraMat
      );
      auraMesh.rotation.x = -Math.PI / 2;
      auraMesh.position.y = -0.34;
      root.add(auraMesh);
    }

    return {
      id: tower.id,
      type: tower.type,
      tier: tower.tier,
      root,
      turret,
      crystal,
      auraMat,
      auraMesh,
    };
  }
}
