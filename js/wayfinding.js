const FLOOR_NUM = { L2: 2, L3: 3, L4: 4, L5: 5 };

class MinHeap {
  constructor() {
    this.data = [];
  }
  push(item) {
    this.data.push(item);
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.data[p][0] <= this.data[i][0]) break;
      [this.data[p], this.data[i]] = [this.data[i], this.data[p]];
      i = p;
    }
  }
  pop() {
    const top = this.data[0];
    const last = this.data.pop();
    if (this.data.length > 0) {
      this.data[0] = last;
      let i = 0;
      const n = this.data.length;
      while (true) {
        let best = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < n && this.data[l][0] < this.data[best][0]) best = l;
        if (r < n && this.data[r][0] < this.data[best][0]) best = r;
        if (best === i) break;
        [this.data[i], this.data[best]] = [this.data[best], this.data[i]];
        i = best;
      }
    }
    return top;
  }
  get size() {
    return this.data.length;
  }
}

export class Wayfinder {
  constructor(navData, shops) {
    this.w = navData.w;
    this.h = navData.h;
    this.worldW = navData.worldW;
    this.worldD = navData.worldD;
    this.connectors = navData.connectors;
    this.landmarks = navData.landmarks;
    this.shops = shops;

    this.grids = {};
    this.clearances = {};

    for (const [fl, fObj] of Object.entries(navData.floors)) {
      const bin = atob(fObj.walkB64);
      const total = this.w * this.h;
      const arr = new Uint8Array(total);
      let idx = 0;
      for (let i = 0; i < bin.length && idx < total; i++) {
        const byte = bin.charCodeAt(i);
        for (let b = 7; b >= 0 && idx < total; b--) {
          arr[idx++] = (byte >> b) & 1;
        }
      }
      this.grids[fl] = arr;

      const clr = new Uint8Array(total);
      const hex = fObj.clrHex;
      for (let i = 0; i < total; i++) {
        clr[i] = Number(hex[i] || 0);
      }
      this.clearances[fl] = clr;
    }
  }

  navToLocalWorld(gx, gy) {
    const u = (gx + 0.5) / this.w;
    const v = (gy + 0.5) / this.h;
    return [(u - 0.5) * this.worldW, (v - 0.5) * this.worldD];
  }

  localWorldToNav(wx, wz) {
    const u = wx / this.worldW + 0.5;
    const v = wz / this.worldD + 0.5;
    const gx = Math.max(0, Math.min(this.w - 1, Math.round(u * this.w - 0.5)));
    const gy = Math.max(0, Math.min(this.h - 1, Math.round(v * this.h - 0.5)));
    return [gx, gy];
  }

  isWalkable(fl, gx, gy) {
    if (gx < 0 || gx >= this.w || gy < 0 || gy >= this.h) return false;
    return this.grids[fl][gy * this.w + gx] === 1;
  }

  snapToWalkable(fl, wx, wz, maxR = 25) {
    const [gx, gy] = this.localWorldToNav(wx, wz);
    if (this.isWalkable(fl, gx, gy)) {
      const [swx, swz] = this.navToLocalWorld(gx, gy);
      return { navCell: [gx, gy], wx: swx, wz: swz };
    }
    let best = null;
    let bestD2 = 1e9;
    for (let r = 1; r <= maxR; r++) {
      const y0 = Math.max(0, gy - r);
      const y1 = Math.min(this.h - 1, gy + r);
      const x0 = Math.max(0, gx - r);
      const x1 = Math.min(this.w - 1, gx + r);
      for (let yy = y0; yy <= y1; yy++) {
        for (let xx = x0; xx <= x1; xx++) {
          if (this.isWalkable(fl, xx, yy)) {
            const d2 = (xx - gx) ** 2 + (yy - gy) ** 2;
            if (d2 < bestD2) {
              bestD2 = d2;
              best = [xx, yy];
            }
          }
        }
      }
      if (best && bestD2 <= r * r) break;
    }
    const cell = best || [gx, gy];
    const [swx, swz] = this.navToLocalWorld(cell[0], cell[1]);
    return { navCell: cell, wx: swx, wz: swz };
  }

