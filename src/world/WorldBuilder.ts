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
 * Constructs a smooth 3D extruded ribbon mesh following a polyline in the XZ plane.
 * U maps [0..1] across road width (brass curbs on left/right), V tiles along path length.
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
    vCoords.push(accumDist / 9.0);

    // Smooth miter normal from adjacent segments
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(n - 1, i + 1)]!;
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;

    // Perpendicular in XZ plane
    const nx = -tz;
    const nz = tx;

    leftPts.push({ x: p.x + nx * halfW, z: p.z + nz * halfW });
    rightPts.push({ x: p.x - nx * halfW, z: p.z - nz * halfW });
  }

  // Top surface vertices (2 per waypoint)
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

  // Raised side skirt curbs so the winding path stands crisply above the buildable stone turf
  const sideBase = n * 2;
  const yBot = yTop - thickness;
  for (let i = 0; i < n; i++) {
    const L = leftPts[i]!;
    const R = rightPts[i]!;
    const v = vCoords[i]!;
    // Left skirt
    positions.push(L.x, yTop, L.z, L.x, yBot, L.z);
    uvs.push(0.02, v, 0.02, v);
    // Right skirt
    positions.push(R.x, yTop, R.z, R.x, yBot, R.z);
    uvs.push(0.98, v, 0.98, v);
  }
  for (let i = 0; i < n - 1; i++) {
    const o0 = sideBase + i * 4;
    const o1 = sideBase + (i + 1) * 4;
    // Left outer face
    indices.push(o0, o0 + 1, o1, o1, o0 + 1, o1 + 1);
    // Right outer face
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
 * Builds a wide trapezoidal stone deck geometry in lane-local space (local +Z = outward r).
 */
function buildTrapezoidDeckGeometry(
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
  // Shape is in XY plane -> rotate so shape Y becomes +Z and extrude depth goes down along -Y
  extrude.rotateX(Math.PI / 2);
  // Tile UVs nicely for stone masonry
  const pos = extrude.attributes.position!;
  const uv = extrude.attributes.uv!;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) * 0.035, pos.getZ(i) * 0.035);
  }
  uv.needsUpdate = true;
  extrude.computeVertexNormals();
  return extrude;
}

export class WorldBuilder {
  public readonly root = new THREE.Group();
  public readonly textures: ProceduralTextureSet;
  public readonly coreHandles: CoreVisualHandle[] = [];
  public readonly groundPlane: THREE.Mesh;

  private readonly riftMaterials: THREE.ShaderMaterial[] = [];
  private readonly spawnMaterials: THREE.ShaderMaterial[] = [];
  private readonly obeliskRingGroup = new THREE.Group();
  private obeliskCrystal!: THREE.Mesh;
  private torchFlamesMesh!: THREE.InstancedMesh;
  private torchPositions: THREE.Vector3[] = [];
  private readonly dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    this.textures = createProceduralTextures();
    // Ensure road texture wraps cleanly along arbitrary curved path lengths
    this.textures.roadAlbedo.repeat.set(1, 1);
    this.textures.roadBump.repeat.set(1, 1);
    this.textures.stoneAlbedo.repeat.set(1, 1);
    this.textures.stoneBump.repeat.set(1, 1);
    this.textures.stoneRoughness.repeat.set(1, 1);

    // Invisible mathematical raycast ground plane at y = 0
    this.groundPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(380, 380),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.groundPlane.rotation.x = -Math.PI / 2;
    this.groundPlane.name = 'ground_raycast';
    this.root.add(this.groundPlane);

    this.buildSkyAndAbyss();
    this.buildCentralObelisk();
    this.buildAllEightLanes();
    this.buildInstancedCitadelDecor();

