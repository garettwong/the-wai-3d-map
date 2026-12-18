import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createAtriumSkylightTexture,
  createBalconyFasciaTexture,
  createCofferedCeilingTexture,
  createDigitalPillarTexture,
  createFlutedStoneTexture,
  createHangingScreenTexture,
  createLuxuryMarbleFloorTexture,
  createOverheadSignTexture,
  createSkylightReflectionTexture,
} from './textures.js';

const FLOOR_ORDER = ['L2', 'L3', 'L4', 'L5'];

export class ArchMallScene {
  constructor(canvas, layout, shopsData, wayfinder, callbacks = {}) {
    this.canvas = canvas;
    this.layout = layout;
    this.shops = shopsData.shops;
    this.shopById = new Map(this.shops.map((s) => [s.id, s]));
    this.bays = layout.bays;
    this.photoAtlasMeta = shopsData.atlas || { width: 2048, height: 2048, cols: 8, rows: 11, slotW: 256, slotH: 186 };
    this.signAtlasMeta = layout.signAtlas || { width: 2048, height: 1024, cols: 8, rows: 11, slotW: 256, slotH: 93 };
    this.wayfinder = wayfinder;
    this.callbacks = callbacks;

    this.mode = 'walk'; // 'walk' | 'explore'
    this.walk = {
      floor: 'L2',
      x: -1.6,
      z: 12.2,
      yaw: Math.PI - 0.12, // Frames escalators on left, skylights above, & MUJI flagship on right!
      pitch: 0.14,
      joyX: 0,
      joyY: 0,
    };
    this.walkGoal = null;
    this.autoWalk = null;

    this.shopClickTargets = [];
    this.floorClickMeshes = [];
    this.selectedFrameMat = null;
    this.hoveredFrameMat = null;
    this.ceilingObjects = [];
    this.roofObjects = [];

    this.routeGroup = new THREE.Group();
    this.routeData = null;

    this.raycaster = new THREE.Raycaster();
    this.isDragging = false;
    this.downPos = { x: 0, y: 0 };
    this.lastPos = { x: 0, y: 0 };

    this._initRenderer();
    this._initLights();
    this._initMaterials();
    this._buildMallArchitecture();
    this._buildTapRipple();
    this.scene.add(this.routeGroup);
    this._bindEvents();
    this._syncWalkCamera();
    this._animate();
  }

