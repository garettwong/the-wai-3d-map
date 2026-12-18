import * as THREE from 'three';

/**
 * Procedural architectural PBR & signage canvas textures matching
 * The Wai (圍方) real interior materials: glossy veined marble walkways,
 * tri-stripe curved balcony fascia, underwater cyan LED atrium cylinders,
 * suspended central LED billboard, oak-slat atrium canopy, and backlit shop headers.
 */

export function createMarbleFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Warm cream/ivory polished stone base
  ctx.fillStyle = '#f3efe7';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle organic marble veining
  ctx.strokeStyle = 'rgba(196, 187, 172, 0.28)';
  for (let i = 0; i < 18; i++) {
    ctx.lineWidth = 1.2 + (i % 3) * 0.9;
    ctx.beginPath();
    let x = (i * 73) % 512;
    let y = (i * 119) % 512;
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += 45 + ((i * 29 + s * 17) % 55);
      y += -22 + ((i * 41 + s * 31) % 44);
      ctx.quadraticCurveTo(x - 20, y + 12, x, y);
    }
    ctx.stroke();
  }

  // Crisp architectural stone tile seams (4x4 grid = 128px tiles)
  ctx.strokeStyle = 'rgba(176, 168, 155, 0.42)';
  ctx.lineWidth = 1.5;
  for (let p = 0; p < 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 14);
  return tex;
}

export function createBalconyFasciaTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#f5f2eb';
  ctx.fillRect(0, 0, 256, 128);

  // Signature 3 dark charcoal recessed reveal bands seen on The Wai atrium balconies
  ctx.fillStyle = '#383d42';
  ctx.fillRect(0, 24, 256, 7);
  ctx.fillRect(0, 56, 256, 7);
  ctx.fillRect(0, 88, 256, 7);

  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.fillRect(0, 118, 256, 10);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createDigitalPillarTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#094ea8');
  grad.addColorStop(0.35, '#0b78d1');
  grad.addColorStop(0.7, '#08a4c9');
  grad.addColorStop(1, '#07408f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  // Luminous underwater/coral light bokeh circles matching The Wai's real LED columns
  for (let i = 0; i < 48; i++) {
    const x = (i * 53 + 19) % 256;
    const y = (i * 89 + 31) % 512;
    const r = 10 + (i % 5) * 8;
    const rg = ctx.createRadialGradient(x, y, 1, x, y, r);
    rg.addColorStop(0, i % 3 === 0 ? 'rgba(135, 245, 255, 0.72)' : 'rgba(64, 196, 255, 0.55)');
    rg.addColorStop(1, 'rgba(10, 90, 200, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createHangingScreenTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');

  // Crisp bright white/ice-cyan architectural LED billboard
  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#eef7f9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = '#d3e4e8';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 248);

  // Orange & teal signature accent wordmark
  ctx.fillStyle = '#0b7a82';
  ctx.font = '700 54px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('The Wai 圍方', 256, 108);

  ctx.fillStyle = '#d96f32';
  ctx.font = '600 22px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
  ctx.fillText('MTR Malls  ·  Tai Wai Station', 256, 166);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCeilingTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(0, 0, 512, 512);

  // Warm recessed LED cove lines & architectural downlights
  ctx.fillStyle = 'rgba(255, 224, 178, 0.78)';
  ctx.fillRect(0, 62, 512, 10);
  ctx.fillRect(0, 318, 512, 10);

  ctx.fillStyle = '#fff9ee';
  for (let x = 64; x < 512; x += 128) {
    for (let y = 140; y < 512; y += 220) {
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 10);
  return tex;
}

export function createShopHeaderTexture(title, unit) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d');

  // Dark bronze-charcoal architectural fascia header
  ctx.fillStyle = '#1f252b';
  ctx.fillRect(0, 0, 512, 96);

  // Warm interior rim highlight
  ctx.fillStyle = 'rgba(255, 220, 170, 0.25)';
  ctx.fillRect(0, 88, 512, 8);

  // Unit pill on right
  ctx.fillStyle = '#0b7a82';
  ctx.fillRect(402, 22, 92, 52);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(unit).slice(0, 7), 448, 49);

  // Store name on left
  ctx.fillStyle = '#f8f5ef';
  ctx.font = '700 32px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const cleanTitle = String(title).slice(0, 20);
  ctx.fillText(cleanTitle, 20, 49);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMtrPortalTexture(label) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 112;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#8c1d40';
  ctx.fillRect(0, 0, 512, 112);

  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 500, 100);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 36px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 56);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