  _lineOfSightWalkable(fl, a, b) {
    let x0 = a[0], y0 = a[1];
    const x1 = b[0], y1 = b[1];
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    while (true) {
      if (!this.isWalkable(fl, x0, y0)) return false;
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        y0 += sy;
      }
      if (!this.isWalkable(fl, x0, y0)) return false;
    }
    return true;
  }

  _smoothFloorSegment(fl, cells) {
    if (cells.length <= 2) return cells;
    const out = [cells[0]];
    let anchor = 0;
    while (anchor < cells.length - 1) {
      let far = cells.length - 1;
      while (far > anchor + 1) {
        if (this._lineOfSightWalkable(fl, cells[anchor], cells[far])) break;
        far--;
      }
      out.push(cells[far]);
      anchor = far;
    }
    return out;
  }

  findRoute(start, end, { accessibleOnly = false } = {}) {
    const portalAdj = new Map();
    const key = (fl, x, y) => `${fl}:${x}:${y}`;

    for (const sh of this.connectors) {
      if (accessibleOnly && sh.kind !== 'lift') continue;
      const entries = Object.entries(sh.navNodes);
      for (let i = 0; i < entries.length; i++) {
        const [f1, c1] = entries[i];
        const k1 = key(f1, c1[0], c1[1]);
        if (!portalAdj.has(k1)) portalAdj.set(k1, []);
        for (let j = 0; j < entries.length; j++) {
          if (i === j) continue;
          const [f2, c2] = entries[j];
          portalAdj.get(k1).push({
            floor: f2,
            x: c2[0],
            y: c2[1],
            connector: sh,
            fromWorld: sh.worldNodes[f1],
            toWorld: sh.worldNodes[f2],
          });
        }
      }
    }

    const startKey = key(start.floor, start.navCell[0], start.navCell[1]);
    const endKey = key(end.floor, end.navCell[0], end.navCell[1]);

    const heuristic = (fl, x, y) => {
      const fDiff = Math.abs(FLOOR_NUM[fl] - FLOOR_NUM[end.floor]) * 18;
      return Math.hypot(x - end.navCell[0], y - end.navCell[1]) + fDiff;
    };

    const pq = new MinHeap();
    const gScore = new Map([[startKey, 0]]);
    const cameFrom = new Map();
    const nodeMeta = new Map([[startKey, { floor: start.floor, x: start.navCell[0], y: start.navCell[1], via: null }]]);

    pq.push([heuristic(start.floor, start.navCell[0], start.navCell[1]), 0, startKey]);

    const DIRS = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414],
    ];

    let found = false;
    while (pq.size > 0) {
      const [, curG, curKey] = pq.pop();
      if (curKey === endKey) {
        found = true;
        break;
      }
      if (curG > (gScore.get(curKey) ?? 1e9)) continue;

      const cur = nodeMeta.get(curKey);
      const grid = this.grids[cur.floor];
      const clrArr = this.clearances[cur.floor];

      for (const [dx, dy, stepCost] of DIRS) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (nx < 0 || nx >= this.w || ny < 0 || ny >= this.h) continue;
        const idx = ny * this.w + nx;
        if (grid[idx] !== 1) continue;

        // Avoid diagonal corner clipping
        if (dx !== 0 && dy !== 0) {
          if (grid[cur.y * this.w + nx] !== 1 || grid[ny * this.w + cur.x] !== 1) continue;
        }

        const clr = clrArr[idx];
        const wallPen = clr <= 1 ? 0.7 : clr === 2 ? 0.15 : 0;
        const ng = curG + stepCost + wallPen;
        const nk = key(cur.floor, nx, ny);
        if (ng < (gScore.get(nk) ?? 1e9)) {
          gScore.set(nk, ng);
          cameFrom.set(nk, curKey);
          nodeMeta.set(nk, { floor: cur.floor, x: nx, y: ny, via: null });
          pq.push([ng + heuristic(cur.floor, nx, ny), ng, nk]);
        }
      }

      const portals = portalAdj.get(curKey);
      if (portals) {
        for (const p of portals) {
          const nk = key(p.floor, p.x, p.y);
          const jumpCost = 16 + Math.abs(FLOOR_NUM[p.floor] - FLOOR_NUM[cur.floor]) * 4;
          const ng = curG + jumpCost;
          if (ng < (gScore.get(nk) ?? 1e9)) {
            gScore.set(nk, ng);
            cameFrom.set(nk, curKey);
            nodeMeta.set(nk, { floor: p.floor, x: p.x, y: p.y, via: p });
            pq.push([ng + heuristic(p.floor, p.x, p.y), ng, nk]);
          }
        }
      }
    }

    if (!found) return null;

    const rawNodes = [];
    let k = endKey;
    while (k) {
      rawNodes.push(nodeMeta.get(k));
      k = cameFrom.get(k);
    }
    rawNodes.reverse();

    // Split into per-floor segments & smooth each segment
    const segments = [];
    const connectorsUsed = [];
    let curSeg = { floor: rawNodes[0].floor, cells: [[rawNodes[0].x, rawNodes[0].y]] };

    for (let i = 1; i < rawNodes.length; i++) {
      const node = rawNodes[i];
      if (node.floor !== curSeg.floor) {
        segments.push(curSeg);
        if (node.via) {
          connectorsUsed.push({
            fromFloor: curSeg.floor,
            toFloor: node.floor,
            connector: node.via.connector,
            fromWorld: node.via.fromWorld,
            toWorld: node.via.toWorld,
          });
        }
        curSeg = { floor: node.floor, cells: [[node.x, node.y]] };
      } else {
        curSeg.cells.push([node.x, node.y]);
      }
    }
    segments.push(curSeg);

    let totalCellsDist = 0;
    const worldSegments = segments.map((seg, idx) => {
      const smoothed = this._smoothFloorSegment(seg.floor, seg.cells);
      const pts = smoothed.map(([gx, gy]) => this.navToLocalWorld(gx, gy));
      // Append exact destination/start local point when on first/last segment for crisp snap
      if (idx === 0 && start.wx !== undefined) {
        pts[0] = [start.wx, start.wz];
      }
      if (idx === segments.length - 1 && end.wx !== undefined) {
        pts[pts.length - 1] = [end.wx, end.wz];
      }
      for (let i = 1; i < smoothed.length; i++) {
        totalCellsDist += Math.hypot(smoothed[i][0] - smoothed[i - 1][0], smoothed[i][1] - smoothed[i - 1][1]);
      }
      return { floor: seg.floor, points: pts };
    });

    const meters = Math.max(8, Math.round(totalCellsDist * 0.9));
    const walkMinutes = Math.max(1, Math.round(meters / 68 + connectorsUsed.length * 0.4));

    const steps = this._buildTurnSteps(start, end, worldSegments, connectorsUsed);

    return {
      segments: worldSegments,
      connectorsUsed,
      meters,
      walkMinutes,
      steps,
    };
  }

  _nearestShopLabel(fl, wx, wz, lang, excludeName) {
    let best = null;
    let bestD = 12;
    for (const s of this.shops) {
      if (s.floor !== fl) continue;
      const d = Math.hypot(s.wx - wx, s.wz - wz);
      if (d < bestD && s.nameEn !== excludeName) {
        bestD = d;
        best = s;
      }
    }
    if (!best) return null;
    return lang === 'tc' ? `${best.nameTc} (${best.unit})` : `${best.nameEn} (${best.unit})`;
  }

  _buildTurnSteps(start, end, segments, connectorsUsed) {
    const stepsEn = [];
    const stepsTc = [];

    const startLabelEn = start.nameEn || `Point on ${start.floor}`;
    const startLabelTc = start.nameTc || `${start.floor} 起點`;
    const endLabelEn = end.nameEn || `Destination (${end.floor})`;
    const endLabelTc = end.nameTc || `目的地 (${end.floor})`;

    stepsEn.push(`Start at ${startLabelEn}.`);
    stepsTc.push(`由 ${startLabelTc} 出發。`);

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const midPt = seg.points[Math.floor(seg.points.length / 2)];
      const nearEn = this._nearestShopLabel(seg.floor, midPt[0], midPt[1], 'en', end.nameEn);
      const nearTc = this._nearestShopLabel(seg.floor, midPt[0], midPt[1], 'tc', end.nameTc);

      if (i < connectorsUsed.length) {
        const cu = connectorsUsed[i];
        const dirEn = FLOOR_NUM[cu.toFloor] > FLOOR_NUM[cu.fromFloor] ? 'up' : 'down';
        const dirTc = FLOOR_NUM[cu.toFloor] > FLOOR_NUM[cu.fromFloor] ? '上行' : '下行';
        if (nearEn) {
          stepsEn.push(`Walk along ${seg.floor} past ${nearEn} toward ${cu.connector.nameEn}.`);
          stepsTc.push(`沿 ${seg.floor} 走廊經過 ${nearTc}，前往 ${cu.connector.nameTc}。`);
        } else {
          stepsEn.push(`Walk on ${seg.floor} to ${cu.connector.nameEn}.`);
          stepsTc.push(`沿 ${seg.floor} 前往 ${cu.connector.nameTc}。`);
        }
        stepsEn.push(`Take ${cu.connector.nameEn} ${dirEn} from ${cu.fromFloor} to ${cu.toFloor}.`);
        stepsTc.push(`乘搭 ${cu.connector.nameTc} ${dirTc}至 ${cu.toFloor}。`);
      } else {
        if (nearEn && seg.points.length > 2) {
          stepsEn.push(`Continue on ${seg.floor} past ${nearEn} to arrive at ${endLabelEn}.`);
          stepsTc.push(`在 ${seg.floor} 經過 ${nearTc}，即可到達 ${endLabelTc}。`);
        } else {
          stepsEn.push(`Walk along ${seg.floor} corridor to arrive at ${endLabelEn}.`);
          stepsTc.push(`沿 ${seg.floor} 走廊步行即可到達 ${endLabelTc}。`);
        }
      }
    }

    return { en: stepsEn, tc: stepsTc };
  }
}
