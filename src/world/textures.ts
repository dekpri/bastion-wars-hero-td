import * as THREE from 'three';

export interface ProceduralTextureSet {
  meadowAlbedo: THREE.CanvasTexture;
  meadowBump: THREE.CanvasTexture;
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  cliffAlbedo: THREE.CanvasTexture;
  cliffBump: THREE.CanvasTexture;
  timberAlbedo: THREE.CanvasTexture;
  roofTerracottaAlbedo: THREE.CanvasTexture;
  roofSlateAlbedo: THREE.CanvasTexture;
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

/**
 * Generates matte, painterly medieval fantasy textures (Warcraft III / Torchlight style):
 * - Warm mossy highland meadows
 * - Packed dirt & worn cobblestone roads
 * - Weathered cream/grey castle masonry
 * - Dark oak timber, terracotta & slate roof tiles, antique burnished bronze
 */
export function createProceduralTextures(): ProceduralTextureSet {
  // 1. Warm Mossy Highland Meadow Grass (albedo + subtle bump)
  const [meadowC, meadowCtx] = makeCanvas(512);
  const [meadowBumpC, meadowBumpCtx] = makeCanvas(512);
  meadowCtx.fillStyle = '#5a873c';
  meadowCtx.fillRect(0, 0, 512, 512);
  meadowBumpCtx.fillStyle = '#808080';
  meadowBumpCtx.fillRect(0, 0, 512, 512);

  // Soft painterly moss & sunlit clover patches
  for (let i = 0; i < 420; i++) {
    const x = hash2D(i, 1, 101) * 512;
    const y = hash2D(i, 2, 101) * 512;
    const rad = 14 + hash2D(i, 3, 101) * 44;
    const pick = hash2D(i, 4, 101);
    meadowCtx.fillStyle =
      pick < 0.35
        ? 'rgba(77, 120, 50, 0.38)' // deeper moss #4D7832
        : pick < 0.72
          ? 'rgba(112, 156, 70, 0.34)' // sunlit grass
          : 'rgba(138, 165, 84, 0.25)'; // warm dry highland patch
    meadowCtx.beginPath();
    meadowCtx.arc(x, y, rad, 0, Math.PI * 2);
    meadowCtx.fill();
  }
  // Fine hand-painted grass blades & tiny wildflower flecks
  for (let i = 0; i < 2800; i++) {
    const x = hash2D(i, 1, 109) * 512;
    const y = hash2D(i, 2, 109) * 512;
    const h = 4 + hash2D(i, 3, 109) * 7;
    const lean = (hash2D(i, 4, 109) - 0.5) * 4;
    meadowCtx.strokeStyle =
      i % 3 === 0 ? 'rgba(65, 102, 42, 0.48)' : 'rgba(136, 178, 86, 0.42)';
    meadowCtx.lineWidth = 1.5;
    meadowCtx.beginPath();
    meadowCtx.moveTo(x, y);
    meadowCtx.lineTo(x + lean, y - h);
    meadowCtx.stroke();

    const bv = 115 + Math.floor(hash2D(i, 5, 109) * 65);
    meadowBumpCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    meadowBumpCtx.fillRect(x, y, 3, 3);
  }
  for (let i = 0; i < 45; i++) {
    const x = hash2D(i, 1, 113) * 512;
    const y = hash2D(i, 2, 113) * 512;
    meadowCtx.fillStyle = i % 2 === 0 ? 'rgba(246, 232, 178, 0.65)' : 'rgba(235, 200, 112, 0.55)';
    meadowCtx.beginPath();
    meadowCtx.arc(x, y, 2.2, 0, Math.PI * 2);
    meadowCtx.fill();
  }

  // 2. Weathered Grey/Cream Medieval Castle Masonry (stoneAlbedo + bump + roughness)
  const [stoneC, stoneCtx] = makeCanvas(512);
  const [stoneBumpC, stoneBumpCtx] = makeCanvas(512);
  const [stoneRoughC, stoneRoughCtx] = makeCanvas(512);

  stoneCtx.fillStyle = '#7b7469'; // warm mortar joints
  stoneCtx.fillRect(0, 0, 512, 512);
  stoneBumpCtx.fillStyle = '#2d2d2d';
  stoneBumpCtx.fillRect(0, 0, 512, 512);
  stoneRoughCtx.fillStyle = '#dcdcdc';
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
      const v = 148 + Math.floor(hash2D(c + 5, r + 3, 1) * 34);
      const warm = Math.floor(hash2D(c, r, 4) * 14);
      stoneCtx.fillStyle = `rgb(${v + warm}, ${v + warm - 6}, ${v - 14})`;
      stoneCtx.fillRect(bx + 4, by + 4, colW - 8, rowH - 8);

      // Soft sunlit top-left bevel + subtle shaded bottom-right edge
      stoneCtx.strokeStyle = 'rgba(245, 236, 218, 0.28)';
      stoneCtx.lineWidth = 2;
      stoneCtx.strokeRect(bx + 5, by + 5, colW - 10, rowH - 10);

      const bumpV = 155 + Math.floor(hash2D(c, r, 2) * 70);
      stoneBumpCtx.fillStyle = `rgb(${bumpV},${bumpV},${bumpV})`;
      stoneBumpCtx.fillRect(bx + 4, by + 4, colW - 8, rowH - 8);

      const roughV = 205 + Math.floor(hash2D(c, r, 3) * 40);
      stoneRoughCtx.fillStyle = `rgb(${roughV},${roughV},${roughV})`;
      stoneRoughCtx.fillRect(bx + 3, by + 3, colW - 6, rowH - 6);
    }
  }
  for (let i = 0; i < 3600; i++) {
    const gx = Math.floor(hash2D(i, 1, 7) * 512);
    const gy = Math.floor(hash2D(i, 2, 7) * 512);
    const a = 0.04 + hash2D(i, 3, 7) * 0.07;
    stoneCtx.fillStyle = i % 2 === 0 ? `rgba(255,248,230,${a})` : `rgba(55,48,38,${a})`;
    stoneCtx.fillRect(gx, gy, 2, 2);
  }

  // 3. Warm Limestone Cliff Rock (replaces dark basalt)
  const [cliffC, cliffCtx] = makeCanvas(512);
  const [cliffBumpC, cliffBumpCtx] = makeCanvas(512);
  cliffCtx.fillStyle = '#8b8172';
  cliffCtx.fillRect(0, 0, 512, 512);
  cliffBumpCtx.fillStyle = '#686868';
  cliffBumpCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 420; i++) {
    const x = hash2D(i, 1, 17) * 512;
    const y = hash2D(i, 2, 17) * 512;
    const rw = 16 + hash2D(i, 3, 17) * 54;
    const rh = 10 + hash2D(i, 4, 17) * 28;
    const v = 112 + Math.floor(hash2D(i, 5, 17) * 46);
    cliffCtx.fillStyle = `rgba(${v + 12}, ${v + 4}, ${v - 10}, 0.55)`;
    cliffCtx.fillRect(x, y, rw, rh);

    const bv = 90 + Math.floor(hash2D(i, 6, 17) * 120);
    cliffBumpCtx.fillStyle = `rgba(${bv},${bv},${bv},0.45)`;
    cliffBumpCtx.fillRect(x, y, rw * 0.9, rh * 0.9);
  }

  // 4. Dark Oak Timber Woodgrain (#6E4B2F)
  const [timberC, timberCtx] = makeCanvas(256);
  timberCtx.fillStyle = '#6e4b2f';
  timberCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 64; i++) {
    const y = i * 4;
    const shade = 82 + Math.floor(hash2D(i, 1, 29) * 34);
    timberCtx.fillStyle = `rgba(${shade + 22}, ${shade - 4}, ${shade - 32}, 0.55)`;
    timberCtx.fillRect(0, y, 256, 3);
  }
  timberCtx.strokeStyle = 'rgba(42, 26, 14, 0.55)';
  timberCtx.lineWidth = 2;
  for (let p = 1; p < 4; p++) {
    timberCtx.beginPath();
    timberCtx.moveTo(0, p * 64);
    timberCtx.lineTo(256, p * 64);
    timberCtx.stroke();
  }

  // 5. Terracotta Roof Tiles (#A64B3A)
  const [terraC, terraCtx] = makeCanvas(256);
  terraCtx.fillStyle = '#8b3a2b';
  terraCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    const off = (r % 2) * 16;
    for (let c = -1; c < 9; c++) {
      const tx = c * 32 + off;
      const ty = r * 32;
      const v = 148 + Math.floor(hash2D(c, r, 51) * 32);
      terraCtx.fillStyle = `rgb(${v + 16}, ${Math.floor(v * 0.47)}, ${Math.floor(v * 0.35)})`;
      terraCtx.beginPath();
      terraCtx.roundRect(tx + 2, ty + 2, 28, 28, [4, 4, 12, 12]);
      terraCtx.fill();
      terraCtx.strokeStyle = 'rgba(65, 22, 15, 0.45)';
      terraCtx.lineWidth = 1.5;
      terraCtx.stroke();
    }
  }

  // 6. Medieval Slate Roof Tiles (#4B5A6B)
  const [slateC, slateCtx] = makeCanvas(256);
  slateCtx.fillStyle = '#364250';
  slateCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    const off = (r % 2) * 16;
    for (let c = -1; c < 9; c++) {
      const tx = c * 32 + off;
      const ty = r * 32;
      const v = 68 + Math.floor(hash2D(c, r, 59) * 26);
      slateCtx.fillStyle = `rgb(${v}, ${v + 12}, ${v + 24})`;
      slateCtx.fillRect(tx + 2, ty + 2, 28, 28);
      slateCtx.strokeStyle = 'rgba(20, 28, 36, 0.45)';
      slateCtx.strokeRect(tx + 2, ty + 2, 28, 28);
    }
  }

  // 7. Burnished Antique Bronze / Gold Trim (#B8914A / #D6B269)
  const [brassC, brassCtx] = makeCanvas(256);
  const [brassRoughC, brassRoughCtx] = makeCanvas(256);
  const brassGrad = brassCtx.createLinearGradient(0, 0, 256, 256);
  brassGrad.addColorStop(0, '#a67f3d');
  brassGrad.addColorStop(0.5, '#d6b269');
  brassGrad.addColorStop(1, '#8c6930');
  brassCtx.fillStyle = brassGrad;
  brassCtx.fillRect(0, 0, 256, 256);
  brassRoughCtx.fillStyle = '#787878';
  brassRoughCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const a = 0.04 + hash2D(y, 1, 31) * 0.07;
    brassCtx.fillStyle = `rgba(255, 240, 200, ${a})`;
    brassCtx.fillRect(0, y, 256, 1);
  }

  // 8. Packed Dirt & Worn Cobblestone Medieval Road (#B89B72 / #9E8B6E / #8A7F70)
  const [roadC, roadCtx] = makeCanvas(512);
  const [roadBumpC, roadBumpCtx] = makeCanvas(512);
  roadCtx.fillStyle = '#a8906d'; // warm packed sandy dirt base
  roadCtx.fillRect(0, 0, 512, 512);
  roadBumpCtx.fillStyle = '#656565';
  roadBumpCtx.fillRect(0, 0, 512, 512);

  // Subtle dirt warmth variation along the center wheel track
  const trackGrad = roadCtx.createLinearGradient(0, 0, 512, 0);
  trackGrad.addColorStop(0, '#8d8170');
  trackGrad.addColorStop(0.14, '#b89b72');
  trackGrad.addColorStop(0.5, '#c2a77d');
  trackGrad.addColorStop(0.86, '#b89b72');
  trackGrad.addColorStop(1, '#8d8170');
  roadCtx.fillStyle = trackGrad;
  roadCtx.fillRect(0, 0, 512, 512);

  // Hand-laid rounded cobblestones embedded into packed dirt
  for (let r = 0; r < 14; r++) {
    const off = (r % 2) * 28;
    for (let c = 0; c < 8; c++) {
      const x = 34 + c * 56 + (hash2D(c, r, 41) - 0.5) * 10 + (off % 28) * 0.35;
      const y = r * 36.5 + (hash2D(c, r, 43) - 0.5) * 6;
      const w = 34 + hash2D(c, r, 44) * 14;
      const h = 22 + hash2D(c, r, 45) * 8;
      if (x + w > 480) continue;

      const tone = 144 + Math.floor(hash2D(c, r, 46) * 32);
      roadCtx.fillStyle = `rgba(${tone + 14}, ${tone + 4}, ${tone - 14}, 0.72)`;
      roadCtx.beginPath();
      roadCtx.roundRect(x, y, w, h, 8);
      roadCtx.fill();
      roadCtx.strokeStyle = 'rgba(92, 76, 56, 0.38)';
      roadCtx.lineWidth = 2;
      roadCtx.stroke();

      const bv = 160 + Math.floor(hash2D(c, r, 47) * 65);
      roadBumpCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      roadBumpCtx.beginPath();
      roadBumpCtx.roundRect(x, y, w, h, 8);
      roadBumpCtx.fill();
    }
  }

  // Weathered carved limestone curb stones on left & right edges (NO neon/glow!)
  for (let r = 0; r < 10; r++) {
    const y = r * 51.2;
    const shadeL = 175 + Math.floor(hash2D(1, r, 48) * 24);
    const shadeR = 175 + Math.floor(hash2D(2, r, 48) * 24);
    roadCtx.fillStyle = `rgb(${shadeL + 10}, ${shadeL + 4}, ${shadeL - 8})`;
    roadCtx.fillRect(0, y + 2, 28, 47);
    roadCtx.strokeStyle = 'rgba(82, 74, 62, 0.55)';
    roadCtx.lineWidth = 2;
    roadCtx.strokeRect(1, y + 2, 26, 47);

    roadCtx.fillStyle = `rgb(${shadeR + 10}, ${shadeR + 4}, ${shadeR - 8})`;
    roadCtx.fillRect(484, y + 2, 28, 47);
    roadCtx.strokeRect(485, y + 2, 26, 47);
  }

  // 9. Minion Rally Zone Decal (Subtle painted medieval parchment/gold emblem on ground)
  const [rallyC, rallyCtx] = makeCanvas(512);
  rallyCtx.clearRect(0, 0, 512, 512);
  rallyCtx.strokeStyle = 'rgba(232, 211, 162, 0.72)';
  rallyCtx.lineWidth = 10;
  rallyCtx.setLineDash([28, 18]);
  rallyCtx.strokeRect(36, 36, 440, 440);
  rallyCtx.setLineDash([]);
  rallyCtx.strokeStyle = 'rgba(184, 145, 74, 0.65)';
  rallyCtx.lineWidth = 8;
  for (let i = -1; i <= 1; i++) {
    const cy = 256 + i * 68;
    rallyCtx.beginPath();
    rallyCtx.moveTo(164, cy + 26);
    rallyCtx.lineTo(256, cy - 26);
    rallyCtx.lineTo(348, cy + 26);
    rallyCtx.stroke();
  }

  // 10. Hero Regen Sanctuary Pad (Carved limestone circle with mossy herb crest)
  const [regenC, regenCtx] = makeCanvas(512);
  regenCtx.clearRect(0, 0, 512, 512);
  // Carved sandstone disc
  regenCtx.fillStyle = 'rgba(205, 194, 170, 0.92)';
  regenCtx.beginPath();
  regenCtx.arc(256, 256, 226, 0, Math.PI * 2);
  regenCtx.fill();
  regenCtx.strokeStyle = '#8d806b';
  regenCtx.lineWidth = 14;
  regenCtx.stroke();

  // Inner subtle emerald healing wreath
  regenCtx.strokeStyle = 'rgba(72, 138, 78, 0.82)';
  regenCtx.lineWidth = 10;
  regenCtx.beginPath();
  regenCtx.arc(256, 256, 172, 0, Math.PI * 2);
  regenCtx.stroke();

  regenCtx.fillStyle = 'rgba(72, 138, 78, 0.88)';
  regenCtx.fillRect(236, 148, 40, 216);
  regenCtx.fillRect(148, 236, 216, 40);

  return {
    meadowAlbedo: configureTexture(meadowC, 1, 1, true),
    meadowBump: configureTexture(meadowBumpC, 1, 1, false),
    stoneAlbedo: configureTexture(stoneC, 2, 2, true),
    stoneBump: configureTexture(stoneBumpC, 2, 2, false),
    stoneRoughness: configureTexture(stoneRoughC, 2, 2, false),
    cliffAlbedo: configureTexture(cliffC, 3, 3, true),
    cliffBump: configureTexture(cliffBumpC, 3, 3, false),
    timberAlbedo: configureTexture(timberC, 1, 1, true),
    roofTerracottaAlbedo: configureTexture(terraC, 2, 2, true),
    roofSlateAlbedo: configureTexture(slateC, 2, 2, true),
    brassAlbedo: configureTexture(brassC, 2, 2, true),
    brassRoughness: configureTexture(brassRoughC, 2, 2, false),
    roadAlbedo: configureTexture(roadC, 1, 1, true),
    roadBump: configureTexture(roadBumpC, 1, 1, false),
    rallyDecal: configureTexture(rallyC, 1, 1, true),
    regenDecal: configureTexture(regenC, 1, 1, true),
  };
}
