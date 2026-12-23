import * as THREE from 'three';

/**
 * Bright sunlit daytime sky dome shader:
 * Light sky blue (#8EC5E8) fading gracefully to warm cream horizon (#E8DEC8) with a soft sun halo.
 */
export function createDaylightSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color(0x6baee0) },
      uMidSky: { value: new THREE.Color(0x8ec5e8) },
      uHorizon: { value: new THREE.Color(0xe8dec8) },
      uSunDir: { value: new THREE.Vector3(86, 124, 74).normalize() },
      uSunColor: { value: new THREE.Color(0xfff4d9) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.34, h));
        col = mix(col, uZenith, smoothstep(0.28, 0.85, h));

        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunDot, 22.0) * 0.22;
        col += uSunColor * smoothstep(0.996, 0.999, sunDot) * 0.55;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

/**
 * Fantasy Rival Summoning Archway vortex:
 * Deep smoky violet & warm ember-amber magical mist swirling inside a stone/wood arch
 * (grounded fantasy sorcery, NOT a sci-fi cyan/magenta laser).
 */
export function createRiftPortalMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uColorA: { value: new THREE.Color(0x3a1d4a) },
      uColorB: { value: new THREE.Color(0x7c3e66) },
      uColorC: { value: new THREE.Color(0xd98a3c) },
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
        float smoke = sin(angle * 4.0 - uTime * 2.4 + r * 7.0) * 0.5 + 0.5;
        float wisps = cos(angle * 7.0 + uTime * 1.9 - r * 10.0) * 0.5 + 0.5;
        float core = smoothstep(0.95, 0.15, r);
        float emberRim = smoothstep(0.65, 0.92, r) * (1.0 - smoothstep(0.92, 1.0, r));

        vec3 col = mix(uColorA, uColorB, smoke * 0.65 + wisps * 0.35);
        col = mix(col, uColorC, emberRim * 0.8 + uPulse * 0.45);
        col += vec3(0.95, 0.72, 0.38) * smoothstep(0.32, 0.0, r) * (0.45 + uPulse * 0.55);

        float alpha = smoothstep(1.0, 0.72, r) * (0.72 + 0.25 * core);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Sunlit Medieval Royal Hearthstone / Bastion Core Crystal:
 * Faceted gemstone lit by warm sun with subtle inner warmth (no harsh neon bloom).
 */
export function createCoreCrystalMaterial(factionColorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uHpRatio: { value: 1.0 },
      uHitFlash: { value: 0.0 },
      uBaseColor: { value: new THREE.Color(factionColorHex) },
      uDangerColor: { value: new THREE.Color(0xc93b2b) },
      uSunDir: { value: new THREE.Vector3(86, 124, 74).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorldNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vNormal = normalize(normalMatrix * normal);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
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
      uniform vec3 uSunDir;
      varying vec3 vNormal;
      varying vec3 vWorldNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 WN = normalize(vWorldNormal);
        vec3 V = normalize(vViewPos);
        float ndl = max(dot(WN, normalize(uSunDir)), 0.0);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);

        float pulseFreq = mix(5.0, 1.8, clamp(uHpRatio, 0.0, 1.0));
        float pulse = 0.5 + 0.5 * sin(uTime * pulseFreq + vLocalPos.y * 1.2);

        vec3 gemCol = mix(uDangerColor, uBaseColor, smoothstep(0.18, 0.72, uHpRatio));
        vec3 col = gemCol * (0.58 + 0.45 * ndl + 0.18 * pulse);
        col += vec3(1.0, 0.94, 0.82) * fresnel * 0.48;
        col = mix(col, vec3(1.0, 0.92, 0.75), uHitFlash * 0.85);

        float aliveDim = step(0.001, uHpRatio);
        col = mix(vec3(0.42, 0.39, 0.35), col, aliveDim);

        gl_FragColor = vec4(col, 0.96);
      }
    `,
    transparent: true,
  });
}

/**
 * Subtle warm antique-gold War Banner Aura Ring on grass (non-neon painterly ground ring).
 */
export function createAuraRingMaterial(colorHex = 0xd6b269): THREE.ShaderMaterial {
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
        float rim = smoothstep(1.0, 0.95, r) * smoothstep(0.89, 0.95, r);
        float ticks = step(0.45, sin(angle * 16.0 - uTime * 0.8)) * rim;
        float fill = smoothstep(1.0, 0.1, r) * 0.08;

        float alpha = rim * 0.55 + ticks * 0.25 + fill;
        gl_FragColor = vec4(uColor, alpha * 0.65);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Medieval Fortress Gatehouse Spawn Mist (deep smoky crimson & warm campfire amber).
 */
export function createWaveSpawnPortalMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(0x4a1d18) },
      uColorB: { value: new THREE.Color(0xc25e2a) },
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
        float smoke = sin(a * 5.0 + uTime * 2.2 - r * 6.0) * 0.5 + 0.5;
        float center = smoothstep(0.9, 0.1, r);
        vec3 col = mix(uColorA, uColorB, smoke * 0.65 + center * 0.35);
        col += vec3(0.95, 0.78, 0.45) * smoothstep(0.35, 0.0, r) * 0.45;
        float alpha = smoothstep(1.0, 0.68, r) * (0.68 + 0.28 * center);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
