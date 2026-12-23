import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { GraphicsPreset } from '../core/types';
import { LightingRig } from '../world/LightingRig';
import { createDaylightSkyMaterial } from '../world/shaders';

export class SceneManager {
  public readonly canvas: HTMLCanvasElement;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly lighting: LightingRig;

  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private preset: GraphicsPreset = 'high';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    // Bright sunlit daytime sky & soft warm horizon atmosphere (never black!)
    this.scene.background = new THREE.Color(0x9ecae8);
    this.scene.fog = new THREE.Fog(0xdce3d5, 190, 440);

    // Procedural blue-to-warm-cream sky dome
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(420, 32, 20),
      createDaylightSkyMaterial()
    );
    skyDome.frustumCulled = false;
    this.scene.add(skyDome);

    this.camera = new THREE.PerspectiveCamera(
      46,
      window.innerWidth / window.innerHeight,
      0.5,
      620
    );
    this.camera.position.set(0, 52, -16);
    this.camera.lookAt(0, 0, -68);

    this.lighting = new LightingRig(this.scene);

    // Restrained daytime bloom: high threshold (>= 0.96) & low strength (0.16)
    // so matte grass, stone, timber, and roofs stay crisp while only fire & spells gently shimmer
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.16,
      0.32,
      0.96
    );
    const outputPass = new OutputPass();

    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);

    window.addEventListener('resize', this.handleResize);
  }

  public getGraphicsPreset(): GraphicsPreset {
    return this.preset;
  }

  public setGraphicsPreset(preset: GraphicsPreset): void {
    this.preset = preset;
    if (preset === 'high') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
      this.bloomPass.enabled = true;
    } else if (preset === 'medium') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.shadowMap.enabled = true;
      this.bloomPass.enabled = false;
    } else {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.bloomPass.enabled = false;
    }
    this.lighting.applyGraphicsPreset(preset);
    this.handleResize();
  }

  private readonly handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  };

  public render(elapsedTime: number): void {
    this.lighting.update(elapsedTime);
    if (this.preset === 'high') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.composer.dispose();
    this.renderer.dispose();
  }
}
