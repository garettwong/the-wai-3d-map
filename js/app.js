import { CATEGORY_COLORS, MallScene } from './mallBuilder.js';
import { Wayfinder } from './wayfinding.js';

const I18N = {
  en: {
    subtitle: 'Tai Wai Station · L2-L5 3D Map',
    searchPlaceholder: 'Search 167 shops, unit # or food...',
    walkInside: 'Walk Inside',
    walkForward: 'Walk Forward',
    autoWalk: 'Auto-Walk Route',
    exitWalk: '3D Map',
    whereAmI: 'Where Am I?',
    mallPhotos: 'Mall Photos',
    allFloors: 'All 3D',
    explode: 'Spread',
    mode3d: '3D Model',
    modeBlueprint: 'Blueprint',
    catAll: 'All 167 Shops & Dining',
    catDining: 'Dining & Cafes (40)',
    catFashion: 'Fashion & Jewellery',
    catBeauty: 'Beauty & Personal Care',
    catSports: 'Sports & Outdoor',
    catLifestyle: 'Lifestyle & Gifts',
    catMarket: 'Supermarket & Groceries',
    catEntertain: 'Cinema & Bookstores',
    catTech: 'Electronics & Telecom',
    catServices: 'Clinics, Banks & Services',
    catFacilities: 'MTR Exits, Lifts & Toilets',
    camIso: '3D Iso',
    camTop: 'Top 2D',
    camAtrium: 'Atrium',
    currentLoc: 'You are at',
    previewWalk: 'Preview 3D Walk',
    stepsBtn: 'Steps',
    liftOnly: 'Lift only',
    hoursLabel: 'Hours',
    phoneLabel: 'Phone',
    notesLabel: 'Info',
    navigateHere: 'Navigate Here',
    setAsStart: 'I Am Here',
    pinBanner: 'Tap anywhere on the floor corridor to set your location',
    cancel: 'Cancel',
    locatorTitle: 'Set Your Location in The Wai',
    locatorDesc: 'Indoor GPS cannot separate mall floors, so pick an entrance or nearest shop to anchor your blue beacon.',
    quickLandmarks: 'Quick Arrival Hubs',
    nearShopHeading: 'Or Search a Shop Right Next to You',
    nearShopPlaceholder: 'Type shop name or unit # (e.g. MUJI, 304)...',
    tapMapBtn: 'Tap Map to Place Pin',
    compassBtn: 'Enable Compass',
    gpsBtn: 'Check GPS Proximity',
    mallPhotosTitle: 'The Wai Interior & Exterior Reference',
    mallPhotosDesc: 'Real photography of The Wai (圍方) at Tai Wai Station to help orient yourself by the timber skylight atrium and podium.',
    captionAtrium: 'Central Atrium (L2-L5): Look up for the curved oak-slat skylight canopy above the main escalators.',
    captionExterior: 'Che Kung Miu Road & Tai Wai MTR Concourse: Direct indoor link via Exit B (L2), Exit C (L2), and Exit H (L3).',
    loadingText: 'Building The Wai 3D Mall Blueprints & 167 Shops...',
  },
  tc: {
    subtitle: '港鐵大圍站 · L2-L5 立體導航地圖',
    searchPlaceholder: '搜尋 167 間商舖、舖號或餐廳...',
    walkInside: '走入商場',
    walkForward: '向前行',
    autoWalk: '自動導航帶路',
    exitWalk: '返回立體圖',
    whereAmI: '我在哪裡？',
    mallPhotos: '商場實景',
    allFloors: '全層 3D',
    explode: '展開樓層',
    mode3d: '3D 立體',
    modeBlueprint: '平面藍圖',
    catAll: '全部 167 間商舖及食肆',
    catDining: '餐飲美食 (40)',
    catFashion: '時裝及珠寶配飾',
    catBeauty: '美容及個人護理',
    catSports: '運動及戶外用品',
    catLifestyle: '生活百貨及禮品',
    catMarket: '超級市場及雜貨',
    catEntertain: '戲院及書店娛樂',
    catTech: '電子電器及電訊',
    catServices: '診所、銀行及服務',
    catFacilities: '港鐵出口、升降機及洗手間',
    camIso: '立體視角',
    camTop: '平面俯視',
    camAtrium: '中庭視角',
    currentLoc: '目前位置',
    previewWalk: '預覽 3D 路線',
    stepsBtn: '步行指示',
    liftOnly: '只用升降機',
    hoursLabel: '營業時間',
    phoneLabel: '電話',
    notesLabel: '資訊',
    navigateHere: '導航至此',
    setAsStart: '設為起點',
    pinBanner: '請在樓層走廊位置輕觸一下，設定你的目前位置',
    cancel: '取消',
    locatorTitle: '設定你在圍方的位置',
    locatorDesc: '室內 GPS 無法分辨樓層，請選擇港鐵出口、附近商舖或直接在地圖點選位置。',
    quickLandmarks: '常用入口及地標',
    nearShopHeading: '或搜尋你身旁的商舖',
    nearShopPlaceholder: '輸入商舖名稱或舖號 (如 MUJI、304)...',
    tapMapBtn: '在地圖點選位置',
    compassBtn: '啟用指南針方向',
    gpsBtn: '檢查 GPS 距離',
    mallPhotosTitle: '圍方商場實景參考',
    mallPhotosDesc: '圍方商場中庭木質天幕及大圍站外圍實景，助你快速辨認方向。',
    captionAtrium: '中庭 (L2-L5)：抬頭可見標誌性的弧形暖木條天幕，正下方為主扶手電梯。',
    captionExterior: '車公廟路及大圍站大堂：經港鐵 B 出口 (L2)、C 出口 (L2) 或 H 出口 (L3) 直達商場。',
    loadingText: '正在載入圍方 3D 樓層藍圖及 167 間商舖...',
  },
};

