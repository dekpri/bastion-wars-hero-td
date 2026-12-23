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
 * Medieval Fantasy TowerMeshBuilder (Warcraft III / Torchlight style):
 * - Grounded sandstone/limestone circular flagstone base (#C9BEA8)
 * - Weathered masonry, dark oak timber, terracotta/slate roofs, antique bronze, and matte cloth
 * - Bloons TD-style free placement preview & sunlit ground range rings
 */
export class TowerMeshBuilder {
  private readonly scene: THREE.Scene;
  private readonly visuals = new Map<number, TowerVisualInstance>();
  private readonly limestoneMat: THREE.MeshStandardMaterial;
  private readonly stoneMat: THREE.MeshStandardMaterial;
  private readonly timberMat: THREE.MeshStandardMaterial;
  private readonly terracottaMat: THREE.MeshStandardMaterial;
  private readonly slateMat: THREE.MeshStandardMaterial;
  private readonly brassMat: THREE.MeshStandardMaterial;
  private readonly ironMat: THREE.MeshStandardMaterial;

  // Bloons TD-style live placement ghost & range rings (sunlit medieval palette)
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
    this.limestoneMat = new THREE.MeshStandardMaterial({
      color: 0xc9bea8,
      map: textures.stoneAlbedo,
      roughness: 0.9,
      metalness: 0.03,
    });
    this.stoneMat = new THREE.MeshStandardMaterial({
      color: 0xb8b0a0,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.18,
      roughness: 0.88,
      metalness: 0.04,
    });
    this.timberMat = new THREE.MeshStandardMaterial({
      map: textures.timberAlbedo,
      roughness: 0.88,
      metalness: 0.04,
    });
    this.terracottaMat = new THREE.MeshStandardMaterial({
      map: textures.roofTerracottaAlbedo,
      roughness: 0.84,
      metalness: 0.05,
    });
    this.slateMat = new THREE.MeshStandardMaterial({
      map: textures.roofSlateAlbedo,
      roughness: 0.84,
      metalness: 0.06,
    });
    this.brassMat = new THREE.MeshStandardMaterial({
      map: textures.brassAlbedo,
      roughnessMap: textures.brassRoughness,
      roughness: 0.42,
      metalness: 0.65,
    });
    this.ironMat = new THREE.MeshStandardMaterial({
      color: 0x474542,
      roughness: 0.56,
      metalness: 0.62,
    });

    // Sunlit warm parchment-gold / forest-green / brick-red placement markers (readable on daylight grass!)
    this.ghostFootprintMat = new THREE.MeshBasicMaterial({
      color: 0x2e7d32,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ghostRangeFillMat = new THREE.MeshBasicMaterial({
      color: 0xe8d9bc,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ghostRangeBorderMat = new THREE.MeshBasicMaterial({
      color: 0xf5ebd6,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ghostBodyMat = new THREE.MeshBasicMaterial({
      color: 0xd6b269,
      transparent: true,
      opacity: 0.58,
    });

    const footprint = new THREE.Mesh(
      new THREE.CircleGeometry(1.95, 24),
      this.ghostFootprintMat
    );
    footprint.rotation.x = -Math.PI / 2;
    footprint.position.y = 0.26;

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
    this.ghostRangeFill.position.y = 0.28;

    this.ghostRangeBorder = new THREE.Mesh(
      new THREE.RingGeometry(0.975, 1.0, 64),
      this.ghostRangeBorderMat
    );
    this.ghostRangeBorder.rotation.x = -Math.PI / 2;
    this.ghostRangeBorder.position.y = 0.3;

    this.ghostGroup.add(
      footprint,
      ghostTowerBase,
      ghostTowerTop,
      this.ghostRangeFill,
      this.ghostRangeBorder
    );
    this.ghostGroup.visible = false;
    scene.add(this.ghostGroup);

    // Selected placed tower range indicator (antique parchment gold)
    this.selectedRangeFill = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48),
      new THREE.MeshBasicMaterial({
        color: 0xe8c97a,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.selectedRangeFill.rotation.x = -Math.PI / 2;
    this.selectedRangeFill.position.y = 0.29;

    this.selectedRangeBorder = new THREE.Mesh(
      new THREE.RingGeometry(0.975, 1.0, 64),
      new THREE.MeshBasicMaterial({
        color: 0xd6b269,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.selectedRangeBorder.rotation.x = -Math.PI / 2;
    this.selectedRangeBorder.position.y = 0.31;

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
    const color = ok ? 0x3b8c42 : 0xc93b2b;
    const borderCol = ok ? 0xf5ebd6 : 0xe85d4a;
    const fillCol = ok ? (type === 'banner' ? 0xd6b269 : 0xe8dec8) : 0xc93b2b;

    this.ghostGroup.visible = true;
    this.ghostGroup.position.set(x, 0, z);
    this.ghostRangeFill.scale.setScalar(range);
    this.ghostRangeBorder.scale.setScalar(range);
    this.ghostFootprintMat.color.setHex(color);
    this.ghostBodyMat.color.setHex(ok ? 0xd6b269 : 0xc93b2b);
    this.ghostRangeBorderMat.color.setHex(borderCol);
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

      vis.root.position.set(tower.x, 0.03, tower.z);

      if (tower.type === 'ballista' || tower.type === 'mortar') {
        vis.turret.rotation.y = tower.aimYaw;
        const sinceFire = Math.max(0, time - tower.lastFireTime);
        const recoil = sinceFire < 0.2 ? Math.sin((sinceFire / 0.2) * Math.PI) * 0.4 : 0;
        vis.turret.scale.setScalar(1 + recoil * 0.07);
      } else if (tower.type === 'frost' && vis.crystal) {
        vis.crystal.rotation.y = time * 1.1 + tower.id;
        vis.crystal.position.y = 4.65 + Math.sin(time * 2.3 + tower.id) * 0.28;
        vis.turret.rotation.y = -time * 0.7;
      } else if (tower.type === 'banner') {
        vis.turret.rotation.y = Math.sin(time * 1.4 + tower.id) * 0.1;
        if (vis.auraMat && vis.auraMat.uniforms.uTime) {
          vis.auraMat.uniforms.uTime.value = time;
        }
      }
    }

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
    const tierScale = 1 + (tower.tier - 1) * 0.13;

    // Carved sandstone/limestone circular flagstone pad underneath each tower (#C9BEA8)
    const flagstonePad = new THREE.Mesh(
      new THREE.CylinderGeometry(2.15 * tierScale, 2.35 * tierScale, 0.28, 12),
      this.limestoneMat
    );
    flagstonePad.position.y = 0.14;
    flagstonePad.receiveShadow = true;
    flagstonePad.castShadow = true;
    root.add(flagstonePad);

    // Fortified weathered masonry plinth
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75 * tierScale, 2.1 * tierScale, 1.25, 8),
      this.stoneMat
    );
    plinth.position.y = 0.85;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    root.add(plinth);

    // Tier indicator antique bronze collars around stone plinth
    for (let t = 0; t < tower.tier; t++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry((1.95 - t * 0.14) * tierScale, 0.08, 6, 16),
        this.brassMat
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.52 + t * 0.36;
      root.add(ring);
    }

    let crystal: THREE.Mesh | undefined;
    let auraMat: THREE.ShaderMaterial | undefined;
    let auraMesh: THREE.Mesh | undefined;

    if (tower.type === 'ballista') {
      // Medieval Timber & Stone Ballista Watchtower with Terracotta collar
      const column = new THREE.Mesh(
        new THREE.CylinderGeometry(1.25 * tierScale, 1.55 * tierScale, 2.4, 8),
        this.stoneMat
      );
      column.position.y = 2.45;
      column.castShadow = true;
      column.receiveShadow = true;
      root.add(column);

      const deckCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(1.65 * tierScale, 1.35 * tierScale, 0.55, 8),
        this.terracottaMat
      );
      deckCollar.position.y = 3.7;
      deckCollar.castShadow = true;
      root.add(deckCollar);

      turret.position.y = 4.2;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 2.7), this.timberMat);
      body.castShadow = true;
      const bowArms = new THREE.Mesh(new THREE.BoxGeometry(2.55 * tierScale, 0.26, 0.34), this.timberMat);
      bowArms.position.set(0, 0.14, 0.82);
      bowArms.castShadow = true;
      const bronzeTips = new THREE.Mesh(new THREE.BoxGeometry(2.75 * tierScale, 0.18, 0.18), this.brassMat);
      bronzeTips.position.set(0, 0.16, 0.82);
      const boltRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 2.85), this.ironMat);
      boltRail.position.set(0, 0.34, 0.45);
      turret.add(body, bowArms, bronzeTips, boltRail);

      if (tower.tier >= 2) {
        const upperBow = new THREE.Mesh(new THREE.BoxGeometry(2.15 * tierScale, 0.22, 0.26), this.brassMat);
        upperBow.position.set(0, 0.48, 0.35);
        turret.add(upperBow);
      }
      root.add(turret);
    } else if (tower.type === 'mortar') {
      // Heavy Limestone Fortress Keep + Slate Parapet + Cast-Iron Siege Mortar
      const bastion = new THREE.Mesh(
        new THREE.CylinderGeometry(1.68 * tierScale, 1.95 * tierScale, 2.25, 8),
        this.stoneMat
      );
      bastion.position.y = 2.35;
      bastion.castShadow = true;
      bastion.receiveShadow = true;
      root.add(bastion);

      const slateRim = new THREE.Mesh(
        new THREE.CylinderGeometry(1.92 * tierScale, 1.78 * tierScale, 0.55, 8),
        this.slateMat
      );
      slateRim.position.y = 3.55;
      slateRim.castShadow = true;
      root.add(slateRim);

      turret.position.y = 3.95;
      const oakCarriage = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.85, 1.75), this.timberMat);
      oakCarriage.castShadow = true;
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62 * tierScale, 0.85 * tierScale, 2.35, 12),
        this.ironMat
      );
      barrel.rotation.x = Math.PI / 3.2;
      barrel.position.set(0, 0.72, 0.45);
      barrel.castShadow = true;
      const bronzeBand = new THREE.Mesh(
        new THREE.TorusGeometry(0.64 * tierScale, 0.12, 8, 16),
        this.brassMat
      );
      bronzeBand.rotation.x = Math.PI / 3.2 + Math.PI / 2;
      bronzeBand.position.set(0, 1.32, 1.38);
      turret.add(oakCarriage, barrel, bronzeBand);
      root.add(turret);
    } else if (tower.type === 'frost') {
      // Pale Carved Limestone Runestone Spire + Slate Trim + Faceted Glacier Ice Gem
      const frostGemMat = new THREE.MeshStandardMaterial({
        color: 0x7bc7e6,
        emissive: 0x3b8fb8,
        emissiveIntensity: 0.25 + tower.tier * 0.1,
        roughness: 0.28,
        metalness: 0.12,
      });

      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85 * tierScale, 1.48 * tierScale, 2.55, 6),
        this.limestoneMat
      );
      spire.position.y = 2.5;
      spire.castShadow = true;
      spire.receiveShadow = true;
      root.add(spire);

      const slateCap = new THREE.Mesh(
        new THREE.CylinderGeometry(1.25 * tierScale, 0.95 * tierScale, 0.45, 6),
        this.slateMat
      );
      slateCap.position.y = 3.75;
      root.add(slateCap);

      crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.95 * tierScale, 0), frostGemMat);
      crystal.scale.set(0.8, 1.6, 0.8);
      crystal.position.y = 4.65;
      crystal.castShadow = true;
      root.add(crystal);

      turret.position.y = 4.25;
      const shardCount = 2 + tower.tier;
      for (let i = 0; i < shardCount; i++) {
        const a = (i / shardCount) * Math.PI * 2;
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), frostGemMat);
        shard.position.set(Math.cos(a) * 1.65, (i % 2) * 0.35, Math.sin(a) * 1.65);
        turret.add(shard);
      }
      root.add(turret);
    } else {
      // Medieval War Banner Shrine: Stone Altar + Dark Oak Standard + Matte Crimson/Gold Heraldry
      const altar = new THREE.Mesh(
        new THREE.CylinderGeometry(1.32 * tierScale, 1.72 * tierScale, 1.5, 8),
        this.limestoneMat
      );
      altar.position.y = 1.95;
      altar.castShadow = true;
      altar.receiveShadow = true;
      root.add(altar);

      turret.position.y = 2.65;
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 4.4 * tierScale, 8), this.timberMat);
      staff.position.y = 2.0;
      staff.castShadow = true;
      const crossBar = new THREE.Mesh(new THREE.BoxGeometry(2.45 * tierScale, 0.22, 0.22), this.timberMat);
      crossBar.position.y = 3.75 * tierScale;
      const bannerCloth = new THREE.Mesh(
        new THREE.PlaneGeometry(1.95 * tierScale, 2.75 * tierScale),
        new THREE.MeshStandardMaterial({
          color: 0xa63a2b, // Rich royal heraldic crimson cloth
          roughness: 0.92,
          metalness: 0.0,
          side: THREE.DoubleSide,
        })
      );
      bannerCloth.position.set(0, 2.38 * tierScale, 0.14);
      const goldEmblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42 * tierScale, 0), this.brassMat);
      goldEmblem.position.set(0, 2.6 * tierScale, 0.22);
      const finial = new THREE.Mesh(new THREE.ConeGeometry(0.32 * tierScale, 0.85 * tierScale, 6), this.brassMat);
      finial.position.y = 4.4 * tierScale;
      turret.add(staff, crossBar, bannerCloth, goldEmblem, finial);
      root.add(turret);

      // Subtle antique-gold ground aura circle
      auraMat = createAuraRingMaterial(0xd6b269);
      auraMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(stats.auraRadius * 2, stats.auraRadius * 2),
        auraMat
      );
      auraMesh.rotation.x = -Math.PI / 2;
      auraMesh.position.y = 0.22;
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
