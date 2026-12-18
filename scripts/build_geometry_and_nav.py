import base64
import gc
import heapq
import json
import math
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

Image.MAX_IMAGE_PIXELS = None

BASE_DIR = Path(r"c:\Antigravity\New Course - OpenCode\the-wai-3d-map")
CACHE_DIR = BASE_DIR / "scripts" / "_cache"
DATA_DIR = BASE_DIR / "data"
SCRATCH_DIR = Path(r"C:\Users\garet\.gemini\antigravity\brain\e9269f8e-d691-4ac1-b863-34008bf92754\scratch")

CROP_X0, CROP_Y0, CROP_X1, CROP_Y1 = 1200, 2700, 10000, 8100
CROP_W = CROP_X1 - CROP_X0  # 8800
CROP_H = CROP_Y1 - CROP_Y0  # 5400

# 3D World Dimensions (local per-floor frame mapped 1:1 to cropped WebP)
WORLD_W = 110.0
WORLD_D = 67.5  # 110 * (5400 / 8800)

# Working resolution for clean vector extraction (1760 x 1080 = 5px per pixel)
VEC_W, VEC_H = 1760, 1080
VEC_SCALE = 5.0  # full-res px per vec px

# Navigation grid resolution (220 x 135 = 40px per cell -> ~0.5m per cell)
NAV_W, NAV_H = 220, 135
NAV_SCALE = 40.0  # full-res px per nav cell

# Floor stack vertical alignment transforms relative to L4 reference frame
# Computed from verified West/East lift alignment and footprint overlap
FLOOR_ALIGNMENT = {
    "L2": {"scale": 1.13, "dxPx": 620.0, "dyPx": 760.0, "y": 0.0, "explodeY": 0.0},
    "L3": {"scale": 1.09, "dxPx": -420.0, "dyPx": 640.0, "y": 7.5, "explodeY": 16.0},
    "L4": {"scale": 1.00, "dxPx": 0.0, "dyPx": 0.0, "y": 15.0, "explodeY": 32.0},
    "L5": {"scale": 1.02, "dxPx": 110.0, "dyPx": 295.0, "y": 22.5, "explodeY": 48.0},
}

# Verified CMS coordinate overrides for the 4 L2/L4 shops whose API pins fell outside the updated map
PIN_OVERRIDES = {
    # unit: (px, py, is_kiosk)
    ("L2", "237"): (4620.0, 4880.0, False),    # Muji (large unit between 236 & 238)
    ("L2", "220"): (7580.0, 4260.0, False),    # Circle K (east wing beside 219 & 221A)
    ("L2", "221B"): (7310.0, 4400.0, False),   # Mak's Noodle (adjacent to 221A)
    ("L2", "232"): (5880.0, 4450.0, False),    # Chuan (unit 232)
    ("L4", "423A"): (6150.0, 3420.0, False),   # Nail it! Tokyo (supermarket/north wing)
}

# Unpinned Atrium/Concourse Kiosks (0, 0 in official API) placed cleanly along their floor's Atrium Promenade
KIOSK_SLOTS = {
    "L2": [
        (4820.0, 4460.0),
        (5020.0, 4400.0),
        (5200.0, 4340.0),
        (4650.0, 4530.0),
    ],
    "L4": [
        (5600.0, 5020.0),
        (5780.0, 4940.0),
        (5960.0, 4860.0),
        (6140.0, 4780.0),
        (6320.0, 4700.0),
        (5480.0, 5140.0),
        (5680.0, 5100.0),
        (5880.0, 5020.0),
        (6080.0, 4940.0),
    ],
    "L5": [
        (5900.0, 5080.0),
        (6120.0, 4990.0),
    ],
}

