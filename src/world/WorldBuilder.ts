import * as THREE from 'three';
import {
  CITADEL_GEO,
  LANE_COUNT,
  buildCorePoint,
  buildLaneWaypoints,
  buildRallyPoint,
  buildRegenPadPoint,
  buildRiftSpawnPoint,
  getLaneAngle,
  getLaneHalfWidth,
  laneLocalToWorld,
} from '../core/CombatMath';
import { FACTION_THEMES } from '../core/configs/balanceConfig';
import type { Vec2 } from '../core/types';
import {
  createCoreCrystalMaterial,
  createRiftPortalMaterial,
  createWaveSpawnPortalMaterial,
} from './shaders';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';

export interface CoreVisualHandle {
  laneIndex: number;
  crystal: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  ring: THREE.Mesh;
  baseY: number;
}

/**
 * Constructs a smooth 3D extruded ribbon mesh following the serpentine winding polyline.
 * U maps [0..1] across road width (weathered stone curbs on left/right), V tiles along length.
 */
function buildCurvedRoadGeometry(
  points: Vec2[],
  width: number,
  yTop: number,
  thickness: number
): THREE.BufferGeometry {
  const halfW = width * 0.5;
  const n = points.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const leftPts: Vec2[] = [];
  const rightPts: Vec2[] = [];
  const vCoords: number[] = [];
  let accumDist = 0;

  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    if (i > 0) {
      const prev = points[i - 1]!;
      accumDist += Math.hypot(p.x - prev.x, p.z - prev.z);
    }
    vCoords.push(accumDist / 8.5);

    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(n - 1, i + 1)]!;
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;

    const nx = -tz;
    const nz = tx;

    leftPts.push({ x: p.x + nx * halfW, z: p.z + nz * halfW });
    rightPts.push({ x: p.x - nx * halfW, z: p.z - nz * halfW });
  }

  for (let i = 0; i < n; i++) {
    const L = leftPts[i]!;
    const R = rightPts[i]!;
    const v = vCoords[i]!;
    positions.push(L.x, yTop, L.z);
    uvs.push(0, v);
    positions.push(R.x, yTop, R.z);
    uvs.push(1, v);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const sideBase = n * 2;
  const yBot = yTop - thickness;
  for (let i = 0; i < n; i++) {
    const L = leftPts[i]!;
    const R = rightPts[i]!;
    const v = vCoords[i]!;
    positions.push(L.x, yTop, L.z, L.x, yBot, L.z);
    uvs.push(0.02, v, 0.02, v);
    positions.push(R.x, yTop, R.z, R.x, yBot, R.z);
    uvs.push(0.98, v, 0.98, v);
  }
  for (let i = 0; i < n - 1; i++) {
    const o0 = sideBase + i * 4;
    const o1 = sideBase + (i + 1) * 4;
    indices.push(o0, o0 + 1, o1, o1, o0 + 1, o1 + 1);
    indices.push(o0 + 2, o1 + 2, o0 + 3, o0 + 3, o1 + 2, o1 + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a flat grassy top meadow geometry for a trapezoidal highland lane wedge.
 */
function buildTrapezoidTopGeometry(
  rInner: number,
  rOuter: number,
  halfWInner: number,
  halfWOuter: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Clockwise in XY so normal points -Z, which maps to +Y (straight up!) after rotateX(+PI/2)
  shape.moveTo(-halfWInner, rInner);
  shape.lineTo(-halfWOuter, rOuter);
  shape.lineTo(halfWOuter, rOuter);
  shape.lineTo(halfWInner, rInner);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(Math.PI / 2);
  // Ensure winding faces +Y cleanly
  const idx = geo.index;
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      idx.setX(i + 1, c);
      idx.setX(i + 2, b);
    }
    idx.needsUpdate = true;
  }
  const pos = geo.attributes.position!;
  const uv = geo.attributes.uv!;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) * 0.055, pos.getZ(i) * 0.055);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a weathered stone/cliff retaining foundation underneath the grassy terrace.
 */
function buildTrapezoidCliffGeometry(
  rInner: number,
  rOuter: number,
  halfWInner: number,
  halfWOuter: number,
  height: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-halfWInner, rInner);
  shape.lineTo(halfWInner, rInner);
  shape.lineTo(halfWOuter, rOuter);
  shape.lineTo(-halfWOuter, rOuter);
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
  });
  extrude.rotateX(Math.PI / 2);
  const pos = extrude.attributes.position!;
  const uv = extrude.attributes.uv!;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) * 0.04, pos.getZ(i) * 0.04 + pos.getY(i) * 0.08);
  }
  uv.needsUpdate = true;
  extrude.computeVertexNormals();
  return extrude;
}

