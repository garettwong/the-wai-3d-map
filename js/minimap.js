/**
 * Live 2D Floor Minimap Renderer (Bottom-Right Card)
 * Displays corridors, retail bays, active route line, and live walker position + gaze cone.
 */
export class MiniMap {
  constructor(canvas, layout) {
    this.canvas = canvas;
    this.layout = layout;
    this.ctx = canvas.getContext('2d');
    this.pose = { floor: 'L2', x: 1.5, z: 11.4, yaw: Math.PI };
    this.route = null;
    this._resize();
  }

  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || 136;
    const h = this.canvas.clientHeight || 88;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w;
    this.h = h;
  }

  setPose(pose) {
    this.pose = { ...pose };
    this.draw();
  }

  setRoute(route) {
    this.route = route;
    this.draw();
  }

  _toMap(wx, wz) {
    // World spans approx x in [-80..+80], z in [-52..+42]
    const cx = this.w * 0.5;
    const cy = this.h * 0.54;
    const scale = Math.min(this.w / 168, this.h / 106);
    return [cx + wx * scale, cy + wz * scale, scale];
  }

  draw() {
    if (!this.w) this._resize();
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);

    // Dark slate background
    ctx.fillStyle = '#181c23';
    ctx.fillRect(0, 0, this.w, this.h);

    const [, , sc] = this._toMap(0, 0);
    const rects = this.pose.floor === 'L2' ? this.layout.corridorRects : this.layout.upperGalleryRects;

    // Draw warm champagne shop arcade blocks behind corridors
    ctx.fillStyle = '#b99f77';
    for (const bay of this.layout.bays) {
      if (bay.floor !== this.pose.floor) continue;
      const [bx, bz] = this._toMap(bay.x, bay.z);
      const bw = Math.max(3, bay.width * sc * 0.9);
      ctx.fillRect(bx - bw / 2, bz - 2.5, bw, 5);
    }

    // Walkable marble corridors
    ctx.fillStyle = '#2d474d';
    for (const [x0, z0, x1, z1] of rects) {
      const [mx0, my0] = this._toMap(x0, z0);
      const [mx1, my1] = this._toMap(x1, z1);
      ctx.fillRect(mx0, my0, mx1 - mx0, my1 - my0);
    }

    // Central Atrium void outline on L3-L5
    if (this.pose.floor !== 'L2') {
      const [vx0, vy0] = this._toMap(-10.8, -7.8);
      const [vx1, vy1] = this._toMap(10.8, 7.8);
      ctx.fillStyle = '#13161c';
      ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
    }

    // Route polyline on current floor
    if (this.route?.points?.length >= 2) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      let started = false;
      for (const pt of this.route.points) {
        if (pt.floor !== this.pose.floor) continue;
        const [px, py] = this._toMap(pt.x, pt.z);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
    }

    // Live walker gaze cone & pulsing dot
    const [ux, uy] = this._toMap(this.pose.x, this.pose.z);
    const dirX = Math.sin(this.pose.yaw);
    const dirY = Math.cos(this.pose.yaw);
    const ang = Math.atan2(dirY, dirX);

    ctx.fillStyle = 'rgba(230, 200, 140, 0.36)';
    ctx.beginPath();
    ctx.moveTo(ux, uy);
    ctx.arc(ux, uy, 14, ang - 0.45, ang + 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(ux, uy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}
