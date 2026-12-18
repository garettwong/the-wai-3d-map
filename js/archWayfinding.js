/**
 * ArchViz Multi-Floor Wayfinder & Walkable Corridor Collision Clamper
 */
export class ArchWayfinder {
  constructor(layout) {
    this.layout = layout;
    this.nodes = layout.navNodes;
    this.edges = layout.navEdges;
    this.corridorRects = layout.corridorRects;
    this.upperGalleryRects = layout.upperGalleryRects;

    this.adj = new Map();
    for (const id of Object.keys(this.nodes)) this.adj.set(id, []);
    for (const e of this.edges) {
      this.adj.get(e.a)?.push({ to: e.b, edge: e });
      this.adj.get(e.b)?.push({ to: e.a, edge: e });
    }
  }

  isPointWalkable(floor, x, z) {
    const rects = floor === 'L2' ? this.corridorRects : this.upperGalleryRects;
    for (const [x0, z0, x1, z1] of rects) {
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return true;
    }
    return false;
  }

  clampMove(floor, oldX, oldZ, newX, newZ) {
    if (this.isPointWalkable(floor, newX, newZ)) return [newX, newZ];
    if (this.isPointWalkable(floor, newX, oldZ)) return [newX, oldZ];
    if (this.isPointWalkable(floor, oldX, newZ)) return [oldX, newZ];
    return [oldX, oldZ];
  }

  nearestNode(floor, x, z) {
    let bestId = null;
    let bestD = 1e9;
    for (const [id, n] of Object.entries(this.nodes)) {
      if (n.floor !== floor) continue;
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD) {
        bestD = d;
        bestId = id;
      }
    }
    return bestId;
  }

  findRoute(start, end, { accessibleOnly = false } = {}) {
    const startNodeId = start.nodeId || this.nearestNode(start.floor, start.x, start.z);
    const endNodeId = end.nodeId || this.nearestNode(end.floor, end.x, end.z);
    if (!startNodeId || !endNodeId) return null;

    const dist = new Map([[startNodeId, 0]]);
    const prev = new Map();
    const prevEdge = new Map();
    const unvisited = new Set(Object.keys(this.nodes));

    while (unvisited.size > 0) {
      let u = null;
      let minD = 1e9;
      for (const nid of unvisited) {
        const d = dist.get(nid) ?? 1e9;
        if (d < minD) {
          minD = d;
          u = nid;
        }
      }
      if (u === null || minD >= 1e9 || u === endNodeId) break;
      unvisited.delete(u);

      for (const { to, edge } of this.adj.get(u) || []) {
        if (accessibleOnly && edge.kind === 'escalator') continue;
        const alt = minD + edge.dist;
        if (alt < (dist.get(to) ?? 1e9)) {
          dist.set(to, alt);
          prev.set(to, u);
          prevEdge.set(to, edge);
        }
      }
    }

    if (startNodeId !== endNodeId && !prev.has(endNodeId)) return null;

    const nodeSeq = [];
    let cur = endNodeId;
    while (cur) {
      nodeSeq.push(this.nodes[cur]);
      cur = prev.get(cur);
    }
    nodeSeq.reverse();

    const points = [{ floor: start.floor, x: start.x, y: this.layout.floorY[start.floor], z: start.z }];
    for (const n of nodeSeq) {
      const last = points[points.length - 1];
      if (last.floor === n.floor && Math.hypot(last.x - n.x, last.z - n.z) < 0.8) continue;
      points.push({ floor: n.floor, x: n.x, y: n.y, z: n.z });
    }
    const endY = this.layout.floorY[end.floor];
    const last = points[points.length - 1];
    if (Math.hypot(last.x - end.x, last.z - end.z) > 0.8 || last.floor !== end.floor) {
      points.push({ floor: end.floor, x: end.x, y: endY, z: end.z });
    }

    let meters = 0;
    const transitions = [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      meters += Math.hypot(b.x - a.x, b.z - a.z);
      if (a.floor !== b.floor) {
        transitions.push({
          from: a.floor,
          to: b.floor,
          kind: accessibleOnly ? 'lift' : (Math.abs(a.x - (-11.5)) < 2 ? 'lift' : 'escalator'),
        });
      }
    }

    const cleanMeters = Math.max(8, Math.round(meters));
    const walkMinutes = Math.max(1, Math.round(cleanMeters / 68 + transitions.length * 0.4));

    const stepsEn = [`Start at ${start.nameEn} (${start.floor}).`];
    const stepsTc = [`由 ${start.nameTc} (${start.floor}) 出發。`];
    for (const tr of transitions) {
      const dirEn = tr.to > tr.from ? 'up' : 'down';
      const dirTc = tr.to > tr.from ? '上行' : '下行';
      const modeEn = tr.kind === 'lift' ? 'Central Lift' : 'Central Atrium Escalators';
      const modeTc = tr.kind === 'lift' ? '中庭升降機' : '中庭主扶手電梯';
      stepsEn.push(`Take ${modeEn} ${dirEn} from ${tr.from} to ${tr.to}.`);
      stepsTc.push(`乘搭${modeTc}${dirTc}至 ${tr.to}。`);
    }
    stepsEn.push(`Follow the glowing floor guide to ${end.nameEn} (${end.floor}).`);
    stepsTc.push(`沿發光地面路線前行即可到達 ${end.nameTc} (${end.floor})。`);

    return {
      points,
      transitions,
      meters: cleanMeters,
      walkMinutes,
      steps: { en: stepsEn, tc: stepsTc },
    };
  }
}
