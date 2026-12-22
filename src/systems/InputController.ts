import * as THREE from 'three';
import type { DockTab, PlayerInputState, SkillSlot } from '../core/types';

export interface InputCallbacks {
  onGroundClick: (x: number, z: number) => boolean; // returns true if click was consumed (tower place/select)
  onTouchDragGhost: (x: number, z: number) => void;
  onCancelPlacement: () => void;
  onRecenter: () => void;
  onPeekLane: (laneIndex: number) => void;
  onSelectDockTab: (tab: DockTab) => void;
  onZoom: (delta: number) => void;
  onUserInteraction: () => void;
}

/**
 * Unified Desktop + Mobile Touch input controller:
 * - Desktop: WASD, mouse hover/click free placement, LMB attack, RMB/Esc cancel, Q/E/R, 1-8 peek, wheel zoom
 * - Mobile: Virtual thumbstick, 2-finger pinch-to-zoom, touch drag-to-aim ghost ("Drop & Lock"),
 *           tap-to-place/select, and touch Attack/Recenter/Skill buttons
 */
export class InputController {
  public readonly state: PlayerInputState = {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: -74,
    attackHeld: false,
    skillQueue: [],
  };

  public cursorWorldX = 0;
  public cursorWorldZ = -74;
  public cursorOnGround = false;
  public isTouchPlacing = false;

  private readonly keys = new Set<string>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(0, 0);
  private readonly camera: THREE.PerspectiveCamera;
  private readonly groundPlane: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: InputCallbacks;

  private touchMoveX = 0;
  private touchMoveZ = 0;

  // Multi-touch tracking for pinch-to-zoom and drag-vs-tap detection
  private readonly activePointers = new Map<number, { x: number; y: number }>();
  private pinchStartDist = 0;
  private primaryPointerId: number | null = null;
  private primaryDownPos = { x: 0, y: 0 };
  private primaryDragged = false;
  private isPlacingMode = false;

  constructor(
    canvas: HTMLCanvasElement,
    camera: THREE.PerspectiveCamera,
    groundPlane: THREE.Mesh,
    callbacks: InputCallbacks
  ) {
    this.canvas = canvas;
    this.camera = camera;
    this.groundPlane = groundPlane;
    this.callbacks = callbacks;

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  public setTouchJoystick(nx: number, nz: number): void {
    this.touchMoveX = nx;
    this.touchMoveZ = nz;
  }

  public queueSkill(slot: SkillSlot): void {
    this.callbacks.onUserInteraction();
    if (this.state.skillQueue.length < 3) {
      this.state.skillQueue.push(slot);
    }
  }

  public setTouchAttack(held: boolean): void {
    this.callbacks.onUserInteraction();
    this.state.attackHeld = held;
  }

  public setGhostWorldPos(x: number, z: number): void {
    this.cursorWorldX = x;
    this.cursorWorldZ = z;
    this.cursorOnGround = true;
  }

  public updateMovementVector(): void {
    let mx = 0;
    let mz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;

    if (Math.abs(this.touchMoveX) > 0.05 || Math.abs(this.touchMoveZ) > 0.05) {
      mx = this.touchMoveX;
      mz = this.touchMoveZ;
    }

    this.state.moveX = mx;
    this.state.moveZ = mz;
  }

  public updateHoverRaycast(isPlacingTower: boolean): void {
    this.isPlacingMode = isPlacingTower;
    // On touch devices in Drop & Lock mode, keep locked ghost coordinates unless actively moving mouse
    if (!this.isTouchPlacing) {
      const pt = this.raycastGround(this.pointerNdc.x, this.pointerNdc.y);
      if (pt) {
        this.cursorWorldX = pt.x;
        this.cursorWorldZ = pt.z;
        this.state.aimX = pt.x;
        this.state.aimZ = pt.z;
        this.cursorOnGround = true;
      }
    }
    this.canvas.style.cursor = isPlacingTower ? 'cell' : 'crosshair';
  }

  private raycastGround(ndcX: number, ndcY: number): THREE.Vector3 | null {
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObject(this.groundPlane, false);
    return hits.length > 0 && hits[0] ? hits[0].point : null;
  }

  private clientToNdc(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * 2 - 1,
      y: -((clientY - rect.top) / rect.height) * 2 + 1,
    };
  }

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    this.callbacks.onCancelPlacement();
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.callbacks.onUserInteraction();
    this.keys.add(e.code);