/**
 * Sunlit Medieval Highland Citadel WorldBuilder (Warcraft III / Torchlight style):
 * - Lush mossy grassy highland meadows & rolling hills
 * - Curved packed-dirt & cobblestone S-curve TD roads
 * - Central Medieval Bell/Clock Spire + sunlit stone courtyard fountain
 * - Wooden & stone fantasy summoning archways + fortress gatehouses
 * - Instanced low-poly pine & oak trees, boulders, bushes, wooden fences, and warm braziers
 */
export class WorldBuilder {
  public readonly root = new THREE.Group();
  public readonly textures: ProceduralTextureSet;
  public readonly coreHandles: CoreVisualHandle[] = [];
  public readonly groundPlane: THREE.Mesh;

  private readonly riftMaterials: THREE.ShaderMaterial[] = [];
  private readonly spawnMaterials: THREE.ShaderMaterial[] = [];
  private readonly clockHands: THREE.Mesh[] = [];
  private brazierFlamesMesh!: THREE.InstancedMesh;
  private brazierPositions: THREE.Vector3[] = [];
  private readonly dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    this.textures = createProceduralTextures();
    this.textures.roadAlbedo.repeat.set(1, 1);
    this.textures.roadBump.repeat.set(1, 1);
    this.textures.meadowAlbedo.repeat.set(1, 1);
    this.textures.meadowBump.repeat.set(1, 1);

    // Invisible mathematical raycast ground plane at y = 0
    this.groundPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(380, 380),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.groundPlane.rotation.x = -Math.PI / 2;
    this.groundPlane.name = 'ground_raycast';
    this.root.add(this.groundPlane);

    this.buildHighlandValley();
    this.buildCentralMedievalSpire();
    this.buildAllEightLanes();
    this.buildOrganicInstancedProps();