const QUICK_HUB_IDS = ['exit-b', 'exit-c', 'exit-h', 'atrium-l2', 'supermarket-l4', 'cinema-l5'];
const TAI_WAI_COORDS = { lat: 22.3728, lng: 114.1785 };

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function init() {
  const [geomRes, shopsRes, navRes] = await Promise.all([
    fetch('data/mall_geometry.json').then((r) => r.json()),
    fetch('data/shops.json').then((r) => r.json()),
    fetch('data/nav_graph.json').then((r) => r.json()),
  ]);

  let lang = 'en';
  let selectedTarget = null; // { kind: 'shop'|'landmark', data }
  let activeDestination = null;
  let currentOrigin = null;

  const canvas = document.getElementById('scene-canvas');
  const labelsLayer = document.getElementById('labels-layer');

  const wayfinder = new Wayfinder(navRes, shopsRes.shops);

  const scene = new MallScene(canvas, labelsLayer, geomRes, shopsRes, wayfinder, {
    onSelectShop: (shop) => openShopDetail(shop),
    onSelectLandmark: (lm) => openLandmarkDetail(lm),
    onPinDropped: (fl, wx, wz) => {
      const snapped = wayfinder.snapToWalkable(fl, wx, wz);
      setOrigin({
        floor: fl,
        wx: snapped.wx,
        wz: snapped.wz,
        navCell: snapped.navCell,
        nameEn: `Pinned spot (${fl})`,
        nameTc: `${fl} 自選位置`,
      });
      scene.setPinMode(false);
      document.getElementById('pin-mode-banner').classList.add('hidden');
    },
  });

  // Default origin: Tai Wai Station Exit B (L2)
  const exitB = geomRes.landmarks.find((l) => l.id === 'exit-b') || geomRes.landmarks[0];
  setOrigin({
    floor: exitB.floor,
    wx: exitB.wx,
    wz: exitB.wz,
    navCell: exitB.navCell,
    nameEn: exitB.nameEn,
    nameTc: exitB.nameTc,
  });

  // Hide loading overlay
  const loadingEl = document.getElementById('loading-overlay');
  loadingEl.style.opacity = '0';
  setTimeout(() => loadingEl.classList.add('hidden'), 280);

  function setOrigin(origin) {
    currentOrigin = origin;
    scene.setUserLocation(origin);
    document.getElementById('you-are-name').textContent = lang === 'tc' ? origin.nameTc : origin.nameEn;
    if (activeDestination) computeAndShowRoute(activeDestination);
  }

  function applyLanguage(newLang) {
    lang = newLang;
    scene.setLanguage(lang);
    const dict = I18N[lang];
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (dict[key]) el.textContent = dict[key];
    });
    document.getElementById('search-input').placeholder = dict.searchPlaceholder;
    document.getElementById('locator-shop-search').placeholder = dict.nearShopPlaceholder;
    if (currentOrigin) {
      document.getElementById('you-are-name').textContent = lang === 'tc' ? currentOrigin.nameTc : currentOrigin.nameEn;
    }
    renderQuickHubs();
    if (selectedTarget) {
      if (selectedTarget.kind === 'shop') openShopDetail(selectedTarget.data, false);
      else openLandmarkDetail(selectedTarget.data, false);
    }
    if (activeDestination) computeAndShowRoute(activeDestination);
  }

  // Search Dropdown
  const searchInput = document.getElementById('search-input');
  const searchClear = document.getElementById('search-clear');
  const searchDrop = document.getElementById('search-dropdown');

  function renderSearchDropdown(query) {
    const q = query.trim().toLowerCase();
    searchClear.classList.toggle('hidden', q.length === 0);
    if (!q) {
      searchDrop.classList.add('hidden');
      return;
    }

    const matches = [];
    for (const lm of geomRes.landmarks) {
      if (`${lm.nameEn} ${lm.nameTc} ${lm.floor}`.toLowerCase().includes(q)) {
        matches.push({ kind: 'landmark', data: lm, score: lm.kind === 'mtr' ? 2 : 1 });
      }
    }
    for (const s of shopsRes.shops) {
      const hay = `${s.nameEn} ${s.nameTc} ${s.unit} ${s.floor} ${s.categoriesEn.join(' ')} ${s.categoriesTc.join(' ')}`.toLowerCase();
      if (hay.includes(q)) {
        const starts = s.nameEn.toLowerCase().startsWith(q) || s.nameTc.toLowerCase().startsWith(q) || s.unit.toLowerCase() === q;
        matches.push({ kind: 'shop', data: s, score: starts ? 3 : 1 });
      }
    }
    matches.sort((a, b) => b.score - a.score);
    const top = matches.slice(0, 18);

    searchDrop.innerHTML = '';
    if (!top.length) {
      const empty = document.createElement('div');
      empty.className = 'search-item';
      empty.textContent = lang === 'tc' ? '找不到相關商舖或餐廳' : 'No matching shop or restaurant found';
      searchDrop.appendChild(empty);
    } else {
      for (const m of top) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'search-item';
        const isShop = m.kind === 'shop';
        const dotColor = isShop ? CATEGORY_COLORS[m.data.categoryGroup] || '#0b7a82' : '#8c1d40';
        const title = lang === 'tc' ? m.data.nameTc : m.data.nameEn;
        const sub = lang === 'tc' ? m.data.nameEn : m.data.nameTc;
        const unit = isShop ? `${m.data.floor} · ${m.data.unit}` : m.data.floor;
        btn.innerHTML = `
          <span class="search-item-main">
            <span class="cat-dot" style="background:${dotColor}"></span>
            <span class="search-item-names">
              <span class="search-item-title"></span>
              <span class="search-item-sub"></span>
            </span>
          </span>
          <span class="search-item-unit"></span>
        `;
        btn.querySelector('.search-item-title').textContent = title;
        btn.querySelector('.search-item-sub').textContent = sub;
        btn.querySelector('.search-item-unit').textContent = unit;
        btn.addEventListener('click', () => {
          searchDrop.classList.add('hidden');
          if (isShop) openShopDetail(m.data);
          else openLandmarkDetail(m.data);
        });
        searchDrop.appendChild(btn);
      }
    }
    searchDrop.classList.remove('hidden');
  }

  searchInput.addEventListener('input', (e) => renderSearchDropdown(e.target.value));
  searchInput.addEventListener('focus', () => {
    if (searchInput.value.trim()) renderSearchDropdown(searchInput.value);
  });
  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    renderSearchDropdown('');
    searchInput.focus();
  });
  document.addEventListener('click', (e) => {
    if (!document.getElementById('search-wrap').contains(e.target)) {
      searchDrop.classList.add('hidden');
    }
  });

  // Shop / Landmark Detail Sheet
  const detailSheet = document.getElementById('detail-sheet');
  const detailPhoto = document.getElementById('detail-photo');
  const detailFallback = document.getElementById('detail-photo-fallback');

  function openShopDetail(shop, focusCamera = true) {
    selectedTarget = { kind: 'shop', data: shop };
    detailSheet.classList.remove('hidden');

    document.getElementById('detail-floor-unit').textContent = `${shop.floor} · ${lang === 'tc' ? '舖號 ' : 'Unit '}${shop.unit}`;
    const catList = lang === 'tc' ? shop.categoriesTc : shop.categoriesEn;
    const rawCat = catList[0] || shop.categoryGroup;
    document.getElementById('detail-category').textContent = rawCat.replace(/\s*\(\d+\)\s*$/, '').trim();
    document.getElementById('detail-title').textContent = lang === 'tc' ? shop.nameTc : shop.nameEn;
    document.getElementById('detail-subtitle').textContent = lang === 'tc' ? shop.nameEn : shop.nameTc;

    const hoursRow = document.getElementById('fact-hours-row');
    if (shop.time) {
      hoursRow.classList.remove('hidden');
      document.getElementById('detail-hours').textContent = shop.time;
    } else {
      hoursRow.classList.add('hidden');
    }

    const telRow = document.getElementById('fact-tel-row');
    const telEl = document.getElementById('detail-tel');
    if (shop.tel) {
      telRow.classList.remove('hidden');
      telEl.textContent = shop.tel;
      telEl.href = `tel:${shop.tel.replace(/\s+/g, '')}`;
    } else {
      telRow.classList.add('hidden');
    }

    const perks = [];
    if (shop.petFriendly) perks.push(lang === 'tc' ? '歡迎寵物' : 'Pet Friendly');
    if (shop.mtrPoints) perks.push(lang === 'tc' ? 'MTR 分' : 'MTR Points');
    const perksRow = document.getElementById('fact-perks-row');
    if (perks.length) {
      perksRow.classList.remove('hidden');
      document.getElementById('detail-perks').textContent = perks.join(' · ');
    } else {
      perksRow.classList.add('hidden');
    }

    // Storefront photo: show clean badge until remote image finishes decoding
    document.getElementById('detail-fallback-unit').textContent = `${shop.floor} · ${shop.unit}`;
    detailPhoto.classList.add('hidden');
    detailFallback.classList.remove('hidden');
    if (shop.photoUrl) {
      detailPhoto.loading = 'eager';
      detailPhoto.onload = () => {
        if (detailPhoto.naturalWidth > 0) {
          detailFallback.classList.add('hidden');
          detailPhoto.classList.remove('hidden');
        }
      };
      detailPhoto.onerror = () => {
        detailPhoto.classList.add('hidden');
        detailFallback.classList.remove('hidden');
      };
      detailPhoto.src = shop.photoUrl;
      detailPhoto.alt = shop.nameEn;
    }

    if (focusCamera) {
      if (scene.floorMode !== 'ALL' && scene.floorMode !== 'EXPLODE' && scene.floorMode !== shop.floor) {
        setActiveFloorButton(shop.floor);
      }
      scene.highlightShop(shop);
    }
  }

  function openLandmarkDetail(lm, focusCamera = true) {
    selectedTarget = { kind: 'landmark', data: lm };
    detailSheet.classList.remove('hidden');
    document.getElementById('detail-floor-unit').textContent = lm.floor;
    document.getElementById('detail-category').textContent = lm.kind.toUpperCase();
    document.getElementById('detail-title').textContent = lang === 'tc' ? lm.nameTc : lm.nameEn;
    document.getElementById('detail-subtitle').textContent = lang === 'tc' ? lm.nameEn : lm.nameTc;
    document.getElementById('fact-hours-row').classList.add('hidden');
    document.getElementById('fact-tel-row').classList.add('hidden');
    document.getElementById('fact-perks-row').classList.add('hidden');

    detailFallback.classList.add('hidden');
    detailPhoto.classList.remove('hidden');
    detailPhoto.src = lm.floor === 'L2' || lm.kind === 'atrium' ? 'photos/mall_atrium.webp' : 'photos/mall_banner.webp';
    detailPhoto.alt = lm.nameEn;

    if (focusCamera) {
      scene.highlightShop(null);
      scene.focusPoint(lm.floor, lm.wx, lm.wz);
    }
  }

  document.getElementById('detail-close').addEventListener('click', () => {
    detailSheet.classList.add('hidden');
    scene.highlightShop(null);
    selectedTarget = null;
  });

  document.getElementById('btn-navigate-here').addEventListener('click', () => {
    if (!selectedTarget) return;
    const d = selectedTarget.data;
    activeDestination = {
      floor: d.floor,
      wx: d.wx,
      wz: d.wz,
      navCell: d.navCell,
      nameEn: selectedTarget.kind === 'shop' ? `${d.nameEn} (${d.unit})` : d.nameEn,
      nameTc: selectedTarget.kind === 'shop' ? `${d.nameTc} (${d.unit})` : d.nameTc,
    };
    computeAndShowRoute(activeDestination);
    if (window.innerWidth <= 780) {
      detailSheet.classList.add('hidden');
    }
  });

  document.getElementById('btn-set-origin').addEventListener('click', () => {
    if (!selectedTarget) return;
    const d = selectedTarget.data;
    setOrigin({
      floor: d.floor,
      wx: d.wx,
      wz: d.wz,
      navCell: d.navCell,
      nameEn: selectedTarget.kind === 'shop' ? `${d.nameEn} (${d.unit})` : d.nameEn,
      nameTc: selectedTarget.kind === 'shop' ? `${d.nameTc} (${d.unit})` : d.nameTc,
    });
  });

  // Route Computation & Display
  const routePanel = document.getElementById('route-panel');
  const routeStepsList = document.getElementById('route-steps-list');
  const chkAccessible = document.getElementById('chk-accessible');

  function computeAndShowRoute(dest) {
    if (!currentOrigin || !dest) return;
    const result = wayfinder.findRoute(currentOrigin, dest, {
      accessibleOnly: chkAccessible.checked,
    });
    if (!result) return;

    scene.setRouteVisual(result.segments, result.connectorsUsed);
    if (!scene.walkMode) {
      if (currentOrigin.floor === dest.floor) {
        setActiveFloorButton(dest.floor);
      } else {
        setActiveFloorButton('EXPLODE');
      }
    } else if (result.segments[0]?.points?.length >= 2) {
      // Orient eye-level walker smoothly along the start of the glowing route
      const p0 = result.segments[0].points[0];
      const p1 = result.segments[0].points[1];
      scene.walkState.yaw = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      scene.walkState.pitch = -0.06;
      scene._syncWalkCamera();
    }

    const fromName = lang === 'tc' ? currentOrigin.nameTc : currentOrigin.nameEn;
    const toName = lang === 'tc' ? dest.nameTc : dest.nameEn;
    document.getElementById('route-endpoints').textContent = `${fromName} → ${toName}`;

    const viaText = result.connectorsUsed.length
      ? (lang === 'tc'
          ? `經 ${result.connectorsUsed[0].connector.nameTc}`
          : `via ${result.connectorsUsed[0].connector.nameEn}`)
      : (lang === 'tc' ? '同層直達' : 'Same floor');

    document.getElementById('route-meta').textContent =
      lang === 'tc'
        ? `約 ${result.meters} 米 · 約 ${result.walkMinutes} 分鐘 · ${viaText}`
        : `~${result.meters} m · ~${result.walkMinutes} min · ${viaText}`;

    routeStepsList.innerHTML = '';
    const stepsArr = lang === 'tc' ? result.steps.tc : result.steps.en;
    for (const st of stepsArr) {
      const li = document.createElement('li');
      li.textContent = st;
      routeStepsList.appendChild(li);
    }

    routePanel.classList.remove('hidden');
    document.getElementById('btn-auto-walk').classList.remove('hidden');
  }

  chkAccessible.addEventListener('change', () => {
    if (activeDestination) computeAndShowRoute(activeDestination);
  });

  document.getElementById('btn-preview-walk').addEventListener('click', () => {
    if (scene.floorMode !== 'ALL' && scene.floorMode !== 'EXPLODE') {
      setActiveFloorButton('ALL');
    }
    scene.startFlythrough();
  });

  document.getElementById('btn-toggle-steps').addEventListener('click', () => {
    routeStepsList.classList.toggle('hidden');
  });

  document.getElementById('route-close').addEventListener('click', () => {
    activeDestination = null;
    scene.setRouteVisual([], []);
    routePanel.classList.add('hidden');
    document.getElementById('btn-auto-walk').classList.add('hidden');
  });

  // Walk Inside First-Person Eye-Level Mode
  const walkDock = document.getElementById('walk-dock');
  const leftRail = document.querySelector('.left-rail');
  const btnWalkInside = document.getElementById('btn-walk-inside');

  function toggleWalkMode(enabled) {
    scene.setWalkMode(enabled);
    walkDock.classList.toggle('hidden', !enabled);
    leftRail.classList.toggle('hidden', enabled);
    btnWalkInside.classList.toggle('hidden', enabled);
    if (enabled && window.innerWidth <= 780) {
      detailSheet.classList.add('hidden');
    }
  }

  btnWalkInside.addEventListener('click', () => toggleWalkMode(true));
  document.getElementById('btn-walk-exit').addEventListener('click', () => toggleWalkMode(false));

  const btnFwd = document.getElementById('btn-walk-fwd');
  btnFwd.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    scene.setWalkMoveInput(1, 0);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
    btnFwd.addEventListener(ev, () => scene.setWalkMoveInput(0, 0));
  }
  btnFwd.addEventListener('click', () => scene.walkStep(1.2));

  document.getElementById('btn-walk-left').addEventListener('click', () => scene.turnBy(28));
  document.getElementById('btn-walk-right').addEventListener('click', () => scene.turnBy(-28));
  document.getElementById('btn-auto-walk').addEventListener('click', () => scene.startAutoWalk());

  // Floor, Display Style, Category & Camera Controls
  function setActiveFloorButton(floorCode) {
    document.querySelectorAll('#floor-selector .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.floor === floorCode);
    });
    scene.setFloorMode(floorCode);
  }

  document.getElementById('floor-selector').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    if (scene.walkMode) toggleWalkMode(false);
    setActiveFloorButton(btn.dataset.floor);
  });

  document.getElementById('style-selector').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    document.querySelectorAll('#style-selector .seg-btn').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    scene.setDisplayStyle(btn.dataset.style);
  });

  document.getElementById('category-select').addEventListener('change', (e) => {
    scene.setCategoryFilter(e.target.value);
  });

  document.querySelector('.camera-strip').addEventListener('click', (e) => {
    const btn = e.target.closest('.cam-btn');
    if (!btn) return;
    document.querySelectorAll('.cam-btn').forEach((b) => b.classList.toggle('active', b === btn));
    scene.setCameraPreset(btn.dataset.cam);
  });

  document.getElementById('btn-lang').addEventListener('click', () => {
    applyLanguage(lang === 'en' ? 'tc' : 'en');
  });

  // "Where Am I?" Modal & Locator Tools
  const locatorModal = document.getElementById('locator-modal');
  const locatorStatus = document.getElementById('locator-status');

  function renderQuickHubs() {
    const grid = document.getElementById('hub-grid');
    grid.innerHTML = '';
    for (const id of QUICK_HUB_IDS) {
      const lm = geomRes.landmarks.find((l) => l.id === id);
      if (!lm) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hub-btn';
      btn.textContent = lang === 'tc' ? lm.nameTc : lm.nameEn;
      btn.addEventListener('click', () => {
        setOrigin({
          floor: lm.floor,
          wx: lm.wx,
          wz: lm.wz,
          navCell: lm.navCell,
          nameEn: lm.nameEn,
          nameTc: lm.nameTc,
        });
        locatorModal.classList.add('hidden');
        scene.focusPoint(lm.floor, lm.wx, lm.wz);
      });
      grid.appendChild(btn);
    }
  }
  renderQuickHubs();

  document.getElementById('btn-where-am-i').addEventListener('click', () => {
    locatorModal.classList.remove('hidden');
  });
  document.getElementById('you-are-pill').addEventListener('click', () => {
    locatorModal.classList.remove('hidden');
  });
  document.getElementById('locator-close').addEventListener('click', () => {
    locatorModal.classList.add('hidden');
  });

  document.getElementById('locator-shop-search').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    const box = document.getElementById('locator-shop-results');
    box.innerHTML = '';
    if (!q) return;
    const hits = shopsRes.shops
      .filter((s) => `${s.nameEn} ${s.nameTc} ${s.unit}`.toLowerCase().includes(q))
      .slice(0, 8);
    for (const s of hits) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hub-btn';
      b.textContent = `${s.floor} · ${s.unit} · ${lang === 'tc' ? s.nameTc : s.nameEn}`;
      b.addEventListener('click', () => {
        setOrigin({
          floor: s.floor,
          wx: s.wx,
          wz: s.wz,
          navCell: s.navCell,
          nameEn: `${s.nameEn} (${s.unit})`,
          nameTc: `${s.nameTc} (${s.unit})`,
        });
        locatorModal.classList.add('hidden');
        scene.focusPoint(s.floor, s.wx, s.wz);
      });
      box.appendChild(b);
    }
  });

  document.getElementById('btn-tap-map').addEventListener('click', () => {
    locatorModal.classList.add('hidden');
    if (scene.floorMode === 'ALL' || scene.floorMode === 'EXPLODE') {
      setActiveFloorButton('L2');
    }
    scene.setPinMode(true);
    document.getElementById('pin-mode-banner').classList.remove('hidden');
  });

  document.getElementById('btn-cancel-pin').addEventListener('click', () => {
    scene.setPinMode(false);
    document.getElementById('pin-mode-banner').classList.add('hidden');
  });

  // Compass Heading (with iOS Safari DeviceOrientationEvent permission)
  document.getElementById('btn-compass').addEventListener('click', async () => {
    locatorStatus.classList.remove('hidden');
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') {
          locatorStatus.textContent = lang === 'tc' ? '未授權使用指南針感應器。' : 'Compass permission was denied.';
          return;
        }
      }
      const handler = (ev) => {
        const heading = ev.webkitCompassHeading ?? (ev.alpha !== null ? (360 - ev.alpha) % 360 : null);
        if (heading !== null) scene.setCompassHeading(heading);
      };
      window.addEventListener('deviceorientation', handler, true);
      locatorStatus.textContent =
        lang === 'tc'
          ? '指南針已啟用，藍色方向錐會隨你的手機朝向轉動。'
          : 'Compass heading enabled. Your blue beacon now shows facing direction.';
    } catch (err) {
      locatorStatus.textContent =
        lang === 'tc' ? '此裝置或瀏覽器不支援方向感應器。' : 'Compass orientation is unavailable on this device.';
    }
  });

  // Honest GPS Proximity Check
  document.getElementById('btn-gps-check').addEventListener('click', () => {
    locatorStatus.classList.remove('hidden');
    if (!navigator.geolocation) {
      locatorStatus.textContent = lang === 'tc' ? '此瀏覽器不支援定位功能。' : 'Geolocation is not supported in this browser.';
      return;
    }
    locatorStatus.textContent = lang === 'tc' ? '正在檢查 GPS 距離...' : 'Checking GPS proximity to The Wai...';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const dist = Math.round(
          haversineMeters(pos.coords.latitude, pos.coords.longitude, TAI_WAI_COORDS.lat, TAI_WAI_COORDS.lng)
        );
        if (dist <= 260) {
          locatorStatus.textContent =
            lang === 'tc'
              ? `GPS 顯示你正位於圍方商場範圍內（距中心約 ${dist} 米）。請點選上方樓層入口或身旁商舖確認你在 L2–L5 哪一層。`
              : `GPS confirms you are inside/at The Wai (~${dist} m from mall center). Pick a quick entrance or nearby shop above to confirm your floor (L2-L5).`;
        } else {
          locatorStatus.textContent =
            lang === 'tc'
              ? `GPS 顯示你目前距離圍方約 ${(dist / 1000).toFixed(1)} 公里，你可以先使用此地圖預覽路線。`
              : `GPS shows you are ~${(dist / 1000).toFixed(1)} km from The Wai. You can preview routes from Tai Wai Station Exit B.`;
        }
      },
      () => {
        locatorStatus.textContent =
          lang === 'tc'
            ? '無法取得 GPS 定位權限，請直接選擇樓層入口或搜尋附近商舖。'
            : 'GPS permission unavailable. Pick a quick entrance or nearby shop above.';
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });

  // Mall Photos Modal
  const photosModal = document.getElementById('photos-modal');
  document.getElementById('btn-photos').addEventListener('click', () => photosModal.classList.remove('hidden'));
  document.getElementById('photos-close').addEventListener('click', () => photosModal.classList.add('hidden'));

  // Close modals on backdrop click
  for (const m of [locatorModal, photosModal]) {
    m.addEventListener('click', (e) => {
      if (e.target === m) m.classList.add('hidden');
    });
  }
}

init().catch((err) => {
  console.error('Init failed:', err);
});
