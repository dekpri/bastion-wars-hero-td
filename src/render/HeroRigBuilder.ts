import * as THREE from 'three';
import { lerp, lerpAngle } from '../core/CombatMath';
import { FACTION_THEMES } from '../core/configs/balanceConfig';
import { HERO_CONFIG } from '../core/configs/heroConfig';
import type { HeroEntity, HeroId } from '../core/types';

interface ArticulatedHeroRig {
  laneIndex: number;
  heroId: HeroId;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  shieldDome: THREE.Mesh;
  cycloneRing: THREE.Mesh;
  selectionRing: THREE.Mesh;
  currentYaw: number;
}

/**
 * Builds stylized articulated 3D rigs for Bastion Warden, Ember Weaver, and Gale Striker
 * with procedural run, attack swing, cast, shield dome, and Blade Cyclone animations.
 */
export class HeroRigBuilder {
  private readonly scene: THREE.Scene;
  private readonly rigs = new Map<number, ArticulatedHeroRig>();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public sync(heroes: HeroEntity[], alpha: number, time: number): void {
    const seen = new Set<number>();

    for (const hero of heroes) {
      seen.add(hero.laneIndex);
      let rig = this.rigs.get(hero.laneIndex);
      if (!rig || rig.heroId !== hero.heroId) {
        if (rig) this.scene.remove(rig.root);
        rig = this.buildRig(hero.laneIndex, hero.heroId);
        this.rigs.set(hero.laneIndex, rig);
        this.scene.add(rig.root);
      }

      rig.root.visible = hero.alive;
      if (!hero.alive) continue;

      const x = lerp(hero.prevX, hero.x, alpha);
      const z = lerp(hero.prevZ, hero.z, alpha);
      rig.root.position.set(x, 0.25, z);

      rig.currentYaw = lerpAngle(rig.currentYaw, hero.yaw, 0.28);
      rig.bodyGroup.rotation.y = rig.currentYaw;

      // Scale subtly with Gold weapon/vitality rank so upgrades feel tangible!
      const rankScale = 1 + (hero.weaponRank + hero.vitalityRank - 2) * 0.032;
      rig.bodyGroup.scale.setScalar(rankScale);

      // Procedural articulated limb animation
      if (hero.animState === 'run') {
        const swing = Math.sin(hero.animTimer) * 0.72;
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
        rig.leftArm.rotation.x = -swing * 0.65;
        rig.rightArm.rotation.x = swing * 0.65;
        rig.bodyGroup.position.y = Math.abs(Math.sin(hero.animTimer)) * 0.22;
      } else if (hero.animState === 'attack') {
        const p = 1 - Math.min(1, hero.attackSwingTimer / 0.24);
        const arc = Math.sin(p * Math.PI);
        rig.rightArm.rotation.x = -1.6 * arc;
        rig.rightArm.rotation.z = -0.35 * arc;
        rig.leftArm.rotation.x = 0.35 * arc;
        rig.leftLeg.rotation.x = 0;
        rig.rightLeg.rotation.x = 0;
        rig.bodyGroup.position.y = 0.08 * arc;
      } else if (hero.animState === 'cast') {
        rig.leftArm.rotation.x = -0.9;
        rig.rightArm.rotation.x = -0.9;
        rig.leftArm.rotation.z = 0.7;
        rig.rightArm.rotation.z = -0.7;
        rig.bodyGroup.position.y = 0.32 + Math.sin(time * 14) * 0.08;
      } else {
        const breathe = Math.sin(time * 2.6 + hero.laneIndex) * 0.06;
        rig.leftLeg.rotation.x = 0;
        rig.rightLeg.rotation.x = 0;
        rig.leftArm.rotation.x = breathe;
        rig.rightArm.rotation.x = -breathe;
        rig.leftArm.rotation.z = 0.12;
        rig.rightArm.rotation.z = -0.12;
        rig.bodyGroup.position.y = Math.max(0, breathe);
      }

      // Shield & Blade Cyclone visual states
      rig.shieldDome.visible = hero.shield > 0;
      if (hero.shield > 0) {
        rig.shieldDome.rotation.y = time * 1.4;
      }

      rig.cycloneRing.visible = hero.cycloneTimer > 0;
      if (hero.cycloneTimer > 0) {
        rig.cycloneRing.rotation.y = time * 16;
      }

      // Human hero golden ground ring pulse
      rig.selectionRing.rotation.z = time * 0.9;
    }

    for (const [lane, rig] of this.rigs) {
      if (!seen.has(lane)) {
        this.scene.remove(rig.root);
        this.rigs.delete(lane);
      }
    }
  }

