import { ArchMallScene } from './archMall.js';
import { ArchWayfinder } from './archWayfinding.js';
import { MiniMap } from './minimap.js';

const I18N = {
  en: {
    locateMe: 'Locate me',
    searchPlaceholder: 'Find a shop or exit',
    walkHint: 'Drag to look around · Tap the floor to walk',
    floorMap: 'Floor map',
    autoWalk: 'Auto walk',
    explore: 'Explore',
    startAutoWalk: 'Walk Route Now',
    stepsBtn: 'Steps',
    liftOnly: 'Lift only',
    hoursLabel: 'Hours',
    phoneLabel: 'Phone',
    goHere: 'Navigate & Walk',
    iAmHere: 'I Am Here',
    officialBlueprintTitle: 'The Wai Official Floor Map (L2-L5)',
    bpHint: 'Official MTR blueprint showing exact shop unit numbers, escalators, lifts & restrooms.',
    locateTitle: 'Where Are You in The Wai?',
    locateDesc: 'Pick your entrance or nearest shop to anchor your position inside the 3D mall.',
    compassBtn: 'Enable Phone Compass',
    gpsBtn: 'Check GPS Proximity',
    guideTitle: 'The Wai Real Mall Reference & Controls',
    guideAtrium: 'Central Atrium (L2-L5): Curved oak-ring ceiling, blue LED digital columns & main escalators.',
    guideExt: '18 Che Kung Miu Road: Connected to Tai Wai Station Exits B, C (L2) and Exit H (L3).',
    loadingText: 'Entering The Wai 3D Mall & Loading 167 Shopfronts...',
  },
  tc: {
    locateMe: '定位位置',
    searchPlaceholder: '搜尋 167 間商舖、舖號或出口',
    walkHint: '拖曳環顧四周 · 輕觸大理石地面步行',
    floorMap: '樓層平面圖',
    autoWalk: '自動導航',
    explore: '俯視探索',
    startAutoWalk: '立即自動帶路',
    stepsBtn: '步行指示',
    liftOnly: '只用升降機',
    hoursLabel: '營業時間',
    phoneLabel: '電話',
    goHere: '導航前往',
    iAmHere: '我在這裡',
    officialBlueprintTitle: '圍方官方樓層平面圖 (L2-L5)',
    bpHint: '港鐵圍方官方藍圖，顯示所有商舖編號、扶手電梯、升降機及洗手間位置。',
    locateTitle: '你在圍方的哪個位置？',
    locateDesc: '選擇你身邊的港鐵出口或商舖，立即在 3D 商場內定位。',
    compassBtn: '啟用手機指南針',
    gpsBtn: '檢查 GPS 距離',
    guideTitle: '圍方實景參考及操作說明',
    guideAtrium: '中庭廣場 (L2-L5)：標誌性弧形暖木天幕、藍色 LED 數碼柱及主扶手電梯。',
    guideExt: '大圍車公廟路 18 號：連接港鐵大圍站 B、C 出口 (L2) 及 H 出口 (L3)。',
    loadingText: '正在進入圍方 3D 實景商場及 167 間商舖...',
  },
};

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
  const [layout, shopsDoc] = await Promise.all([
    fetch('data/arch_layout.json').then((r) => r.json()),
    fetch('data/shops.json').then((r) => r.json()),
  ]);

  let lang = 'en';
  const shopById = new Map(shopsDoc.shops.map((s) => [s.id, s]));
  const bayById = new Map(layout.bays.map((b) => [b.id, b]));
  let selectedBay = null;
  let activeDest = null;

  const wayfinder = new ArchWayfinder(layout);
  const minimap = new MiniMap(document.getElementById('minimap-canvas'), layout);

  const scene = new ArchMallScene(
    document.getElementById('scene-canvas'),
    layout,
    shopsDoc,
    wayfinder,
    {
      onSelectBay: (bay) => openShopSheet(bay),
      onPoseChanged: (pose) => {
        minimap.setPose(pose);
        updateZoneSubtitle(pose);
        syncFloorRail(pose.floor);
      },
      onFirstInteraction: () => {
        document.getElementById('walk-hint').style.opacity = '0';
      },
    }
  );
  minimap.setPose(scene.walk);

  const loadingEl = document.getElementById('loading-overlay');
  loadingEl.style.opacity = '0';
  setTimeout(() => loadingEl.classList.add('hidden'), 280);

  function updateZoneSubtitle(pose) {
    let zone = lang === 'tc' ? '中庭廣場' : 'Central Atrium';
    if (pose.x < -17) zone = lang === 'tc' ? '西翼長廊' : 'West Wing';
    else if (pose.x > 17) zone = lang === 'tc' ? '東翼長廊' : 'East Wing';
    else if (pose.z < -13) zone = lang === 'tc' ? '北翼大堂' : 'North Concourse';
    else if (pose.z > 13) zone = lang === 'tc' ? '南翼花園廊' : 'South Gallery';
    document.getElementById('zone-subtitle').textContent = `${pose.floor} · ${zone}`;
  }

  function syncFloorRail(fl) {
    document.querySelectorAll('#floor-rail .floor-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.floor === fl);
    });
  }

  function applyLang(newLang) {
    lang = newLang;
    const dict = I18N[lang];
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n');
      if (dict[k]) el.textContent = dict[k];
    });
    document.getElementById('search-input').placeholder = dict.searchPlaceholder;
    document.getElementById('btn-lang').textContent = lang === 'en' ? '繁' : 'EN';
    updateZoneSubtitle(scene.walk);
    renderZoneMenu();
    renderLocateHubs();
    if (selectedBay) openShopSheet(selectedBay, false);
    if (activeDest) computeAndShowRoute(activeDest);
  }

  document.getElementById('btn-lang').addEventListener('click', () => {
    applyLang(lang === 'en' ? 'tc' : 'en');
  });

  // Zone Dropdown Menu
  const zoneBtn = document.getElementById('btn-zone-menu');
  const zoneDrop = document.getElementById('zone-dropdown');

  function renderZoneMenu() {
    zoneDrop.innerHTML = '';
    for (const lm of layout.landmarks) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'drop-item';
      b.innerHTML = `<span>${lang === 'tc' ? lm.nameTc : lm.nameEn}</span><span class="drop-unit">${lm.floor}</span>`;
      b.addEventListener('click', () => {
        zoneDrop.classList.add('hidden');
        scene.teleportTo(lm.floor, lm.x, lm.z, lm.yaw);
      });
      zoneDrop.appendChild(b);
    }
  }
  renderZoneMenu();

  zoneBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    zoneDrop.classList.toggle('hidden');
  });

  // Search 167 Shops & Exits
  const searchInput = document.getElementById('search-input');
  const searchClear = document.getElementById('search-clear');
  const searchDrop = document.getElementById('search-dropdown');

  function renderSearch(qRaw) {
    const q = qRaw.trim().toLowerCase();
    searchClear.classList.toggle('hidden', q.length === 0);
    if (!q) {
      searchDrop.classList.add('hidden');
      return;
    }

    const hits = [];
    for (const lm of layout.landmarks) {
      if (`${lm.nameEn} ${lm.nameTc} ${lm.floor}`.toLowerCase().includes(q)) {
        hits.push({ kind: 'lm', data: lm, score: 2 });
      }
    }
    for (const s of shopsDoc.shops) {
      const hay = `${s.nameEn} ${s.nameTc} ${s.unit} ${s.floor} ${s.categoriesEn.join(' ')} ${s.categoriesTc.join(' ')}`.toLowerCase();
      if (hay.includes(q)) {
        const starts = s.nameEn.toLowerCase().startsWith(q) || s.unit.toLowerCase() === q;
        hits.push({ kind: 'shop', data: s, score: starts ? 3 : 1 });
      }
    }
    hits.sort((a, b) => b.score - a.score);

    searchDrop.innerHTML = '';
    for (const item of hits.slice(0, 16)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'drop-item';
      if (item.kind === 'lm') {
        const lm = item.data;
        b.innerHTML = `<span>${lang === 'tc' ? lm.nameTc : lm.nameEn}</span><span class="drop-unit">${lm.floor}</span>`;
        b.addEventListener('click', () => {
          searchDrop.classList.add('hidden');
          scene.teleportTo(lm.floor, lm.x, lm.z, lm.yaw);
        });
      } else {
        const s = item.data;
        const t = lang === 'tc' ? s.nameTc : s.nameEn;
        const sub = lang === 'tc' ? s.nameEn : s.nameTc;
        b.innerHTML = `<span><span>${t}</span><span class="drop-sub">${sub}</span></span><span class="drop-unit">${s.floor} · ${s.unit}</span>`;
        b.addEventListener('click', () => {
          searchDrop.classList.add('hidden');
          const bay = bayById.get(s.id);
          if (bay) openShopSheet(bay, true);
        });
      }
      searchDrop.appendChild(b);
    }
    if (!hits.length) {
      const empty = document.createElement('div');
      empty.className = 'drop-item';
      empty.textContent = lang === 'tc' ? '找不到相關商舖' : 'No matching shop found';
      searchDrop.appendChild(empty);
    }
    searchDrop.classList.remove('hidden');
  }

  searchInput.addEventListener('input', (e) => renderSearch(e.target.value));
  searchInput.addEventListener('focus', () => {
    if (searchInput.value.trim()) renderSearch(searchInput.value);
  });
  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    renderSearch('');
    searchInput.focus();
  });

  document.addEventListener('click', (e) => {
    if (!document.getElementById('search-wrap').contains(e.target)) searchDrop.classList.add('hidden');
    if (!zoneBtn.contains(e.target) && !zoneDrop.contains(e.target)) zoneDrop.classList.add('hidden');
  });

  // Right-Edge Floor Rail
  document.getElementById('floor-rail').addEventListener('click', (e) => {
    const btn = e.target.closest('.floor-btn');
    if (!btn) return;
    scene.jumpToFloor(btn.dataset.floor);
  });

  // Virtual Thumb Joystick (Multi-Touch Safe)
  const joyEl = document.getElementById('joystick');
  const knobEl = document.getElementById('joy-knob');
  let joyPid = null;
  const maxR = 32;

  function updateJoy(clientX, clientY) {
    const rect = joyEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    scene.setJoystick(dx / maxR, dy / maxR);
    document.getElementById('walk-hint').style.opacity = '0';
  }

  joyEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    joyPid = e.pointerId;
    joyEl.setPointerCapture(e.pointerId);
    updateJoy(e.clientX, e.clientY);
  });
  joyEl.addEventListener('pointermove', (e) => {
    if (e.pointerId === joyPid) updateJoy(e.clientX, e.clientY);
  });
  for (const ev of ['pointerup', 'pointercancel']) {
    joyEl.addEventListener(ev, (e) => {
      if (e.pointerId === joyPid) {
        joyPid = null;
        knobEl.style.transform = 'translate(-50%, -50%)';
        scene.setJoystick(0, 0);
      }
    });
  }

  // Bottom Mode Dock: Auto walk | Explore
  const tabAuto = document.getElementById('btn-autowalk-tab');
  const tabExplore = document.getElementById('btn-explore-tab');

  tabAuto.addEventListener('click', () => {
    tabAuto.classList.add('active');
    tabExplore.classList.remove('active');
    scene.setMode('walk');
    if (scene.routeData) scene.startAutoWalk(selectedBay);
  });
  tabExplore.addEventListener('click', () => {
    tabExplore.classList.add('active');
    tabAuto.classList.remove('active');
    scene.setMode('explore');
  });

  // Shop Detail Sheet
  const shopSheet = document.getElementById('shop-sheet');
  const sheetPhoto = document.getElementById('sheet-photo');
  const sheetFallback = document.getElementById('sheet-fallback');

  function openShopSheet(bay, focusCamera = true) {
    selectedBay = bay;
    const s = shopById.get(bay.id);
    if (!s) return;
    shopSheet.classList.remove('hidden');

    document.getElementById('sheet-unit').textContent = `${s.floor} · ${s.unit}`;
    const catList = lang === 'tc' ? s.categoriesTc : s.categoriesEn;
    document.getElementById('sheet-cat').textContent = (catList[0] || s.categoryGroup).replace(/\s*\(\s*\d+\s*\)\s*$/, '');
    document.getElementById('sheet-title').textContent = lang === 'tc' ? s.nameTc : s.nameEn;
    document.getElementById('sheet-sub').textContent = lang === 'tc' ? s.nameEn : s.nameTc;

    document.getElementById('sheet-hours-row').classList.toggle('hidden', !s.time);
    document.getElementById('sheet-hours').textContent = s.time || '';
    document.getElementById('sheet-tel-row').classList.toggle('hidden', !s.tel);
    const telEl = document.getElementById('sheet-tel');
    telEl.textContent = s.tel || '';
    telEl.href = `tel:${(s.tel || '').replace(/\s+/g, '')}`;

    // Instant zero-latency storefront preview from local WebP atlas, then upgrade to full-res HD photo
    document.getElementById('sheet-fallback-unit').textContent = `${s.floor} · ${s.unit}`;
    sheetPhoto.classList.add('hidden');
    sheetFallback.classList.remove('hidden');

    const atlasImg = new Image();
    atlasImg.onload = () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 186;
      c.getContext('2d').drawImage(atlasImg, s.atlasCol * 256, s.atlasRow * 186, 256, 186, 0, 0, 256, 186);
      if (sheetPhoto.classList.contains('hidden')) {
        sheetPhoto.src = c.toDataURL('image/webp', 0.9);
        sheetFallback.classList.add('hidden');
        sheetPhoto.classList.remove('hidden');
      }
    };
    atlasImg.src = `textures/shopfronts_${s.atlasIndex}.webp`;

    if (s.photoUrl) {
      const hd = new Image();
      hd.referrerPolicy = 'no-referrer';
      hd.onload = () => {
        if (hd.naturalWidth > 0 && selectedBay?.id === bay.id) {
          sheetPhoto.src = s.photoUrl;
          sheetFallback.classList.add('hidden');
          sheetPhoto.classList.remove('hidden');
        }
      };
      hd.src = s.photoUrl;
    }

    if (focusCamera) scene.focusBay(bay);
  }

  document.getElementById('sheet-close').addEventListener('click', () => {
    shopSheet.classList.add('hidden');
    selectedBay = null;
  });

  // Routing
  const routeBanner = document.getElementById('route-banner');
  const routeSteps = document.getElementById('route-steps');
  const chkAcc = document.getElementById('chk-accessible');

  function computeAndShowRoute(dest) {
    activeDest = dest;
    const start = {
      floor: scene.walk.floor,
      x: scene.walk.x,
      z: scene.walk.z,
      nameEn: `${scene.walk.floor} Current Spot`,
      nameTc: `${scene.walk.floor} 目前位置`,
    };
    const res = wayfinder.findRoute(start, dest, { accessibleOnly: chkAcc.checked });
    if (!res) return;

    scene.setRouteVisual(res);
    minimap.setRoute(res);

    document.getElementById('route-title').textContent =
      `${lang === 'tc' ? start.nameTc : start.nameEn} → ${lang === 'tc' ? dest.nameTc : dest.nameEn}`;
    document.getElementById('route-meta').textContent =
      lang === 'tc' ? `約 ${res.meters} 米 · 約 ${res.walkMinutes} 分鐘` : `~${res.meters} m · ~${res.walkMinutes} min`;

    routeSteps.innerHTML = '';
    for (const line of lang === 'tc' ? res.steps.tc : res.steps.en) {
      const li = document.createElement('li');
      li.textContent = line;
      routeSteps.appendChild(li);
    }
    routeBanner.classList.remove('hidden');
  }

  document.getElementById('btn-route-shop').addEventListener('click', () => {
    if (!selectedBay) return;
    const s = shopById.get(selectedBay.id);
    const [tx, tz] = selectedBay.walkTarget;
    computeAndShowRoute({
      floor: selectedBay.floor,
      x: tx,
      z: tz,
      nameEn: `${s.nameEn} (${s.unit})`,
      nameTc: `${s.nameTc} (${s.unit})`,
      bay: selectedBay,
    });
    shopSheet.classList.add('hidden');
    scene.startAutoWalk(selectedBay);
  });

  document.getElementById('btn-set-here').addEventListener('click', () => {
    if (!selectedBay) return;
    scene.focusBay(selectedBay);
    shopSheet.classList.add('hidden');
  });

  document.getElementById('btn-start-autowalk').addEventListener('click', () => {
    tabAuto.click();
    scene.startAutoWalk(activeDest?.bay || null);
  });
  document.getElementById('btn-toggle-steps').addEventListener('click', () => {
    routeSteps.classList.toggle('hidden');
  });
  chkAcc.addEventListener('change', () => {
    if (activeDest) computeAndShowRoute(activeDest);
  });
  document.getElementById('route-close').addEventListener('click', () => {
    activeDest = null;
    scene.setRouteVisual(null);
    minimap.setRoute(null);
    routeBanner.classList.add('hidden');
  });

  // Mini Floor Map -> Full Official Blueprint Modal
  const fmModal = document.getElementById('floormap-modal');
  const bpImg = document.getElementById('bp-img');
  document.getElementById('btn-floor-map').addEventListener('click', () => {
    setBpFloor(scene.walk.floor);
    fmModal.classList.remove('hidden');
  });
  document.getElementById('floormap-close').addEventListener('click', () => fmModal.classList.add('hidden'));

  function setBpFloor(fl) {
    bpImg.src = `maps/${fl}.webp`;
    document.querySelectorAll('#bp-tabs .bp-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.floor === fl);
    });
  }
  document.getElementById('bp-tabs').addEventListener('click', (e) => {
    const t = e.target.closest('.bp-tab');
    if (t) setBpFloor(t.dataset.floor);
  });

  // Locate Me Modal
  const locModal = document.getElementById('locate-modal');
  const locStatus = document.getElementById('locate-status');

  function renderLocateHubs() {
    const grid = document.getElementById('locate-hubs');
    grid.innerHTML = '';
    for (const lm of layout.landmarks) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hub-btn';
      b.textContent = `${lang === 'tc' ? lm.nameTc : lm.nameEn} (${lm.floor})`;
      b.addEventListener('click', () => {
        locModal.classList.add('hidden');
        scene.teleportTo(lm.floor, lm.x, lm.z, lm.yaw);
      });
      grid.appendChild(b);
    }
  }
  renderLocateHubs();

  document.getElementById('btn-locate').addEventListener('click', () => locModal.classList.remove('hidden'));
  document.getElementById('locate-close').addEventListener('click', () => locModal.classList.add('hidden'));

  document.getElementById('locate-shop-input').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    const box = document.getElementById('locate-shop-results');
    box.innerHTML = '';
    if (!q) return;
    const hits = shopsDoc.shops.filter((s) => `${s.nameEn} ${s.nameTc} ${s.unit}`.toLowerCase().includes(q)).slice(0, 6);
    for (const s of hits) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hub-btn';
      b.textContent = `${s.floor} · ${s.unit} · ${lang === 'tc' ? s.nameTc : s.nameEn}`;
      b.addEventListener('click', () => {
        locModal.classList.add('hidden');
        const bay = bayById.get(s.id);
        if (bay) scene.focusBay(bay);
      });
      box.appendChild(b);
    }
  });

  document.getElementById('btn-compass').addEventListener('click', async () => {
    locStatus.classList.remove('hidden');
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') {
          locStatus.textContent = lang === 'tc' ? '未授權使用指南針。' : 'Compass permission denied.';
          return;
        }
      }
      window.addEventListener('deviceorientation', (ev) => {
        const h = ev.webkitCompassHeading ?? (ev.alpha !== null ? (360 - ev.alpha) % 360 : null);
        if (h !== null) {
          scene.walk.yaw = (-h * Math.PI) / 180;
          scene._syncWalkCamera();
          minimap.setPose(scene.walk);
        }
      }, true);
      locStatus.textContent = lang === 'tc' ? '指南針已啟用，視角會跟隨手機方向。' : 'Phone compass enabled.';
    } catch {
      locStatus.textContent = lang === 'tc' ? '此裝置不支援方向感應器。' : 'Compass unavailable on this device.';
    }
  });

  document.getElementById('btn-gps').addEventListener('click', () => {
    locStatus.classList.remove('hidden');
    if (!navigator.geolocation) {
      locStatus.textContent = 'Geolocation unavailable.';
      return;
    }
    locStatus.textContent = lang === 'tc' ? '檢查 GPS 距離中...' : 'Checking GPS proximity...';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const d = Math.round(haversineMeters(pos.coords.latitude, pos.coords.longitude, TAI_WAI_COORDS.lat, TAI_WAI_COORDS.lng));
        locStatus.textContent = d <= 260
          ? (lang === 'tc' ? `位於圍方範圍內（約 ${d} 米）。請確認你在 L2-L5 哪一層。` : `At The Wai (~${d} m). Confirm your floor L2-L5 above.`)
          : (lang === 'tc' ? `距圍方約 ${(d / 1000).toFixed(1)} 公里，可先預覽商場路線。` : `~${(d / 1000).toFixed(1)} km from The Wai. Previewing indoors.`);
      },
      () => {
        locStatus.textContent = lang === 'tc' ? '未能取得 GPS 權限，請直接選擇出口或商舖。' : 'GPS unavailable. Pick an entrance or shop above.';
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });

  // Guide Modal
  const guideModal = document.getElementById('guide-modal');
  document.getElementById('btn-help').addEventListener('click', () => guideModal.classList.remove('hidden'));
  document.getElementById('guide-close').addEventListener('click', () => guideModal.classList.add('hidden'));

  for (const m of [fmModal, locModal, guideModal]) {
    m.addEventListener('click', (e) => {
      if (e.target === m) m.classList.add('hidden');
    });
  }
}

init().catch((err) => console.error('Init failed:', err));