    scene.add(this.root);
  }

  private buildHighlandValley(): void {
    // Lush sunlit grassy highland valley beneath and around the terraced citadel (NO black void!)
    const valleyTex = this.textures.meadowAlbedo.clone();
    valleyTex.repeat.set(22, 22);
    valleyTex.needsUpdate = true;

    const valleyMat = new THREE.MeshStandardMaterial({
      color: 0x8fb866,
      map: valleyTex,
      roughness: 0.95,
      metalness: 0.0,
    });
    const valleyFloor = new THREE.Mesh(new THREE.CircleGeometry(390, 64), valleyMat);
    valleyFloor.rotation.x = -Math.PI / 2;
    valleyFloor.position.y = -4.2;
    valleyFloor.receiveShadow = true;
    this.root.add(valleyFloor);

    // Gentle sunlit distant rolling hills framing the horizon
    const hillMat = new THREE.MeshStandardMaterial({
      color: 0x678f46,
      roughness: 0.95,
      metalness: 0.0,
    });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.15;
      const dist = 215 + (i % 3) * 32;
      const hill = new THREE.Mesh(
        new THREE.ConeGeometry(42 + (i % 4) * 14, 24 + (i % 3) * 12, 7),
        hillMat
      );
      hill.position.set(Math.cos(a) * dist, 5, Math.sin(a) * dist);
      hill.rotation.y = a;
      hill.receiveShadow = true;
      this.root.add(hill);
    }
  }

  private buildCentralMedievalSpire(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xd8d0c0,
      map: this.textures.stoneAlbedo,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.18,
      roughness: 0.88,
      metalness: 0.04,
    });
    const cliffMat = new THREE.MeshStandardMaterial({
      color: 0xb6ab99,
      map: this.textures.cliffAlbedo,
      roughness: 0.92,
      metalness: 0.02,
    });
    const timberMat = new THREE.MeshStandardMaterial({
      map: this.textures.timberAlbedo,
      roughness: 0.86,
      metalness: 0.04,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      map: this.textures.roofTerracottaAlbedo,
      roughness: 0.84,
      metalness: 0.05,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      map: this.textures.brassAlbedo,
      roughnessMap: this.textures.brassRoughness,
      roughness: 0.42,
      metalness: 0.68,
    });
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x5ca6cb,
      roughness: 0.25,
      metalness: 0.08,
    });

    // Sunlit terraced limestone courtyard plaza
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(24.5, 26.5, 4.4, 8), cliffMat);
    plaza.position.y = -2.1;
    plaza.rotation.y = Math.PI / 8;
    plaza.receiveShadow = true;
    plaza.castShadow = true;
    this.root.add(plaza);

    // Carved flagstone courtyard surface
    const courtyard = new THREE.Mesh(new THREE.CylinderGeometry(24.2, 24.2, 0.24, 16), stoneMat);
    courtyard.position.y = 0.05;
    courtyard.receiveShadow = true;
    this.root.add(courtyard);

    // Low warm stone courtyard parapet ring
    const curb = new THREE.Mesh(new THREE.TorusGeometry(23.8, 0.48, 8, 32), stoneMat);
    curb.rotation.x = Math.PI / 2;
    curb.position.y = 0.35;
    curb.castShadow = true;
    curb.receiveShadow = true;
    this.root.add(curb);

    // Gentle sunlit stone fountain encircling the central Bell Tower
    const fountainBasin = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 12.8, 1.35, 12), stoneMat);
    fountainBasin.position.y = 0.72;
    fountainBasin.receiveShadow = true;
    fountainBasin.castShadow = true;
    this.root.add(fountainBasin);

    const fountainWater = new THREE.Mesh(new THREE.CylinderGeometry(11.3, 11.3, 0.25, 16), waterMat);
    fountainWater.position.y = 1.32;
    fountainWater.receiveShadow = true;
    this.root.add(fountainWater);

    // Medieval Clock & Bell Tower Base
    const towerBase = new THREE.Mesh(new THREE.BoxGeometry(10.2, 10, 10.2), stoneMat);
    towerBase.position.y = 5.2;
    towerBase.castShadow = true;
    towerBase.receiveShadow = true;
    this.root.add(towerBase);

    // Corner oak timber buttresses
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const buttress = new THREE.Mesh(new THREE.BoxGeometry(1.4, 11.2, 1.4), timberMat);
        buttress.position.set(sx * 5.0, 5.6, sz * 5.0);
        buttress.castShadow = true;
        this.root.add(buttress);
      }
    }

    // Upper Stone Belfry & Clock Chamber
    const upperTower = new THREE.Mesh(new THREE.BoxGeometry(8.2, 11.5, 8.2), stoneMat);
    upperTower.position.y = 15.6;
    upperTower.castShadow = true;
    upperTower.receiveShadow = true;
    this.root.add(upperTower);

    // 4 Antique Parchment Clock Faces + Bronze Hands
    const clockFaceMat = new THREE.MeshStandardMaterial({
      color: 0xeee1c4,
      roughness: 0.78,
      metalness: 0.05,
    });
    const handMat = new THREE.MeshStandardMaterial({
      color: 0x3b2a1a,
      roughness: 0.6,
      metalness: 0.5,
    });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const faceGroup = new THREE.Group();
      faceGroup.position.set(Math.sin(a) * 4.18, 17.5, Math.cos(a) * 4.18);
      faceGroup.rotation.y = a;

      const rim = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.2, 8, 24), brassMat);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(2.0, 24), clockFaceMat);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.5, 0.1), handMat);
      hand.position.set(0, 0.45, 0.08);
      this.clockHands.push(hand);

      faceGroup.add(rim, disc, hand);
      this.root.add(faceGroup);
    }

    // Open Wooden Bell Pavilion & Hanging Antique Bronze Bell
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.95, 5.8, 0.95), timberMat);
        post.position.set(sx * 3.1, 24.1, sz * 3.1);
        post.castShadow = true;
        this.root.add(post);
      }
    }
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.85, 2.4, 12), brassMat);
    bell.position.y = 24.4;
    bell.castShadow = true;
    this.root.add(bell);

    // Warm Terracotta Medieval Spire Roof + Antique Bronze Weathervane Finial
    const spireRoof = new THREE.Mesh(new THREE.ConeGeometry(6.8, 12.5, 4), roofMat);
    spireRoof.position.y = 33.2;
    spireRoof.rotation.y = Math.PI / 4;
    spireRoof.castShadow = true;
    spireRoof.receiveShadow = true;
    this.root.add(spireRoof);

    const finialPole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 4.5, 8), brassMat);
    finialPole.position.y = 41.0;
    const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10), brassMat);
    finialOrb.position.y = 42.2;
    this.root.add(finialPole, finialOrb);

    // Royal Cloth Tapestries hanging down the 4 faces of the Bell Tower
    const royalClothMat = new THREE.MeshStandardMaterial({
      color: 0x9b2c2c,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const drape = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 6.2), royalClothMat);
      drape.position.set(Math.sin(a) * 5.2, 6.8, Math.cos(a) * 5.2);
      drape.rotation.y = a;
      this.root.add(drape);
    }
  }

  private buildAllEightLanes(): void {
    const meadowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.meadowAlbedo,
      bumpMap: this.textures.meadowBump,
      bumpScale: 0.12,
      roughness: 0.94,
      metalness: 0.0,
    });
    const cliffMat = new THREE.MeshStandardMaterial({
      color: 0xbcb09c,
      map: this.textures.cliffAlbedo,
      bumpMap: this.textures.cliffBump,
      bumpScale: 0.24,
      roughness: 0.92,
      metalness: 0.02,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xd4ccbc,
      map: this.textures.stoneAlbedo,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.2,
      roughnessMap: this.textures.stoneRoughness,
      roughness: 0.88,
      metalness: 0.05,
    });
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xf4ead8,
      map: this.textures.roadAlbedo,
      bumpMap: this.textures.roadBump,
      bumpScale: 0.16,
      roughness: 0.9,
      metalness: 0.02,
    });
    const timberMat = new THREE.MeshStandardMaterial({
      map: this.textures.timberAlbedo,
      roughness: 0.88,
      metalness: 0.04,
    });
    const slateRoofMat = new THREE.MeshStandardMaterial({
      map: this.textures.roofSlateAlbedo,
      roughness: 0.84,
      metalness: 0.06,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      map: this.textures.brassAlbedo,
      roughnessMap: this.textures.brassRoughness,
      roughness: 0.42,
      metalness: 0.65,
    });
    const rallyMat = new THREE.MeshBasicMaterial({
      map: this.textures.rallyDecal,
      transparent: true,
      depthWrite: false,
    });
    const regenMat = new THREE.MeshBasicMaterial({
      map: this.textures.regenDecal,
      transparent: true,
      depthWrite: false,
    });

    const meadowTopGeo = buildTrapezoidTopGeometry(
      CITADEL_GEO.innerPlazaRadius - 2,
      CITADEL_GEO.outerRimRadius,
      getLaneHalfWidth(CITADEL_GEO.innerPlazaRadius),
      getLaneHalfWidth(CITADEL_GEO.outerRimRadius)
    );
    const cliffFoundationGeo = buildTrapezoidCliffGeometry(
      CITADEL_GEO.innerPlazaRadius - 2,
      CITADEL_GEO.outerRimRadius,
      getLaneHalfWidth(CITADEL_GEO.innerPlazaRadius) + 0.4,
      getLaneHalfWidth(CITADEL_GEO.outerRimRadius) + 0.4,
      4.3
    );

    for (let lane = 0; lane < LANE_COUNT; lane++) {
      const theme = FACTION_THEMES[lane]!;
      const angle = getLaneAngle(lane);
      const laneGroup = new THREE.Group();
      laneGroup.rotation.y = Math.PI / 2 - angle;
      this.root.add(laneGroup);

      // 1. Stone Cliff Foundation + Sunlit Mossy Meadow Top Deck (buildable grass turf!)
      const cliffFoundation = new THREE.Mesh(cliffFoundationGeo, cliffMat);
      cliffFoundation.position.y = -0.06;
      cliffFoundation.receiveShadow = true;
      cliffFoundation.castShadow = true;
      laneGroup.add(cliffFoundation);

      const meadowTop = new THREE.Mesh(meadowTopGeo, meadowMat);
      meadowTop.position.y = 0.01;
      meadowTop.receiveShadow = true;
      laneGroup.add(meadowTop);

      // 2. Smooth Curved Serpentine Packed-Dirt & Cobblestone Road Ribbon
      const waypoints = buildLaneWaypoints(lane);
      const roadGeo = buildCurvedRoadGeometry(
        waypoints,
        CITADEL_GEO.roadWidth,
        0.2,
        0.2
      );
      const roadMesh = new THREE.Mesh(roadGeo, roadMat);
      roadMesh.receiveShadow = true;
      this.root.add(roadMesh);

      // 3. Low Wooden Rail Fence along trapezoidal lane borders (replaces glowing cyan strips!)
      const rStart = CITADEL_GEO.innerPlazaRadius + 6;
      const rEnd = CITADEL_GEO.outerRimRadius - 4;
      const wStart = getLaneHalfWidth(rStart) - 0.85;
      const wEnd = getLaneHalfWidth(rEnd) - 0.85;
      const edgeLen = Math.hypot(rEnd - rStart, wEnd - wStart);
      const edgeTilt = Math.atan2(wEnd - wStart, rEnd - rStart);
      for (const side of [-1, 1]) {
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, edgeLen), timberMat);
        topRail.position.set(side * (wStart + wEnd) * 0.5, 1.15, (rStart + rEnd) * 0.5);
        topRail.rotation.y = side * edgeTilt;
        topRail.castShadow = true;

        const lowRail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, edgeLen), timberMat);
        lowRail.position.set(side * (wStart + wEnd) * 0.5, 0.58, (rStart + rEnd) * 0.5);
        lowRail.rotation.y = side * edgeTilt;
        laneGroup.add(topRail, lowRail);
      }

      // 4. Painted Minion Rally Zone
      const rallyPt = buildRallyPoint(lane);
      const rallyPlane = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 8.2), rallyMat);
      rallyPlane.rotation.x = -Math.PI / 2;
      rallyPlane.rotation.z = -(Math.PI / 2 - angle);
      rallyPlane.position.set(rallyPt.x, 0.23, rallyPt.z);
      this.root.add(rallyPlane);

      // 5. Carved Limestone Hero Regen Sanctuary Pad
      const regenPt = buildRegenPadPoint(lane);
      const regenPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(CITADEL_GEO.regenPadSize * 2, CITADEL_GEO.regenPadSize * 2),
        regenMat
      );
      regenPlane.rotation.x = -Math.PI / 2;
      regenPlane.position.set(regenPt.x, 0.06, regenPt.z);
      this.root.add(regenPlane);

      // 6. Bastion Core Limestone Shrine + Faceted Royal Hearthstone Gem
      const corePt = buildCorePoint(lane);
      const corePedestal = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.4, 1.5, 8), stoneMat);
      corePedestal.position.set(corePt.x, 0.75, corePt.z);
      corePedestal.castShadow = true;
      corePedestal.receiveShadow = true;
      this.root.add(corePedestal);

      const coreMat = createCoreCrystalMaterial(theme.primaryHex);
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(2.2, 0), coreMat);
      crystal.scale.set(0.85, 1.5, 0.85);
      crystal.position.set(corePt.x, 4.7, corePt.z);
      crystal.castShadow = true;
      this.root.add(crystal);

      const coreRing = new THREE.Mesh(new THREE.TorusGeometry(3.15, 0.18, 8, 24), brassMat);
      coreRing.rotation.x = Math.PI / 2;
      coreRing.position.set(corePt.x, 1.65, corePt.z);
      this.root.add(coreRing);

      this.coreHandles.push({
        laneIndex: lane,
        crystal,
        mat: coreMat,
        ring: coreRing,
        baseY: 4.7,
      });

      // 7. Outer Wave Spawn Medieval Fortress Gatehouse (Stone + Slate Roof + Smoky Portal)
      const spawnMat = createWaveSpawnPortalMaterial();
      this.spawnMaterials.push(spawnMat);
      const gateGroup = new THREE.Group();
      gateGroup.position.set(0, 0, CITADEL_GEO.spawnRadius + 1.5);

      const towerGeo = new THREE.BoxGeometry(3.2, 10.2, 3.4);
      const leftTower = new THREE.Mesh(towerGeo, stoneMat);
      leftTower.position.set(-5.4, 5.1, 0);
      leftTower.castShadow = true;
      leftTower.receiveShadow = true;
      const rightTower = new THREE.Mesh(towerGeo, stoneMat);
      rightTower.position.set(5.4, 5.1, 0);
      rightTower.castShadow = true;
      rightTower.receiveShadow = true;

      const capGeo = new THREE.ConeGeometry(2.9, 3.8, 4);
      const leftCap = new THREE.Mesh(capGeo, slateRoofMat);
      leftCap.position.set(-5.4, 12.1, 0);
      leftCap.rotation.y = Math.PI / 4;
      leftCap.castShadow = true;
      const rightCap = new THREE.Mesh(capGeo, slateRoofMat);
      rightCap.position.set(5.4, 12.1, 0);
      rightCap.rotation.y = Math.PI / 4;
      rightCap.castShadow = true;

      const bridgeLintel = new THREE.Mesh(new THREE.BoxGeometry(11.6, 2.4, 3.0), stoneMat);
      bridgeLintel.position.set(0, 8.6, 0);
      bridgeLintel.castShadow = true;

      const oakBeam = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.65, 0.7), timberMat);
      oakBeam.position.set(0, 7.2, -1.2);

      const portalDisc = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.4), spawnMat);
      portalDisc.position.set(0, 3.8, -0.2);

      gateGroup.add(leftTower, rightTower, leftCap, rightCap, bridgeLintel, oakBeam, portalDisc);
      laneGroup.add(gateGroup);

      // 8. Fantasy Wooden & Stone Rival Summoning Archway (Rival Send Rift)
      const riftPt = buildRiftSpawnPoint(lane);
      const riftMat = createRiftPortalMaterial();
      this.riftMaterials.push(riftMat);

      const riftGroup = new THREE.Group();
      riftGroup.position.set(riftPt.x, 0.05, riftPt.z);
      riftGroup.rotation.y = Math.PI / 2 - angle - 0.35;

      const archBase = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.55, 2.4), stoneMat);
      archBase.position.y = 0.27;
      archBase.receiveShadow = true;
      const archPostL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 5.4, 1.0), stoneMat);
      archPostL.position.set(-2.45, 2.9, 0);
      archPostL.castShadow = true;
      const archPostR = new THREE.Mesh(new THREE.BoxGeometry(0.9, 5.4, 1.0), stoneMat);
      archPostR.position.set(2.45, 2.9, 0);
      archPostR.castShadow = true;
      const archBeam = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.85, 1.3), timberMat);
      archBeam.position.set(0, 5.8, 0);
      archBeam.castShadow = true;
      const archRoof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.8, 4), slateRoofMat);
      archRoof.position.set(0, 7.0, 0);
      archRoof.scale.set(1.15, 1, 0.52);
      archRoof.rotation.y = Math.PI / 4;
      archRoof.castShadow = true;

      const riftDisc = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.9), riftMat);
      riftDisc.position.y = 3.0;
      riftGroup.add(archBase, archPostL, archPostR, archBeam, archRoof, riftDisc);
      this.root.add(riftGroup);

      // 9. Matte Cloth Faction Banners flanking the Core (NO emissive neon glow!)
      const bannerClothMat = new THREE.MeshStandardMaterial({
        color: theme.primaryHex,
        roughness: 0.92,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 8.2, 8), timberMat);
        pole.position.set(side * 8.6, 4.1, CITADEL_GEO.coreRadius + 2.5);
        pole.castShadow = true;
        const crossArm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 0.18), timberMat);
        crossArm.position.set(side * 8.6, 7.6, CITADEL_GEO.coreRadius + 2.5);
        const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 4.2), bannerClothMat);
        cloth.position.set(side * 8.6, 5.5, CITADEL_GEO.coreRadius + 2.65);
        laneGroup.add(pole, crossArm, cloth);
      }
    }
  }

  private buildOrganicInstancedProps(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xc2b8a5,
      map: this.textures.stoneAlbedo,
      roughness: 0.9,
      metalness: 0.03,
    });
    const timberMat = new THREE.MeshStandardMaterial({
      map: this.textures.timberAlbedo,
      roughness: 0.9,
      metalness: 0.02,
    });
    const pineLeafMat = new THREE.MeshStandardMaterial({
      color: 0x3b6e35,
      roughness: 0.92,
      metalness: 0.0,
    });
    const oakLeafMat = new THREE.MeshStandardMaterial({
      color: 0x5c8f3b,
      roughness: 0.92,
      metalness: 0.0,
    });
    const boulderMat = new THREE.MeshStandardMaterial({
      color: 0x948d80,
      roughness: 0.94,
      metalness: 0.02,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x3b3834,
      roughness: 0.62,
      metalness: 0.65,
    });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff9a3c,
    });

    const fencePostMats: THREE.Matrix4[] = [];
    const trunkMats: THREE.Matrix4[] = [];
    const pineTopMats: THREE.Matrix4[] = [];
    const oakCrownMats: THREE.Matrix4[] = [];
    const boulderMats: THREE.Matrix4[] = [];
    const brazierMats: THREE.Matrix4[] = [];
    this.brazierPositions = [];

    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    // 1. Trees & Bushes decorating the Central Clock Spire courtyard
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2;
      const r = 16.5 + (i % 2) * 3.5;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      quat.setFromAxisAngle(up, a);

      if (i % 2 === 0) {
        // Low-poly Oak tree
        pos.set(x, 1.5, z);
        scale.set(0.65, 3.0, 0.65);
        m.compose(pos, quat, scale);
        trunkMats.push(m.clone());

        pos.set(x, 3.9, z);
        scale.set(2.3, 2.0, 2.3);
        m.compose(pos, quat, scale);
        oakCrownMats.push(m.clone());
      } else {
        // Leafy shrub bush
        pos.set(x, 0.9, z);
        scale.set(1.5, 1.15, 1.5);
        m.compose(pos, quat, scale);
        oakCrownMats.push(m.clone());
      }
    }

    // 2. Lane border fence posts, warm fire braziers, outer cliff trees, bushes & mossy boulders
    for (let lane = 0; lane < LANE_COUNT; lane++) {
      const angle = getLaneAngle(lane);
      quat.setFromAxisAngle(up, Math.PI / 2 - angle);

      for (const side of [-1, 1]) {
        for (let r = 36; r <= 136; r += 10) {
          const edgeLat = getLaneHalfWidth(r) - 0.85;
          const pt = laneLocalToWorld(lane, r, side * edgeLat);

          // Wooden fence post
          pos.set(pt.x, 0.8, pt.z);
          scale.set(0.45, 1.75, 0.45);
          m.compose(pos, quat, scale);
          fencePostMats.push(m.clone());

          // Warm medieval iron brazier every 25 units
          if (r % 20 === 16) {
            const bpt = laneLocalToWorld(lane, r, side * (edgeLat - 1.35));
            pos.set(bpt.x, 1.3, bpt.z);
            scale.set(1, 1, 1);
            m.compose(pos, quat, scale);
            brazierMats.push(m.clone());
            this.brazierPositions.push(new THREE.Vector3(bpt.x, 2.55, bpt.z));
          }

          // Occasional mossy boulder or bush tucked right beside the outer fence
          if (r % 30 === 6) {
            const bpt = laneLocalToWorld(lane, r, side * (edgeLat - 0.9));
            pos.set(bpt.x, 0.65, bpt.z);
            scale.set(1.15, 0.85, 1.05);
            m.compose(pos, quat, scale);
            boulderMats.push(m.clone());
          }
        }
      }

      // Lush Pine & Oak forest clusters + boulders in the grassy valleys between radial wedges!
      const midAngle = angle + Math.PI / LANE_COUNT;
      for (let k = 0; k < 10; k++) {
        const r = 42 + k * 11.5;
        const spread = ((k % 3) - 1) * 0.065;
        const a = midAngle + spread;
        const cx = Math.cos(a) * r;
        const cz = Math.sin(a) * r;
        const s = 1.0 + (k % 3) * 0.35;
        quat.setFromAxisAngle(up, a + k * 0.9);

        if (k % 3 === 0) {
          // Rounded mossy highland boulder
          pos.set(cx, -3.2, cz);
          scale.set(2.8 * s, 1.9 * s, 2.5 * s);
          m.compose(pos, quat, scale);
          boulderMats.push(m.clone());
        } else if (k % 2 === 0) {
          // Layered low-poly Pine Tree
          pos.set(cx, -2.0, cz);
          scale.set(0.65 * s, 4.2 * s, 0.65 * s);
          m.compose(pos, quat, scale);
          trunkMats.push(m.clone());

          pos.set(cx, 1.6 * s - 1.2, cz);
          scale.set(2.9 * s, 4.6 * s, 2.9 * s);
          m.compose(pos, quat, scale);
          pineTopMats.push(m.clone());

          pos.set(cx, 4.0 * s - 1.2, cz);
          scale.set(2.0 * s, 3.6 * s, 2.0 * s);
          m.compose(pos, quat, scale);
          pineTopMats.push(m.clone());
        } else {
          // Warm low-poly Oak Tree
          pos.set(cx, -2.1, cz);
          scale.set(0.75 * s, 4.0 * s, 0.75 * s);
          m.compose(pos, quat, scale);
          trunkMats.push(m.clone());

          pos.set(cx, 1.4 * s, cz);
          scale.set(3.2 * s, 2.7 * s, 3.2 * s);
          m.compose(pos, quat, scale);
          oakCrownMats.push(m.clone());
        }
      }
    }

    const fenceInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      timberMat,
      fencePostMats.length
    );
    fenceInst.castShadow = true;
    fenceInst.receiveShadow = true;
    fencePostMats.forEach((mat, i) => fenceInst.setMatrixAt(i, mat));
    fenceInst.instanceMatrix.needsUpdate = true;
    this.root.add(fenceInst);

    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.45, 0.7, 1, 6),
      timberMat,
      trunkMats.length
    );
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;
    trunkMats.forEach((mat, i) => trunkInst.setMatrixAt(i, mat));
    trunkInst.instanceMatrix.needsUpdate = true;
    this.root.add(trunkInst);

    const pineInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1, 1.4, 7),
      pineLeafMat,
      pineTopMats.length
    );
    pineInst.castShadow = true;
    pineInst.receiveShadow = true;
    pineTopMats.forEach((mat, i) => pineInst.setMatrixAt(i, mat));
    pineInst.instanceMatrix.needsUpdate = true;
    this.root.add(pineInst);

    const oakInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 0),
      oakLeafMat,
      oakCrownMats.length
    );
    oakInst.castShadow = true;
    oakInst.receiveShadow = true;
    oakCrownMats.forEach((mat, i) => oakInst.setMatrixAt(i, mat));
    oakInst.instanceMatrix.needsUpdate = true;
    this.root.add(oakInst);

    const boulderInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 0),
      boulderMat,
      boulderMats.length
    );
    boulderInst.castShadow = true;
    boulderInst.receiveShadow = true;
    boulderMats.forEach((mat, i) => boulderInst.setMatrixAt(i, mat));
    boulderInst.instanceMatrix.needsUpdate = true;
    this.root.add(boulderInst);

    const brazierInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.55, 0.3, 2.4, 7),
      ironMat,
      brazierMats.length
    );
    brazierInst.castShadow = true;
    brazierMats.forEach((mat, i) => brazierInst.setMatrixAt(i, mat));
    brazierInst.instanceMatrix.needsUpdate = true;
    this.root.add(brazierInst);

    this.brazierFlamesMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.36, 0),
      flameMat,
      this.brazierPositions.length
    );
    this.root.add(this.brazierFlamesMesh);

    void stoneMat;
  }

  public pulseRift(laneIndex: number): void {
    const mat = this.riftMaterials[laneIndex];
    if (mat && mat.uniforms.uPulse) {
      mat.uniforms.uPulse.value = 1.0;
    }
  }

  public flashCore(laneIndex: number): void {
    const handle = this.coreHandles[laneIndex];
    if (handle && handle.mat.uniforms.uHitFlash) {
      handle.mat.uniforms.uHitFlash.value = 1.0;
    }
  }

  public update(time: number, dt: number, coreHpRatios: number[]): void {
    // Gentle medieval clock tower hands ticking
    for (const hand of this.clockHands) {
      hand.rotation.z = -time * 0.15;
    }

    for (const mat of this.riftMaterials) {
      mat.uniforms.uTime!.value = time;
      const curPulse = mat.uniforms.uPulse!.value as number;
      if (curPulse > 0) {
        mat.uniforms.uPulse!.value = Math.max(0, curPulse - dt * 1.4);
      }
    }
    for (const mat of this.spawnMaterials) {
      mat.uniforms.uTime!.value = time;
    }

    for (const core of this.coreHandles) {
      const ratio = coreHpRatios[core.laneIndex] ?? 1;
      core.mat.uniforms.uTime!.value = time;
      core.mat.uniforms.uHpRatio!.value = ratio;
      const flash = core.mat.uniforms.uHitFlash!.value as number;
      if (flash > 0) {
        core.mat.uniforms.uHitFlash!.value = Math.max(0, flash - dt * 3.2);
      }
      core.crystal.rotation.y = time * (ratio > 0 ? 0.55 : 0.02) + core.laneIndex;
      core.crystal.position.y =
        core.baseY + (ratio > 0 ? Math.sin(time * 2.0 + core.laneIndex) * 0.3 : -1.0);
    }

    for (let i = 0; i < this.brazierPositions.length; i++) {
      const p = this.brazierPositions[i]!;
      const flicker = 0.85 + Math.sin(time * 10 + i * 2.1) * 0.16 + Math.cos(time * 15 + i) * 0.1;
      this.dummy.position.set(p.x, p.y + (flicker - 1) * 0.18, p.z);
      this.dummy.rotation.set(0, time * 1.6 + i, 0);
      this.dummy.scale.set(flicker * 0.8, flicker * 1.25, flicker * 0.8);
      this.dummy.updateMatrix();
      this.brazierFlamesMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.brazierFlamesMesh.instanceMatrix.needsUpdate = true;
  }
}
