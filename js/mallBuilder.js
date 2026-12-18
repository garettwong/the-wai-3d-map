import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createBalconyFasciaTexture,
  createCeilingTexture,
  createDigitalPillarTexture,
  createHangingScreenTexture,
  createMarbleFloorTexture,
  createMtrPortalTexture,
  createShopHeaderTexture,
} from './textures.js';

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
const FLOOR_HEIGHT = 7.5; // Floor-to-floor architectural height

export class MallScene {
  constructor(canvas, labelsLayer, geometryData, shopsData, wayfinder, callbacks = {}) {
    this.canvas = canvas;
    this.labelsLayer = labelsLayer;
    this.geometry = geometryData;
    this.shops = shopsData.shops;
    this.atlasMeta = shopsData.atlas || { width: 2048, height: 2048, cols: 8, rows: 11, slotW: 256, slotH: 186 };
    this.wayfinder = wayfinder;
    this.callbacks = callbacks;

    this.floorGroups = {};
    this.floorState = {};
    this.unitMeshes = [];
    this.storefrontMeshes = [];
    this.allShopClickTargets = [];
    this.ceilingMeshes = [];
    this.liftCabins = [];
    this.labelItems = [];
    this.selectedTargetMesh = null;
    this.hoveredMesh = null;

    this.floorMode = 'ALL'; // 'ALL' | 'EXPLODE' | 'L2' | 'L3' | 'L4' | 'L5'
    this.displayStyle = '3d'; // '3d' | 'blueprint'
    this.walkMode = false;
    this.activeCategory = 'all';
    this.lang = 'en';
    this.pinMode = false;

    // First-person Walk Inside state
    this.walkState = {
      floor: 'L2',
      wx: 0,
      wz: 0,
      yaw: 2.35,   // Facing from Exit B into Central Atrium
      pitch: -0.04,
      moveForward: 0,
      turnDir: 0,
    };
    this.autoWalk = null;

    this.userLoc = null;
    this.compassDeg = null;
    this.routeGroup = new THREE.Group();
    this.routeAnimData = null;
    this.flyAnim = null;
    this.cameraGoal = null;

    this.raycaster = new THREE.Raycaster();
    this.pointerDownPos = { x: 0, y: 0 };
    this.isDraggingLook = false;
    this.lastLookPos = { x: 0, y: 0 };

    this._initRenderer();
    this._initLights();
    this._initMaterials();
    this._buildContextGround();
    this._buildAllFloors();
    this._buildAtriumSignatureFeatures();
    this._buildUserBeacon();
    this.scene.add(this.routeGroup);
    this._bindEvents();
    this._animate();
  }

