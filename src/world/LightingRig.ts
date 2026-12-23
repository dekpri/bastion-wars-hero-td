import * as THREE from 'three';
import type { GraphicsPreset } from '../core/types';

/**
 * Daylight Stylized High-Fantasy Lighting Rig (Warcraft III / Torchlight aesthetic):
 * - Warm sunlit key light (~50° elevation) casting crisp, soft shadows onto grass & cobble
 * - Cool sky / warm mossy ground hemisphere bounce so shadows are rich teal-blue/brown, never black
 * - Subtle warm secondary bounce light to sculpt silhouettes cleanly in outdoor daylight
 */
export class LightingRig {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly fillLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;

  constructor(scene: THREE.Scene) {
    // Cool daytime sky bounce + warm grassy highland ground bounce
    this.hemiLight = new THREE.HemisphereLight(0x7ba7d4, 0x6b7a4a, 1.18);
    scene.add(this.hemiLight);

    // Primary warm sunlight angled ~50° for crisp, readable medieval shadows
    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.25);
    this.sunLight.position.set(86, 124, 74);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 380;
    const extent = 165;
    this.sunLight.shadow.camera.left = -extent;
    this.sunLight.shadow.camera.right = extent;
    this.sunLight.shadow.camera.top = extent;
    this.sunLight.shadow.camera.bottom = -extent;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.045;
    scene.add(this.sunLight);

    // Gentle cool-sky opposite fill so shaded stone and roofs remain readable & painterly
    this.fillLight = new THREE.DirectionalLight(0xa8c8e8, 0.48);
    this.fillLight.position.set(-90, 58, -82);
    scene.add(this.fillLight);
  }

  applyGraphicsPreset(preset: GraphicsPreset): void {
    if (preset === 'high') {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    } else if (preset === 'medium') {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    } else {
      this.sunLight.castShadow = false;
    }
  }

  update(_time: number): void {
    // Steady warm outdoor daylight
  }
}