  _initRenderer() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#dfe8ee');
    this.scene.fog = new THREE.Fog('#eae6de', 85, 195);

    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const fov = w / h < 0.8 ? 68 : 54;
    this.camera = new THREE.PerspectiveCamera(fov, w / h, 0.2, 320);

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
    this.renderer.toneMappingExposure = 1.12;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environmentIntensity = 0.65;
    roomEnv.dispose();
    pmrem.dispose();

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enabled = false;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 135;
  }

  _initLights() {
    const hemi = new THREE.HemisphereLight('#fffdf8', '#d7cdbd', 1.28);
    this.scene.add(hemi);

    // Sunlit daylight pouring down through the Atrium glass dome
    const skylightSun = new THREE.DirectionalLight('#fff9ee', 1.55);
    skylightSun.position.set(16, 48, 12);
    skylightSun.castShadow = true;
    skylightSun.shadow.mapSize.set(2048, 2048);
    skylightSun.shadow.camera.near = 5;
    skylightSun.shadow.camera.far = 110;
    const d = 48;
    skylightSun.shadow.camera.left = -d;
    skylightSun.shadow.camera.right = d;
    skylightSun.shadow.camera.top = d;
    skylightSun.shadow.camera.bottom = -d;
    skylightSun.shadow.bias = -0.0004;
    this.scene.add(skylightSun);

    // Warm interior atrium point lights across L2-L5
    for (const y of [4.8, 12.2, 19.6, 26.8]) {
      const pt = new THREE.PointLight('#fff1d9', 22, 65, 1.15);
      pt.position.set(0, y, 0);
      this.scene.add(pt);
    }

    // Wing corridor fill lights
    for (const [wx, wz] of [[-46, 0], [46, 0], [0, -32], [0, 26]]) {
      const pt = new THREE.PointLight('#fff5e4', 18, 55, 1.2);
      pt.position.set(wx, 4.6, wz);
      this.scene.add(pt);
    }
  }

  _initMaterials() {
    const loader = new THREE.TextureLoader();
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.marbleTex = createLuxuryMarbleFloorTexture();
    this.marbleTex.anisotropy = maxAniso;
    this.skylightReflTex = createSkylightReflectionTexture();
    this.skylightDomeTex = createAtriumSkylightTexture();
    this.flutedStoneTex = createFlutedStoneTexture();
    this.ceilingTex = createCofferedCeilingTexture();
    this.fasciaTex = createBalconyFasciaTexture();
    this.pillarTex = createDigitalPillarTexture();
    this.screenTex = createHangingScreenTexture();

    this.photoAtlases = [0, 1].map((i) => {
      const t = loader.load(`textures/shopfronts_${i}.webp`);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      return t;
    });
    this.signAtlases = [0, 1].map((i) => {
      const t = loader.load(`textures/signs_${i}.webp`);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      return t;
    });

    this.marbleMat = new THREE.MeshStandardMaterial({
      map: this.marbleTex,
      roughness: 0.16,
      metalness: 0.08,
    });

    this.flutedWallMat = new THREE.MeshStandardMaterial({
      map: this.flutedStoneTex,
      roughness: 0.58,
      metalness: 0.05,
    });

    this.creamWallMat = new THREE.MeshStandardMaterial({
      color: '#ece5d8',
      roughness: 0.72,
    });

    this.bronzeMat = new THREE.MeshStandardMaterial({
      color: '#2e2621',
      roughness: 0.34,
      metalness: 0.65,
    });

    this.steelMat = new THREE.MeshStandardMaterial({
      color: '#c8cfd4',
      roughness: 0.24,
      metalness: 0.85,
    });

    this.balustradeGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#cce3e8',
      roughness: 0.08,
      metalness: 0.06,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    });

    this.coveGlowMat = new THREE.MeshBasicMaterial({ color: '#ffebc7' });
  }

  _buildMallArchitecture() {
    const H = this.layout.floorHeight; // 7.4m
    const FY = this.layout.floorY;

    // 1. Build L2-L5 Floor Plates, Ceilings, Wing Walls & Balconies
    for (let fi = 0; fi < FLOOR_ORDER.length; fi++) {
      const fl = FLOOR_ORDER[fi];
      const y = FY[fl];

      if (fl === 'L2') {
        // Grand continuous L2 Atrium marble plaza + skylight reflection + bronze escalator medallion!
        this._addFloorSlab(36, 28, 0, y, 0, fl);

        // Luminous skylight reflection on L2 Atrium marble floor (matches reference screenshot!)
        const reflPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(25, 20),
          new THREE.MeshBasicMaterial({
            map: this.skylightReflTex,
            transparent: true,
            opacity: 0.78,
            depthWrite: false,
          })
        );
        reflPlane.rotation.x = -Math.PI / 2;
        reflPlane.position.set(0.5, y + 0.016, 2.2);
        this.scene.add(reflPlane);

        // Dark bronze architectural floor ring inlay in front of escalators
        const medRing = new THREE.Mesh(
          new THREE.RingGeometry(3.2, 3.42, 48),
          this.bronzeMat
        );
        medRing.rotation.x = -Math.PI / 2;
        medRing.position.set(-4.5, y + 0.018, -3.0);
        this.scene.add(medRing);
      } else {
        // L3-L5 Mezzanine Gallery around Central Atrium Void (void: x in [-10.8..10.8], z in [-7.8..7.8])
        this._buildAtriumGallery(y, fl);
      }

      // 4 Spacious Enclosed Retail Wings on every floor
      this._buildWingCorridor(fl, y, 'West', -47.5, 0, 61, 11.4);
      this._buildWingCorridor(fl, y, 'East', 47.5, 0, 61, 11.4);
      this._buildWingCorridor(fl, y, 'North', 0, -32.0, 11.6, 37);
      this._buildWingCorridor(fl, y, 'South', 0, 26.8, 11.6, 26.6);
    }

    // 2. Soaring Curved Atrium Skylight Dome & Coffered Roof (y = 29.6m)
    this._buildAtriumSkylightDome(FY.L5 + H);

    // 3. Fluted Marble Structural Columns with Glowing Ceiling Halos
    for (const [cx, cz] of [[-11.2, -8.2], [11.2, -8.2], [-11.2, 8.2], [11.2, 8.2]]) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.76, 0.8, FY.L5 + H, 24),
        this.creamWallMat
      );
      col.position.set(cx, (FY.L5 + H) / 2, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      this.scene.add(col);

      // Glowing golden halo rings at ceiling junctions (matching reference screenshot!)
      for (const cy of [FY.L2 + 5.8, FY.L3 + 5.8, FY.L4 + 5.8, FY.L5 + 6.9]) {
        const halo = new THREE.Mesh(
          new THREE.RingGeometry(0.95, 1.25, 32),
          this.coveGlowMat
        );
        halo.rotation.x = Math.PI / 2;
        halo.position.set(cx, cy, cz);
        this.scene.add(halo);
      }
    }

    // 4. Monumental 3-Bank Central Atrium Escalators (L2 -> L3 -> L4 -> L5)
    for (let i = 0; i < FLOOR_ORDER.length - 1; i++) {
      const yBot = FY[FLOOR_ORDER[i]];
      this._buildMonumentalEscalatorBank(-4.5, yBot, -8.6, H);
    }

    // 5. Lift Bank Doors & Overhead Hanging Wayfinding Signs
    for (const fl of FLOOR_ORDER) {
      const y = FY[fl];
      this._buildLiftBank(-12.8, y, -10.8);
      this._addHangingSign(0, y + 4.9, -14.2, 'North Concourse · MTR Exit B', '北翼大堂 · 港鐵 B 出口', '#e6c88c');
      this._addHangingSign(-12.2, y + 4.8, -8.2, 'LIFTS  ·  Car Park', '升降機  ·  停車場', '#9ad4dc');
    }

    // 6. Subtle Iconic The Wai Blue LED Column (tucked cleanly at NE corner away from storefronts) & Hanging Screen
    const ledCol = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.75, 22.0, 24),
      new THREE.MeshStandardMaterial({
        map: this.pillarTex,
        emissiveMap: this.pillarTex,
        emissive: new THREE.Color('#38bdf8'),
        emissiveIntensity: 0.72,
        roughness: 0.18,
      })
    );
    ledCol.position.set(16.2, 11.2, -12.6);
    this.scene.add(ledCol);

    const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.5, 0.22), this.bronzeMat);
    screenFrame.position.set(5.8, 15.2, -9.8);
    screenFrame.rotation.y = -0.22;
    const screenFace = new THREE.Mesh(
      new THREE.PlaneGeometry(5.35, 2.55),
      new THREE.MeshBasicMaterial({ map: this.screenTex, side: THREE.DoubleSide })
    );
    screenFace.position.z = 0.13;
    screenFrame.add(screenFace);
    this.scene.add(screenFrame);

    // 7. Build ALL 167 Flush-Recessed Real-Photo Luxury Storefronts!
    for (const bay of this.bays) {
      this._buildLuxuryStorefrontBay(bay, FY[bay.floor]);
    }

    // 8. Grand End-Cap Portals (MTR Exit B/C/H, Market Place, Emperor Cinemas, Gardens)
    this._buildEndCapPortals(FY);
  }

  _addFloorSlab(w, d, x, y, z, fl) {
    const geo = new THREE.PlaneGeometry(w, d);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * (w / 42), uv.getY(i) * (d / 42));
    }
    const mesh = new THREE.Mesh(geo, this.marbleMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    mesh.userData = { isWalkFloor: true, floor: fl };
    this.scene.add(mesh);
    this.floorClickMeshes.push(mesh);
  }

  _buildAtriumGallery(y, fl) {
    // 4 gallery strips framing the 21.6m x 15.6m central open atrium void
    this._addFloorSlab(36, 6.2, 0, y, -10.9, fl);  // North gallery (z: -14..-7.8)
    this._addFloorSlab(36, 6.2, 0, y, 10.9, fl);   // South gallery (z: +7.8..+14)
    this._addFloorSlab(7.2, 15.6, -14.4, y, 0, fl); // West gallery (x: -18..-10.8)
    this._addFloorSlab(7.2, 15.6, 14.4, y, 0, fl);  // East gallery (x: +10.8..+18)

    // Layered Curved-Corner Balcony Fascia + Warm Cove LED + Glass Balustrade around void!
    const voidRects = [
      { x: 0, z: -7.8, w: 21.6, rot: 0 },
      { x: 0, z: 7.8, w: 21.6, rot: Math.PI },
      { x: -10.8, z: 0, w: 15.6, rot: Math.PI / 2 },
      { x: 10.8, z: 0, w: 15.6, rot: -Math.PI / 2 },
    ];
    const fasciaMat = new THREE.MeshStandardMaterial({
      map: this.fasciaTex,
      roughness: 0.48,
    });

    for (const seg of voidRects) {
      const g = new THREE.Group();
      g.position.set(seg.x, y, seg.z);
      g.rotation.y = seg.rot;

      // Slab apron fascia below floor level
      const apron = new THREE.Mesh(new THREE.BoxGeometry(seg.w + 0.4, 1.35, 0.36), fasciaMat);
      apron.position.set(0, -0.68, 0);
      g.add(apron);

      // Warm glowing LED cove trim along underside of balcony
      const cove = new THREE.Mesh(new THREE.BoxGeometry(seg.w + 0.3, 0.08, 0.42), this.coveGlowMat);
      cove.position.set(0, -1.32, 0.04);
      g.add(cove);

      // Frameless tempered glass balustrade
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(seg.w, 1.05), this.balustradeGlassMat);
      glass.position.set(0, 0.54, 0.05);
      g.add(glass);

      // Dark bronze handrail
      const rail = new THREE.Mesh(new THREE.BoxGeometry(seg.w + 0.2, 0.07, 0.1), this.bronzeMat);
      rail.position.set(0, 1.08, 0.05);
      g.add(rail);

      this.scene.add(g);
    }
  }

  _buildWingCorridor(fl, y, wingName, cx, cz, w, d) {
    this._addFloorSlab(w, d, cx, y, cz, fl);

    // Overhead coffered ceiling with warm downlights (hidden when in Explore bird's-eye mode!)
    const ceilMat = new THREE.MeshStandardMaterial({
      map: this.ceilingTex,
      emissiveMap: this.ceilingTex,
      emissive: new THREE.Color('#fff1d6'),
      emissiveIntensity: 0.22,
      roughness: 0.72,
    });
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(w, d), ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(cx, y + 5.7, cz);
    this.scene.add(ceil);
    this.ceilingObjects.push(ceil);

    // Continuous champagne fluted-stone backing arcade walls behind shops
    const wallH = 5.75;
    if (wingName === 'West' || wingName === 'East') {
      for (const side of [-1, 1]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, 0.35), this.flutedWallMat);
        wall.position.set(cx, y + wallH / 2, cz + side * (d / 2));
        this.scene.add(wall);
      }
    } else {
      for (const side of [-1, 1]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.35, wallH, d), this.flutedWallMat);
        wall.position.set(cx + side * (w / 2), y + wallH / 2, cz);
        this.scene.add(wall);
      }
    }
  }

  _buildAtriumSkylightDome(yTop) {
    const domeGroup = new THREE.Group();
    domeGroup.position.set(0, yTop, 0);

    // Coffered ceiling perimeter surrounding the central glass skylight opening
    const ringMat = new THREE.MeshStandardMaterial({
      map: this.ceilingTex,
      emissive: '#fff4de',
      emissiveIntensity: 0.16,
      roughness: 0.7,
      side: THREE.DoubleSide,
    });

    const skylightMat = new THREE.MeshBasicMaterial({
      map: this.skylightDomeTex,
      side: THREE.DoubleSide,
    });

    // Outer coffered ceiling ring (covers 38x30 with central 20x14 skylight hole)
    const shape = new THREE.Shape();
    shape.moveTo(-19, -15);
    shape.lineTo(19, -15);
    shape.lineTo(19, 15);
    shape.lineTo(-19, 15);
    shape.closePath();

    const hole = new THREE.Path();
    hole.absellipse(0, 0, 10.5, 7.2, 0, Math.PI * 2, true, 0);
    shape.holes.push(hole);

    const coffer = new THREE.Mesh(new THREE.ShapeGeometry(shape, 32), ringMat);
    coffer.rotation.x = Math.PI / 2;
    domeGroup.add(coffer);

    // Glowing golden elliptical cove ring around the skylight opening
    const coveTorus = new THREE.Mesh(
      new THREE.TorusGeometry(10.6, 0.18, 12, 48),
      this.coveGlowMat
    );
    coveTorus.rotation.x = Math.PI / 2;
    coveTorus.scale.set(1, 0.68, 1);
    coveTorus.position.y = -0.08;
    domeGroup.add(coveTorus);

    // Sunlit sky-blue gridded glass skylight canopy slightly vaulted above!
    const skylight = new THREE.Mesh(new THREE.PlaneGeometry(23, 16), skylightMat);
    skylight.rotation.x = Math.PI / 2;
    skylight.position.y = 0.85;
    domeGroup.add(skylight);

    // Warm oak-amber curved decorative skylight ribs matching The Wai's ceiling!
    const oakMat = new THREE.MeshStandardMaterial({ color: '#c48d56', emissive: '#ffbe7c', emissiveIntensity: 0.2, roughness: 0.5 });
    for (let i = -3; i <= 3; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 15.2), oakMat);
      rib.position.set(i * 2.8, 0.55, 0);
      domeGroup.add(rib);
    }

    this.scene.add(domeGroup);
    this.roofObjects.push(domeGroup);
  }

  _buildMonumentalEscalatorBank(x, yBot, zCenter, rise) {
    const g = new THREE.Group();
    g.position.set(x, yBot, zCenter);

    const run = 9.4;
    const diag = Math.hypot(run, rise);
    const angle = Math.atan2(rise, run);
    const treadMat = new THREE.MeshStandardMaterial({ color: '#1f2226', roughness: 0.65, metalness: 0.25 });
    const skirtLedMat = new THREE.MeshBasicMaterial({ color: '#ffe0b2' });

    // 3 parallel grand flights ascending AWAY from viewer (-Z = upper landing, +Z = ground entry!)
    for (const dx of [-1.45, 0, 1.45]) {
      const truss = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.44, diag), this.steelMat);
      truss.rotation.x = angle;
      truss.position.set(dx, rise / 2, 0);
      g.add(truss);

      const steps = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.18, diag - 0.1), treadMat);
      steps.rotation.x = angle;
      steps.position.set(dx, rise / 2 + 0.2, 0);
      g.add(steps);

      // Clean horizontal steel landing decks at bottom & top
      const botDeck = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.14, 1.1), this.steelMat);
      botDeck.position.set(dx, 0.07, run / 2 + 0.35);
      const topDeck = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.14, 1.1), this.steelMat);
      topDeck.position.set(dx, rise - 0.06, -run / 2 - 0.35);
      g.add(botDeck, topDeck);

      for (const side of [-0.52, 0.52]) {
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.88, diag), this.balustradeGlassMat);
        glass.rotation.x = angle;
        glass.position.set(dx + side, rise / 2 + 0.58, 0);
        g.add(glass);

        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, diag + 0.15), treadMat);
        rail.rotation.x = angle;
        rail.position.set(dx + side, rise / 2 + 1.02, 0);
        g.add(rail);

        const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, diag), skirtLedMat);
        skirt.rotation.x = angle;
        skirt.position.set(dx + side * 0.86, rise / 2 + 0.32, 0);
        g.add(skirt);
      }
    }
    this.scene.add(g);
  }

  _buildLiftBank(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const surround = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.2, 0.4), this.creamWallMat);
    surround.position.y = 2.1;
    g.add(surround);

    for (const dx of [-1.3, 1.3]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.85, 2.85, 0.48), this.steelMat);
      door.position.set(dx, 1.43, 0.04);
      g.add(door);
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.85, 0.5), this.bronzeMat);
      seam.position.set(dx, 1.43, 0.05);
      g.add(seam);
    }
    this.scene.add(g);
  }

  _addHangingSign(x, y, z, enText, tcText, accentHex) {
    const tex = createOverheadSignTexture(enText, tcText, accentHex);
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.05, 0.14), [
      this.bronzeMat, this.bronzeMat, this.bronzeMat, this.bronzeMat, mat, mat,
    ]);
    sign.position.set(x, y, z);

    for (const rx of [-1.8, 1.8]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6), this.steelMat);
      rod.position.set(rx, 1.25, 0);
      sign.add(rod);
    }
    this.scene.add(sign);
  }

  _buildLuxuryStorefrontBay(bay, floorY) {
    const g = new THREE.Group();
    g.position.set(bay.x, floorY, bay.z);
    g.rotation.y = bay.yaw;

    const w = bay.width;
    const h = 4.6;
    const signH = 0.95;
    const winH = h - signH;

    // 1. Fluted stone side pilasters framing the recessed luxury shopfront
    const pierMat = this.flutedWallMat;
    const pierL = new THREE.Mesh(new THREE.BoxGeometry(0.45, h + 1.0, 0.55), pierMat);
    pierL.position.set(-w / 2 - 0.2, (h + 1.0) / 2, 0.05);
    const pierR = new THREE.Mesh(new THREE.BoxGeometry(0.45, h + 1.0, 0.55), pierMat);
    pierR.position.set(w / 2 + 0.2, (h + 1.0) / 2, 0.05);
    g.add(pierL, pierR);

    // 2. Real Photo-Mapped Recessed Glass Storefront Window
    const { cols, slotW, slotH, width: aw, height: ah } = this.photoAtlasMeta;
    const u0 = (bay.atlasCol * slotW + 2) / aw;
    const u1 = ((bay.atlasCol + 1) * slotW - 2) / aw;
    const vTop = 1 - (bay.atlasRow * slotH + 2) / ah;
    const vBot = 1 - ((bay.atlasRow + 1) * slotH - 2) / ah;

    const photoGeo = new THREE.PlaneGeometry(w - 0.12, winH - 0.08);
    const uv = photoGeo.attributes.uv;
    uv.setXY(0, u0, vTop);
    uv.setXY(1, u1, vTop);
    uv.setXY(2, u0, vBot);
    uv.setXY(3, u1, vBot);
    uv.needsUpdate = true;

    const photoTex = this.photoAtlases[bay.atlasIndex] || this.photoAtlases[0];
    const photoMat = new THREE.MeshStandardMaterial({
      map: photoTex,
      emissiveMap: photoTex,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.48,
      roughness: 0.18,
      metalness: 0.06,
    });
    const photoMesh = new THREE.Mesh(photoGeo, photoMat);
    photoMesh.position.set(0, winH / 2, 0.14);

    // Subtle specular glass glare pane slightly in front
    const glassOverlay = new THREE.Mesh(
      new THREE.PlaneGeometry(w - 0.12, winH - 0.08),
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: 0.06,
        metalness: 0.1,
        transparent: true,
        opacity: 0.1,
      })
    );
    glassOverlay.position.set(0, winH / 2, 0.2);

    // 3. Flush Backlit Espresso-Bronze Brand Fascia Signboard
    const sm = this.signAtlasMeta;
    const su0 = (bay.signCol * sm.slotW + 2) / sm.width;
    const su1 = ((bay.signCol + 1) * sm.slotW - 2) / sm.width;
    const svTop = 1 - (bay.signRow * sm.slotH + 2) / sm.height;
    const svBot = 1 - ((bay.signRow + 1) * sm.slotH - 2) / sm.height;

    const signGeo = new THREE.PlaneGeometry(w - 0.06, signH);
    const suv = signGeo.attributes.uv;
    suv.setXY(0, su0, svTop);
    suv.setXY(1, su1, svTop);
    suv.setXY(2, su0, svBot);
    suv.setXY(3, su1, svBot);
    suv.needsUpdate = true;

    const signTex = this.signAtlases[bay.signIndex] || this.signAtlases[0];
    const signMat = new THREE.MeshBasicMaterial({ map: signTex });
    const signMesh = new THREE.Mesh(signGeo, signMat);
    signMesh.position.set(0, winH + signH / 2, 0.24);

    // 4. Bronze Perimeter Trim Frame (clickable + highlights gold on hover/selection)
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#2b241f',
      roughness: 0.35,
      metalness: 0.65,
    });
    const topTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.18, 0.34), frameMat);
    topTrim.position.set(0, h + 0.05, 0.15);
    const midTrim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.26), frameMat);
    midTrim.position.set(0, winH, 0.18);

    photoMesh.userData = { shopId: bay.id, bay, frameMat };
    signMesh.userData = { shopId: bay.id, bay, frameMat };
    this.shopClickTargets.push(photoMesh, signMesh);

    g.add(photoMesh, glassOverlay, signMesh, topTrim, midTrim);
    this.scene.add(g);
  }

  _buildEndCapPortals(FY) {
    // Wing end walls & MTR crimson architectural entrances
    const endWalls = [
      { fl: 'L2', x: -78, z: 0, yaw: Math.PI / 2, label: 'MTR Tai Wai Exit C · 港鐵 C 出口', color: '#7a1938' },
      { fl: 'L2', x: 78, z: 0, yaw: -Math.PI / 2, label: 'Shing Mun River Promenade · 城門河畔', color: '#456b78' },
      { fl: 'L2', x: 0, z: -50.2, yaw: 0, label: 'MTR Tai Wai Exit B · 港鐵 B 出口', color: '#7a1938' },
      { fl: 'L2', x: 0, z: 40, yaw: Math.PI, label: 'Landscape Garden 2B · 園藝花園', color: '#50704c' },
      { fl: 'L3', x: 0, z: -50.2, yaw: 0, label: 'MTR Tai Wai Exit H · 港鐵 H 出口', color: '#7a1938' },
      { fl: 'L3', x: -78, z: 0, yaw: Math.PI / 2, label: 'Festival City Bridge · 名城行人天橋', color: '#456b78' },
      { fl: 'L3', x: 78, z: 0, yaw: -Math.PI / 2, label: 'Landscape Garden 3C · 園藝花園', color: '#50704c' },
    ];
    for (const ew of endWalls) {
      const y = FY[ew.fl];
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(11.6, 5.7, 0.4),
        this.creamWallMat
      );
      wall.position.set(ew.x, y + 2.85, ew.z);
      wall.rotation.y = ew.yaw;

      const signTex = createOverheadSignTexture(ew.label.split(' · ')[0], ew.label.split(' · ')[1] || '', '#ffffff');
      const portal = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, 3.6, 0.5),
        new THREE.MeshStandardMaterial({ color: ew.color, roughness: 0.4 })
      );
      portal.position.set(0, -1.0, 0.1);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.3), new THREE.MeshBasicMaterial({ map: signTex }));
      sign.position.set(0, 1.25, 0.3);
      wall.add(portal, sign);
      this.scene.add(wall);
    }
  }

  _buildTapRipple() {
    this.tapRipple = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.48, 32),
      new THREE.MeshBasicMaterial({ color: '#e6c88c', side: THREE.DoubleSide, transparent: true, opacity: 0 })
    );
    this.tapRipple.rotation.x = -Math.PI / 2;
    this.scene.add(this.tapRipple);
  }

  setMode(mode) {
    this.mode = mode;
    this.autoWalk = null;
    this.walkGoal = null;
    const isExplore = mode === 'explore';
    this.controls.enabled = isExplore;

    for (const c of this.ceilingObjects) c.visible = !isExplore;
    for (const r of this.roofObjects) r.visible = !isExplore;

    if (isExplore) {
      const y = this.layout.floorY[this.walk.floor];
      this.camera.position.set(this.walk.x + 18, y + 36, this.walk.z + 32);
      this.controls.target.set(this.walk.x, y + 1.5, this.walk.z);
      this.controls.update();
    } else {
      this._syncWalkCamera();
    }
  }

  jumpToFloor(floor) {
    this.walk.floor = floor;
    // Place comfortably on the South Gallery overlooking the central atrium if upper floor
    if (floor === 'L2') {
      this.walk.x = -1.6;
      this.walk.z = 12.2;
      this.walk.yaw = Math.PI - 0.12;
      this.walk.pitch = 0.14;
    } else {
      this.walk.x = 0.0;
      this.walk.z = 10.6;
      this.walk.yaw = Math.PI + 0.12;
      this.walk.pitch = 0.02;
    }
    this.autoWalk = null;
    this.walkGoal = null;
    if (this.mode === 'explore') {
      const y = this.layout.floorY[floor];
      this.camera.position.set(18, y + 38, 34);
      this.controls.target.set(0, y + 1.5, 0);
      this.controls.update();
    } else {
      this._syncWalkCamera();
    }
    this.callbacks.onPoseChanged?.(this.walk);
  }

  teleportTo(floor, x, z, yaw = null) {
    this.walk.floor = floor;
    this.walk.x = x;
    this.walk.z = z;
    if (yaw !== null) this.walk.yaw = yaw;
    this.walk.pitch = 0.03;
    this.autoWalk = null;
    this.walkGoal = null;
    if (this.mode === 'explore') this.setMode('walk');
    else this._syncWalkCamera();
    this.callbacks.onPoseChanged?.(this.walk);
  }

  focusBay(bay) {
    if (!bay) return;
    if (this.selectedFrameMat) this.selectedFrameMat.emissive.setHex(0x000000);
    const match = this.shopClickTargets.find((m) => m.userData.shopId === bay.id);
    if (match) {
      this.selectedFrameMat = match.userData.frameMat;
      this.selectedFrameMat.emissive.setHex(0xe6c88c);
      this.selectedFrameMat.emissiveIntensity = 0.9;
    }

    const [tx, tz] = bay.walkTarget;
    const faceYaw = Math.atan2(bay.x - tx, bay.z - tz);
    // Stand back 6.4m so full storefront & bronze fascia sign frame cleanly above mobile sheet
    const standX = bay.x - Math.sin(faceYaw) * 6.4;
    const standZ = bay.z - Math.cos(faceYaw) * 6.4;
    const [sx, sz] = this.wayfinder.clampMove(bay.floor, tx, tz, standX, standZ);
    if (this.mode === 'walk') {
      this.walk.floor = bay.floor;
      this.walk.x = sx;
      this.walk.z = sz;
      this.walk.yaw = faceYaw;
      this.walk.pitch = 0.08;
      this._syncWalkCamera();
      this.callbacks.onPoseChanged?.(this.walk);
    } else {
      const y = this.layout.floorY[bay.floor];
      this.controls.target.set(bay.x, y + 2.2, bay.z);
      this.camera.position.set(tx + 12, y + 18, tz + 14);
      this.controls.update();
    }
  }

  setJoystick(jx, jy) {
    this.walk.joyX = jx;
    this.walk.joyY = jy;
    if (Math.abs(jx) > 0.05 || Math.abs(jy) > 0.05) {
      this.autoWalk = null;
      this.walkGoal = null;
    }
  }

  setRouteVisual(route) {
    while (this.routeGroup.children.length) {
      const c = this.routeGroup.children.pop();
      c.geometry?.dispose();
      c.material?.dispose();
    }
    this.routeData = route;
    if (!route || route.points.length < 2) return;

    const vecs = route.points.map((p) => new THREE.Vector3(p.x, p.y + 0.14, p.z));
    const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.1);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(24, vecs.length * 8), 0.13, 8, false),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.9 })
    );
    this.routeGroup.add(tube);

    const arrowGeo = new THREE.ConeGeometry(0.22, 0.55, 4);
    arrowGeo.rotateX(Math.PI / 2);
    const arrowMat = new THREE.MeshBasicMaterial({ color: '#e6c88c' });
    const arrows = [];
    for (let i = 0; i < 14; i++) {
      const a = new THREE.Mesh(arrowGeo, arrowMat);
      this.routeGroup.add(a);
      arrows.push({ mesh: a, phase: i / 14 });
    }
    this.routeData.curve = curve;
    this.routeData.arrows = arrows;
  }

  startAutoWalk(targetBay = null) {
    if (!this.routeData?.curve) return;
    if (this.mode !== 'walk') this.setMode('walk');
    this.autoWalk = { t: 0, curve: this.routeData.curve, targetBay };
  }

  _syncWalkCamera() {
    const y = this.layout.floorY[this.walk.floor] + 1.82;
    this.camera.position.set(this.walk.x, y, this.walk.z);
    const look = new THREE.Vector3(
      this.walk.x + Math.sin(this.walk.yaw) * Math.cos(this.walk.pitch) * 10,
      y + Math.sin(this.walk.pitch) * 10,
      this.walk.z + Math.cos(this.walk.yaw) * Math.cos(this.walk.pitch) * 10
    );
    this.camera.lookAt(look);
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      this.camera.fov = w / h < 0.8 ? 68 : 54;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.downPos = { x: e.clientX, y: e.clientY };
      this.lastPos = { x: e.clientX, y: e.clientY };
      if (this.mode === 'walk') {
        this.isDragging = true;
      }
    });

    window.addEventListener('pointerup', () => {
      this.isDragging = false;
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.mode === 'walk' && this.isDragging) {
        const dx = e.clientX - this.lastPos.x;
        const dy = e.clientY - this.lastPos.y;
        this.lastPos = { x: e.clientX, y: e.clientY };
        this.walk.yaw -= dx * 0.0048;
        this.walk.pitch = Math.max(-0.5, Math.min(0.65, this.walk.pitch - dy * 0.0042));
        this.autoWalk = null;
        this._syncWalkCamera();
        this.callbacks.onPoseChanged?.(this.walk);
      }
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - this.downPos.x, e.clientY - this.downPos.y) > 7) return;
      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);

      // 1. Check storefront click first
      const shopHits = this.raycaster.intersectObjects(this.shopClickTargets, false);
      if (shopHits.length && shopHits[0].distance < 55) {
        const bay = shopHits[0].object.userData.bay;
        this.callbacks.onSelectBay?.(bay);
        return;
      }

      // 2. Tap the marble floor to walk smoothly there!
      if (this.mode === 'walk') {
        const floorHits = this.raycaster.intersectObjects(
          this.floorClickMeshes.filter((m) => m.userData.floor === this.walk.floor),
          false
        );
        if (floorHits.length && floorHits[0].distance < 48) {
          const pt = floorHits[0].point;
          if (this.wayfinder.isPointWalkable(this.walk.floor, pt.x, pt.z)) {
            this.walkGoal = { x: pt.x, z: pt.z };
            this.autoWalk = null;
            this.tapRipple.position.set(pt.x, this.layout.floorY[this.walk.floor] + 0.03, pt.z);
            this.tapRipple.scale.set(1, 1, 1);
            this.tapRipple.material.opacity = 0.9;
            this.callbacks.onFirstInteraction?.();
          }
        }
      }
    });
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const now = performance.now() * 0.001;

    this.pillarTex.offset.y = (now * 0.035) % 1;

    // Tap-to-walk floor ripple fade
    if (this.tapRipple.material.opacity > 0.01) {
      this.tapRipple.scale.addScalar(0.06);
      this.tapRipple.material.opacity *= 0.92;
    }

    // Route animated directional chevrons
    if (this.routeData?.curve && this.routeData.arrows) {
      for (const a of this.routeData.arrows) {
        const u = (now * 0.14 + a.phase) % 1;
        const pt = this.routeData.curve.getPointAt(u);
        const ahead = this.routeData.curve.getPointAt(Math.min(1, u + 0.015));
        a.mesh.position.copy(pt);
        a.mesh.lookAt(ahead);
      }
    }

    if (this.mode === 'walk') {
      if (this.autoWalk) {
        this.autoWalk.t += 0.0024;
        if (this.autoWalk.t >= 1) {
          const tb = this.autoWalk.targetBay;
          this.autoWalk = null;
          if (tb) this.focusBay(tb);
        } else {
          const pt = this.autoWalk.curve.getPointAt(this.autoWalk.t);
          const look = this.autoWalk.curve.getPointAt(Math.min(1, this.autoWalk.t + 0.04));
          this.camera.position.set(pt.x, pt.y + 1.75, pt.z);
          this.camera.lookAt(look.x, look.y + 1.65, look.z);
          this.walk.x = pt.x;
          this.walk.z = pt.z;
          this.walk.yaw = Math.atan2(look.x - pt.x, look.z - pt.z);
          // Match nearest floor height
          let bestFl = 'L2';
          let bestDy = 999;
          for (const fl of FLOOR_ORDER) {
            const dy = Math.abs(pt.y - this.layout.floorY[fl]);
            if (dy < bestDy) {
              bestDy = dy;
              bestFl = fl;
            }
          }
          this.walk.floor = bestFl;
          this.callbacks.onPoseChanged?.(this.walk);
        }
      } else if (this.walkGoal) {
        const dx = this.walkGoal.x - this.walk.x;
        const dz = this.walkGoal.z - this.walk.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.35) {
          this.walkGoal = null;
        } else {
          const step = Math.min(0.24, dist);
          const nx = this.walk.x + (dx / dist) * step;
          const nz = this.walk.z + (dz / dist) * step;
          const [cx, cz] = this.wayfinder.clampMove(this.walk.floor, this.walk.x, this.walk.z, nx, nz);
          this.walk.x = cx;
          this.walk.z = cz;
          this.walk.yaw = Math.atan2(dx, dz);
          this._syncWalkCamera();
          this.callbacks.onPoseChanged?.(this.walk);
        }
      } else if (Math.abs(this.walk.joyX) > 0.04 || Math.abs(this.walk.joyY) > 0.04) {
        // Left/Right turns yaw smoothly, Up/Down walks forward/backward
        this.walk.yaw -= this.walk.joyX * 0.032;
        const fwd = -this.walk.joyY * 0.22;
        if (Math.abs(fwd) > 0.005) {
          const nx = this.walk.x + Math.sin(this.walk.yaw) * fwd;
          const nz = this.walk.z + Math.cos(this.walk.yaw) * fwd;
          const [cx, cz] = this.wayfinder.clampMove(this.walk.floor, this.walk.x, this.walk.z, nx, nz);
          this.walk.x = cx;
          this.walk.z = cz;
        }
        this._syncWalkCamera();
        this.callbacks.onPoseChanged?.(this.walk);
      }
    } else {
      this.controls.update();
    }

    this.renderer.render(this.scene, this.camera);
  }
}