# Verified non-shop landmarks & vertical connectors directly read from icons_L2..L5.png
LANDMARKS = [
    # L2
    {"id": "exit-b", "floor": "L2", "kind": "mtr", "nameEn": "Tai Wai Station Exit B (MTR)", "nameTc": "港鐵大圍站 B 出口", "px": 5144, "py": 4035, "defaultStart": True},
    {"id": "exit-c", "floor": "L2", "kind": "mtr", "nameEn": "Tai Wai Station Exit C (MTR)", "nameTc": "港鐵大圍站 C 出口", "px": 3267, "py": 5317},
    {"id": "atrium-l2", "floor": "L2", "kind": "atrium", "nameEn": "Central Atrium (L2)", "nameTc": "中庭 (L2)", "px": 4950, "py": 4450},
    {"id": "concierge-l2", "floor": "L2", "kind": "info", "nameEn": "Customer Care / Concierge", "nameTc": "顧客服務處", "px": 6876, "py": 3733},
    {"id": "pickup-l2", "floor": "L2", "kind": "transit", "nameEn": "Pick Up / Drop Off Zone", "nameTc": "上落客區", "px": 7550, "py": 3550},
    {"id": "pavilia-l2", "floor": "L2", "kind": "lobby", "nameEn": "The Pavilia Farm Lobby (L2)", "nameTc": "柏傲莊住客大堂 (L2)", "px": 3941, "py": 4488},
    {"id": "garden-2b", "floor": "L2", "kind": "garden", "nameEn": "Landscape Garden 2B", "nameTc": "園藝花園 2B", "px": 5749, "py": 5135},
    {"id": "bike-l2", "floor": "L2", "kind": "facility", "nameEn": "Indoor Bicycle Parking Access", "nameTc": "室內單車停車場入口", "px": 3745, "py": 6145},
    {"id": "wc-l2-w", "floor": "L2", "kind": "restroom", "nameEn": "Restrooms (L2 West)", "nameTc": "洗手間 (L2 西翼)", "px": 4433, "py": 5546},
    {"id": "wc-l2-e", "floor": "L2", "kind": "restroom", "nameEn": "Restrooms (L2 East)", "nameTc": "洗手間 (L2 東翼)", "px": 6411, "py": 4697},
    # L3
    {"id": "exit-h", "floor": "L3", "kind": "mtr", "nameEn": "Tai Wai Station Exit H (MTR)", "nameTc": "港鐵大圍站 H 出口", "px": 6150, "py": 3340},
    {"id": "garden-3a", "floor": "L3", "kind": "garden", "nameEn": "Landscape Garden 3A", "nameTc": "園藝花園 3A", "px": 3900, "py": 6900},
    {"id": "garden-3b", "floor": "L3", "kind": "garden", "nameEn": "Landscape Garden 3B", "nameTc": "園藝花園 3B", "px": 6149, "py": 6200},
    {"id": "garden-3c", "floor": "L3", "kind": "garden", "nameEn": "Landscape Garden 3C", "nameTc": "園藝花園 3C", "px": 8450, "py": 5050},
    {"id": "wc-l3-w", "floor": "L3", "kind": "restroom", "nameEn": "Restrooms (L3 South-West)", "nameTc": "洗手間 (L3 西南)", "px": 5285, "py": 6340},
    {"id": "wc-l3-e", "floor": "L3", "kind": "restroom", "nameEn": "Restrooms (L3 East)", "nameTc": "洗手間 (L3 東翼)", "px": 7120, "py": 5280},
    # L4
    {"id": "supermarket-l4", "floor": "L4", "kind": "anchor", "nameEn": "Market Place Supermarket (L4)", "nameTc": "Market Place 超級市場 (L4)", "px": 6450, "py": 3900},
    {"id": "garden-4a", "floor": "L4", "kind": "garden", "nameEn": "Landscape Garden 4A", "nameTc": "園藝花園 4A", "px": 3800, "py": 7050},
    {"id": "garden-4c", "floor": "L4", "kind": "garden", "nameEn": "Landscape Garden 4C", "nameTc": "園藝花園 4C", "px": 8600, "py": 3850},
    {"id": "wc-l4-w", "floor": "L4", "kind": "restroom", "nameEn": "Restrooms (L4 South-West)", "nameTc": "洗手間 (L4 西南)", "px": 4570, "py": 7060},
    {"id": "wc-l4-e", "floor": "L4", "kind": "restroom", "nameEn": "Restrooms (L4 East)", "nameTc": "洗手間 (L4 東翼)", "px": 8080, "py": 5110},
    # L5
    {"id": "cinema-l5", "floor": "L5", "kind": "anchor", "nameEn": "Emperor Cinemas Plus+ (L5)", "nameTc": "英皇戲院 Plus+ (L5)", "px": 7000, "py": 5400},
    {"id": "pavilia-l5", "floor": "L5", "kind": "lobby", "nameEn": "The Pavilia Farm Lobby (L5)", "nameTc": "柏傲莊住客大堂 (L5)", "px": 6300, "py": 5750},
    {"id": "wc-l5-w", "floor": "L5", "kind": "restroom", "nameEn": "Restrooms (L5 West)", "nameTc": "洗手間 (L5 西翼)", "px": 4450, "py": 6790},
    {"id": "wc-l5-m", "floor": "L5", "kind": "restroom", "nameEn": "Restrooms (L5 Central)", "nameTc": "洗手間 (L5 中庭)", "px": 5088, "py": 6458},
    {"id": "wc-l5-e", "floor": "L5", "kind": "restroom", "nameEn": "Restrooms (L5 Cinema)", "nameTc": "洗手間 (L5 戲院旁)", "px": 7890, "py": 5090},
]

