import * as THREE from 'three';

export interface ProceduralTextureSet {
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  basaltAlbedo: THREE.CanvasTexture;
  basaltBump: THREE.CanvasTexture;
  brassAlbedo: THREE.CanvasTexture;
  brassRoughness: THREE.CanvasTexture;
  roadAlbedo: THREE.CanvasTexture;
  roadBump: THREE.CanvasTexture;
  rallyDecal: THREE.CanvasTexture;
  regenDecal: THREE.CanvasTexture;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function configureTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(): ProceduralTextureSet {
  // 1. Stone Masonry (albedo + bump + roughness)
  const [stoneC, stoneCtx] = makeCanvas(512);
  const [stoneBumpC, stoneBumpCtx] = makeCanvas(512);
  const [stoneRoughC, stoneRoughCtx] = makeCanvas(512);

  stoneCtx.fillStyle = '#242936';
  stoneCtx.fillRect(0, 0, 512, 512);
  stoneBumpCtx.fillStyle = '#202020';
  stoneBumpCtx.fillRect(0, 0, 512, 512);
  stoneRoughCtx.fillStyle = '#c8c8c8';
  stoneRoughCtx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const cols = 4;
  const rowH = 512 / rows;
  const colW = 512 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset;
      const by = r * rowH;
      const shade = 44 + Math.floor(hash2D(c + 5, r + 3, 1) * 24);
      const blue = shade + 14;
      stoneCtx.fillStyle = `rgb(${shade}, ${shade + 5}, ${blue})`;
      stoneCtx.fillRect(bx + 3, by + 3, colW - 6, rowH - 6);

      // Highlight edge
      stoneCtx.strokeStyle = 'rgba(155, 175, 210, 0.16)';
      stoneCtx.lineWidth = 2;
      stoneCtx.strokeRect(bx + 4, by + 4, colW - 8, rowH - 8);

      const bumpV = 150 + Math.floor(hash2D(c, r, 2) * 70);
      stoneBumpCtx.fillStyle = `rgb(${bumpV},${bumpV},${bumpV})`;
      stoneBumpCtx.fillRect(bx + 4, by + 4, colW - 8, rowH - 8);

      const roughV = 165 + Math.floor(hash2D(c, r, 3) * 55);
      stoneRoughCtx.fillStyle = `rgb(${roughV},${roughV},${roughV})`;
      stoneRoughCtx.fillRect(bx + 3, by + 3, colW - 6, rowH - 6);
    }
  }
  // Fine surface grain
  for (let i = 0; i < 4500; i++) {
    const gx = Math.floor(hash2D(i, 1, 7) * 512);
    const gy = Math.floor(hash2D(i, 2, 7) * 512);
    const alpha = 0.04 + hash2D(i, 3, 7) * 0.08;
    stoneCtx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    stoneCtx.fillRect(gx, gy, 2, 2);
  }

  // 2. Dark Volcanic Basalt (plaza & abyss pillars)
  const [basaltC, basaltCtx] = makeCanvas(512);
  const [basaltBumpC, basaltBumpCtx] = makeCanvas(512);
  basaltCtx.fillStyle = '#141822';
  basaltCtx.fillRect(0, 0, 512, 512);
  basaltBumpCtx.fillStyle = '#555555';
  basaltBumpCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 650; i++) {
    const x = hash2D(i, 1, 11) * 512;
    const y = hash2D(i, 2, 11) * 512;
    const rad = 8 + hash2D(i, 3, 11) * 32;
    const v = 18 + Math.floor(hash2D(i, 4, 11) * 24);
    basaltCtx.fillStyle = `rgba(${v}, ${v + 4}, ${v + 12}, 0.55)`;
    basaltCtx.beginPath();
    basaltCtx.arc(x, y, rad, 0, Math.PI * 2);
    basaltCtx.fill();

    const bv = 70 + Math.floor(hash2D(i, 5, 11) * 120);
    basaltBumpCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    basaltBumpCtx.beginPath();
    basaltBumpCtx.arc(x, y, rad * 0.8, 0, Math.PI * 2);
    basaltBumpCtx.fill();
  }
  // Subtle arcane cracks
  basaltCtx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  basaltCtx.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    basaltCtx.beginPath();
    let cx = hash2D(i, 1, 21) * 512;
    let cy = hash2D(i, 2, 21) * 512;
    basaltCtx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (hash2D(i, s + 3, 21) - 0.5) * 90;
      cy += (hash2D(i, s + 9, 21) - 0.5) * 90;
      basaltCtx.lineTo(cx, cy);
    }
    basaltCtx.stroke();
  }

  // 3. Burnished Citadel Brass / Gold Trim
  const [brassC, brassCtx] = makeCanvas(256);
  const [brassRoughC, brassRoughCtx] = makeCanvas(256);
  const brassGrad = brassCtx.createLinearGradient(0, 0, 256, 256);
  brassGrad.addColorStop(0, '#9c7832');
  brassGrad.addColorStop(0.5, '#d6b05c');
  brassGrad.addColorStop(1, '#7c5d22');
  brassCtx.fillStyle = brassGrad;
  brassCtx.fillRect(0, 0, 256, 256);
  brassRoughCtx.fillStyle = '#555555';
  brassRoughCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const a = 0.05 + hash2D(y, 1, 31) * 0.09;
    brassCtx.fillStyle = `rgba(255, 242, 200, ${a})`;
    brassCtx.fillRect(0, y, 256, 1);
    const rv = 70 + Math.floor(hash2D(y, 2, 31) * 50);
    brassRoughCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    brassRoughCtx.fillRect(0, y, 256, 2);
  }

  // 4. Lane Road Flagstones (with golden edge borders & center chevron runes)
  const [roadC, roadCtx] = makeCanvas(512);
  const [roadBumpC, roadBumpCtx] = makeCanvas(512);
  roadCtx.fillStyle = '#1d2230';
  roadCtx.fillRect(0, 0, 512, 512);
  roadBumpCtx.fillStyle = '#303030';
  roadBumpCtx.fillRect(0, 0, 512, 512);

  // Flagstone slabs across road width
  for (let r = 0; r < 12; r++) {
    for (let c = 0; c < 6; c++) {
      const w = 512 / 6;
      const h = 512 / 12;
      const x = c * w;
      const y = r * h;
      const v = 42 + Math.floor(hash2D(c, r, 41) * 20);
      roadCtx.fillStyle = `rgb(${v}, ${v + 6}, ${v + 18})`;
      roadCtx.fillRect(x + 3, y + 3, w - 6, h - 6);

      const bv = 160 + Math.floor(hash2D(c, r, 42) * 70);
      roadBumpCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      roadBumpCtx.fillRect(x + 3, y + 3, w - 6, h - 6);
    }
  }
  // Ornate brass trims along left & right curb
  roadCtx.fillStyle = '#a68238';
  roadCtx.fillRect(0, 0, 18, 512);
  roadCtx.fillRect(494, 0, 18, 512);
  roadCtx.fillStyle = '#e7c675';
  roadCtx.fillRect(18, 0, 4, 512);
  roadCtx.fillRect(490, 0, 4, 512);
  // Subtle center rune strip
  roadCtx.strokeStyle = 'rgba(214, 176, 92, 0.25)';
  roadCtx.lineWidth = 3;
  roadCtx.beginPath();
  roadCtx.moveTo(256, 0);
  roadCtx.lineTo(256, 512);
  roadCtx.stroke();

  // 5. Minion Rally Zone Painted Decal
  const [rallyC, rallyCtx] = makeCanvas(512);
  rallyCtx.clearRect(0, 0, 512, 512);
  rallyCtx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
  rallyCtx.lineWidth = 8;
  rallyCtx.strokeRect(26, 26, 460, 460);
  rallyCtx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
  rallyCtx.lineWidth = 4;
  rallyCtx.setLineDash([22, 16]);
  rallyCtx.strokeRect(48, 48, 416, 416);
  rallyCtx.setLineDash([]);
  // Shield / chevron emblem in center
  rallyCtx.strokeStyle = 'rgba(250, 204, 21, 0.48)';
  rallyCtx.lineWidth = 7;
  for (let i = -1; i <= 1; i++) {
    const cy = 256 + i * 74;
    rallyCtx.beginPath();
    rallyCtx.moveTo(156, cy + 28);
    rallyCtx.lineTo(256, cy - 28);
    rallyCtx.lineTo(356, cy + 28);
    rallyCtx.stroke();
  }

  // 6. Hero Regen Sanctuary Decal
  const [regenC, regenCtx] = makeCanvas(512);
  regenCtx.clearRect(0, 0, 512, 512);
  const rg = regenCtx.createRadialGradient(256, 256, 20, 256, 256, 235);
  rg.addColorStop(0, 'rgba(52, 211, 153, 0.55)');
  rg.addColorStop(0.65, 'rgba(16, 185, 129, 0.24)');
  rg.addColorStop(1, 'rgba(16, 185, 129, 0)');
  regenCtx.fillStyle = rg;
  regenCtx.beginPath();
  regenCtx.arc(256, 256, 235, 0, Math.PI * 2);
  regenCtx.fill();

  regenCtx.strokeStyle = 'rgba(110, 231, 183, 0.88)';
  regenCtx.lineWidth = 8;
  regenCtx.beginPath();
  regenCtx.arc(256, 256, 210, 0, Math.PI * 2);
  regenCtx.stroke();

  regenCtx.strokeStyle = 'rgba(167, 243, 208, 0.85)';
  regenCtx.lineWidth = 18;
  regenCtx.beginPath();
  regenCtx.moveTo(256, 150);
  regenCtx.lineTo(256, 362);
  regenCtx.moveTo(150, 256);
  regenCtx.lineTo(362, 256);
  regenCtx.stroke();

  return {
    stoneAlbedo: configureTexture(stoneC, 4, 4, true),
    stoneBump: configureTexture(stoneBumpC, 4, 4, false),
    stoneRoughness: configureTexture(stoneRoughC, 4, 4, false),
    basaltAlbedo: configureTexture(basaltC, 6, 6, true),
    basaltBump: configureTexture(basaltBumpC, 6, 6, false),
    brassAlbedo: configureTexture(brassC, 2, 2, true),
    brassRoughness: configureTexture(brassRoughC, 2, 2, false),
    roadAlbedo: configureTexture(roadC, 1, 8, true),
    roadBump: configureTexture(roadBumpC, 1, 8, false),
    rallyDecal: configureTexture(rallyC, 1, 1, true),
    regenDecal: configureTexture(regenC, 1, 1, true),
  };
}