  public clear(): void {
    for (const rig of this.rigs.values()) {
      this.scene.remove(rig.root);
    }
    this.rigs.clear();
  }

  private buildRig(laneIndex: number, heroId: HeroId): ArticulatedHeroRig {
    const cfg = HERO_CONFIG[heroId];
    const theme = FACTION_THEMES[laneIndex]!;
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const armorMat = new THREE.MeshStandardMaterial({
      color: cfg.primaryColorHex,
      roughness: 0.48,
      metalness: 0.58,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xd6b269,
      roughness: 0.4,
      metalness: 0.68,
    });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x523b28,
      roughness: 0.86,
      metalness: 0.06,
    });
    const factionCapeMat = new THREE.MeshStandardMaterial({
      color: theme.primaryHex,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    // Legs
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.32, 0.85, 0);
    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.32, 0.85, 0);
    const legGeo = new THREE.BoxGeometry(0.34, 0.88, 0.38);
    const lLegMesh = new THREE.Mesh(legGeo, leatherMat);
    lLegMesh.position.y = -0.44;
    lLegMesh.castShadow = true;
    const rLegMesh = new THREE.Mesh(legGeo, leatherMat);
    rLegMesh.position.y = -0.44;
    rLegMesh.castShadow = true;
    leftLeg.add(lLegMesh);
    rightLeg.add(rLegMesh);
    bodyGroup.add(leftLeg, rightLeg);

    // Torso
    const torsoW = heroId === 'warden' ? 1.18 : heroId === 'ember' ? 0.82 : 0.9;
    const torsoH = heroId === 'warden' ? 1.18 : 1.08;
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(torsoW, torsoH, 0.68),
      armorMat
    );
    torso.position.y = 1.42;
    torso.castShadow = true;
    bodyGroup.add(torso);

    const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), trimMat);
    crest.position.set(0, 1.52, 0.36);
    bodyGroup.add(crest);

    const pauldronGeo = new THREE.SphereGeometry(heroId === 'warden' ? 0.42 : 0.3, 8, 8);
    const lPauldron = new THREE.Mesh(pauldronGeo, trimMat);
    lPauldron.position.set(-torsoW * 0.58, 1.9, 0);
    const rPauldron = new THREE.Mesh(pauldronGeo, trimMat);
    rPauldron.position.set(torsoW * 0.58, 1.9, 0);
    bodyGroup.add(lPauldron, rPauldron);

    const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.45), factionCapeMat);
    cape.position.set(0, 1.25, -0.42);
    cape.rotation.x = 0.22;
    bodyGroup.add(cape);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.64, 0.62), leatherMat);
    head.position.y = 2.34;
    head.castShadow = true;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.12), trimMat);
    visor.position.set(0, 2.36, 0.32);
    bodyGroup.add(head, visor);

    if (heroId === 'warden') {
      const helmCrest = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.72), trimMat);
      helmCrest.position.set(0, 2.75, 0);
      bodyGroup.add(helmCrest);
    } else if (heroId === 'ember') {
      const mageHat = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.95, 6), armorMat);
      mageHat.position.set(0, 2.95, -0.05);
      mageHat.rotation.x = -0.18;
      bodyGroup.add(mageHat);
    } else {
      const headband = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.07, 6, 12), trimMat);
      headband.rotation.x = Math.PI / 2;
      headband.position.y = 2.52;
      bodyGroup.add(headband);
    }

    const leftArm = new THREE.Group();
    leftArm.position.set(-torsoW * 0.62, 1.82, 0);
    const rightArm = new THREE.Group();
    rightArm.position.set(torsoW * 0.62, 1.82, 0);
    const armGeo = new THREE.BoxGeometry(0.3, 0.85, 0.3);
    const lArmMesh = new THREE.Mesh(armGeo, armorMat);
    lArmMesh.position.y = -0.35;
    const rArmMesh = new THREE.Mesh(armGeo, armorMat);
    rArmMesh.position.y = -0.35;
    leftArm.add(lArmMesh);
    rightArm.add(rArmMesh);

    if (heroId === 'warden') {
      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.38, 1.0), trimMat);
      shield.position.set(-0.24, -0.4, 0.36);
      shield.castShadow = true;
      leftArm.add(shield);

      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.0, 6), leatherMat);
      handle.rotation.x = Math.PI / 2.2;
      handle.position.set(0.1, -0.5, 0.72);
      const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.95), trimMat);
      hammerHead.position.set(0.1, -0.35, 1.55);
      hammerHead.castShadow = true;
      rightArm.add(handle, hammerHead);
    } else if (heroId === 'ember') {
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.65, 6), leatherMat);
      staff.rotation.x = 0.2;
      staff.position.set(0.15, -0.1, 0.45);
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.34, 1),
        new THREE.MeshStandardMaterial({
          color: 0xffb347,
          emissive: 0xd96b27,
          emissiveIntensity: 0.85,
          roughness: 0.3,
        })
      );
      orb.position.set(0.15, 1.25, 0.72);
      rightArm.add(staff, orb);
    } else {
      const bladeGeo = new THREE.BoxGeometry(0.1, 0.24, 1.65);
      const lBlade = new THREE.Mesh(bladeGeo, trimMat);
      lBlade.position.set(-0.08, -0.58, 0.78);
      const rBlade = new THREE.Mesh(bladeGeo, trimMat);
      rBlade.position.set(0.08, -0.58, 0.78);
      leftArm.add(lBlade);
      rightArm.add(rBlade);
    }

    bodyGroup.add(leftArm, rightArm);

    // Warm translucent Paladin Aegis dome (replaces sci-fi wireframe!)
    const shieldDome = new THREE.Mesh(
      new THREE.SphereGeometry(1.85, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0xf4cf76,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      })
    );
    shieldDome.position.y = 1.45;
    shieldDome.visible = false;
    root.add(shieldDome);

    // Blade Cyclone wind/steel slash ring
    const cycloneRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.8, 0.22, 8, 24),
      new THREE.MeshBasicMaterial({
        color: 0xe6f2e8,
        transparent: true,
        opacity: 0.65,
      })
    );
    cycloneRing.rotation.x = Math.PI / 2;
    cycloneRing.position.y = 1.3;
    cycloneRing.visible = false;
    root.add(cycloneRing);

    // Classic RTS ground selection circle (warm parchment gold for Human, faction color for rivals)
    const selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.42, 24),
      new THREE.MeshBasicMaterial({
        color: laneIndex === 0 ? 0xf2d16b : theme.primaryHex,
        transparent: true,
        opacity: laneIndex === 0 ? 0.9 : 0.6,
        side: THREE.DoubleSide,
      })
    );
    selectionRing.rotation.x = -Math.PI / 2;
    selectionRing.position.y = 0.08;
    root.add(selectionRing);

    return {
      laneIndex,
      heroId,
      root,
      bodyGroup,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      shieldDome,
      cycloneRing,
      selectionRing,
      currentYaw: 0,
    };
  }
}