    if (e.code === 'KeyQ') this.queueSkill('Q');
    else if (e.code === 'KeyE') this.queueSkill('E');
    else if (e.code === 'KeyR') this.queueSkill('R');
    else if (e.code === 'Space') {
      e.preventDefault();
      this.callbacks.onRecenter();
    } else if (e.code === 'Escape') {
      this.callbacks.onCancelPlacement();
    } else if (e.code.startsWith('Digit')) {
      const num = parseInt(e.code.replace('Digit', ''), 10);
      if (num >= 1 && num <= 8) {
        if (e.altKey) {
          const tabs: DockTab[] = ['towers', 'hero', 'squad', 'send'];
          const tab = tabs[num - 1];
          if (tab) this.callbacks.onSelectDockTab(tab);
        } else {
          this.callbacks.onPeekLane(num - 1);
        }
      }
    } else if (e.code === 'F1') {
      e.preventDefault();
      this.callbacks.onSelectDockTab('towers');
    } else if (e.code === 'F2') {
      e.preventDefault();
      this.callbacks.onSelectDockTab('hero');
    } else if (e.code === 'F3') {
      e.preventDefault();
      this.callbacks.onSelectDockTab('squad');
    } else if (e.code === 'F4') {
      e.preventDefault();
      this.callbacks.onSelectDockTab('send');
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
    this.state.attackHeld = false;
    this.activePointers.clear();
    this.primaryPointerId = null;
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    const ndc = this.clientToNdc(e.clientX, e.clientY);
    if (e.pointerType === 'mouse') {
      this.isTouchPlacing = false;
      this.pointerNdc.set(ndc.x, ndc.y);
      return;
    }

    // Touch multi-pointer handling
    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 2-finger pinch-to-zoom
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y);
      if (this.pinchStartDist > 0) {
        const delta = (this.pinchStartDist - dist) * 0.0045;
        this.callbacks.onZoom(delta);
      }
      this.pinchStartDist = dist;
      this.primaryDragged = true;
      return;
    }

    // 1-finger touch drag to slide tower ghost & range ring across the winding bends!
    if (e.pointerId === this.primaryPointerId) {
      const moveDist = Math.hypot(
        e.clientX - this.primaryDownPos.x,
        e.clientY - this.primaryDownPos.y
      );
      if (moveDist > 10) {
        this.primaryDragged = true;
      }
      const pt = this.raycastGround(ndc.x, ndc.y);
      if (pt) {
        this.cursorWorldX = pt.x;
        this.cursorWorldZ = pt.z;
        this.state.aimX = pt.x;
        this.state.aimZ = pt.z;
        this.cursorOnGround = true;
        if (this.isPlacingMode) {
          this.isTouchPlacing = true;
          this.callbacks.onTouchDragGhost(pt.x, pt.z);
        }
      }
    }
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button === 2) {
      this.callbacks.onCancelPlacement();
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    this.callbacks.onUserInteraction();
    const ndc = this.clientToNdc(e.clientX, e.clientY);

    if (e.pointerType === 'mouse') {
      this.isTouchPlacing = false;
      this.pointerNdc.set(ndc.x, ndc.y);
      const pt = this.raycastGround(ndc.x, ndc.y);
      if (pt) {
        this.cursorWorldX = pt.x;
        this.cursorWorldZ = pt.z;
        this.state.aimX = pt.x;
        this.state.aimZ = pt.z;
        this.cursorOnGround = true;
        if (this.callbacks.onGroundClick(pt.x, pt.z)) return;
      }
      this.state.attackHeld = true;
      return;
    }

    // Touch pointer down
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.pinchStartDist = Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y);
      this.state.attackHeld = false;
      this.primaryDragged = true;
      return;
    }

    if (this.activePointers.size === 1) {
      this.primaryPointerId = e.pointerId;
      this.primaryDownPos = { x: e.clientX, y: e.clientY };
      this.primaryDragged = false;
      const pt = this.raycastGround(ndc.x, ndc.y);
      if (pt) {
        this.cursorWorldX = pt.x;
        this.cursorWorldZ = pt.z;
        this.state.aimX = pt.x;
        this.state.aimZ = pt.z;
        this.cursorOnGround = true;
        if (this.isPlacingMode) {
          this.isTouchPlacing = true;
          this.callbacks.onTouchDragGhost(pt.x, pt.z);
        }
      }
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      if (e.button === 0) this.state.attackHeld = false;
      return;
    }

    const wasPrimary = e.pointerId === this.primaryPointerId;
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.pinchStartDist = 0;
    }

    if (wasPrimary) {
      this.primaryPointerId = null;
      // Quick tap on touch screen places tower (if valid) or selects an existing tower
      if (!this.primaryDragged && this.cursorOnGround) {
        this.callbacks.onGroundClick(this.cursorWorldX, this.cursorWorldZ);
      }
    }
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.callbacks.onZoom(e.deltaY > 0 ? 0.1 : -0.1);
  };

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
  }
}