  _initRenderer() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#eae5dc');
    this.scene.fog = new THREE.Fog('#eae5dc', 175, 360);

    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.25, 650);
    this.camera.position.set(14, 68, 84);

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
    this.renderer.toneMappingExposure = 1.08;

    // Bake realistic indoor mall reflections for glass & polished marble
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    roomEnv.dispose();
    pmrem.dispose();

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 190;
    this.controls.target.set(0, 10, 0);
  }

  _initLights() {
    const hemi = new THREE.HemisphereLight('#fffdf8', '#d9d0c1', 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff6e8', 1.35);
    sun.position.set(55, 115, 65);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 260;
    const d = 82;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight('#d9eff5', 0.45);
    fill.position.set(-60, 42, -55);
    this.scene.add(fill);

    // Warm interior atrium point light so eye-level corridors feel warmly lit
    const atriumGlow = new THREE.PointLight('#fff0d6', 28, 95, 1.3);
    atriumGlow.position.set(2, 20, 4);
    this.scene.add(atriumGlow);
  }

  _initMaterials() {
    const texLoader = new THREE.TextureLoader();
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.marbleTex = createMarbleFloorTexture();
    this.marbleTex.anisotropy = maxAniso;

    this.fasciaTex = createBalconyFasciaTexture();
    this.pillarTex = createDigitalPillarTexture();
    this.screenTex = createHangingScreenTexture();
    this.ceilingTex = createCeilingTexture();

    this.atlasTextures = [0, 1].map((idx) => {
      const t = texLoader.load(`textures/shopfronts_${idx}.webp`);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      return t;
    });

    this.bronzeFrameMat = new THREE.MeshStandardMaterial({
      color: '#2b3036',
      roughness: 0.38,
      metalness: 0.65,
    });

    this.steelMat = new THREE.MeshStandardMaterial({
      color: '#c7cdd1',
      roughness: 0.25,
      metalness: 0.85,
    });

    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: '#cce7eb',
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
    });
  }

  _buildContextGround() {
    // Ground architectural podium + subtle Tai Wai Shing Mun River channel on east
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshStandardMaterial({ color: '#e5dfd4', roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.35;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const river = new THREE.Mesh(
      new THREE.PlaneGeometry(48, 280),
      new THREE.MeshStandardMaterial({ color: '#8ab4bf', roughness: 0.22, metalness: 0.12 })
    );
    river.rotation.x = -Math.PI / 2;
    river.rotation.z = -0.35;
    river.position.set(78, -0.3, 10);
    this.scene.add(river);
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

    // Pick major anchors + top brands for crisp overhead canvas nameplates (keep GPU memory lean)
    const majorSignKeys = [
      'muji', 'uniqlo', 'eslite', 'market place', 'emperor cinemas', 'fortress',
      '3coins', 'miniso', 'watsons', 'mannings', 'chatterbox', 'matsumoto',
      'agnès b.', 'adidas', 'nike', 'puma', 'asics', 'godiva', 'sa sa',
      'global work', 'lowrys', 'sanrio', 'namco', 'osim', 'lukfook', 'chow tai fook',
      'pedro', 'staccato', 'aburii', 'aburi-en', 'starbucks', 'heytea', 'tenren',
      'popmart', 'lenscrafters', 'owndays', 'studio clip', 'niko and',
    ];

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
        facadeMaterials: [],
        bpMat: null,
        marbleMat: null,
      };

      // 1. Marble Floor Slab + Tri-Stripe Architectural Fascia Sides
      const marbleTopMat = new THREE.MeshStandardMaterial({
        map: this.marbleTex,
        color: '#ffffff',
        roughness: 0.24,
        metalness: 0.05,
        transparent: true,
        opacity: 1,
      });
      const fasciaSideMat = new THREE.MeshStandardMaterial({
        map: this.fasciaTex,
        color: '#f7f4ed',
        roughness: 0.58,
        transparent: true,
        opacity: 1,
      });
      floorMeta.marbleMat = marbleTopMat;
      floorMeta.materials.push(marbleTopMat, fasciaSideMat);

      for (const slab of fData.slabs) {
        const shape = this._buildShapeFromPoly(slab.outer, slab.holes);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.85, bevelEnabled: false });
        // Normalize top-cap UVs so marble tiles cleanly across world coordinates
        const posAttr = geo.attributes.position;
        const uvAttr = geo.attributes.uv;
        for (let i = 0; i < posAttr.count; i++) {
          const x = posAttr.getX(i);
          const y = posAttr.getY(i);
          const z = posAttr.getZ(i);
          if (Math.abs(z - 0.85) < 0.02 || Math.abs(z) < 0.02) {
            uvAttr.setXY(i, (x + 55) / 110, (y + 34) / 68);
          } else {
            uvAttr.setXY(i, (x + y) * 0.14, z / 0.85);
          }
        }
        uvAttr.needsUpdate = true;

        const mesh = new THREE.Mesh(geo, [marbleTopMat, fasciaSideMat]);
        mesh.rotation.x = -Math.PI / 2;
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        mesh.userData = { isFloorClickPlane: true, floor: fl };
        group.add(mesh);

        // Frameless Tempered Glass Atrium Balustrades + Bronze Handrails
        for (const hole of slab.holes) {
          if (hole.length < 3) continue;
          this._buildGlassBalustrade(group, hole, floorMeta.materials);
        }

        // Overhead Mall Ceiling (visible ONLY in Walk-Inside eye-level mode)
        const ceilMat = new THREE.MeshStandardMaterial({
          map: this.ceilingTex,
          color: '#f8f5ef',
          roughness: 0.72,
          emissive: '#fff4de',
          emissiveIntensity: 0.25,
          side: THREE.BackSide,
        });
        const ceilGeo = new THREE.ShapeGeometry(shape);
        const cPos = ceilGeo.attributes.position;
        const cUv = ceilGeo.attributes.uv;
        for (let i = 0; i < cPos.count; i++) {
          cUv.setXY(i, (cPos.getX(i) + 55) / 110, (cPos.getY(i) + 34) / 68);
        }
        const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
        ceilMesh.rotation.x = -Math.PI / 2;
        ceilMesh.position.y = 5.4;
        ceilMesh.visible = false;
        group.add(ceilMesh);
        this.ceilingMeshes.push(ceilMesh);
      }

      // 2. Official 2048px Blueprint Overlay (hidden in 3D/Walk, crisp opacity=1 in Blueprint mode)
      const bpTex = texLoader.load(`maps/${fl}.webp`);
      bpTex.colorSpace = THREE.SRGBColorSpace;
      bpTex.anisotropy = maxAniso;
      const bpMat = new THREE.MeshBasicMaterial({
        map: bpTex,
        transparent: true,
        alphaTest: 0.12,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      floorMeta.bpMat = bpMat;
      floorMeta.materials.push(bpMat);

      const bpPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(this.geometry.worldW, this.geometry.worldD),
        bpMat
      );
      bpPlane.rotation.x = -Math.PI / 2;
      bpPlane.position.y = 0.89;
      bpPlane.visible = false;
      bpPlane.userData = { isFloorClickPlane: true, floor: fl };
      group.add(bpPlane);

      // 3. Outdoor Landscape Podium Gardens + Realistic Layered Trees
      const gardenMat = new THREE.MeshStandardMaterial({
        color: '#88ab66',
        roughness: 0.88,
        transparent: true,
        opacity: 1,
      });
      floorMeta.materials.push(gardenMat);
      for (const poly of fData.gardens) {
        const shape = this._buildShapeFromPoly(poly);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
        const gMesh = new THREE.Mesh(geo, gardenMat);
        gMesh.rotation.x = -Math.PI / 2;
        gMesh.position.y = 0.86;
        gMesh.receiveShadow = true;
        group.add(gMesh);

        const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
        const cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
        for (const [ox, oz] of [[0, 0], [2.1, -1.3], [-1.9, 1.4], [1.2, 1.8]]) {
          this._addTree(group, cx + ox, 1.06, cz + oz, floorMeta.materials);
        }
      }

      // 4. Clean Architectural Plaster Shop Volumes (NO cartoonish colored blocks!)
      const corniceMat = new THREE.MeshStandardMaterial({
        color: '#2d333a',
        roughness: 0.55,
        metalness: 0.25,
        transparent: true,
        opacity: 0.95,
      });
      floorMeta.materials.push(corniceMat);
      floorMeta.unitMaterials.push(corniceMat);

      for (const unit of fData.units) {
        const primaryShop = unit.shopIds.length ? shopById.get(unit.shopIds[0]) : null;
        const height = unit.anchor ? 4.4 : 3.6;

        const wallMat = new THREE.MeshStandardMaterial({
          color: '#dfd7c8',
          roughness: 0.78,
          metalness: 0.04,
          transparent: true,
          opacity: 0.96,
        });
        floorMeta.materials.push(wallMat);
        floorMeta.unitMaterials.push(wallMat);

        const shape = this._buildShapeFromPoly(unit.poly);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
        const mesh = new THREE.Mesh(geo, wallMat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = 0.86;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = {
          unitId: unit.id,
          floor: fl,
          shopIds: unit.shopIds,
          catGroup: primaryShop ? primaryShop.categoryGroup : 'all',
        };

        // Subtle bronze top cornice outline
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 30),
          new THREE.LineBasicMaterial({ color: '#c4bcb0', transparent: true, opacity: 0.65 })
        );
        mesh.add(edges);
        floorMeta.materials.push(edges.material);

        group.add(mesh);
        this.unitMeshes.push(mesh);
        if (unit.shopIds.length > 0) this.allShopClickTargets.push(mesh);
      }

      // 5. Real Photo-Mapped Glass Storefront Portals Facing Walkable Corridors!
      const floorShops = this.shops.filter((s) => s.floor === fl);
      for (const s of floorShops) {
        const useHeader =
          s.isKiosk ||
          majorSignKeys.some((k) => s.nameEn.toLowerCase().includes(k));
        this._addStorefrontPortal(group, s, floorMeta, useHeader);
      }

      // 6. Realistic Escalators, Animated Glass Lifts, & MTR Entrance Portals
      for (const conn of this.geometry.connectors) {
        if (!conn.worldNodes[fl]) continue;
        const [cx, cz] = conn.worldNodes[fl];
        if (conn.kind === 'lift') {
          this._addRealisticLift(group, cx, cz, fl !== 'L5', floorMeta.materials);
        } else {
          this._addRealisticEscalator(group, cx, cz, fl !== 'L5', floorMeta.materials);
        }
      }

      for (const lm of this.geometry.landmarks) {
        if (lm.floor === fl && lm.kind === 'mtr') {
          this._addMtrPortal(group, lm, floorMeta.materials);
        }
      }

      this.scene.add(group);
      this.floorGroups[fl] = group;
      this.floorState[fl] = floorMeta;
    }

    this._createOverlayLabels();
  }

  _buildGlassBalustrade(group, holePts, matList) {
    const railMat = new THREE.MeshStandardMaterial({
      color: '#2b3036',
      roughness: 0.35,
      metalness: 0.7,
      transparent: true,
      opacity: 0.95,
    });
    const glassPanelMat = new THREE.MeshPhysicalMaterial({
      color: '#cde8ec',
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    });
    matList.push(railMat, glassPanelMat);

    const h = 1.05;
    const baseY = 0.86;
    for (let i = 0; i < holePts.length; i++) {
      const a = holePts[i];
      const b = holePts[(i + 1) % holePts.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.25) continue;

      const midX = (a[0] + b[0]) / 2;
      const midZ = (a[1] + b[1]) / 2;
      const yaw = Math.atan2(dx, dz);

      const panel = new THREE.Mesh(new THREE.PlaneGeometry(len, h), glassPanelMat);
      panel.position.set(midX, baseY + h / 2, midZ);
      panel.rotation.y = yaw + Math.PI / 2;
      group.add(panel);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, len + 0.04), railMat);
      rail.position.set(midX, baseY + h + 0.03, midZ);
      rail.rotation.y = yaw;
      group.add(rail);
    }
  }

  _addStorefrontPortal(group, shop, floorMeta, withHeaderSign) {
    const w = shop.facadeWidth || 3.4;
    const h = shop.isKiosk ? 1.75 : 3.2;
    const sfGroup = new THREE.Group();
    sfGroup.position.set(shop.facadeX, 0.86, shop.facadeZ);
    sfGroup.rotation.y = shop.facadeYaw;

    // 1. Dark Bronze Storefront Portal Frame
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#252a30',
      roughness: 0.4,
      metalness: 0.6,
      transparent: true,
      opacity: 0.98,
    });
    floorMeta.materials.push(frameMat);
    floorMeta.facadeMaterials.push(frameMat);

    // Kiosk has a clean back-box so it looks great from 360° inside the corridor
    if (shop.isKiosk) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, 1.05),
        new THREE.MeshStandardMaterial({ color: '#e6dfd3', roughness: 0.6, transparent: true, opacity: 0.96 })
      );
      box.position.set(0, h / 2, -0.55);
      box.castShadow = true;
      sfGroup.add(box);
      floorMeta.materials.push(box.material);
      floorMeta.facadeMaterials.push(box.material);
    }

    // 2. Real Photo-Textured Storefront Plane mapped to Atlas UV
    const { cols, slotW, slotH, width: aw, height: ah } = this.atlasMeta;
    const c = shop.atlasCol;
    const r = shop.atlasRow;
    const u0 = (c * slotW + 2) / aw;
    const u1 = ((c + 1) * slotW - 2) / aw;
    const vTop = 1 - (r * slotH + 2) / ah;
    const vBot = 1 - ((r + 1) * slotH - 2) / ah;

    const photoH = withHeaderSign ? h * 0.78 : h * 0.92;
    const photoGeo = new THREE.PlaneGeometry(w - 0.16, photoH);
    const uvAttr = photoGeo.attributes.uv;
    // PlaneGeometry vertex order: TL(0), TR(1), BL(2), BR(3)
    uvAttr.setXY(0, u0, vTop);
    uvAttr.setXY(1, u1, vTop);
    uvAttr.setXY(2, u0, vBot);
    uvAttr.setXY(3, u1, vBot);
    uvAttr.needsUpdate = true;

    const atlasTex = this.atlasTextures[shop.atlasIndex] || this.atlasTextures[0];
    const photoMat = new THREE.MeshStandardMaterial({
      map: atlasTex,
      emissiveMap: atlasTex,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.42,
      roughness: 0.25,
      metalness: 0.08,
      transparent: true,
      opacity: 1,
      side: THREE.FrontSide,
    });
    floorMeta.materials.push(photoMat);
    floorMeta.facadeMaterials.push(photoMat);

    const photoMesh = new THREE.Mesh(photoGeo, photoMat);
    photoMesh.position.set(0, photoH / 2 + 0.04, 0.05);

    // Clean opaque dark-bronze backing behind storefront glass so signs never mirror from behind
    const backMesh = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.14, photoH), frameMat);
    backMesh.position.set(0, photoH / 2 + 0.04, 0.03);
    backMesh.rotation.y = Math.PI;
    sfGroup.add(backMesh);
    photoMesh.userData = {
      unitId: shop.unitPolyId || `sf-${shop.id}`,
      floor: shop.floor,
      shopIds: [shop.id],
      catGroup: shop.categoryGroup,
      frameMat,
    };
    sfGroup.add(photoMesh);
    this.storefrontMeshes.push(photoMesh);
    this.allShopClickTargets.push(photoMesh);

    // Architectural bronze transom & side mullions
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(w, h - photoH, 0.18), frameMat);
    topBar.position.set(0, photoH + (h - photoH) / 2 + 0.04, 0.02);
    sfGroup.add(topBar);

    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.1, h, 0.18), frameMat);
    leftPost.position.set(-w / 2 + 0.05, h / 2, 0.02);
    const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.1, h, 0.18), frameMat);
    rightPost.position.set(w / 2 - 0.05, h / 2, 0.02);
    sfGroup.add(leftPost, rightPost);

    // Crisp backlit shop header signboard for anchors & key brands
    if (withHeaderSign) {
      const title = shop.nameEn.length <= 16 ? shop.nameEn : shop.nameTc;
      const signTex = createShopHeaderTexture(title, shop.unit);
      const signMat = new THREE.MeshBasicMaterial({ map: signTex, transparent: true, opacity: 1 });
      floorMeta.materials.push(signMat);
      floorMeta.facadeMaterials.push(signMat);
      const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.18, (h - photoH) * 0.82), signMat);
      signMesh.position.set(0, photoH + (h - photoH) / 2 + 0.04, 0.12);
      sfGroup.add(signMesh);
    }

    group.add(sfGroup);
  }

  _addTree(group, x, y, z, matList) {
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#7a5638', roughness: 0.9, transparent: true, opacity: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#588c52', roughness: 0.82, transparent: true, opacity: 1 });
    matList.push(trunkMat, leafMat);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 1.05, 6), trunkMat);
    trunk.position.set(x, y + 0.52, z);
    const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.78, 1), leafMat);
    crown1.position.set(x, y + 1.45, z);
    crown1.castShadow = true;
    const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 1), leafMat);
    crown2.position.set(x + 0.2, y + 1.95, z - 0.1);
    group.add(trunk, crown1, crown2);
  }

  _addRealisticLift(group, x, z, risesUp, matList) {
    const shaftH = risesUp ? FLOOR_HEIGHT : 4.2;
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#343b42',
      roughness: 0.35,
      metalness: 0.7,
      transparent: true,
      opacity: 0.9,
    });
    const glassShaftMat = new THREE.MeshPhysicalMaterial({
      color: '#d4edf2',
      roughness: 0.08,
      transparent: true,
      opacity: 0.28,
    });
    const cabMat = new THREE.MeshStandardMaterial({
      color: '#fff6e3',
      emissive: '#ffdca8',
      emissiveIntensity: 0.55,
      roughness: 0.3,
      transparent: true,
      opacity: 0.92,
    });
    matList.push(frameMat, glassShaftMat, cabMat);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.75, shaftH, 1.75), glassShaftMat);
    shaft.position.set(x, 0.86 + shaftH / 2, z);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(shaft.geometry),
      new THREE.LineBasicMaterial({ color: '#455a64', transparent: true, opacity: 0.8 })
    );
    shaft.add(edges);
    matList.push(edges.material);

    if (risesUp) {
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.9, 1.35), cabMat);
      cabin.position.set(x, 1.9, z);
      group.add(cabin);
      this.liftCabins.push({ mesh: cabin, baseY: 1.9, range: shaftH - 2.2, phase: (x + z) * 0.2 });
    }
    group.add(shaft);
  }

  _addRealisticEscalator(group, x, z, risesUp, matList) {
    const trussMat = new THREE.MeshStandardMaterial({
      color: '#b8c0c5',
      roughness: 0.28,
      metalness: 0.82,
      transparent: true,
      opacity: 0.96,
    });
    const treadMat = new THREE.MeshStandardMaterial({
      color: '#2c3136',
      roughness: 0.7,
      metalness: 0.2,
      transparent: true,
      opacity: 0.96,
    });
    const railGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#c8e4e8',
      roughness: 0.08,
      transparent: true,
      opacity: 0.38,
    });
    matList.push(trussMat, treadMat, railGlassMat);

    const escGroup = new THREE.Group();
    escGroup.position.set(x, 0.88, z);

    const run = risesUp ? 5.6 : 2.8;
    const rise = risesUp ? FLOOR_HEIGHT - 0.1 : 2.1;
    const diag = Math.hypot(run, rise);
    const angle = Math.atan2(rise, run);

    // Dual side-by-side escalator flights
    for (const sideOffset of [-0.55, 0.55]) {
      const truss = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.38, diag), trussMat);
      truss.rotation.x = -angle;
      truss.position.set(sideOffset, rise / 2, 0);
      escGroup.add(truss);

      const steps = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.14, diag - 0.2), treadMat);
      steps.rotation.x = -angle;
      steps.position.set(sideOffset, rise / 2 + 0.18, 0);
      escGroup.add(steps);

      // Glass balustrades + black handrail
      for (const railSide of [-0.42, 0.42]) {
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.85, diag), railGlassMat);
        glass.rotation.x = -angle;
        glass.position.set(sideOffset + railSide, rise / 2 + 0.55, 0);
        escGroup.add(glass);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, diag + 0.2), treadMat);
        cap.rotation.x = -angle;
        cap.position.set(sideOffset + railSide, rise / 2 + 0.98, 0);
        escGroup.add(cap);
      }
    }
    group.add(escGroup);
  }

  _addMtrPortal(group, lm, matList) {
    const portalMat = new THREE.MeshStandardMaterial({
      color: '#7a1938',
      roughness: 0.45,
      metalness: 0.2,
      transparent: true,
      opacity: 0.98,
    });
    const signTex = createMtrPortalTexture(lm.nameEn.replace(' (MTR)', ''));
    const signMat = new THREE.MeshBasicMaterial({ map: signTex, transparent: true, opacity: 1 });
    matList.push(portalMat, signMat);

    const pGroup = new THREE.Group();
    pGroup.position.set(lm.wx, 0.86, lm.wz);
    pGroup.rotation.y = 0.45;

    const beam = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.95, 0.45), portalMat);
    beam.position.y = 3.2;
    const signFront = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 0.82), signMat);
    signFront.position.set(0, 3.2, 0.24);
    const signBack = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 0.82), signMat);
    signBack.position.set(0, 3.2, -0.24);
    signBack.rotation.y = Math.PI;

    const colL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.2, 0.42), portalMat);
    colL.position.set(-2.45, 1.6, 0);
    const colR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.2, 0.42), portalMat);
    colR.position.set(2.45, 1.6, 0);

    pGroup.add(beam, signFront, signBack, colL, colR);
    group.add(pGroup);
  }

  _buildAtriumSignatureFeatures() {
    // Build The Wai's iconic Central Atrium blue LED cylinders, hanging billboard & sculptural skylight!
    // Aligned to Central Atrium global position around L3-L4 center
    const l2State = this.floorState.L2;
    const atriumCenter = new THREE.Vector3(
      l2State.align.offsetX + (-3.5) * l2State.align.scale,
      0,
      l2State.align.offsetZ + (-2.5) * l2State.align.scale
    );

    this.atriumFeatureGroup = new THREE.Group();

    // 1. Two Iconic Glowing Cylindrical Blue Digital LED Columns (L2 -> L4)
    const pillarMat = new THREE.MeshStandardMaterial({
      map: this.pillarTex,
      emissiveMap: this.pillarTex,
      emissive: new THREE.Color('#38bdf8'),
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.1,
    });

    for (const [px, pz] of [[-5.5, 2.2], [6.2, -3.6]]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 22.0, 24), pillarMat);
      col.position.set(atriumCenter.x + px, 11.8, atriumCenter.z + pz);
      this.atriumFeatureGroup.add(col);
    }

    // 2. Suspended Central Atrium LED Billboard ("The Wai 圍方")
    const screenGroup = new THREE.Group();
    screenGroup.position.set(atriumCenter.x + 1.2, 12.2, atriumCenter.z - 0.8);
    screenGroup.rotation.y = 0.42;

    const screenBody = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 3.4, 0.25),
      this.bronzeFrameMat
    );
    const screenMat = new THREE.MeshBasicMaterial({ map: this.screenTex });
    const faceA = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 3.15), screenMat);
    faceA.position.z = 0.14;
    const faceB = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 3.15), screenMat);
    faceB.position.z = -0.14;
    faceB.rotation.y = Math.PI;

    // Suspension cables
    const cableMat = new THREE.MeshBasicMaterial({ color: '#525b64' });
    for (const cx of [-2.8, 2.8]) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 14, 6), cableMat);
      cable.position.set(cx, 8.7, 0);
      screenGroup.add(cable);
    }
    screenGroup.add(screenBody, faceA, faceB);
    this.atriumFeatureGroup.add(screenGroup);

    // 3. Sculptural White & Warm-Oak Cove Atrium Ceiling Canopy over L5
    const canopyGroup = new THREE.Group();
    canopyGroup.position.set(atriumCenter.x + 3.0, 28.4, atriumCenter.z - 1.0);
    canopyGroup.rotation.y = 0.42;

    const oakRibbonMat = new THREE.MeshStandardMaterial({
      color: '#c98e54',
      emissive: '#ffb978',
      emissiveIntensity: 0.22,
      roughness: 0.55,
      transparent: true,
      opacity: 0.9,
    });
    const skylightGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#eef7fa',
      emissive: '#fff8ee',
      emissiveIntensity: 0.35,
      roughness: 0.12,
      transparent: true,
      opacity: 0.22,
    });
    this.canopyMaterials = [oakRibbonMat, skylightGlassMat];

    for (let i = -5; i <= 5; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 13.5), oakRibbonMat);
      rib.position.set(i * 1.65, 0.18 * Math.cos(i * 0.25), 0);
      canopyGroup.add(rib);
    }
    const roofGlass = new THREE.Mesh(new THREE.BoxGeometry(18.5, 0.12, 13.8), skylightGlassMat);
    roofGlass.position.y = 0.38;
    canopyGroup.add(roofGlass);

    this.atriumFeatureGroup.add(canopyGroup);
    this.scene.add(this.atriumFeatureGroup);
  }

  _buildUserBeacon() {
    this.beaconGroup = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 20, 20),
      new THREE.MeshBasicMaterial({ color: '#1d74f5' })
    );
    core.position.y = 1.45;

    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.35, 32),
      new THREE.MeshBasicMaterial({ color: '#1d74f5', side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.95;
    this.beaconHalo = halo;

    const coneGeo = new THREE.ConeGeometry(1.6, 3.6, 16, 1, true);
    coneGeo.translate(0, -1.8, 0);
    coneGeo.rotateX(Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: '#3b82f6',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.compassCone = new THREE.Mesh(coneGeo, coneMat);
    this.compassCone.position.y = 1.25;
    this.compassCone.visible = false;

    this.beaconGroup.add(core, halo, this.compassCone);
    this.beaconGroup.visible = false;
    this.scene.add(this.beaconGroup);
  }

  _createOverlayLabels() {
    this.labelsLayer.innerHTML = '';
    this.labelItems = [];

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
        yOffset: 3.8,
        priority: lm.kind === 'mtr' ? 100 : lm.kind === 'anchor' ? 90 : lm.kind === 'atrium' ? 80 : 35,
        kind: lm.kind,
        data: lm,
        getText: () => (this.lang === 'tc' ? lm.nameTc : lm.nameEn),
      });
    }

    const majorKeys = ['muji', 'uniqlo', 'eslite', 'market place', 'emperor cinemas', 'fortress', '3coins', 'miniso', 'watsons', 'mannings', 'chatterbox'];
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
        yOffset: 4.5,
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

  setWalkMode(enabled) {
    this.walkMode = enabled;
    this.autoWalk = null;
    this.flyAnim = null;
    this.cameraGoal = null;
    this.controls.enabled = !enabled;

    for (const cm of this.ceilingMeshes) cm.visible = enabled;

    if (enabled) {
      // Ensure all floors sit at true architectural height so atrium & balconies feel real!
      this.floorMode = 'ALL';
      for (const fl of FLOOR_ORDER) {
        const st = this.floorState[fl];
        st.targetY = st.baseY;
        st.group.position.y = st.baseY;
        st.targetOpacity = 1;
        st.currentOpacity = 1;
      }
      this.displayStyle = '3d';
      this.atriumFeatureGroup.visible = true;
      for (const m of this.canopyMaterials) m.opacity = 0.92;

      // Start inside corridor at user's current position; if at Exit B, look straight into Central Atrium
      const startLoc = this.userLoc || { floor: 'L2', wx: -5.5, wz: -5.5 };
      this.walkState.floor = startLoc.floor;
      this.walkState.wx = startLoc.wx;
      this.walkState.wz = startLoc.wz;
      // Look toward Central Atrium LED pillars & hanging screen
      const atriumGoalX = -3.5;
      const atriumGoalZ = -2.5;
      this.walkState.yaw = Math.atan2(atriumGoalX - startLoc.wx, atriumGoalZ - startLoc.wz);
      this.walkState.pitch = 0.04;
      this.beaconGroup.visible = false;
      this._syncWalkCamera();
    } else {
      if (this.userLoc) this.beaconGroup.visible = true;
      this.setFloorMode('ALL');
    }
  }

  walkStep(forwardDist) {
    if (!this.walkMode) return;
    const stepX = Math.sin(this.walkState.yaw) * forwardDist;
    const stepZ = Math.cos(this.walkState.yaw) * forwardDist;
    const candX = this.walkState.wx + stepX;
    const candZ = this.walkState.wz + stepZ;

    const [gx, gy] = this.wayfinder.localWorldToNav(candX, candZ);
    if (this.wayfinder.isWalkable(this.walkState.floor, gx, gy)) {
      this.walkState.wx = candX;
      this.walkState.wz = candZ;
    } else {
      // Wall sliding along X or Z independently
      const [gxOnly] = this.wayfinder.localWorldToNav(candX, this.walkState.wz);
      const [, gyOnly] = this.wayfinder.localWorldToNav(this.walkState.wx, candZ);
      const curCell = this.wayfinder.localWorldToNav(this.walkState.wx, this.walkState.wz);
      if (this.wayfinder.isWalkable(this.walkState.floor, gxOnly, curCell[1])) {
        this.walkState.wx = candX;
      } else if (this.wayfinder.isWalkable(this.walkState.floor, curCell[0], gyOnly)) {
        this.walkState.wz = candZ;
      }
    }
    this._syncWalkCamera();
  }

  turnBy(deg) {
    if (!this.walkMode) return;
    this.walkState.yaw += THREE.MathUtils.degToRad(deg);
    this._syncWalkCamera();
  }

  setWalkMoveInput(forward, turn) {
    this.walkState.moveForward = forward;
    this.walkState.turnDir = turn;
  }

  startAutoWalk() {
    if (!this.routeAnimData?.fullCurve) return;
    if (!this.walkMode) this.setWalkMode(true);
    this.autoWalk = { t: 0, curve: this.routeAnimData.fullCurve };
  }

  _syncWalkCamera() {
    const eyePos = this.localToGlobal(this.walkState.floor, this.walkState.wx, this.walkState.wz, 2.55);
    this.camera.position.copy(eyePos);
    const lookDir = new THREE.Vector3(
      Math.sin(this.walkState.yaw) * Math.cos(this.walkState.pitch),
      Math.sin(this.walkState.pitch),
      Math.cos(this.walkState.yaw) * Math.cos(this.walkState.pitch)
    );
    this.camera.lookAt(eyePos.clone().add(lookDir.multiplyScalar(10)));
  }

  setFloorMode(mode) {
    if (this.walkMode) this.setWalkMode(false);
    this.floorMode = mode;
    const isExplode = mode === 'EXPLODE';
    const singleIdx = FLOOR_ORDER.indexOf(mode);

    this.atriumFeatureGroup.visible = mode === 'ALL';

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
        else if (idx > singleIdx) st.targetOpacity = 0.03;
        else st.targetOpacity = 0.14;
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
        pos: new THREE.Vector3(14, 68, 84),
        target: new THREE.Vector3(0, 10, 0),
      };
    }
  }

  setDisplayStyle(style) {
    this.displayStyle = style;
    if (style === 'blueprint' && this.walkMode) {
      this.setWalkMode(false);
    }
  }

  setCategoryFilter(cat) {
    this.activeCategory = cat;
    for (const m of [...this.unitMeshes, ...this.storefrontMeshes]) {
      const match = cat === 'all' || m.userData.catGroup === cat;
      m.userData.dimmed = !match;
    }
  }

  setCameraPreset(preset) {
    if (this.walkMode) this.setWalkMode(false);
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
        pos: new THREE.Vector3(-12, baseY + 20, 26),
        target: new THREE.Vector3(2, baseY + 2, 0),
      };
    } else {
      this.cameraGoal = {
        pos: new THREE.Vector3(14, baseY + 58, 74),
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
    this.beaconGroup.visible = !this.walkMode;
    this._syncBeaconPosition();
    if (this.walkMode) {
      this.walkState.floor = loc.floor;
      this.walkState.wx = loc.wx;
      this.walkState.wz = loc.wz;
      this._syncWalkCamera();
    }
  }

  setCompassHeading(deg) {
    this.compassDeg = deg;
    if (deg === null) {
      this.compassCone.visible = false;
    } else {
      this.compassCone.visible = true;
      this.compassCone.rotation.y = THREE.MathUtils.degToRad(-deg);
      if (this.walkMode) {
        this.walkState.yaw = THREE.MathUtils.degToRad(-deg);
        this._syncWalkCamera();
      }
    }
  }

  _syncBeaconPosition() {
    if (!this.userLoc) return;
    const p = this.localToGlobal(this.userLoc.floor, this.userLoc.wx, this.userLoc.wz, 0.9);
    this.beaconGroup.position.copy(p);
  }

  highlightShop(shop) {
    if (this.selectedTargetMesh) {
      if (this.selectedTargetMesh.userData.frameMat) {
        this.selectedTargetMesh.userData.frameMat.emissive.setHex(0x000000);
      } else {
        this.selectedTargetMesh.material.emissive.setHex(0x000000);
      }
      this.selectedTargetMesh = null;
    }
    if (!shop) return;

    const sfMatch = this.storefrontMeshes.find((m) => m.userData.shopIds.includes(shop.id));
    if (sfMatch) {
      this.selectedTargetMesh = sfMatch;
      sfMatch.userData.frameMat.emissive.setHex(0xf59e0b);
      sfMatch.userData.frameMat.emissiveIntensity = 0.85;
    }

    if (this.walkMode) {
      // Turn user smoothly toward shop or teleport nearby if on same floor
      const gShop = this.localToGlobal(shop.floor, shop.wx, shop.wz, 2.5);
      const gCam = this.camera.position;
      this.walkState.yaw = Math.atan2(gShop.x - gCam.x, gShop.z - gCam.z);
      this._syncWalkCamera();
    } else {
      const g = this.localToGlobal(shop.floor, shop.facadeX || shop.wx, shop.facadeZ || shop.wz, 2.0);
      const dirX = Math.sin(shop.facadeYaw || 0);
      const dirZ = Math.cos(shop.facadeYaw || 0);
      this.cameraGoal = {
        pos: new THREE.Vector3(g.x + dirX * 18 + 6, g.y + 18, g.z + dirZ * 18 + 10),
        target: g,
      };
    }
  }

  focusPoint(floor, wx, wz) {
    if (this.walkMode) {
      this.walkState.floor = floor;
      this.walkState.wx = wx;
      this.walkState.wz = wz;
      this._syncWalkCamera();
      return;
    }
    const g = this.localToGlobal(floor, wx, wz, 1.5);
    this.cameraGoal = {
      pos: new THREE.Vector3(g.x + 8, g.y + 30, g.z + 32),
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

    // Animated directional AR floor chevron cones
    const arrowGeo = new THREE.ConeGeometry(0.46, 1.05, 4);
    arrowGeo.rotateX(Math.PI / 2);
    const arrowMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (let i = 0; i < 12; i++) {
      const a = new THREE.Mesh(arrowGeo, arrowMat);
      this.routeGroup.add(a);
      this.routeAnimData.beads.push({ mesh: a, phase: i / 12 });
    }
    this._rebuildRouteTubes();
  }

  _rebuildRouteTubes() {
    if (!this.routeAnimData) return;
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
      const vecs = seg.points.map((p) => this.localToGlobal(seg.floor, p[0], p[1], 1.15));
      allPoints.push(...vecs);
      const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.12);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, Math.max(18, vecs.length * 4), 0.34, 10, false),
        new THREE.MeshBasicMaterial({ color: '#0ea5e9', transparent: true, opacity: 0.92 })
      );
      tube.renderOrder = 10;
      this.routeGroup.add(tube);
    }

    for (const cu of this.routeAnimData.connectorsUsed) {
      const p1 = this.localToGlobal(cu.fromFloor, cu.fromWorld[0], cu.fromWorld[1], 1.2);
      const p2 = this.localToGlobal(cu.toFloor, cu.toWorld[0], cu.toWorld[1], 1.2);
      const curve = new THREE.LineCurve3(p1, p2);
      const riser = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 8, 0.3, 8, false),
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
    if (this.walkMode) {
      this.startAutoWalk();
      return;
    }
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
      this.lastLookPos = { x: e.clientX, y: e.clientY };
      this.cameraGoal = null;
      this.flyAnim = null;
      if (this.walkMode) {
        this.isDraggingLook = true;
        this.autoWalk = null;
      }
    });

    window.addEventListener('pointerup', () => {
      this.isDraggingLook = false;
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.walkMode && this.isDraggingLook) {
        const dx = e.clientX - this.lastLookPos.x;
        const dy = e.clientY - this.lastLookPos.y;
        this.lastLookPos = { x: e.clientX, y: e.clientY };
        this.walkState.yaw -= dx * 0.0055;
        this.walkState.pitch = Math.max(-0.55, Math.min(0.7, this.walkState.pitch - dy * 0.0045));
        this._syncWalkCamera();
        return;
      }
      if (this.pinMode || this.walkMode) return;

      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.allShopClickTargets, false);
      const visibleHit = hits.find((h) => this.floorState[h.object.userData.floor].currentOpacity > 0.35);

      if (this.hoveredMesh && this.hoveredMesh !== this.selectedTargetMesh) {
        if (this.hoveredMesh.userData.frameMat) this.hoveredMesh.userData.frameMat.emissive.setHex(0x000000);
        else this.hoveredMesh.material.emissive.setHex(0x000000);
      }
      if (visibleHit) {
        this.hoveredMesh = visibleHit.object;
        if (this.hoveredMesh !== this.selectedTargetMesh) {
          if (this.hoveredMesh.userData.frameMat) {
            this.hoveredMesh.userData.frameMat.emissive.setHex(0x0b7a82);
            this.hoveredMesh.userData.frameMat.emissiveIntensity = 0.7;
          } else {
            this.hoveredMesh.material.emissive.setHex(0x0b7a82);
            this.hoveredMesh.material.emissiveIntensity = 0.3;
          }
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

    // Keyboard WASD / Arrows in Walk Inside mode
    window.addEventListener('keydown', (e) => {
      if (!this.walkMode) return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') this.walkStep(1.1);
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') this.walkStep(-1.1);
      else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.turnBy(12);
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.turnBy(-12);
    });
  }

  _updateLabels() {
    if (this.walkMode) {
      this.labelsLayer.style.display = 'none';
      return;
    }
    this.labelsLayer.style.display = 'block';

    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const camDist = this.camera.position.distanceTo(this.controls.target);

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
      if (item.kind === 'restroom' && this.activeCategory !== 'facilities' && camDist > 60) {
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
    let count = 0;

    for (const { item, sx, sy } of candidates) {
      if (count >= 12) {
        item.el.style.display = 'none';
        continue;
      }
      const txt = item.getText();
      if (item.el.textContent !== txt) item.el.textContent = txt;
      const estW = Math.min(185, txt.length * 7.8 + 18);
      const estH = 26;
      const box = { x0: sx - estW / 2 - 4, x1: sx + estW / 2 + 4, y0: sy - estH - 4, y1: sy + 4 };
      const collides = placed.some(
        (b) => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1)
      );
      if (collides) {
        item.el.style.display = 'none';
      } else {
        placed.push(box);
        count++;
        item.el.style.display = 'block';
        item.el.style.left = `${sx.toFixed(1)}px`;
        item.el.style.top = `${sy.toFixed(1)}px`;
      }
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const now = performance.now() * 0.001;

    // Gentle scrolling animation on the Central Atrium blue LED cylinders
    this.pillarTex.offset.y = (now * 0.03) % 1;

    // Animate glass lift cabins smoothly up & down
    for (const cab of this.liftCabins) {
      cab.mesh.position.y = cab.baseY + (0.5 + 0.5 * Math.sin(now * 0.7 + cab.phase)) * cab.range;
    }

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
        st.bpMat.opacity = isBlueprint ? st.currentOpacity : 0;
        const bpPlane = st.group.children.find((c) => c.material === st.bpMat);
        if (bpPlane) bpPlane.visible = isBlueprint;

        for (const mat of st.materials) {
          if (mat === st.bpMat) continue;
          if (st.unitMaterials.includes(mat)) {
            mat.opacity = st.currentOpacity * (isBlueprint ? 0.14 : 0.96);
          } else if (st.facadeMaterials.includes(mat)) {
            mat.opacity = st.currentOpacity * (isBlueprint ? 0.15 : 1.0);
          } else {
            mat.opacity = st.currentOpacity * (mat.isLineBasicMaterial ? 0.55 : 0.95);
          }
        }
      }
    }

    // Category filter dimming
    for (const m of this.unitMeshes) {
      if (m.userData.dimmed && this.displayStyle === '3d') {
        m.material.opacity = this.floorState[m.userData.floor].currentOpacity * 0.28;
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

    // Animate directional AR chevrons along route
    if (this.routeAnimData?.fullCurve) {
      for (const b of this.routeAnimData.beads) {
        const u = (now * 0.16 + b.phase) % 1;
        const pt = this.routeAnimData.fullCurve.getPointAt(u);
        const ahead = this.routeAnimData.fullCurve.getPointAt(Math.min(1, u + 0.015));
        b.mesh.position.copy(pt);
        b.mesh.lookAt(ahead);
      }
    }

    // Walk Inside continuous touch/hold motion or Auto-Walk Route
    if (this.walkMode) {
      if (this.autoWalk) {
        this.autoWalk.t += 0.0022;
        if (this.autoWalk.t >= 1) {
          this.autoWalk = null;
        } else {
          const pt = this.autoWalk.curve.getPointAt(this.autoWalk.t);
          const look = this.autoWalk.curve.getPointAt(Math.min(1, this.autoWalk.t + 0.04));
          this.camera.position.lerp(new THREE.Vector3(pt.x, pt.y + 1.4, pt.z), 0.14);
          this.camera.lookAt(look.x, look.y + 1.35, look.z);
        }
      } else {
        if (this.walkState.moveForward !== 0) this.walkStep(this.walkState.moveForward * 0.18);
        if (this.walkState.turnDir !== 0) this.turnBy(this.walkState.turnDir * 1.8);
      }
    } else if (this.flyAnim) {
      this.flyAnim.t += 0.0036;
      if (this.flyAnim.t >= 1) {
        this.flyAnim = null;
      } else {
        const pt = this.flyAnim.curve.getPointAt(this.flyAnim.t);
        const look = this.flyAnim.curve.getPointAt(Math.min(1, this.flyAnim.t + 0.06));
        this.camera.position.lerp(new THREE.Vector3(pt.x + 8, pt.y + 16, pt.z + 18), 0.1);
        this.controls.target.lerp(look, 0.14);
      }
    } else if (this.cameraGoal) {
      this.camera.position.lerp(this.cameraGoal.pos, 0.1);
      this.controls.target.lerp(this.cameraGoal.target, 0.12);
      if (this.camera.position.distanceTo(this.cameraGoal.pos) < 0.35) {
        this.cameraGoal = null;
      }
    }

    if (!this.walkMode) this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this._updateLabels();
  }
}
