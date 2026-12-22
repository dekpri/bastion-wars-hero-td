import type { TowerEntity, Vec2 } from './types';

export const LANE_COUNT = 8;

// Radial citadel dimensions (~300 x 300 world units) with wide trapezoidal wedges
export const CITADEL_GEO = {
  obeliskRadius: 16,
  innerPlazaRadius: 24,
  coreRadius: 31,
  coreExclusionRadius: 5.2,
  regenPadLocal: { r: 38.5, lateral: -7.8 },
  regenPadSize: 4.2,
  rallyZoneLocal: { r: 64, lateral: 0 },
  roadWidth: 5.4,
  roadHalfWidth: 2.7,
  towerFootprintRadius: 1.95,
  towerMinSpacing: 4.3,
  spawnRadius: 128,
  riftLocal: { r: 118, lateral: 17.5 },
  outerRimRadius: 142,
  // Speed multiplier compensating for the longer serpentine track (~2.4x path length)
  windingSpeedMultiplier: 1.78,
};

/**
 * Half-width of the buildable stone fortress wedge at radial distance `r`.
 * Carefully bounded so all 8 radial spokes stay separated by a dramatic chasm with zero overlap.
 */
export function getLaneHalfWidth(r: number): number {
  const t = clamp((r - CITADEL_GEO.innerPlazaRadius) / (CITADEL_GEO.outerRimRadius - CITADEL_GEO.innerPlazaRadius), 0, 1);
  return 11.2 + t * 23.5; // 11.2 near inner plaza -> 34.7 at outer rim
}

/**
 * Lane 0 points straight along -Z (up on screen for isometric camera looking toward -Z).
 */
export function getLaneAngle(laneIndex: number): number {
  return -Math.PI / 2 + (laneIndex * Math.PI * 2) / LANE_COUNT;
}

export function getLaneBasis(laneIndex: number): {
  dirX: number;
  dirZ: number;
  rightX: number;
  rightZ: number;
  angle: number;
} {
  const angle = getLaneAngle(laneIndex);
  const dirX = Math.cos(angle);
  const dirZ = Math.sin(angle);
  const rightX = -dirZ;
  const rightZ = dirX;
  return { dirX, dirZ, rightX, rightZ, angle };
}

export function laneLocalToWorld(laneIndex: number, r: number, lateral = 0): Vec2 {
  const { dirX, dirZ, rightX, rightZ } = getLaneBasis(laneIndex);
  return {
    x: dirX * r + rightX * lateral,
    z: dirZ * r + rightZ * lateral,
  };
}

export function worldToLaneLocal(laneIndex: number, x: number, z: number): { r: number; lateral: number } {
  const { dirX, dirZ, rightX, rightZ } = getLaneBasis(laneIndex);
  return {
    r: x * dirX + z * dirZ,
    lateral: x * rightX + z * rightZ,
  };
}

/**
 * Clamps a world point inside the playable bounds of the trapezoidal lane wedge.
 */
export function clampToLaneBounds(laneIndex: number, x: number, z: number): Vec2 {
  const local = worldToLaneLocal(laneIndex, x, z);
  const clampedR = clamp(local.r, CITADEL_GEO.coreRadius + 3.2, CITADEL_GEO.spawnRadius - 2.0);
  const maxLat = getLaneHalfWidth(clampedR) - 2.0;
  const clampedLat = clamp(local.lateral, -maxLat, maxLat);
  return laneLocalToWorld(laneIndex, clampedR, clampedLat);
}

/**
 * Control points in lane-local (r, lateral) for a classic serpentine switchback TD track.
 * Features 3 major hairpin S-bends creating tactical inner islands where a single tower
 * covers 2 to 3 separate passes of the enemy wave!
 */
const SERPENTINE_CONTROL_POINTS: ReadonlyArray<{ r: number; lat: number }> = [
  { r: 127, lat: 0 },
  { r: 120, lat: 0 },
  { r: 118, lat: 20 },
  { r: 106, lat: 20 },
  { r: 105, lat: -19 },
  { r: 92, lat: -19 },
  { r: 91, lat: 16.5 },
  { r: 78, lat: 16.5 },
  { r: 77, lat: -14.5 },
  { r: 64, lat: -14.5 },
  { r: 63, lat: 11.5 },
  { r: 51, lat: 11.5 },
  { r: 49, lat: -6.5 },
  { r: 41, lat: 0 },
  { r: 32.5, lat: 0 },
];

/**
 * Applies Chaikin corner-cutting subdivision so switchback corners form smooth curved TD bends.
 */
function smoothPolyline(pts: Vec2[], iterations = 2): Vec2[] {
  let current = pts;
  for (let it = 0; it < iterations; it++) {
    const next: Vec2[] = [current[0]!];
    for (let i = 0; i < current.length - 1; i++) {
      const a = current[i]!;
      const b = current[i + 1]!;
      if (i > 0) {
        next.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 });
      }
      if (i < current.length - 2) {
        next.push({ x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
      }
    }
    next.push(current[current.length - 1]!);
    current = next;
  }
  return current;
}

/**
 * Generates smooth curved serpentine waypoints from Outer Wave Spawn Portal to Bastion Core Crystal.
 */
export function buildLaneWaypoints(laneIndex: number): Vec2[] {
  const raw = SERPENTINE_CONTROL_POINTS.map((p) => laneLocalToWorld(laneIndex, p.r, p.lat));
  return smoothPolyline(raw, 2);
}

/**
 * Computes total polyline length for accurate enemy progress calculation.
 */
