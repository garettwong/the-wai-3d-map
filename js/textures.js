import * as THREE from 'three';

/**
 * Museum-grade procedural ArchViz PBR textures for The Wai (圍方):
 * polished veined marble walkways, skylight grid floor reflection,
 * sunlit sky-blue atrium glass dome, champagne fluted travertine stone,
 * coffered spotlight ceiling, layered curved balcony fascia, and overhead signage.
 */

export function createLuxuryMarbleFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');

  // Luminous cream-pearl marble base
  ctx.fillStyle = '#ece6db';
  ctx.fillRect(0, 0, 1024, 1024);

  // Organic subtle warm-grey marble veining
  for (let i = 0; i < 34; i++) {
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(178, 168, 152, 0.24)' : 'rgba(255, 252, 246, 0.42)';
    ctx.lineWidth = 1.4 + (i % 4) * 1.1;
    ctx.beginPath();
    let x = (i * 137) % 1024;
    let y = (i * 211) % 1024;
    ctx.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += 65 + ((i * 47 + s * 29) % 85);
      y += -35 + ((i * 53 + s * 37) % 70);
      ctx.quadraticCurveTo(x - 30, y + 18, x, y);
    }
    ctx.stroke();
  }

  // Subtle tile-by-tile tonal variation & crisp architectural grout lines (256px slabs)
  for (let gx = 0; gx < 1024; gx += 256) {
    for (let gy = 0; gy < 1024; gy += 256) {
      const shade = ((gx * 3 + gy * 7) % 5) * 0.012;
      ctx.fillStyle = `rgba(255, 252, 245, ${shade})`;
      ctx.fillRect(gx + 2, gy + 2, 252, 252);
    }
  }

  ctx.strokeStyle = 'rgba(165, 155, 140, 0.38)';
  ctx.lineWidth = 2;
  for (let p = 0; p <= 1024; p += 256) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 1024);
    ctx.moveTo(0, p);
    ctx.lineTo(1024, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  return tex;
}

export function createSkylightReflectionTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');

  ctx.clearRect(0, 0, 1024, 1024);

  // Soft sunlit sky-blue elliptical reflection matching overhead skylight dome
  const rg = ctx.createRadialGradient(512, 512, 40, 512, 512, 470);
  rg.addColorStop(0, 'rgba(225, 244, 255, 0.62)');
  rg.addColorStop(0.58, 'rgba(190, 224, 246, 0.42)');
  rg.addColorStop(1, 'rgba(190, 224, 246, 0)');
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.arc(512, 512, 470, 0, Math.PI * 2);
  ctx.fill();

  // Crisp skylight mullion reflection lines clipped to soft oval
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(512, 512, 420, 360, 0, 0, Math.PI * 2);
  ctx.clip();

  ctx.strokeStyle = 'rgba(110, 125, 140, 0.28)';
  ctx.lineWidth = 14;
  for (let p = 120; p <= 904; p += 112) {
    ctx.beginPath();
    ctx.moveTo(p, 100);
    ctx.lineTo(p, 924);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(100, p);
    ctx.lineTo(924, p);
    ctx.stroke();
  }

  // Circular inner architectural atrium ring reflection
  ctx.strokeStyle = 'rgba(95, 105, 118, 0.24)';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.ellipse(512, 512, 260, 210, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAtriumSkylightTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');

  // Bright Hong Kong daytime sky gradient behind glass skylight panes
  const grad = ctx.createLinearGradient(0, 0, 1024, 1024);
  grad.addColorStop(0, '#bfe3f7');
  grad.addColorStop(0.5, '#d8effb');
  grad.addColorStop(1, '#a9d6f0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Crisp sunlit architectural skylight mullions
  ctx.fillStyle = '#f6f3ec';
  for (let p = 0; p < 1024; p += 128) {
    ctx.fillRect(p - 7, 0, 14, 1024);
    ctx.fillRect(0, p - 7, 1024, 14);
  }
  ctx.fillStyle = 'rgba(255, 240, 212, 0.45)';
  for (let p = 0; p < 1024; p += 128) {
    ctx.fillRect(p - 2, 0, 4, 1024);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createFlutedStoneTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#dfd5c3';
  ctx.fillRect(0, 0, 512, 512);

  // Vertical luxury fluted travertine/oak architectural ribs
  for (let x = 0; x < 512; x += 16) {
    const g = ctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, '#cfc2ae');
    g.addColorStop(0.35, '#ebe3d5');
    g.addColorStop(0.75, '#ddd2bf');
    g.addColorStop(1, '#bfb29c');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 16, 512);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

export function createCofferedCeilingTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#ebe7df';
  ctx.fillRect(0, 0, 512, 512);

  // Acoustic ceiling panel grid
  ctx.strokeStyle = 'rgba(190, 184, 174, 0.45)';
  ctx.lineWidth = 2;
  for (let p = 0; p <= 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  // Warm glowing recessed downlights
  for (let x = 64; x < 512; x += 128) {
    for (let y = 64; y < 512; y += 128) {
      const rg = ctx.createRadialGradient(x, y, 2, x, y, 14);
      rg.addColorStop(0, '#ffffff');
      rg.addColorStop(0.45, '#fff3d6');
      rg.addColorStop(1, 'rgba(255, 240, 210, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  return tex;
}

export function createBalconyFasciaTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#f2ede4';
  ctx.fillRect(0, 0, 256, 128);

  // Recessed warm LED cove strip + crisp bronze shadow reveal lines
  ctx.fillStyle = '#332e2a';
  ctx.fillRect(0, 20, 256, 5);
  ctx.fillStyle = '#ffe5b8';
  ctx.fillRect(0, 25, 256, 6);
  ctx.fillStyle = '#332e2a';
  ctx.fillRect(0, 68, 256, 5);
  ctx.fillRect(0, 112, 256, 6);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createOverheadSignTexture(enText, tcText, accentHex = '#e6c88c') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#1d1f23';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 12, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 508, 124);

  ctx.fillStyle = '#f7f4ed';
  ctx.font = '700 32px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(enText, 30, 44);

  ctx.fillStyle = accentHex;
  ctx.font = '600 24px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
  ctx.fillText(tcText, 30, 88);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDigitalPillarTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#0a4a9e');
  grad.addColorStop(0.4, '#0c78cc');
  grad.addColorStop(0.75, '#089ec4');
  grad.addColorStop(1, '#083b84');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 42; i++) {
    const x = (i * 53 + 19) % 256;
    const y = (i * 89 + 31) % 512;
    const r = 10 + (i % 5) * 8;
    const rg = ctx.createRadialGradient(x, y, 1, x, y, r);
    rg.addColorStop(0, i % 3 === 0 ? 'rgba(135, 245, 255, 0.7)' : 'rgba(64, 196, 255, 0.5)');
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

  ctx.fillStyle = '#fcfaf5';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#d3e4e8';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 248);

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
