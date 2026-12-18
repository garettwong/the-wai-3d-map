import concurrent.futures
import io
import json
import math
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance
from shapely.geometry import LineString, Point, Polygon

BASE_DIR = Path(r"c:\Antigravity\New Course - OpenCode\the-wai-3d-map")
DATA_DIR = BASE_DIR / "data"
TEX_DIR = BASE_DIR / "textures"
PHOTO_CACHE = BASE_DIR / "scripts" / "_photo_cache"

TEX_DIR.mkdir(parents=True, exist_ok=True)
PHOTO_CACHE.mkdir(parents=True, exist_ok=True)

ATLAS_W = 2048
ATLAS_H = 2048
COLS = 8
ROWS = 11
SLOT_W = 256  # 8 * 256 = 2048
SLOT_H = 186  # 11 * 186 = 2046 (fits inside 2048)
PER_ATLAS = COLS * ROWS  # 88

NAV_W, NAV_H = 220, 135
WORLD_W, WORLD_D = 110.0, 67.5


def download_one(shop: dict) -> tuple[str, bool]:
    sid = shop["id"]
    url = shop.get("photoUrl") or ""
    cache_path = PHOTO_CACHE / f"{sid}.webp"
    if cache_path.exists() and cache_path.stat().st_size > 500:
        return sid, True
    if not url:
        return sid, False

    for attempt in range(2):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                    "Accept": "image/webp,image/png,image/jpeg,*/*;q=0.8",
                },
            )
            with urllib.request.urlopen(req, timeout=25) as r:
                raw = r.read()
            im = Image.open(io.BytesIO(raw)).convert("RGB")
            # Center-crop to SLOT_W : SLOT_H aspect ratio
            target_ratio = SLOT_W / SLOT_H
            cur_ratio = im.width / im.height
            if cur_ratio > target_ratio:
                new_w = int(round(im.height * target_ratio))
                x0 = (im.width - new_w) // 2
                im = im.crop((x0, 0, x0 + new_w, im.height))
            else:
                new_h = int(round(im.width / target_ratio))
                y0 = (im.height - new_h) // 2
                im = im.crop((0, y0, im.width, y0 + new_h))
            im = im.resize((SLOT_W, SLOT_H), Image.Resampling.LANCZOS)
            # Subtle brightness & contrast boost so lit storefronts look vibrant inside 3D mall
            im = ImageEnhance.Brightness(im).enhance(1.06)
            im = ImageEnhance.Contrast(im).enhance(1.08)
            im.save(cache_path, "WEBP", quality=86)
            return sid, True
        except Exception:
            continue
    return sid, False


def make_fallback_tile() -> Image.Image:
    im = Image.new("RGB", (SLOT_W, SLOT_H), (234, 228, 218))
    d = ImageDraw.Draw(im)
    d.rectangle([10, 10, SLOT_W - 10, SLOT_H - 10], fill=(42, 48, 54), outline=(200, 180, 150), width=3)
    d.rectangle([22, 42, SLOT_W - 22, SLOT_H - 20], fill=(246, 241, 232))
    d.rectangle([30, 52, SLOT_W - 30, SLOT_H - 28], fill=(224, 216, 202))
    return im


def nav_to_local_world(gx: int, gy: int) -> tuple[float, float]:
    u = (gx + 0.5) / NAV_W
    v = (gy + 0.5) / NAV_H
    return (u - 0.5) * WORLD_W, (v - 0.5) * WORLD_D