    scene.add(this.root);
  }

  private buildSkyAndAbyss(): void {
    const abyssMat = new THREE.MeshStandardMaterial({
      color: 0x080b13,
      map: this.textures.basaltAlbedo,
      roughness: 0.95,
      metalness: 0.1,
    });
    const abyssFloor = new THREE.Mesh(new THREE.CircleGeometry(250, 48), abyssMat);
    abyssFloor.rotation.x = -Math.PI / 2;
    abyssFloor.position.y = -12;
    this.root.add(abyssFloor);

    const abyssRing = new THREE.Mesh(
      new THREE.RingGeometry(24, 150, 64),
      new THREE.MeshBasicMaterial({
        color: 0x162238,
        transparent: true,
        opacity: 0.4,
        side: THREE.DoubleSide,
      })
    );
    abyssRing.rotation.x = -Math.PI / 2;
    abyssRing.position.y = -4.5;
    this.root.add(abyssRing);
  }

  private buildCentralObelisk(): void {
    const basaltMat = new THREE.MeshStandardMaterial({
      map: this.textures.basaltAlbedo,
      bumpMap: this.textures.basaltBump,
      bumpScale: 0.25,
      roughness: 0.72,
      metalness: 0.22,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      map: this.textures.brassAlbedo,
      roughnessMap: this.textures.brassRoughness,
      roughness: 0.35,
      metalness: 0.85,
    });

    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(24, 27, 3.2, 8), basaltMat);
    plaza.position.y = -1.4;
    plaza.rotation.y = Math.PI / 8;
    plaza.receiveShadow = true;
    plaza.castShadow = true;
    this.root.add(plaza);

    const plazaTrim = new THREE.Mesh(new THREE.TorusGeometry(24.1, 0.45, 10, 48), brassMat);
    plazaTrim.rotation.x = Math.PI / 2;
    plazaTrim.position.y = 0.22;
    this.root.add(plazaTrim);

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 11.5, 5.5, 8), basaltMat);
    pedestal.position.y = 2.75;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    this.root.add(pedestal);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 5.8, 28, 8), basaltMat);
    spire.position.y = 18;
    spire.castShadow = true;
    spire.receiveShadow = true;
    this.root.add(spire);

    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.65, 24, 0.9), brassMat);
      rib.position.set(Math.cos(a) * 4.3, 15, Math.sin(a) * 4.3);
      rib.rotation.y = -a;
      this.root.add(rib);
    }

    const obeliskCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.3,
    });
    this.obeliskCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(3.4, 0), obeliskCrystalMat);
    this.obeliskCrystal.position.y = 35.5;
    this.obeliskCrystal.scale.set(0.85, 1.6, 0.85);
    this.root.add(this.obeliskCrystal);

    this.obeliskRingGroup.position.y = 33.5;
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.8,
    });
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.22, 8, 48), ringMat);
    r1.rotation.x = Math.PI / 3;
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(8.4, 0.18, 8, 48), ringMat);
    r2.rotation.y = Math.PI / 4;
    r2.rotation.x = -Math.PI / 3;
    this.obeliskRingGroup.add(r1, r2);
    this.root.add(this.obeliskRingGroup);
  }

  private buildAllEightLanes(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x9aa8bf,
      map: this.textures.stoneAlbedo,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.22,
      roughnessMap: this.textures.stoneRoughness,
      roughness: 0.84,
      metalness: 0.12,
    });
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      map: this.textures.roadAlbedo,
      bumpMap: this.textures.roadBump,
      bumpScale: 0.18,
      roughness: 0.7,
      metalness: 0.22,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      map: this.textures.brassAlbedo,
      roughnessMap: this.textures.brassRoughness,
      roughness: 0.35,
      metalness: 0.85,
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

    const deckGeo = buildTrapezoidDeckGeometry(
      CITADEL_GEO.innerPlazaRadius - 2,
      CITADEL_GEO.outerRimRadius,
      getLaneHalfWidth(CITADEL_GEO.innerPlazaRadius),
      getLaneHalfWidth(CITADEL_GEO.outerRimRadius),
      3.0
    );

    for (let lane = 0; lane < LANE_COUNT; lane++) {
      const theme = FACTION_THEMES[lane]!;
      const angle = getLaneAngle(lane);
      const laneGroup = new THREE.Group();
      laneGroup.rotation.y = Math.PI / 2 - angle;
      this.root.add(laneGroup);

      // 1. Wide Trapezoidal Stone Fortress Deck (buildable turf everywhere off-road!)
      const deck = new THREE.Mesh(deckGeo, stoneMat);
      deck.position.y = 0;
      deck.receiveShadow = true;
      deck.castShadow = true;
      laneGroup.add(deck);

      // 2. Smooth Curved Serpentine 3D Stone Road Ribbon with Raised Golden Curbs
      const waypoints = buildLaneWaypoints(lane);
      const roadGeo = buildCurvedRoadGeometry(
        waypoints,
        CITADEL_GEO.roadWidth,
        0.24,
        0.24
      );
      const roadMesh = new THREE.Mesh(roadGeo, roadMat);
      roadMesh.receiveShadow = true;
      this.root.add(roadMesh);

      // 3. Faction-colored inlay glow strips along the flared outer edges of the trapezoidal wedge
      const factionGlowMat = new THREE.MeshStandardMaterial({
        color: theme.primaryHex,
        emissive: theme.primaryHex,
        emissiveIntensity: 0.9,
        roughness: 0.3,
        metalness: 0.5,
      });
      const rStart = CITADEL_GEO.innerPlazaRadius + 4;
      const rEnd = CITADEL_GEO.outerRimRadius - 4;
      const wStart = getLaneHalfWidth(rStart) - 0.85;
      const wEnd = getLaneHalfWidth(rEnd) - 0.85;
      const edgeLen = Math.hypot(rEnd - rStart, wEnd - wStart);
      const edgeTilt = Math.atan2(wEnd - wStart, rEnd - rStart);
      for (const side of [-1, 1]) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.36, 0.16, edgeLen),
          factionGlowMat
        );
        stripe.position.set(side * (wStart + wEnd) * 0.5, 0.12, (rStart + rEnd) * 0.5);
        stripe.rotation.y = side * edgeTilt;
        laneGroup.add(stripe);
      }

      // 4. Painted Minion Rally Zone
      const rallyPt = buildRallyPoint(lane);
      const rallyPlane = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 8.5), rallyMat);
      rallyPlane.rotation.x = -Math.PI / 2;
      rallyPlane.rotation.z = -(Math.PI / 2 - angle);
      rallyPlane.position.set(rallyPt.x, 0.27, rallyPt.z);
      this.root.add(rallyPlane);

      // 5. Hero Regen Sanctuary Pad (placed cleanly beside Core off the road)
      const regenPt = buildRegenPadPoint(lane);
      const regenPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(CITADEL_GEO.regenPadSize * 2, CITADEL_GEO.regenPadSize * 2),
        regenMat
      );
      regenPlane.rotation.x = -Math.PI / 2;
      regenPlane.position.set(regenPt.x, 0.08, regenPt.z);
      this.root.add(regenPlane);

      // 6. Bastion Core Crystal + Pedestal
      const corePt = buildCorePoint(lane);
      const corePedestal = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.3, 1.4, 8), stoneMat);
      corePedestal.position.set(corePt.x, 0.7, corePt.z);
      corePedestal.castShadow = true;
      corePedestal.receiveShadow = true;
      this.root.add(corePedestal);

      const coreMat = createCoreCrystalMaterial(theme.primaryHex);
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(2.3, 0), coreMat);
      crystal.scale.set(0.85, 1.55, 0.85);
      crystal.position.set(corePt.x, 4.8, corePt.z);
      crystal.castShadow = true;
      this.root.add(crystal);

      const coreRing = new THREE.Mesh(
        new THREE.TorusGeometry(3.2, 0.16, 8, 32),
        brassMat
      );
      coreRing.rotation.x = Math.PI / 2;
      coreRing.position.set(corePt.x, 2.2, corePt.z);
      this.root.add(coreRing);

      this.coreHandles.push({
        laneIndex: lane,
        crystal,
        mat: coreMat,
        ring: coreRing,
        baseY: 4.8,
      });

      // 7. Outer Wave Spawn Portal Archway + Swirling Fire Shader
      const spawnMat = createWaveSpawnPortalMaterial();
      this.spawnMaterials.push(spawnMat);
      const spawnArchGroup = new THREE.Group();
      spawnArchGroup.position.set(0, 0, CITADEL_GEO.spawnRadius + 1.5);
      const pillarGeo = new THREE.BoxGeometry(2.2, 9.5, 2.4);
      const leftPillar = new THREE.Mesh(pillarGeo, stoneMat);
      leftPillar.position.set(-4.8, 4.75, 0);
      leftPillar.castShadow = true;
      const rightPillar = new THREE.Mesh(pillarGeo, stoneMat);
      rightPillar.position.set(4.8, 4.75, 0);
      rightPillar.castShadow = true;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(12.2, 2.0, 2.8), stoneMat);
      lintel.position.set(0, 9.8, 0);
      lintel.castShadow = true;
      const portalDisc = new THREE.Mesh(new THREE.PlaneGeometry(8.0, 8.2), spawnMat);
      portalDisc.position.set(0, 4.4, -0.2);
      spawnArchGroup.add(leftPillar, rightPillar, lintel, portalDisc);
      laneGroup.add(spawnArchGroup);

      // 8. Swirling Purple Rival Send Rift beside the outer switchback
      const riftPt = buildRiftSpawnPoint(lane);
      const riftMat = createRiftPortalMaterial();
      this.riftMaterials.push(riftMat);

      const riftGroup = new THREE.Group();
      riftGroup.position.set(riftPt.x, 0.35, riftPt.z);
      riftGroup.rotation.y = Math.PI / 2 - angle - 0.35;

      const riftRing = new THREE.Mesh(
        new THREE.TorusGeometry(2.6, 0.25, 10, 28),
        new THREE.MeshStandardMaterial({
          color: 0x3b0764,
          emissive: 0x9333ea,
          emissiveIntensity: 1.1,
          roughness: 0.4,
          metalness: 0.7,
        })
      );
      riftRing.position.y = 2.9;
      const riftDisc = new THREE.Mesh(new THREE.PlaneGeometry(5.1, 5.1), riftMat);
      riftDisc.position.y = 2.9;
      const riftFloorGlow = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), riftMat);
      riftFloorGlow.rotation.x = -Math.PI / 2;
      riftFloorGlow.position.y = 0.04;
      riftGroup.add(riftRing, riftDisc, riftFloorGlow);
      this.root.add(riftGroup);

      // 9. Faction Banner Standards flanking the Core
      const bannerClothMat = new THREE.MeshStandardMaterial({
        color: theme.primaryHex,
        emissive: theme.primaryHex,
        emissiveIntensity: 0.35,
        roughness: 0.65,
        side: THREE.DoubleSide,
      });
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 8.2, 8), brassMat);
        pole.position.set(side * 8.6, 4.1, CITADEL_GEO.coreRadius + 2.5);
        pole.castShadow = true;
        const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 4.4), bannerClothMat);
        cloth.position.set(side * 8.6, 5.4, CITADEL_GEO.coreRadius + 2.75);
        laneGroup.add(pole, cloth);
      }
    }
  }

  private buildInstancedCitadelDecor(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.textures.stoneAlbedo,
      roughness: 0.85,
      metalness: 0.12,
    });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.55,
      roughness: 0.2,
      metalness: 0.3,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      map: this.textures.brassAlbedo,
      roughness: 0.35,
      metalness: 0.82,
    });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xffa726,
    });

    const battlementMatrices: THREE.Matrix4[] = [];
    const crystalMatrices: THREE.Matrix4[] = [];
    const torchPostMatrices: THREE.Matrix4[] = [];
    this.torchPositions = [];

    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    for (let lane = 0; lane < LANE_COUNT; lane++) {
      const angle = getLaneAngle(lane);
      quat.setFromAxisAngle(up, Math.PI / 2 - angle);

      // Perimeter wall battlements following the flared trapezoidal edges
      for (const side of [-1, 1]) {
        for (let r = 38; r <= 134; r += 12) {
          const edgeLat = getLaneHalfWidth(r) - 0.55;
          const pt = laneLocalToWorld(lane, r, side * edgeLat);
          pos.set(pt.x, 1.05, pt.z);
          scale.set(1.2, 2.1 + ((r / 12) % 2) * 0.55, 1.8);
          m.compose(pos, quat, scale);
          battlementMatrices.push(m.clone());

          if (r % 24 === 14) {
            const tpt = laneLocalToWorld(lane, r, side * (edgeLat - 1.25));
            pos.set(tpt.x, 1.9, tpt.z);
            scale.set(1, 1, 1);
            m.compose(pos, quat, scale);
            torchPostMatrices.push(m.clone());
            this.torchPositions.push(new THREE.Vector3(tpt.x, 3.8, tpt.z));
          }
        }
      }

      // Floating arcane crystals in the chasm between trapezoidal wedges
      const midAngle = angle + Math.PI / LANE_COUNT;
      for (let k = 0; k < 5; k++) {
        const r = 48 + k * 21;
        const cx = Math.cos(midAngle) * r;
        const cz = Math.sin(midAngle) * r;
        pos.set(cx, -2.5 + (k % 3) * 1.4, cz);
        quat.setFromAxisAngle(up, midAngle + k * 0.7);
        const s = 1.6 + (k % 2) * 0.9;
        scale.set(s * 0.65, s * 2.1, s * 0.65);
        m.compose(pos, quat, scale);
        crystalMatrices.push(m.clone());
      }
    }

    const battlementInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      stoneMat,
      battlementMatrices.length
    );
    battlementInst.castShadow = true;
    battlementInst.receiveShadow = true;
    battlementMatrices.forEach((mat, i) => battlementInst.setMatrixAt(i, mat));
    battlementInst.instanceMatrix.needsUpdate = true;
    this.root.add(battlementInst);

    const crystalInst = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(1, 0),
      crystalMat,
      crystalMatrices.length
    );
    crystalMatrices.forEach((mat, i) => crystalInst.setMatrixAt(i, mat));
    crystalInst.instanceMatrix.needsUpdate = true;
    this.root.add(crystalInst);

    const torchPostInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.18, 0.28, 3.6, 6),
      brassMat,
      torchPostMatrices.length
    );
    torchPostMatrices.forEach((mat, i) => torchPostInst.setMatrixAt(i, mat));
    torchPostInst.instanceMatrix.needsUpdate = true;
    this.root.add(torchPostInst);

    this.torchFlamesMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.42, 0),
      flameMat,
      this.torchPositions.length
    );
    this.root.add(this.torchFlamesMesh);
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
    this.obeliskCrystal.rotation.y = time * 0.7;
    this.obeliskCrystal.position.y = 35.5 + Math.sin(time * 1.8) * 0.9;
    this.obeliskRingGroup.rotation.y = -time * 0.45;
    this.obeliskRingGroup.rotation.z = Math.sin(time * 0.5) * 0.15;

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
      core.crystal.rotation.y = time * (ratio > 0 ? 0.9 : 0.05) + core.laneIndex;
      core.crystal.position.y =
        core.baseY + (ratio > 0 ? Math.sin(time * 2.4 + core.laneIndex) * 0.45 : -1.2);
      core.ring.rotation.z = time * 0.6;
    }

    for (let i = 0; i < this.torchPositions.length; i++) {
      const p = this.torchPositions[i]!;
      const flicker = 0.85 + Math.sin(time * 11 + i * 2.1) * 0.18 + Math.cos(time * 17 + i) * 0.1;
      this.dummy.position.set(p.x, p.y + (flicker - 1) * 0.25, p.z);
      this.dummy.rotation.set(0, time * 2 + i, 0);
      this.dummy.scale.set(flicker * 0.85, flicker * 1.4, flicker * 0.85);
      this.dummy.updateMatrix();
      this.torchFlamesMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.torchFlamesMesh.instanceMatrix.needsUpdate = true;
  }
}
