import * as THREE from 'three';
import { buildLaneFocusPoint, clamp, lerp } from '../core/CombatMath';

/**
 * Smooth damped isometric PerspectiveCamera rig:
 * - Follows human Hero in Lane 0 with scroll zoom and Space recenter
 * - Supports instant rival lane peeking (keys 1-8 or HUD lane strip clicks)
 * - Trauma-based screen shake for ultimates, mortars, and core hits
 */
export class CameraRig {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly targetPos = new THREE.Vector3(0, 0, -68);
  private readonly currentTarget = new THREE.Vector3(0, 0, -68);

  private zoom = 1.0; // 0.65 (close) .. 1.65 (wide overview)
  private targetZoom = 1.0;
  private trauma = 0;
  private peekLaneIndex: number | null = null; // null = follow human hero

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  public getPeekLane(): number | null {
    return this.peekLaneIndex;
  }

  public peekLane(laneIndex: number): void {
    if (laneIndex === 0) {
      this.recenterOnHero();
      return;
    }
    this.peekLaneIndex = clamp(laneIndex, 0, 7);
  }

  public recenterOnHero(): void {
    this.peekLaneIndex = null;
  }

  public adjustZoom(delta: number): void {
    this.targetZoom = clamp(this.targetZoom + delta, 0.65, 1.75);
  }

  public addTrauma(amount: number): void {
    this.trauma = Math.min(1.0, this.trauma + amount);
  }

  public update(
    dt: number,
    time: number,
    heroX: number,
    heroZ: number,
    isLobby: boolean
  ): void {
    this.zoom = lerp(this.zoom, this.targetZoom, Math.min(1, dt * 8));

    if (isLobby) {
      // Dramatic sweeping orbit around the 8-spoke radial citadel in Lobby
      const orbitAngle = time * 0.14;
      const rad = 115;
      this.camera.position.set(
        Math.cos(orbitAngle) * rad,
        68 + Math.sin(time * 0.25) * 6,
        Math.sin(orbitAngle) * rad
      );
      this.camera.lookAt(0, 6, 0);
      return;
    }

    if (this.peekLaneIndex !== null) {
      const pt = buildLaneFocusPoint(this.peekLaneIndex);
      this.targetPos.set(pt.x, 0, pt.z);
    } else {
      // Slight look-ahead up the lane from hero
      this.targetPos.set(heroX, 0, heroZ - 6);
    }

    const damping = 1 - Math.exp(-dt * 8.5);
    this.currentTarget.lerp(this.targetPos, damping);

    // Isometric offset showing multiple winding bends clearly for Bloons TD-style planning
    const peekBoost = this.peekLaneIndex !== null ? 1.2 : 1.0;
    const height = 52 * this.zoom * peekBoost;
    const backZ = 40 * this.zoom * peekBoost;

    // Trauma screen shake
    let shakeX = 0;
    let shakeY = 0;
    let shakeZ = 0;
    if (this.trauma > 0) {
      const shake = this.trauma * this.trauma * 1.45;
      shakeX = Math.sin(time * 53) * shake;
      shakeY = Math.cos(time * 61) * shake * 0.6;
      shakeZ = Math.sin(time * 47 + 1.3) * shake;
      this.trauma = Math.max(0, this.trauma - dt * 1.85);
    }

    this.camera.position.set(
      this.currentTarget.x + shakeX,
      height + shakeY,
      this.currentTarget.z + backZ + shakeZ
    );
    this.camera.lookAt(this.currentTarget.x, 1.0, this.currentTarget.z);
  }
}