export function computePolylineLength(pts: Vec2[]): number {
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    total += dist(pts[i]!.x, pts[i]!.z, pts[i + 1]!.x, pts[i + 1]!.z);
  }
  return Math.max(1, total);
}

export function buildRiftSpawnPoint(laneIndex: number): Vec2 {
  return laneLocalToWorld(laneIndex, CITADEL_GEO.riftLocal.r, CITADEL_GEO.riftLocal.lateral);
}

export function buildCorePoint(laneIndex: number): Vec2 {
  return laneLocalToWorld(laneIndex, CITADEL_GEO.coreRadius, 0);
}

export function buildRegenPadPoint(laneIndex: number): Vec2 {
  return laneLocalToWorld(
    laneIndex,
    CITADEL_GEO.regenPadLocal.r,
    CITADEL_GEO.regenPadLocal.lateral
  );
}

export function buildRallyPoint(laneIndex: number): Vec2 {
  return laneLocalToWorld(
    laneIndex,
    CITADEL_GEO.rallyZoneLocal.r,
    CITADEL_GEO.rallyZoneLocal.lateral
  );
}

export function buildLaneFocusPoint(laneIndex: number): Vec2 {
  return laneLocalToWorld(laneIndex, 78, 0);
}

export function pointToSegmentDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq <= 1e-6) return distSq(px, pz, ax, az);
  const t = clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0, 1);
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return distSq(px, pz, cx, cz);
}

export function distanceToTrack(x: number, z: number, waypoints: Vec2[]): number {
  let minSq = Infinity;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]!;
    const b = waypoints[i + 1]!;
    const d2 = pointToSegmentDistSq(x, z, a.x, a.z, b.x, b.z);
    if (d2 < minSq) minSq = d2;
  }
  return Math.sqrt(minSq);
}

export interface PlacementValidation {
  valid: boolean;
  reason?: string;
}

/**
 * Bloons TD-style free tower placement validator:
 * Allows placing unlimited towers anywhere on buildable fortress stone turf
 * inside the player's lane as long as it does not overlap the winding road,
 * landmarks (Core, Regen Pad, Rift), or other towers.
 */
export function validateTowerPlacement(
  laneIndex: number,
  x: number,
  z: number,
  laneTowers: TowerEntity[],
  waypoints: Vec2[]
): PlacementValidation {
  const local = worldToLaneLocal(laneIndex, x, z);

  // 1. Inside playable trapezoidal lane wedge
  if (local.r < CITADEL_GEO.coreRadius + 4.5 || local.r > CITADEL_GEO.spawnRadius - 3.5) {
    return { valid: false, reason: 'Outside lane bounds' };
  }
  const maxLat = getLaneHalfWidth(local.r) - CITADEL_GEO.towerFootprintRadius - 1.1;
  if (Math.abs(local.lateral) > maxLat) {
    return { valid: false, reason: 'Too close to lane edge' };
  }

  // 2. Clear of Core, Regen Sanctuary, and Rival Send Rift
  const core = buildCorePoint(laneIndex);
  if (distSq(x, z, core.x, core.z) < (CITADEL_GEO.coreExclusionRadius + CITADEL_GEO.towerFootprintRadius) ** 2) {
    return { valid: false, reason: 'Blocked by Bastion Core' };
  }
  const regen = buildRegenPadPoint(laneIndex);
  if (distSq(x, z, regen.x, regen.z) < (CITADEL_GEO.regenPadSize + CITADEL_GEO.towerFootprintRadius * 0.7) ** 2) {
    return { valid: false, reason: 'Blocked by Regen Sanctuary' };
  }
  const rift = buildRiftSpawnPoint(laneIndex);
  if (distSq(x, z, rift.x, rift.z) < 4.5 * 4.5) {
    return { valid: false, reason: 'Blocked by Send Rift' };
  }

  // 3. Clear of the winding road track
  const minRoadDist = CITADEL_GEO.roadHalfWidth + CITADEL_GEO.towerFootprintRadius;
  if (distanceToTrack(x, z, waypoints) < minRoadDist) {
    return { valid: false, reason: 'Cannot build on the road' };
  }

  // 4. Clear of existing towers
  const minSpacingSq = CITADEL_GEO.towerMinSpacing * CITADEL_GEO.towerMinSpacing;
  for (const t of laneTowers) {
    if (distSq(x, z, t.x, t.z) < minSpacingSq) {
      return { valid: false, reason: 'Overlaps another tower' };
    }
  }

  return { valid: true };
}

/**
 * Counts how many smoothed waypoints of the winding track fall within `range` of `(x, z)`
 * to score tactical multi-bend spots for Bot AI planning.
 */
export function scoreTrackCoverage(x: number, z: number, range: number, waypoints: Vec2[]): number {
  const r2 = range * range;
  let covered = 0;
  for (const wp of waypoints) {
    if (distSq(x, z, wp.x, wp.z) <= r2) {
      covered += 1;
    }
  }
  return covered;
}

export function distSq(ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  return dx * dx + dz * dz;
}

export function dist(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(bx - ax, bz - az);
}

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function computeMitigatedDamage(
  rawDamage: number,
  effectiveArmor: number,
  markBonusPct = 0
): number {
  const amp = 1 + Math.max(0, markBonusPct);
  let mult: number;
  if (effectiveArmor >= 0) {
    mult = 100 / (100 + effectiveArmor * 6);
  } else {
    mult = Math.min(1.65, 1 + Math.abs(effectiveArmor) * 0.045);
  }
  return Math.max(1, rawDamage * mult * amp);
}

export function yawFromDelta(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}