# Verified vertical connectors (lifts & escalators) across L2-L5
VERTICAL_SHAFTS = [
    {
        "id": "lift-west",
        "kind": "lift",
        "nameEn": "West Lift Lobby",
        "nameTc": "西翼升降機大堂",
        "nodes": {"L2": (3829, 5050), "L3": (4582, 5962), "L4": (3997, 6675), "L5": (3922, 6357)},
    },
    {
        "id": "lift-east",
        "kind": "lift",
        "nameEn": "East Lift Lobby",
        "nameTc": "東翼升降機大堂",
        "nodes": {"L2": (7777, 3841), "L3": (8195, 3998), "L4": (8008, 4600), "L5": (7858, 4322)},
    },
    {
        "id": "lift-north",
        "kind": "lift",
        "nameEn": "North / Exit B-H Lift Lobby",
        "nameTc": "北翼 / B·H出口升降機",
        "nodes": {"L2": (5403, 3839), "L3": (7415, 3230), "L4": (6194, 3496), "L5": (6324, 3914)},
    },
    {
        "id": "esc-west",
        "kind": "escalator",
        "nameEn": "West Escalators",
        "nameTc": "西翼扶手電梯",
        "nodes": {"L2": (3180, 5603), "L3": (3944, 6090), "L4": (3616, 6797), "L5": (3686, 6515)},
    },
    {
        "id": "esc-center-w",
        "kind": "escalator",
        "nameEn": "Central-West Escalators (Exit B)",
        "nameTc": "中庭西側扶手電梯 (近B出口)",
        "nodes": {"L2": (4938, 4118), "L3": (4938, 5732), "L4": (4650, 6375)},
    },
    {
        "id": "esc-center-s",
        "kind": "escalator",
        "nameEn": "Central Atrium Escalators",
        "nameTc": "中庭主扶手電梯",
        "nodes": {"L2": (5556, 4158), "L3": (6452, 4904), "L4": (6216, 6059), "L5": (6075, 5839)},
    },
    {
        "id": "esc-east",
        "kind": "escalator",
        "nameEn": "East Wing Escalators",
        "nameTc": "東翼扶手電梯",
        "nodes": {"L2": (6991, 3667), "L3": (7462, 4370), "L4": (6992, 4700), "L5": (7028, 4591)},
    },
    {
        "id": "esc-exit-h",
        "kind": "escalator",
        "nameEn": "Exit H Footbridge Escalator",
        "nameTc": "H 出口天橋扶手電梯",
        "nodes": {"L2": (5403, 3839), "L3": (6528, 3299), "L4": (5881, 4225)},
    },
]


def px_to_local_world(px: float, py: float) -> tuple[float, float]:
    u = (px - CROP_X0) / CROP_W
    v = (py - CROP_Y0) / CROP_H
    return round((u - 0.5) * WORLD_W, 3), round((v - 0.5) * WORLD_D, 3)


def vec_to_local_world(vx: float, vy: float) -> list[float]:
    px = CROP_X0 + vx * VEC_SCALE
    py = CROP_Y0 + vy * VEC_SCALE
    wx, wz = px_to_local_world(px, py)
    return [wx, wz]


def contour_to_poly(cnt, eps: float) -> list[list[float]]:
    approx = cv2.approxPolyDP(cnt, eps, True)
    pts = [vec_to_local_world(float(p[0][0]), float(p[0][1])) for p in approx]
    # Remove duplicate consecutive vertices
    cleaned = []
    for p in pts:
        if not cleaned or abs(p[0] - cleaned[-1][0]) > 1e-3 or abs(p[1] - cleaned[-1][1]) > 1e-3:
            cleaned.append(p)
    return cleaned


def categorize_shop(shop: dict) -> str:
    if shop["type"] == "dining":
        return "dining"
    cats = " ".join(shop.get("categoriesEn", [])).lower()
    name = shop.get("nameEn", "").lower()
    if any(k in cats or k in name for k in ["cinema", "entertain", "eslite", "book", "toy", "game", "planet j"]):
        return "entertainment"
    if any(k in cats or k in name for k in ["supermarket", "market place", "convenience", "circle k", "grocery"]):
        return "supermarket"
    if any(k in cats or k in name for k in ["fashion", "apparel", "shoe", "bag", "jewel", "watch", "accessor", "uniqlo", "muji", "agn"]):
        return "fashion"
    if any(k in cats or k in name for k in ["sport", "athletic", "adidas", "puma", "asics", "fila", "nike", "outdoor"]):
        return "sports"
    if any(k in cats or k in name for k in ["beauty", "cosmetic", "skin", "personal care", "mannings", "watsons", "sa sa", "matsumoto", "health"]):
        return "beauty"
    if any(k in cats or k in name for k in ["electronic", "telecom", "csl", "3supreme", "fortress", "camera", "tech"]):
        return "tech"
    if any(k in cats or k in name for k in ["bank", "clinic", "dental", "medical", "massage", "hair", "salon", "service", "optical"]):
        return "services"
    return "lifestyle"


