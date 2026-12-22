import * as THREE from 'three';

/**
 * Swirling purple Rival Send Rift shader material.
 */
export function createRiftPortalMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uColorA: { value: new THREE.Color(0x581c87) },
      uColorB: { value: new THREE.Color(0xd946ef) },
      uColorC: { value: new THREE.Color(0x38bdf8) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uPulse;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uColorC;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x);
        float swirl = sin(angle * 5.0 - uTime * 3.8 + r * 9.0) * 0.5 + 0.5;
        float rings = sin(r * 16.0 - uTime * 5.2) * 0.5 + 0.5;
        float core = smoothstep(0.95, 0.12, r);
        float rim = smoothstep(0.62, 0.96, r) * (1.0 - smoothstep(0.94, 1.0, r));

        vec3 col = mix(uColorA, uColorB, swirl * 0.75 + rings * 0.25);
        col = mix(col, uColorC, rim * 0.85 + uPulse * 0.35);
        col += vec3(0.95, 0.65, 1.0) * smoothstep(0.28, 0.0, r) * (0.9 + uPulse);

        float alpha = smoothstep(1.0, 0.75, r) * (0.55 + 0.45 * core + rim * 0.5);
        gl_FragColor = vec4(col * (1.25 + uPulse * 0.8), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Pulsing HP-colored Bastion Core Crystal shader material.
 */
export function createCoreCrystalMaterial(factionColorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uHpRatio: { value: 1.0 },
      uHitFlash: { value: 0.0 },
      uBaseColor: { value: new THREE.Color(factionColorHex) },
      uDangerColor: { value: new THREE.Color(0xef4444) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uHpRatio;
      uniform float uHitFlash;
      uniform vec3 uBaseColor;
      uniform vec3 uDangerColor;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);

        float pulseFreq = mix(7.5, 2.4, clamp(uHpRatio, 0.0, 1.0));
        float pulse = 0.5 + 0.5 * sin(uTime * pulseFreq + vLocalPos.y * 1.4);

        vec3 healthCol = mix(uDangerColor, uBaseColor, smoothstep(0.15, 0.72, uHpRatio));
        float band = 0.5 + 0.5 * sin(vLocalPos.y * 4.2 - uTime * 3.0);

        vec3 col = healthCol * (0.65 + 0.55 * pulse + 0.35 * band);
        col += mix(healthCol, vec3(1.0), 0.65) * fresnel * 1.45;
        col = mix(col, vec3(1.0, 0.95, 0.9), uHitFlash * 0.85);

        float aliveDim = step(0.001, uHpRatio);
        col = mix(vec3(0.14, 0.15, 0.19), col, aliveDim);

        gl_FragColor = vec4(col, 0.95);
      }
    `,
    transparent: true,
  });
}

/**
 * Hovering Tower Pad Rune Ring shader material.
 */
export function createPadRuneMaterial(accentHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(accentHex) },
      uHighlight: { value: 0.0 }, // 0 normal, 1 hovered/selected
      uOccupied: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uHighlight;
      uniform float uOccupied;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0 || r < 0.46) discard;

        float angle = atan(p.y, p.x);
        float outerRing = smoothstep(0.98, 0.92, r) * smoothstep(0.84, 0.90, r);
        float innerRing = smoothstep(0.64, 0.58, r) * smoothstep(0.50, 0.56, r);
        float ticks = step(0.35, sin(angle * 12.0 + uTime * 1.2)) *
                      smoothstep(0.84, 0.80, r) * smoothstep(0.64, 0.68, r);

        float pattern = max(max(outerRing, innerRing * 0.75), ticks * 0.6);
        float pulse = 0.7 + 0.3 * sin(uTime * 2.8);
        vec3 col = mix(uColor, vec3(1.0, 0.95, 0.75), uHighlight * 0.65);

        float alpha = pattern * mix(0.52, 0.22, uOccupied) * pulse;
        alpha = max(alpha, pattern * uHighlight * 0.95);
        if (alpha < 0.02) discard;

        gl_FragColor = vec4(col * (1.05 + uHighlight * 0.8), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * War Banner Shrine Aura Ring shader material.
 */
export function createAuraRingMaterial(colorHex = 0xf4c430): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x);
        float rim = smoothstep(1.0, 0.93, r) * smoothstep(0.86, 0.94, r);
        float wave = smoothstep(0.06, 0.0, abs(r - fract(uTime * 0.32))) * 0.45;
        float glyphs = step(0.55, sin(angle * 16.0 - uTime * 1.5)) * rim;
        float fill = smoothstep(1.0, 0.2, r) * 0.07;

        float alpha = rim * 0.55 + glyphs * 0.35 + wave + fill;
        gl_FragColor = vec4(uColor * 1.35, alpha * 0.75);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Outer Wave Spawn Portal shader material (fiery crimson/amber abyssal gate).
 */
export function createWaveSpawnPortalMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(0x7f1d1d) },
      uColorB: { value: new THREE.Color(0xf97316) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float a = atan(p.y, p.x);
        float flames = sin(a * 6.0 + uTime * 3.0 - r * 8.0) * 0.5 + 0.5;
        float centerGlow = smoothstep(0.85, 0.05, r);
        vec3 col = mix(uColorA, uColorB, flames * 0.7 + centerGlow * 0.3);
        col += vec3(1.0, 0.85, 0.5) * smoothstep(0.32, 0.0, r);
        float alpha = smoothstep(1.0, 0.65, r) * (0.45 + 0.55 * centerGlow);
        gl_FragColor = vec4(col * 1.3, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
