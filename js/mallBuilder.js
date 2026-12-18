import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const CATEGORY_COLORS = {
  dining: '#d87c53',
  fashion: '#629ca6',
  beauty: '#c48398',
  sports: '#478ab5',
  lifestyle: '#65a395',
  supermarket: '#0e7880',
  entertainment: '#196784',
  tech: '#6579b0',
  services: '#ab9b84',
};

const FLOOR_ORDER = ['L2', 'L3', 'L4', 'L5'];

export class MallScene {
  constructor(canvas, labelsLayer, geometryData, shopsData, callbacks = {}) {
    this.canvas = canvas;
    this.labelsLayer = labelsLayer;
    this.geometry = geometryData;
    this.shops = shopsData.shops;
    this.callbacks = callbacks;

    this.floorGroups = {};
    this.floorState = {};
    this.unitMeshes = [];
    this.kioskMeshes = [];
    this.allShopClickTargets = [];
    this.labelItems = [];
    this.selectedUnitMesh = null;
    this.hoveredMesh = null;

    this.floorMode = 'ALL'; // 'ALL' | 'EXPLODE' | 'L2' | 'L3' | 'L4' | 'L5'
    this.displayStyle = '3d'; // '3d' | 'blueprint'
    this.activeCategory = 'all';
    this.lang = 'en';
    this.pinMode = false;

    this.userLoc = null; // { floor, wx, wz, navCell, label }
    this.compassDeg = null;
    this.routeGroup = new THREE.Group();
    this.routeAnimData = null;
    this.flyAnim = null;
    this.cameraGoal = null;

    this.raycaster = new THREE.Raycaster();
    this.pointerDownPos = { x: 0, y: 0 };

    this._initRenderer();
    this._initLights();
    this._buildAllFloors();
    this._buildUserBeacon();
    this.scene.add(this.routeGroup);
    this._bindEvents();
    this._animate();
  }