def extract_floor_data(fl: str):
    print(f"Processing {fl}...")
    im = Image.open(CACHE_DIR / f"{fl}.png").crop((CROP_X0, CROP_Y0, CROP_X1, CROP_Y1))
    im_vec = im.resize((VEC_W, VEC_H), Image.Resampling.NEAREST).convert("RGBA")
    del im
    gc.collect()

    arr = np.array(im_vec)
    del im_vec
    r = arr[:, :, 0].astype(np.int16)
    g = arr[:, :, 1].astype(np.int16)
    b = arr[:, :, 2].astype(np.int16)
    a = arr[:, :, 3].astype(np.int16)

    # 1. Building solid footprint mask (alpha > 235 excludes exterior drop shadow)
    solid = ((a > 235) & ((r < 252) | (g < 252) | (b < 252))).astype(np.uint8)
    solid = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))

    # 2. Garden terraces: warm lime-green rgb(216, 224, 168)
    garden = ((a > 220) & (g > r + 4) & (r > 175) & (b < 205) & (g > 185)).astype(np.uint8)
    garden = cv2.morphologyEx(garden, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    garden = cv2.morphologyEx(garden, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))

    # 3. Shop units ONLY: rgb(128,192,200) & anchor rgb(8,136,144) — exclude rgb(176,208,216) outer slab bevel rim (r >= 162)!
    shop_px_raw = ((a > 230) & (r < 162) & ((b - r) > 18) & ((g - r) > 12) & (garden == 0)).astype(np.uint8)
    shop_px = cv2.morphologyEx(shop_px_raw, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))

    # 4. Atrium voids (medium grey ~rgb(120..205) inside building, excluding shadows/text)
    grey_void = (
        (a > 220)
        & (r > 115) & (r < 212)
        & (g > 115) & (g < 212)
        & (b > 115) & (b < 212)
        & (np.abs(r - b) < 16)
        & (np.abs(g - r) < 16)
    ).astype(np.uint8)
    # Keep only sizable atrium void regions (not tiny corridor icons/text)
    num_gv, lab_gv, st_gv, _ = cv2.connectedComponentsWithStats(grey_void)
    atrium_void = np.zeros_like(grey_void)
    for i in range(1, num_gv):
        if st_gv[i, cv2.CC_STAT_AREA] > 650:
            atrium_void[lab_gv == i] = 1
    atrium_void = cv2.morphologyEx(atrium_void, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))

    # Exclude atrium voids from solid slab so slabs get genuine atrium cutout holes!
    slab_mask = (solid & (atrium_void == 0)).astype(np.uint8)
    contours, hierarchy = cv2.findContours(slab_mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    slabs = []
    if hierarchy is not None:
        hier = hierarchy[0]
        for idx, cnt in enumerate(contours):
            parent = hier[idx][3]
            if parent == -1 and cv2.contourArea(cnt) > 1600:
                outer = contour_to_poly(cnt, 2.2)
                holes = []
                child = hier[idx][2]
                while child != -1:
                    if cv2.contourArea(contours[child]) > 350:
                        holes.append(contour_to_poly(contours[child], 1.8))
                    child = hier[child][0]
                if len(outer) >= 3:
                    slabs.append({"outer": outer, "holes": holes})

    # Extract garden polygons
    g_cnts, _ = cv2.findContours(garden, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    gardens = []
    for cnt in g_cnts:
        if cv2.contourArea(cnt) > 500:
            poly = contour_to_poly(cnt, 2.2)
            if len(poly) >= 3:
                gardens.append(poly)

    # Extract individual shop unit polygons (fill tiny internal text holes, ignore tiny artifacts)
    u_cnts, u_hier = cv2.findContours(shop_px, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    units = []
    unit_contours_vec = []
    for uid, cnt in enumerate(u_cnts):
        area = cv2.contourArea(cnt)
        if area < 300:
            continue
        poly = contour_to_poly(cnt, 1.5)
        if len(poly) < 3:
            continue
        M = cv2.moments(cnt)
        cx = (M["m10"] / M["m00"]) if M["m00"] > 0 else float(cnt[0][0][0])
        cy = (M["m01"] / M["m00"]) if M["m00"] > 0 else float(cnt[0][0][1])
        wx, wz = vec_to_local_world(cx, cy)
        # Detect if dark-teal anchor unit (Supermarket/Cinema)
        sample_mask = np.zeros((VEC_H, VEC_W), dtype=np.uint8)
        cv2.drawContours(sample_mask, [cnt], -1, 1, -1)
        mean_r = float(r[sample_mask == 1].mean())
        is_anchor = (area > 12000) or (mean_r < 60 and area > 3500)
        unit_id = f"{fl}-u{len(units)}"
        units.append({
            "id": unit_id,
            "poly": poly,
            "cx": wx,
            "cz": wz,
            "area": round(float(area), 1),
            "anchor": bool(is_anchor),
            "shopIds": [],
        })
        unit_contours_vec.append((unit_id, cnt))

    # Build walkable corridor mask at 1760x1080 then downsample cleanly to 220x135
    # Walkable = inside building solid slab AND NOT shop unit AND NOT atrium void
    shop_dilated = cv2.dilate(shop_px, np.ones((3, 3), np.uint8), iterations=1)
    walk_vec = ((solid == 1) & (shop_dilated == 0) & (atrium_void == 0)).astype(np.float32)

    # Downsample 8x8 blocks to NAV_W x NAV_H (220 x 135)
    walk_blocks = walk_vec.reshape(NAV_H, 8, NAV_W, 8).mean(axis=(1, 3))
    walk_grid = (walk_blocks >= 0.30).astype(np.uint8)

    # Clean isolated pockets: keep main floor concourse (>= 50 cells) & Exit H island (>= 50 cells)
    num_w, lab_w, st_w, _ = cv2.connectedComponentsWithStats(walk_grid, connectivity=8)
    cleaned_walk = np.zeros_like(walk_grid)
    for i in range(1, num_w):
        if st_w[i, cv2.CC_STAT_AREA] >= 50:
            cleaned_walk[lab_w == i] = 1
    walk_grid = cleaned_walk

    # Compute distance transform (wall clearance) on walkable cells
    dist_map = cv2.distanceTransform(walk_grid, cv2.DIST_L2, 3)

    del arr, r, g, b, a, solid, garden, shop_px, shop_dilated, walk_vec, walk_blocks
    gc.collect()

    print(f"  {fl}: slabs={len(slabs)}, gardens={len(gardens)}, units={len(units)}, walkable_cells={int(walk_grid.sum())}")
    return {
        "slabs": slabs,
        "gardens": gardens,
        "units": units,
        "unit_contours_vec": unit_contours_vec,
        "walk_grid": walk_grid,
        "dist_map": dist_map,
    }


def px_to_nav(px: float, py: float) -> tuple[int, int]:
    gx = int(round((px - CROP_X0) / NAV_SCALE - 0.5))
    gy = int(round((py - CROP_Y0) / NAV_SCALE - 0.5))
    return max(0, min(NAV_W - 1, gx)), max(0, min(NAV_H - 1, gy))


def nav_to_local_world(gx: int, gy: int) -> tuple[float, float]:
    px = CROP_X0 + (gx + 0.5) * NAV_SCALE
    py = CROP_Y0 + (gy + 0.5) * NAV_SCALE
    return px_to_local_world(px, py)


def snap_to_walkable(walk_grid: np.ndarray, gx: int, gy: int, max_r: int = 18) -> tuple[int, int] | None:
    if walk_grid[gy, gx] == 1:
        return gx, gy
    best = None
    best_d2 = 1e9
    for r in range(1, max_r + 1):
        y0, y1 = max(0, gy - r), min(NAV_H - 1, gy + r)
        x0, x1 = max(0, gx - r), min(NAV_W - 1, gx + r)
        for yy in range(y0, y1 + 1):
            for xx in range(x0, x1 + 1):
                if walk_grid[yy, xx] == 1:
                    d2 = (xx - gx) ** 2 + (yy - gy) ** 2
                    if d2 < best_d2:
                        best_d2 = d2
                        best = (xx, yy)
        if best is not None and best_d2 <= r * r:
            break
    return best


def run_bfs_reachability(walk_grids: dict, connectors: list[dict], targets: list[tuple[str, int, int]]) -> set[tuple[str, int, int]]:
    # Build adjacency between floors via connectors
    portal_adj = {}
    for sh in connectors:
        pts = list(sh["navNodes"].items())  # (floor, [gx, gy])
        for i in range(len(pts)):
            f1, c1 = pts[i]
            k1 = (f1, c1[0], c1[1])
            portal_adj.setdefault(k1, [])
            for j in range(len(pts)):
                if i != j:
                    f2, c2 = pts[j]
                    portal_adj[k1].append((f2, c2[0], c2[1]))

    start = None
    for lm in LANDMARKS:
        if lm.get("defaultStart"):
            gx, gy = px_to_nav(lm["px"], lm["py"])
            sn = snap_to_walkable(walk_grids[lm["floor"]], gx, gy)
            start = (lm["floor"], sn[0], sn[1])
            break

    visited = {start}
    q = [start]
    head = 0
    while head < len(q):
        fl, x, y = q[head]
        head += 1
        wg = walk_grids[fl]
        for dx, dy in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < NAV_W and 0 <= ny < NAV_H and wg[ny, nx] == 1:
                st = (fl, nx, ny)
                if st not in visited:
                    visited.add(st)
                    q.append(st)
        for nxt in portal_adj.get((fl, x, y), []):
            if nxt not in visited:
                visited.add(nxt)
                q.append(nxt)
    return visited


def astar_sample(walk_grids: dict, dist_maps: dict, connectors: list[dict], start_node: tuple[str, int, int], end_node: tuple[str, int, int]):
    portal_adj = {}
    for sh in connectors:
        pts = list(sh["navNodes"].items())
        for i in range(len(pts)):
            f1, c1 = pts[i]
            k1 = (f1, c1[0], c1[1])
            portal_adj.setdefault(k1, [])
            for j in range(len(pts)):
                if i != j:
                    f2, c2 = pts[j]
                    portal_adj[k1].append((f2, c2[0], c2[1]))

    def h(node):
        fl, x, y = node
        efl, ex, ey = end_node
        fl_diff = abs(int(fl[1]) - int(efl[1])) * 18.0
        return math.hypot(x - ex, y - ey) + fl_diff

    pq = [(h(start_node), 0.0, start_node)]
    came = {}
    g_score = {start_node: 0.0}
    while pq:
        _, cur_g, cur = heapq.heappop(pq)
        if cur == end_node:
            path = [cur]
            while cur in came:
                cur = came[cur]
                path.append(cur)
            return list(reversed(path))
        if cur_g > g_score.get(cur, 1e9):
            continue
        fl, x, y = cur
        wg = walk_grids[fl]
        dm = dist_maps[fl]
        for dx, dy in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < NAV_W and 0 <= ny < NAV_H and wg[ny, nx] == 1:
                step = 1.414 if (dx != 0 and dy != 0) else 1.0
                # Center-corridor preference
                clr = float(dm[ny, nx])
                wall_pen = 0.65 if clr < 1.3 else (0.15 if clr < 2.2 else 0.0)
                ng = cur_g + step + wall_pen
                nxt = (fl, nx, ny)
                if ng < g_score.get(nxt, 1e9):
                    g_score[nxt] = ng
                    came[nxt] = cur
                    heapq.heappush(pq, (ng + h(nxt), ng, nxt))
        for nxt in portal_adj.get(cur, []):
            ng = cur_g + 16.0
            if ng < g_score.get(nxt, 1e9):
                g_score[nxt] = ng
                came[nxt] = cur
                heapq.heappush(pq, (ng + h(nxt), ng, nxt))
    return []


def main():
    raw = json.loads((DATA_DIR / "shops_raw.json").read_text(encoding="utf-8"))
    shops_raw = raw["shops"]

    floor_results = {}
    for fl in ("L2", "L3", "L4", "L5"):
        floor_results[fl] = extract_floor_data(fl)

    # Clean category labels (strip trailing "(0)" filter counts from website HTML)
    import re as _re
    def clean_cat(lst):
        return [_re.sub(r"\s*\(\d+\)\s*$", "", c).strip() for c in lst if c]
    kiosk_idx = {"L2": 0, "L3": 0, "L4": 0, "L5": 0}
    clean_shops = []

    for s in shops_raw:
        fl = s["floor"]
        if fl not in floor_results:
            continue
        px, py = s["px"], s["py"]
        is_kiosk = "kiosk" in s["unit"].lower()

        override = PIN_OVERRIDES.get((fl, s["unit"]))
        if override:
            px, py, is_kiosk = override
        elif px <= 0 or py <= 0:
            slots = KIOSK_SLOTS.get(fl, [(5500.0, 5000.0)])
            idx = kiosk_idx[fl]
            px, py = slots[idx % len(slots)]
            kiosk_idx[fl] += 1
            is_kiosk = True

        vx = (px - CROP_X0) / VEC_SCALE
        vy = (py - CROP_Y0) / VEC_SCALE
        wx, wz = px_to_local_world(px, py)

        # Match to extracted 3D unit polygon
        unit_poly_id = None
        if not is_kiosk:
            best_dist = 1e9
            for uid, cnt in floor_results[fl]["unit_contours_vec"]:
                d = cv2.pointPolygonTest(cnt, (vx, vy), True)
                if d >= 0:
                    unit_poly_id = uid
                    break
                elif -d < best_dist and -d < 12.0:  # within ~60 full px
                    best_dist = -d
                    unit_poly_id = uid

            if unit_poly_id:
                for u in floor_results[fl]["units"]:
                    if u["id"] == unit_poly_id:
                        u["shopIds"].append(s["id"])
                        break

        gx, gy = px_to_nav(px, py)
        snapped = snap_to_walkable(floor_results[fl]["walk_grid"], gx, gy, max_r=22)
        if snapped is None:
            print(f"WARNING: could not snap shop {s['nameEn']} ({fl}, {s['unit']}) at ({gx},{gy})")
            snapped = (gx, gy)

        clean_shops.append({
            "id": s["id"],
            "nameEn": s["nameEn"],
            "nameTc": s["nameTc"],
            "unit": s["unit"],
            "floor": fl,
            "type": s["type"],
            "categoryGroup": categorize_shop(s),
            "categoriesEn": clean_cat(s["categoriesEn"]),
            "categoriesTc": clean_cat(s["categoriesTc"]),
            "time": s["time"],
            "tel": s["tel"],
            "petFriendly": s["petFriendly"],
            "mtrPoints": s["mtrPoints"],
            "photoUrl": s["photoUrl"],
            "isKiosk": is_kiosk,
            "wx": wx,
            "wz": wz,
            "unitPolyId": unit_poly_id,
            "navCell": [snapped[0], snapped[1]],
        })

    # Process landmarks & vertical connectors onto walkable cells
    clean_landmarks = []
    for lm in LANDMARKS:
        fl = lm["floor"]
        wx, wz = px_to_local_world(lm["px"], lm["py"])
        gx, gy = px_to_nav(lm["px"], lm["py"])
        sn = snap_to_walkable(floor_results[fl]["walk_grid"], gx, gy, max_r=22)
        if sn is None:
            print(f"WARNING: landmark {lm['id']} not snapped!")
            sn = (gx, gy)
        clean_landmarks.append({
            **{k: v for k, v in lm.items() if k not in ("px", "py")},
            "wx": wx,
            "wz": wz,
            "navCell": [sn[0], sn[1]],
        })

    clean_connectors = []
    for sh in VERTICAL_SHAFTS:
        nav_nodes = {}
        world_nodes = {}
        for fl, (px, py) in sh["nodes"].items():
            wx, wz = px_to_local_world(px, py)
            gx, gy = px_to_nav(px, py)
            sn = snap_to_walkable(floor_results[fl]["walk_grid"], gx, gy, max_r=22)
            if sn is None:
                print(f"WARNING: connector {sh['id']} on {fl} not snapped!")
                sn = (gx, gy)
            nav_nodes[fl] = [sn[0], sn[1]]
            world_nodes[fl] = [wx, wz]
        clean_connectors.append({
            "id": sh["id"],
            "kind": sh["kind"],
            "nameEn": sh["nameEn"],
            "nameTc": sh["nameTc"],
            "navNodes": nav_nodes,
            "worldNodes": world_nodes,
        })

    # Verify 100% BFS reachability from Exit B (L2) to ALL 167 shops!
    walk_grids = {fl: floor_results[fl]["walk_grid"] for fl in ("L2", "L3", "L4", "L5")}
    dist_maps = {fl: floor_results[fl]["dist_map"] for fl in ("L2", "L3", "L4", "L5")}
    visited = run_bfs_reachability(walk_grids, clean_connectors, [])
    unreachable = [s for s in clean_shops if (s["floor"], s["navCell"][0], s["navCell"][1]) not in visited]
    print(f"BFS Reachability from MTR Exit B (L2): {len(clean_shops) - len(unreachable)} / {len(clean_shops)} shops reachable!")
    if unreachable:
        for u in unreachable:
            print("  UNREACHABLE:", u["floor"], u["unit"], u["nameEn"], u["navCell"])

    # Export data/shops.json
    shops_out = {
        "total": len(clean_shops),
        "floors": ["L2", "L3", "L4", "L5"],
        "shops": clean_shops,
    }
    (DATA_DIR / "shops.json").write_text(json.dumps(shops_out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Export data/mall_geometry.json
    geom_floors = {}
    for fl in ("L2", "L3", "L4", "L5"):
        tf = FLOOR_ALIGNMENT[fl]
        ox = (tf["dxPx"] / CROP_W) * WORLD_W
        oz = (tf["dyPx"] / CROP_H) * WORLD_D
        geom_floors[fl] = {
            "y": tf["y"],
            "explodeY": tf["explodeY"],
            "align": {"scale": tf["scale"], "offsetX": round(ox, 3), "offsetZ": round(oz, 3)},
            "slabs": floor_results[fl]["slabs"],
            "gardens": floor_results[fl]["gardens"],
            "units": floor_results[fl]["units"],
        }

    geom_out = {
        "worldW": WORLD_W,
        "worldD": WORLD_D,
        "floors": geom_floors,
        "landmarks": clean_landmarks,
        "connectors": clean_connectors,
    }
    geom_path = DATA_DIR / "mall_geometry.json"
    geom_path.write_text(json.dumps(geom_out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Export compact data/nav_graph.json (base64 packed walk bitmap + quantized clearance)
    nav_floors = {}
    for fl in ("L2", "L3", "L4", "L5"):
        wg_bytes = np.packbits(walk_grids[fl].flatten()).tobytes()
        # Clearance level 0..3 (2 bits packed or hex string)
        dm_q = np.clip(np.round(dist_maps[fl]), 0, 9).astype(np.uint8).flatten().tolist()
        nav_floors[fl] = {
            "walkB64": base64.b64encode(wg_bytes).decode("ascii"),
            "clrHex": "".join(str(v) for v in dm_q),
        }
    nav_out = {
        "w": NAV_W,
        "h": NAV_H,
        "worldW": WORLD_W,
        "worldD": WORLD_D,
        "floors": nav_floors,
        "connectors": clean_connectors,
        "landmarks": clean_landmarks,
    }
    nav_path = DATA_DIR / "nav_graph.json"
    nav_path.write_text(json.dumps(nav_out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(
        f"Sizes: shops.json={ (DATA_DIR / 'shops.json').stat().st_size // 1024 } KB, "
        f"mall_geometry.json={ geom_path.stat().st_size // 1024 } KB, "
        f"nav_graph.json={ nav_path.stat().st_size // 1024 } KB"
    )

    # Render verification plot with 3 sample A* routes!
    def find_shop(kw):
        for s in clean_shops:
            if kw.lower() in s["nameEn"].lower():
                return s
        return clean_shops[0]

    exit_b = next(l for l in clean_landmarks if l["id"] == "exit-b")
    s_mkt = find_shop("Market Place")
    s_cin = find_shop("Emperor Cinemas")
    s_3c = find_shop("3COINS")
    s_muji = find_shop("Muji")

    p1 = astar_sample(walk_grids, dist_maps, clean_connectors,
                      (exit_b["floor"], exit_b["navCell"][0], exit_b["navCell"][1]),
                      (s_mkt["floor"], s_mkt["navCell"][0], s_mkt["navCell"][1]))
    p2 = astar_sample(walk_grids, dist_maps, clean_connectors,
                      (exit_b["floor"], exit_b["navCell"][0], exit_b["navCell"][1]),
                      (s_cin["floor"], s_cin["navCell"][0], s_cin["navCell"][1]))
    p3 = astar_sample(walk_grids, dist_maps, clean_connectors,
                      (s_muji["floor"], s_muji["navCell"][0], s_muji["navCell"][1]),
                      (s_3c["floor"], s_3c["navCell"][0], s_3c["navCell"][1]))
    print(f"Sample A* paths: ExitB->MarketPlace={len(p1)} steps, ExitB->Cinema={len(p2)} steps, Muji->3COINS={len(p3)} steps")

    # Draw 2x2 verification mosaic
    tile_w, tile_h = 880, 540
    mosaic = Image.new("RGB", (tile_w * 2, tile_h * 2), (245, 245, 245))
    paths_by_color = [(p1, (220, 30, 30)), (p2, (20, 90, 230)), (p3, (20, 150, 60))]

    for idx, fl in enumerate(("L2", "L3", "L4", "L5")):
        ox = (idx % 2) * tile_w
        oy = (idx // 2) * tile_h
        webp_im = Image.open(BASE_DIR / "maps" / f"{fl}.webp").resize((tile_w, tile_h), Image.Resampling.BILINEAR).convert("RGBA")
        bg = Image.new("RGBA", (tile_w, tile_h), (255, 255, 255, 255))
        vis = Image.alpha_composite(bg, webp_im).convert("RGB")
        draw = ImageDraw.Draw(vis, "RGBA")

        # Tint walkable cells lightly green
        wg = walk_grids[fl]
        for gy in range(NAV_H):
            for gx in range(NAV_W):
                if wg[gy, gx] == 1:
                    rx0 = gx * 4
                    ry0 = gy * 4
                    draw.rectangle([rx0, ry0, rx0 + 3, ry0 + 3], fill=(40, 190, 120, 45))

        # Draw A* paths on this floor
        for path, col in paths_by_color:
            seg = [(x * 4 + 2, y * 4 + 2) for (pfl, x, y) in path if pfl == fl]
            if len(seg) >= 2:
                # Split jumps across portals
                cur = [seg[0]]
                for pt in seg[1:]:
                    if math.hypot(pt[0] - cur[-1][0], pt[1] - cur[-1][1]) < 24:
                        cur.append(pt)
                    else:
                        if len(cur) >= 2:
                            draw.line(cur, fill=col, width=4)
                        cur = [pt]
                if len(cur) >= 2:
                    draw.line(cur, fill=col, width=4)

        # Draw connector dots
        for sh in clean_connectors:
            if fl in sh["navNodes"]:
                gx, gy = sh["navNodes"][fl]
                cx, cy = gx * 4 + 2, gy * 4 + 2
                c = (255, 140, 0) if sh["kind"] == "escalator" else (140, 30, 220)
                draw.ellipse([cx - 5, cy - 5, cx + 5, cy + 5], fill=c, outline=(255, 255, 255))

        draw.rectangle([10, 10, 240, 34], fill=(20, 30, 40, 220))
        draw.text((16, 15), f"{fl} | units={len(floor_results[fl]['units'])}", fill=(255, 255, 255))
        mosaic.paste(vis, (ox, oy))

    verify_path = SCRATCH_DIR / "verify_geometry.png"
    mosaic.save(verify_path)
    print(f"Saved {verify_path}")


if __name__ == "__main__":
    main()
