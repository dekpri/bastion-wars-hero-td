import * as THREE from 'three';
import type { GraphicsPreset } from '../core/types';

export class LightingRig {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly obeliskLight: THREE.PointLight;

  constructor(scene: THREE.Scene) {
    // Rich dark-fantasy twilight atmosphere
    this.hemiLight = new THREE.HemisphereLight(0x88b4e6, 0x1a1526, 0.82);
    scene.add(this.hemiLight);

    // Primary shadow-casting directional light
    this.sunLight = new THREE.DirectionalLight(0xffebd2, 1.95);
    this.sunLight.position.set(68, 128, 72);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 360;
    const extent = 155;
    this.sunLight.shadow.camera.left = -extent;
    this.sunLight.shadow.camera.right = extent;
    this.sunLight.shadow.camera.top = extent;
    this.sunLight.shadow.camera.bottom = -extent;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    scene.add(this.sunLight);

    // Cool arcane rim light from opposite side for dramatic silhouettes
    this.rimLight = new THREE.DirectionalLight(0x4cc9f0, 0.72);
    this.rimLight.position.set(-85, 65, -90);
    scene.add(this.rimLight);

    // Central Arcane Obelisk pulsing beacon light
    this.obeliskLight = new THREE.PointLight(0x38bdf8, 42, 85, 1.4);
    this.obeliskLight.position.set(0, 26, 0);
    scene.add(this.obeliskLight);
  }

  applyGraphicsPreset(preset: GraphicsPreset): void {
    if (preset === 'high') {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
      this.obeliskLight.visible = true;
    } else if (preset === 'medium') {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
      this.obeliskLight.visible = true;
    } else {
      this.sunLight.castShadow = false;
      this.obeliskLight.visible = false;
    }
  }

  update(time: number): void {
    this.obeliskLight.intensity = 38 + Math.sin(time * 2.2) * 8;
  }
}