  _initRenderer() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#f3efe8');
    this.scene.fog = new THREE.Fog('#f3efe8', 150, 320);

    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 600);
    this.camera.position.set(14, 72, 86);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 185;
    this.controls.target.set(0, 10, 0);
  }

  _initLights() {
    const hemi = new THREE.HemisphereLight('#fffdf8', '#d7cfc2', 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff8eb', 1.45);
    sun.position.set(55, 110, 62);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 260;
    const d = 80;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight('#d8eef0', 0.45);
    fill.position.set(-60, 40, -50);
    this.scene.add(fill);

    // Subtle ground reference grid shadow catcher
    const groundGeo = new THREE.PlaneGeometry(400, 400);
    const groundMat = new THREE.ShadowMaterial({ opacity: 0.09 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.2;
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  _buildShapeFromPoly(outer, holes = []) {
    const shape = new THREE.Shape();
    outer.forEach((pt, idx) => {
      if (idx === 0) shape.moveTo(pt[0], -pt[1]);
      else shape.lineTo(pt[0], -pt[1]);
    });
    shape.closePath();

    for (const hole of holes) {
      if (hole.length < 3) continue;
      const path = new THREE.Path();
      hole.forEach((pt, idx) => {
        if (idx === 0) path.moveTo(pt[0], -pt[1]);
        else path.lineTo(pt[0], -pt[1]);
      });
      path.closePath();
      shape.holes.push(path);
    }
    return shape;
  }

  _buildAllFloors() {
    const texLoader = new THREE.TextureLoader();
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const shopById = new Map(this.shops.map((s) => [s.id, s]));

    for (const fl of FLOOR_ORDER) {
      const fData = this.geometry.floors[fl];
      const group = new THREE.Group();
      group.name = `floor-${fl}`;
      group.position.set(fData.align.offsetX, fData.y, fData.align.offsetZ);
      group.scale.set(fData.align.scale, 1, fData.align.scale);

      const floorMeta = {
        group,
        baseY: fData.y,
        explodeY: fData.explodeY,
        targetY: fData.y,
        targetOpacity: 1,
        currentOpacity: 1,
        align: fData.align,
        materials: [],
        unitMaterials: [],
        bpMat: null,
        slabMesh: null,
      };

      // 1. Extruded Architectural Floor Slabs (with real Atrium cutout holes)
      const slabMat = new THREE.MeshStandardMaterial({
        color: '#eae4da',
        roughness: 0.85,
        metalness: 0.05,
        transparent: true,
        opacity: 1,
      });
      floorMeta.materials.push(slabMat);

      const glassRailMat = new THREE.MeshPhysicalMaterial({
        color: '#9ad3d9',
        roughness: 0.15,
        metalness: 0.1,
        transparent: true,
        opacity: 0.42,
      });
      floorMeta.materials.push(glassRailMat);

      for (const slab of fData.slabs) {
        const shape = this._buildShapeFromPoly(slab.outer, slab.holes);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.85, bevelEnabled: false });
        const mesh = new THREE.Mesh(geo, slabMat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        mesh.userData = { isFloorClickPlane: true, floor: fl };
        group.add(mesh);
        if (!floorMeta.slabMesh) floorMeta.slabMesh = mesh;

        // Glass guardrails around interior atrium cutout holes
        for (const hole of slab.holes) {
          if (hole.length < 3) continue;
          const pts = hole.map((p) => new THREE.Vector3(p[0], 1.25, p[1]));
          pts.push(pts[0].clone());
          const railGeo = new THREE.BufferGeometry().setFromPoints(pts);
          const railLine = new THREE.Line(
            railGeo,
            new THREE.LineBasicMaterial({ color: '#458e96', transparent: true, opacity: 0.75 })
          );
          group.add(railLine);
          floorMeta.materials.push(railLine.material);
        }
      }

      // 2. Official 2048px Blueprint Floor Texture (registered 1:1 to local floor coordinates)
      const bpTex = texLoader.load(`maps/${fl}.webp`);
      bpTex.colorSpace = THREE.SRGBColorSpace;
      bpTex.anisotropy = maxAniso;
      const bpMat = new THREE.MeshBasicMaterial({
        map: bpTex,
        transparent: true,
        alphaTest: 0.12,
        opacity: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      floorMeta.bpMat = bpMat;
      floorMeta.materials.push(bpMat);

      const bpPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(this.geometry.worldW, this.geometry.worldD),
        bpMat
      );
      bpPlane.rotation.x = -Math.PI / 2;
      bpPlane.position.y = 0.88;
      bpPlane.userData = { isFloorClickPlane: true, floor: fl };
      group.add(bpPlane);

      // 3. Outdoor Landscape Gardens + Trees
      const gardenMat = new THREE.MeshStandardMaterial({
        color: '#c2d48f',
        roughness: 0.9,
        transparent: true,
        opacity: 1,
      });
      floorMeta.materials.push(gardenMat);
      for (const poly of fData.gardens) {
        const shape = this._buildShapeFromPoly(poly);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false });
        const gMesh = new THREE.Mesh(geo, gardenMat);
        gMesh.rotation.x = -Math.PI / 2;
        gMesh.position.y = 0.86;
        gMesh.receiveShadow = true;
        group.add(gMesh);

        // Place 2-3 procedural architectural trees inside garden polygon
        const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
        const cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
        const offsets = [
          [0, 0],
          [1.8, -1.2],
          [-1.7, 1.3],
        ];
        for (const [ox, oz] of offsets) {
          this._addTree(group, cx + ox, 1.05, cz + oz, floorMeta.materials);
        }
      }

      // 4. Real Extruded 3D Shop Units
      for (const unit of fData.units) {
        const primaryShop = unit.shopIds.length ? shopById.get(unit.shopIds[0]) : null;
        const catGroup = primaryShop ? primaryShop.categoryGroup : 'unassigned';
        const baseHex = primaryShop ? (CATEGORY_COLORS[catGroup] || '#72a3ac') : '#88aeb5';
        const height = unit.anchor ? 3.4 : 2.35;

        const uMat = new THREE.MeshStandardMaterial({
          color: baseHex,
          roughness: 0.55,
          metalness: 0.08,
          transparent: true,
          opacity: 0.92,
        });
        floorMeta.materials.push(uMat);
        floorMeta.unitMaterials.push(uMat);

        const shape = this._buildShapeFromPoly(unit.poly);
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: height,
          bevelEnabled: true,
          bevelThickness: 0.08,
          bevelSize: 0.08,
          bevelSegments: 1,
        });
        const mesh = new THREE.Mesh(geo, uMat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = 0.89;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = {
          unitId: unit.id,
          floor: fl,
          shopIds: unit.shopIds,
          baseColor: new THREE.Color(baseHex),
          catGroup,
        };

        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 24),
          new THREE.LineBasicMaterial({ color: '#f7f4ee', transparent: true, opacity: 0.55 })
        );
        mesh.add(edges);
        floorMeta.materials.push(edges.material);

        group.add(mesh);
        this.unitMeshes.push(mesh);
        if (unit.shopIds.length > 0) {
          this.allShopClickTargets.push(mesh);
        }
      }

      // 5. Atrium Kiosk Pavilions
      const floorKiosks = this.shops.filter((s) => s.floor === fl && s.isKiosk);
      for (const ks of floorKiosks) {
        const kMat = new THREE.MeshStandardMaterial({
          color: CATEGORY_COLORS[ks.categoryGroup] || '#b07d4f',
          roughness: 0.45,
          transparent: true,
          opacity: 0.95,
        });
        floorMeta.materials.push(kMat);
        floorMeta.unitMaterials.push(kMat);
        const kMesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.35, 1.15), kMat);
        kMesh.position.set(ks.wx, 1.56, ks.wz);
        kMesh.castShadow = true;
        kMesh.userData = {
          unitId: `kiosk-${ks.id}`,
          floor: fl,
          shopIds: [ks.id],
          baseColor: new THREE.Color(CATEGORY_COLORS[ks.categoryGroup] || '#b07d4f'),
          catGroup: ks.categoryGroup,
        };
        group.add(kMesh);
        this.kioskMeshes.push(kMesh);
        this.allShopClickTargets.push(kMesh);
      }

      // 6. Escalators & Lifts on this floor
      for (const conn of this.geometry.connectors) {
        if (!conn.worldNodes[fl]) continue;
        const [cx, cz] = conn.worldNodes[fl];
        if (conn.kind === 'lift') {
          this._addLiftShaft(group, cx, cz, fl !== 'L5', floorMeta.materials);
        } else {
          this._addEscalator(group, cx, cz, fl !== 'L5', floorMeta.materials);
        }
      }

      // 7. L5 Warm Oak Timber Skylight Canopy over the Central Atrium (P&T Signature)
      if (fl === 'L5') {
        this._addSkylightCanopy(group, floorMeta.materials);
      }

      this.scene.add(group);
      this.floorGroups[fl] = group;
      this.floorState[fl] = floorMeta;
    }

    this._createOverlayLabels();
  }

  _addTree(group, x, y, z, matList) {
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#8a6240', roughness: 0.9, transparent: true, opacity: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#5c8f62', roughness: 0.85, transparent: true, opacity: 1 });
    matList.push(trunkMat, leafMat);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.9, 6), trunkMat);
    trunk.position.set(x, y + 0.45, z);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.6, 7), leafMat);
    crown.position.set(x, y + 1.5, z);
    crown.castShadow = true;
    group.add(trunk, crown);
  }

  _addLiftShaft(group, x, z, risesUp, matList) {
    const mat = new THREE.MeshPhysicalMaterial({
      color: '#5c6bc0',
      roughness: 0.2,
      metalness: 0.25,
      transparent: true,
      opacity: 0.48,
    });
    matList.push(mat);
    const h = risesUp ? 7.4 : 3.2;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.5, h, 1.5), mat);
    shaft.position.set(x, 0.9 + h / 2, z);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(shaft.geometry),
      new THREE.LineBasicMaterial({ color: '#3949ab', transparent: true, opacity: 0.85 })
    );
    shaft.add(edges);
    matList.push(edges.material);
    group.add(shaft);
  }

  _addEscalator(group, x, z, risesUp, matList) {
    const stepMat = new THREE.MeshStandardMaterial({
      color: '#d98a2b',
      roughness: 0.4,
      metalness: 0.4,
      transparent: true,
      opacity: 0.88,
    });
    matList.push(stepMat);
    const escGroup = new THREE.Group();
    escGroup.position.set(x, 1.0, z);
    const len = risesUp ? 4.2 : 2.2;
    const h = risesUp ? 3.2 : 1.4;
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.35, len), stepMat);
    ramp.rotation.x = -Math.atan2(h, len);
    ramp.position.y = h * 0.45;
    escGroup.add(ramp);
    group.add(escGroup);
  }

  _addSkylightCanopy(group, matList) {
    const oakMat = new THREE.MeshStandardMaterial({
      color: '#b57f4c',
      roughness: 0.65,
      transparent: true,
      opacity: 0.9,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#d9eff2',
      roughness: 0.1,
      transparent: true,
      opacity: 0.18,
    });
    matList.push(oakMat, glassMat);

    const canopy = new THREE.Group();
    canopy.position.set(4.0, 5.5, 4.0);
    canopy.rotation.y = 0.42;

    for (let i = -5; i <= 5; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 11.5), oakMat);
      slat.position.set(i * 1.45, 0.15 * Math.cos(i * 0.25), 0);
      slat.castShadow = true;
      canopy.add(slat);
    }
    const glass = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.12, 11.8), glassMat);
    glass.position.y = 0.35;
    canopy.add(glass);
    group.add(canopy);
  }

  _buildUserBeacon() {
    this.beaconGroup = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.75, 20, 20),
      new THREE.MeshBasicMaterial({ color: '#1d74f5' })
    );
    core.position.y = 1.6;

    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.45, 32),
      new THREE.MeshBasicMaterial({ color: '#1d74f5', side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 1.05;
    this.beaconHalo = halo;

    // Compass heading cone (hidden until compass active)
    const coneGeo = new THREE.ConeGeometry(1.7, 3.8, 16, 1, true);
    coneGeo.translate(0, -1.9, 0);
    coneGeo.rotateX(Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: '#3b82f6',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.compassCone = new THREE.Mesh(coneGeo, coneMat);
    this.compassCone.position.y = 1.35;
    this.compassCone.visible = false;

    this.beaconGroup.add(core, halo, this.compassCone);
    this.beaconGroup.visible = false;
    this.scene.add(this.beaconGroup);
  }

  _createOverlayLabels() {
    this.labelsLayer.innerHTML = '';
    this.labelItems = [];

    // 1. Key Landmarks (MTR Exits, Atrium, Supermarkets, Cinema)
    for (const lm of this.geometry.landmarks) {
      if (!['mtr', 'atrium', 'anchor', 'restroom'].includes(lm.kind)) continue;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `map-label kind-${lm.kind === 'restroom' ? 'facility' : lm.kind}`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onSelectLandmark?.(lm);
      });
      this.labelsLayer.appendChild(el);
      this.labelItems.push({
        el,
        floor: lm.floor,
        wx: lm.wx,
        wz: lm.wz,
        yOffset: 3.4,
        priority: lm.kind === 'mtr' ? 100 : lm.kind === 'anchor' ? 90 : lm.kind === 'atrium' ? 80 : 40,
        kind: lm.kind,
        data: lm,
        getText: () => (this.lang === 'tc' ? lm.nameTc : lm.nameEn),
      });
    }

    // 2. Major Tenant Anchors (so visitors immediately spot iconic shops)
    const majorKeys = ['muji', 'uniqlo', 'eslite', 'market place', 'emperor cinemas', 'fortress', '3coins', 'miniso', 'watsons', 'mannings', 'chatterbox', 'matsumoto'];
    for (const s of this.shops) {
      const lower = s.nameEn.toLowerCase();
      if (!majorKeys.some((k) => lower.includes(k))) continue;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'map-label';
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onSelectShop?.(s);
      });
      this.labelsLayer.appendChild(el);
      this.labelItems.push({
        el,
        floor: s.floor,
        wx: s.wx,
        wz: s.wz,
        yOffset: 4.1,
        priority: 72,
        kind: 'shop',
        data: s,
        getText: () => `${this.lang === 'tc' ? s.nameTc : s.nameEn} (${s.unit})`,
      });
    }
  }

  localToGlobal(floor, wx, wz, localY = 1.2) {
    const f = this.floorState[floor];
    if (!f) return new THREE.Vector3(wx, localY, wz);
    return new THREE.Vector3(
      f.align.offsetX + wx * f.align.scale,
      f.group.position.y + localY,
      f.align.offsetZ + wz * f.align.scale
    );
  }

  setLanguage(lang) {
    this.lang = lang;
  }

  setFloorMode(mode) {
    this.floorMode = mode;
    const isExplode = mode === 'EXPLODE';
    const singleIdx = FLOOR_ORDER.indexOf(mode);

    for (const fl of FLOOR_ORDER) {
      const st = this.floorState[fl];
      const idx = FLOOR_ORDER.indexOf(fl);
      if (mode === 'ALL') {
        st.targetY = st.baseY;
        st.targetOpacity = 1;
      } else if (isExplode) {
        st.targetY = st.explodeY;
        st.targetOpacity = 1;
      } else {
        st.targetY = st.baseY;
        if (idx === singleIdx) st.targetOpacity = 1;
        else if (idx > singleIdx) st.targetOpacity = 0.04;
        else st.targetOpacity = 0.16;
      }
    }

    if (singleIdx !== -1) {
      const targetY = this.floorState[mode].baseY;
      this.cameraGoal = {
        pos: new THREE.Vector3(8, targetY + 46, 52),
        target: new THREE.Vector3(0, targetY + 1, 0),
      };
    } else if (isExplode) {
      this.cameraGoal = {
        pos: new THREE.Vector3(22, 74, 102),
        target: new THREE.Vector3(0, 22, 0),
      };
    } else {
      this.cameraGoal = {
        pos: new THREE.Vector3(14, 72, 86),
        target: new THREE.Vector3(0, 10, 0),
      };
    }
  }

  setDisplayStyle(style) {
    this.displayStyle = style;
  }

  setCategoryFilter(cat) {
    this.activeCategory = cat;
    for (const m of [...this.unitMeshes, ...this.kioskMeshes]) {
      const match = cat === 'all' || m.userData.catGroup === cat;
      m.userData.dimmed = !match;
    }
  }

  setCameraPreset(preset) {
    const baseY =
      FLOOR_ORDER.includes(this.floorMode)
        ? this.floorState[this.floorMode].baseY
        : this.floorMode === 'EXPLODE'
          ? 22
          : 10;
    if (preset === 'top') {
      this.cameraGoal = {
        pos: new THREE.Vector3(0, baseY + 88, 0.01),
        target: new THREE.Vector3(0, baseY, 0),
      };
    } else if (preset === 'atrium') {
      this.cameraGoal = {
        pos: new THREE.Vector3(-12, baseY + 22, 28),
        target: new THREE.Vector3(4, baseY + 2, 2),
      };
    } else {
      this.cameraGoal = {
        pos: new THREE.Vector3(14, baseY + 60, 76),
        target: new THREE.Vector3(0, baseY, 0),
      };
    }
  }

  setUserLocation(loc) {
    this.userLoc = loc;
    if (!loc) {
      this.beaconGroup.visible = false;
      return;
    }
    this.beaconGroup.visible = true;
    this._syncBeaconPosition();
  }

  setCompassHeading(deg) {
    this.compassDeg = deg;
    if (deg === null) {
      this.compassCone.visible = false;
    } else {
      this.compassCone.visible = true;
      this.compassCone.rotation.y = THREE.MathUtils.degToRad(-deg);
    }
  }

  _syncBeaconPosition() {
    if (!this.userLoc) return;
    const p = this.localToGlobal(this.userLoc.floor, this.userLoc.wx, this.userLoc.wz, 0.9);
    this.beaconGroup.position.copy(p);
  }

  highlightShop(shop) {
    if (this.selectedUnitMesh) {
      this.selectedUnitMesh.material.emissive.setHex(0x000000);
      this.selectedUnitMesh.scale.y = 1;
      this.selectedUnitMesh = null;
    }
    if (!shop) return;
    const match = [...this.unitMeshes, ...this.kioskMeshes].find(
      (m) => m.userData.unitId === shop.unitPolyId || m.userData.shopIds.includes(shop.id)
    );
    if (match) {
      this.selectedUnitMesh = match;
      match.material.emissive.setHex(0xf59e0b);
      match.material.emissiveIntensity = 0.55;
    }
    const g = this.localToGlobal(shop.floor, shop.wx, shop.wz, 1.5);
    this.cameraGoal = {
      pos: new THREE.Vector3(g.x + 10, g.y + 30, g.z + 32),
      target: g,
    };
  }

  focusPoint(floor, wx, wz) {
    const g = this.localToGlobal(floor, wx, wz, 1.5);
    this.cameraGoal = {
      pos: new THREE.Vector3(g.x + 8, g.y + 32, g.z + 34),
      target: g,
    };
  }

  setRouteVisual(segments, connectorsUsed) {
    while (this.routeGroup.children.length) {
      const c = this.routeGroup.children.pop();
      c.geometry?.dispose();
      c.material?.dispose();
    }
    this.routeAnimData = null;
    if (!segments || !segments.length) return;

    this.routeAnimData = { segments, connectorsUsed, beads: [] };

    const beadGeo = new THREE.SphereGeometry(0.45, 12, 12);
    const beadMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (let i = 0; i < 8; i++) {
      const b = new THREE.Mesh(beadGeo, beadMat);
      this.routeGroup.add(b);
      this.routeAnimData.beads.push({ mesh: b, phase: i / 8 });
    }
    this._rebuildRouteTubes();
  }

  _rebuildRouteTubes() {
    if (!this.routeAnimData) return;
    // Remove previous tubes (keep beads)
    const keep = new Set(this.routeAnimData.beads.map((b) => b.mesh));
    for (let i = this.routeGroup.children.length - 1; i >= 0; i--) {
      const ch = this.routeGroup.children[i];
      if (!keep.has(ch)) {
        this.routeGroup.remove(ch);
        ch.geometry?.dispose();
        ch.material?.dispose();
      }
    }

    const allPoints = [];
    for (const seg of this.routeAnimData.segments) {
      if (seg.points.length < 2) continue;
      const vecs = seg.points.map((p) => this.localToGlobal(seg.floor, p[0], p[1], 1.55));
      allPoints.push(...vecs);
      const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.12);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, Math.max(18, vecs.length * 4), 0.48, 10, false),
        new THREE.MeshBasicMaterial({ color: '#0284c7' })
      );
      tube.renderOrder = 10;
      this.routeGroup.add(tube);
    }

    // Add vertical connector risers between floors
    for (const cu of this.routeAnimData.connectorsUsed) {
      const p1 = this.localToGlobal(cu.fromFloor, cu.fromWorld[0], cu.fromWorld[1], 1.55);
      const p2 = this.localToGlobal(cu.toFloor, cu.toWorld[0], cu.toWorld[1], 1.55);
      const curve = new THREE.LineCurve3(p1, p2);
      const riser = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 8, 0.34, 8, false),
        new THREE.MeshBasicMaterial({ color: '#f59e0b' })
      );
      riser.renderOrder = 11;
      this.routeGroup.add(riser);
    }

    if (allPoints.length >= 2) {
      this.routeAnimData.fullCurve = new THREE.CatmullRomCurve3(allPoints);
    }
  }

  startFlythrough() {
    if (!this.routeAnimData?.fullCurve) return;
    this.flyAnim = { t: 0, curve: this.routeAnimData.fullCurve };
  }

  setPinMode(enabled) {
    this.pinMode = enabled;
    this.canvas.classList.toggle('pin-cursor', enabled);
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.cameraGoal = null;
      this.flyAnim = null;
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.pinMode) return;
      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.allShopClickTargets, false);
      const visibleHit = hits.find((h) => this.floorState[h.object.userData.floor].currentOpacity > 0.35);

      if (this.hoveredMesh && this.hoveredMesh !== this.selectedUnitMesh) {
        this.hoveredMesh.material.emissive.setHex(0x000000);
      }
      if (visibleHit) {
        this.hoveredMesh = visibleHit.object;
        if (this.hoveredMesh !== this.selectedUnitMesh) {
          this.hoveredMesh.material.emissive.setHex(0x0b7a82);
          this.hoveredMesh.material.emissiveIntensity = 0.35;
        }
        this.canvas.style.cursor = 'pointer';
      } else {
        this.hoveredMesh = null;
        this.canvas.style.cursor = 'grab';
      }
    });

    this.canvas.addEventListener('pointerup', (e) => {
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist > 6) return;

      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);

      if (this.pinMode) {
        const planes = [];
        for (const fl of FLOOR_ORDER) {
          if (this.floorState[fl].currentOpacity < 0.4) continue;
          this.floorGroups[fl].traverse((o) => {
            if (o.userData?.isFloorClickPlane) planes.push(o);
          });
        }
        const hits = this.raycaster.intersectObjects(planes, false);
        if (hits.length) {
          const hit = hits[0];
          const fl = hit.object.userData.floor;
          const st = this.floorState[fl];
          const wx = (hit.point.x - st.align.offsetX) / st.align.scale;
          const wz = (hit.point.z - st.align.offsetZ) / st.align.scale;
          this.callbacks.onPinDropped?.(fl, wx, wz);
        }
        return;
      }

      const hits = this.raycaster.intersectObjects(this.allShopClickTargets, false);
      const visibleHit = hits.find((h) => this.floorState[h.object.userData.floor].currentOpacity > 0.35);
      if (visibleHit) {
        const sids = visibleHit.object.userData.shopIds;
        const shop = this.shops.find((s) => s.id === sids[0]);
        if (shop) this.callbacks.onSelectShop?.(shop);
      }
    });
  }

  _updateLabels() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const camDist = this.camera.position.distanceTo(this.controls.target);

    // Collect visible candidates sorted by priority
    const candidates = [];
    for (const item of this.labelItems) {
      const fSt = this.floorState[item.floor];
      if (!fSt || fSt.currentOpacity < 0.55) {
        item.el.style.display = 'none';
        continue;
      }
      if (this.activeCategory === 'facilities' && !['mtr', 'restroom'].includes(item.kind)) {
        item.el.style.display = 'none';
        continue;
      }
      if (this.activeCategory !== 'all' && this.activeCategory !== 'facilities' && item.kind === 'shop') {
        if (item.data.categoryGroup !== this.activeCategory) {
          item.el.style.display = 'none';
          continue;
        }
      }
      // Hide facilities unless zoomed in or facilities filter active
      if (item.kind === 'restroom' && this.activeCategory !== 'facilities' && camDist > 68) {
        item.el.style.display = 'none';
        continue;
      }

      const pos = this.localToGlobal(item.floor, item.wx, item.wz, item.yOffset);
      pos.project(this.camera);
      if (pos.z > 1 || pos.z < -1) {
        item.el.style.display = 'none';
        continue;
      }
      const sx = (pos.x * 0.5 + 0.5) * w;
      const sy = (-pos.y * 0.5 + 0.5) * h;
      if (sx < 40 || sx > w - 40 || sy < 75 || sy > h - 65) {
        item.el.style.display = 'none';
        continue;
      }
      candidates.push({ item, sx, sy });
    }

    candidates.sort((a, b) => b.item.priority - a.item.priority);
    const placed = [];

    for (const { item, sx, sy } of candidates) {
      const txt = item.getText();
      if (item.el.textContent !== txt) item.el.textContent = txt;
      const estW = Math.min(180, txt.length * 7.8 + 18);
      const estH = 26;
      const box = { x0: sx - estW / 2 - 4, x1: sx + estW / 2 + 4, y0: sy - estH - 4, y1: sy + 4 };
      const collides = placed.some(
        (b) => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1)
      );
      if (collides) {
        item.el.style.display = 'none';
      } else {
        placed.push(box);
        item.el.style.display = 'block';
        item.el.style.left = `${sx.toFixed(1)}px`;
        item.el.style.top = `${sy.toFixed(1)}px`;
      }
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const now = performance.now() * 0.001;

    let floorMoved = false;
    const isBlueprint = this.displayStyle === 'blueprint';

    for (const fl of FLOOR_ORDER) {
      const st = this.floorState[fl];
      const dy = st.targetY - st.group.position.y;
      if (Math.abs(dy) > 0.02) {
        st.group.position.y += dy * 0.14;
        floorMoved = true;
      }
      st.currentOpacity += (st.targetOpacity - st.currentOpacity) * 0.15;
      st.group.visible = st.currentOpacity > 0.025;

      if (st.group.visible) {
        for (const mat of st.materials) {
          if (mat === st.bpMat) {
            mat.opacity = st.currentOpacity * (isBlueprint ? 1.0 : 0.9);
          } else if (st.unitMaterials.includes(mat)) {
            mat.opacity = st.currentOpacity * (isBlueprint ? 0.15 : 0.92);
          } else {
            mat.opacity = st.currentOpacity * (mat.isLineBasicMaterial ? 0.6 : 0.92);
          }
        }
      }
    }

    for (const m of [...this.unitMeshes, ...this.kioskMeshes]) {
      const st = this.floorState[m.userData.floor];
      if (m.userData.dimmed && this.displayStyle === '3d') {
        m.material.opacity = st.currentOpacity * 0.22;
      }
    }

    if (floorMoved) {
      this._syncBeaconPosition();
      if (this.routeAnimData) this._rebuildRouteTubes();
    }

    // Pulse beacon ring
    if (this.beaconGroup.visible) {
      const s = 1 + 0.45 * ((now * 1.1) % 1);
      this.beaconHalo.scale.set(s, s, 1);
      this.beaconHalo.material.opacity = 0.6 * (1 - ((now * 1.1) % 1));
    }

    // Animate route beads
    if (this.routeAnimData?.fullCurve) {
      for (const b of this.routeAnimData.beads) {
        const u = (now * 0.18 + b.phase) % 1;
        this.routeAnimData.fullCurve.getPointAt(u, b.mesh.position);
      }
    }

    // Camera flythrough preview
    if (this.flyAnim) {
      this.flyAnim.t += 0.0038;
      if (this.flyAnim.t >= 1) {
        this.flyAnim = null;
      } else {
        const pt = this.flyAnim.curve.getPointAt(this.flyAnim.t);
        const look = this.flyAnim.curve.getPointAt(Math.min(1, this.flyAnim.t + 0.06));
        this.camera.position.lerp(new THREE.Vector3(pt.x + 8, pt.y + 18, pt.z + 20), 0.1);
        this.controls.target.lerp(look, 0.14);
      }
    } else if (this.cameraGoal) {
      this.camera.position.lerp(this.cameraGoal.pos, 0.1);
      this.controls.target.lerp(this.cameraGoal.target, 0.12);
      if (this.camera.position.distanceTo(this.cameraGoal.pos) < 0.35) {
        this.cameraGoal = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this._updateLabels();
  }
}