def compute_facades(shops: list[dict], geom: dict):
    unit_map = {}
    for fl, fdata in geom["floors"].items():
        for u in fdata["units"]:
            unit_map[u["id"]] = u

    placed_by_floor = {"L2": [], "L3": [], "L4": [], "L5": []}

    for s in shops:
        fl = s["floor"]
        cwx, cwz = nav_to_local_world(s["navCell"][0], s["navCell"][1])
        unit = unit_map.get(s.get("unitPolyId") or "")

        if s.get("isKiosk") or not unit or len(unit["poly"]) < 3:
            dx = cwx - s["wx"]
            dz = cwz - s["wz"]
            ln = math.hypot(dx, dz)
            if ln < 0.05:
                dx, dz = 0.0, 1.0
            else:
                dx, dz = dx / ln, dz / ln
            fx, fz = s["wx"] + dx * 0.12, s["wz"] + dz * 0.12
            width = 2.1 if s.get("isKiosk") else 3.4
        else:
            poly = Polygon(unit["poly"])
            if not poly.is_valid:
                poly = poly.buffer(0)
            corridor_pt = Point(cwx, cwz)
            # Closest point on unit perimeter facing the walkable corridor
            ext = poly.exterior
            proj_dist = ext.project(corridor_pt)
            wall_pt = ext.interpolate(proj_dist)
            fx, fz = float(wall_pt.x), float(wall_pt.y)

            dx = cwx - fx
            dz = cwz - fz
            ln = math.hypot(dx, dz)
            if ln < 0.05:
                # Fallback from shop center toward corridor
                dx = cwx - s["wx"]
                dz = cwz - s["wz"]
                ln = math.hypot(dx, dz) or 1.0
            dx /= ln
            dz /= ln

            # Nudge 0.16m outward into corridor so storefront never z-fights plaster wall
            fx += dx * 0.16
            fz += dz * 0.16

            # Width proportional to unit area (clamped)
            area = float(unit.get("area") or 1000)
            if unit.get("anchor"):
                width = min(10.5, max(5.5, math.sqrt(area) * 0.075))
            else:
                width = min(5.4, max(2.8, math.sqrt(area) * 0.072))

        # Prevent overlap with already placed storefronts on same floor
        tx, tz = -dz, dx  # wall tangent
        for step in range(8):
            conflict = False
            for ox, oz in placed_by_floor[fl]:
                if math.hypot(fx - ox, fz - oz) < 2.2:
                    conflict = True
                    break
            if not conflict:
                break
            shift = ((step // 2) + 1) * 1.4 * (1 if step % 2 == 0 else -1)
            fx += tx * shift * 0.45
            fz += tz * shift * 0.45

        placed_by_floor[fl].append((fx, fz))
        s["facadeX"] = round(fx, 3)
        s["facadeZ"] = round(fz, 3)
        s["facadeYaw"] = round(math.atan2(dx, dz), 4)
        s["facadeWidth"] = round(width, 2)


def main():
    shops_path = DATA_DIR / "shops.json"
    geom_path = DATA_DIR / "mall_geometry.json"
    shops_doc = json.loads(shops_path.read_text(encoding="utf-8"))
    geom_doc = json.loads(geom_path.read_text(encoding="utf-8"))
    shops = shops_doc["shops"]

    print(f"Downloading {len(shops)} real storefront photos (12 workers)...")
    ok_map = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        for sid, ok in ex.map(download_one, shops):
            ok_map[sid] = ok

    ok_count = sum(1 for v in ok_map.values() if v)
    print(f"Downloaded/cached real photos: {ok_count} / {len(shops)}")

    fallback_tile = make_fallback_tile()
    atlases = [
        Image.new("RGB", (ATLAS_W, ATLAS_H), (240, 236, 228)),
        Image.new("RGB", (ATLAS_W, ATLAS_H), (240, 236, 228)),
    ]

    for idx, s in enumerate(shops):
        atlas_idx = idx // PER_ATLAS
        slot = idx % PER_ATLAS
        col = slot % COLS
        row = slot // COLS
        cache_file = PHOTO_CACHE / f"{s['id']}.webp"
        if ok_map.get(s["id"]) and cache_file.exists():
            tile = Image.open(cache_file).convert("RGB")
        else:
            tile = fallback_tile
        atlases[atlas_idx].paste(tile, (col * SLOT_W, row * SLOT_H))

        s["atlasIndex"] = atlas_idx
        s["atlasCol"] = col
        s["atlasRow"] = row

    # Place fallback tile into last slot of atlas 1
    atlases[1].paste(fallback_tile, (7 * SLOT_W, 10 * SLOT_H))

    for ai, im in enumerate(atlases):
        out_p = TEX_DIR / f"shopfronts_{ai}.webp"
        im.save(out_p, "WEBP", quality=82, method=4)
        print(f"Saved {out_p} ({out_p.stat().st_size // 1024} KB)")

    compute_facades(shops, geom_doc)
    shops_doc["atlas"] = {
        "width": ATLAS_W,
        "height": ATLAS_H,
        "cols": COLS,
        "rows": ROWS,
        "slotW": SLOT_W,
        "slotH": SLOT_H,
    }
    shops_path.write_text(json.dumps(shops_doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Updated {shops_path} with atlas coordinates & corridor-facing facades.")


if __name__ == "__main__":
    main()
