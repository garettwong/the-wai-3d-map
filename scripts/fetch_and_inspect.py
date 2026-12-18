import gc
import html as html_lib
import io
import json
import os
import re
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

Image.MAX_IMAGE_PIXELS = None

BASE_DIR = Path(r"c:\Antigravity\New Course - OpenCode\the-wai-3d-map")
CACHE_DIR = BASE_DIR / "scripts" / "_cache"
MAPS_DIR = BASE_DIR / "maps"
DATA_DIR = BASE_DIR / "data"
PHOTOS_DIR = BASE_DIR / "photos"
SCRATCH_DIR = Path(r"C:\Users\garet\.gemini\antigravity\brain\e9269f8e-d691-4ac1-b863-34008bf92754\scratch")

for d in (CACHE_DIR, MAPS_DIR, DATA_DIR, PHOTOS_DIR, SCRATCH_DIR):
    d.mkdir(parents=True, exist_ok=True)

BLUEPRINTS = {
    "L2": "https://www.thewaimall.com/v3/assets/bltb9af3cfad7c182d5/blt5618646c27480409/64b600899228cda7f77fe7f8/L2.png",
    "L3": "https://www.thewaimall.com/v3/assets/bltb9af3cfad7c182d5/blt8a6feb42252b959a/6ac5bd98e7a20e5c0b34be95/3.map_L3_new.png",
    "L4": "https://www.thewaimall.com/v3/assets/bltb9af3cfad7c182d5/blt00119728c7b1ec99/6a30bd67ec6a5e3cff77c3f7/3.map_L4_new.png",
    "L5": "https://www.thewaimall.com/v3/assets/bltb9af3cfad7c182d5/blt5c0e7cb2dc6863f0/6a38d75ba6ac482121a443c1/thewai_map_L5_aw06_new.png",
}

FLOOR_ID_MAP = {
    "blte4a7da5489099169": "L2",
    "blte8af58b7c698c938": "L3",
    "blt0adaadfb0ca99b3e": "L4",
    "blt917e99fa8b609f90": "L5",
}

CROP_BOX = (1200, 2700, 10000, 8100)  # (left, top, right, bottom) -> 8800 x 5400

PHOTOS = {
    "mall_atrium.webp": "https://www.thewaimall.com/v3/assets/bltb9af3cfad7c182d5/blta1e29a293698b839/6654b7fae4294949e5a779de/HIM05538_(1).jpg",
    "mall_banner.webp": "https://www.thewaimall.com/v3/assets/bltb9af3cfad7c182d5/blt7e889ab35c43cc31/6656ee96e4a732744d977c78/HIM05497-Edit_(3)_-_1500x440.jpg",
}

ANCHOR_KEYWORDS = {
    "L2": ["MUJI", "MINISO", "agnès b.", "Circle K", "GLOBAL WORK", "Sa Sa", "PEDRO", "STACCATO"],
    "L3": ["3COINS", "Mannings", "Chatterbox", "adidas", "PUMA", "LOUDER", "Chartered"],
    "L4": ["Market Place", "Matsumoto Kiyoshi", "Sanrio", "TINY", "Aburi", "MediCare"],
    "L5": ["Emperor Cinemas", "eslite", "Fortress", "Watsons", "OSIM", "3SUPREME", "Planet J"],
}


def download_bytes(url: str, timeout: int = 45) -> bytes:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            "Accept": "*/*",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def fetch_text(url: str) -> str:
    return download_bytes(url, timeout=30).decode("utf-8", "ignore")


def parse_filter_labels(page_html: str) -> dict[str, str]:
    labels: dict[str, str] = {}
    # Match input value="blt..." followed by label text
    pattern = re.compile(
        r'<input[^>]*value="(blt[a-z0-9]+)"[^>]*>.*?<label[^>]*>(.*?)</label>',
        re.S | re.I,
    )
    for m in pattern.finditer(page_html):
        cid = m.group(1)
        raw = re.sub(r"<[^>]+>", " ", m.group(2))
        clean = " ".join(html_lib.unescape(raw).split())
        if clean:
            labels[cid] = clean

    # Also match label wrapping input or data-value
    pattern2 = re.compile(
        r'id="([^"]+)"[^>]*value="(blt[a-z0-9]+)"[^>]*>.*?(?:<label[^>]*for="\1"[^>]*>(.*?)</label>)',
        re.S | re.I,
    )
    for m in pattern2.finditer(page_html):
        cid = m.group(2)
        raw = re.sub(r"<[^>]+>", " ", m.group(3))
        clean = " ".join(html_lib.unescape(raw).split())
        if clean and cid not in labels:
            labels[cid] = clean
    return labels


def fetch_all_shops() -> dict:
    en_shops = json.loads(fetch_text("https://www.thewaimall.com/en/api/v1/ShopsListing/shops"))
    tc_shops = json.loads(fetch_text("https://www.thewaimall.com/tch/api/v1/ShopsListing/shops"))
    en_dining = json.loads(fetch_text("https://www.thewaimall.com/en/api/v1/DiningListing/shops"))
    tc_dining = json.loads(fetch_text("https://www.thewaimall.com/tch/api/v1/DiningListing/shops"))

    en_labels = {}
    tc_labels = {}
    for slug in ("shops", "dining"):
        en_labels.update(parse_filter_labels(fetch_text(f"https://www.thewaimall.com/en/{slug}")))
        tc_labels.update(parse_filter_labels(fetch_text(f"https://www.thewaimall.com/tch/{slug}")))

    print(f"Category labels parsed: EN={len(en_labels)}, TC={len(tc_labels)}")

    def index_by_id(items):
        out = {}
        for item in items:
            sid = str(item.get("shopID") or (item.get("pin") or {}).get("shopID") or "")
            if sid:
                out[sid] = item
        return out

    tc_shop_map = index_by_id(tc_shops.get("shops", []))
    tc_dining_map = index_by_id(tc_dining.get("shops", []))

    merged = {}

    def ingest(items, tc_map, listing_kind):
        for s in items:
            sid = str(s.get("shopID") or (s.get("pin") or {}).get("shopID") or "")
            if not sid:
                continue
            tc = tc_map.get(sid, {})
            pin = s.get("pin") or {}
            loc_text = (s.get("location") or {}).get("text") or (pin.get("location") or {}).get("text") or ""
            floor_code = FLOOR_ID_MAP.get(s.get("floor") or "", "")
            if not floor_code and "," in loc_text:
                floor_code = loc_text.split(",")[-1].strip()
            unit_num = loc_text.split(",")[0].strip() if "," in loc_text else loc_text

            cat_ids = list(dict.fromkeys((s.get("cuisine") or []) + (s.get("features") or [])))
            cats_en = [en_labels[c] for c in cat_ids if c in en_labels]
            cats_tc = [tc_labels[c] for c in cat_ids if c in tc_labels]

            discounts = s.get("discount") or []
            discount_texts = [d.get("text", "") for d in discounts]
            pet_friendly = any("pet" in t.lower() or "cat/dog" in t.lower() for t in discount_texts)
            mtr_points = any("mtr" in t.lower() or "point" in t.lower() for t in discount_texts)

            existing = merged.get(sid)
            if existing:
                # Merge dining flag & categories if appears in both listings
                if listing_kind == "dining":
                    existing["type"] = "dining"
                for ce in cats_en:
                    if ce not in existing["categoriesEn"]:
                        existing["categoriesEn"].append(ce)
                for ct in cats_tc:
                    if ct not in existing["categoriesTc"]:
                        existing["categoriesTc"].append(ct)
                continue

            src_path = s.get("src") or ""
            photo_url = ("https://www.thewaimall.com" + src_path) if src_path.startswith("/") else src_path

            merged[sid] = {
                "id": sid,
                "nameEn": html_lib.unescape((s.get("text") or "").strip()),
                "nameTc": html_lib.unescape((tc.get("text") or s.get("text") or "").strip()),
                "unit": unit_num,
                "locationText": loc_text,
                "floor": floor_code,
                "type": listing_kind,
                "categoryIds": cat_ids,
                "categoriesEn": cats_en,
                "categoriesTc": cats_tc,
                "time": s.get("time") or tc.get("time") or "",
                "tel": s.get("tel") or pin.get("tel") or "",
                "petFriendly": pet_friendly,
                "mtrPoints": mtr_points,
                "photoUrl": photo_url,
                "linkEn": s.get("link") or "",
                "linkTc": tc.get("link") or "",
                "px": float(pin.get("lat") or 0),
                "py": float(pin.get("lng") or 0),
            }

    ingest(en_shops.get("shops", []), tc_shop_map, "shop")
    ingest(en_dining.get("shops", []), tc_dining_map, "dining")

    result = {
        "counts": {
            "en_shops": len(en_shops.get("shops", [])),
            "en_dining": len(en_dining.get("shops", [])),
            "merged_unique": len(merged),
        },
        "enLabels": en_labels,
        "tcLabels": tc_labels,
        "shops": list(merged.values()),
    }
    out_path = DATA_DIR / "shops_raw.json"
    out_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"Saved {out_path}: en_shops={result['counts']['en_shops']}, "
        f"en_dining={result['counts']['en_dining']}, merged={result['counts']['merged_unique']}"
    )
    return result


def get_font(size: int):
    candidates = [
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\msjh.ttc",
    ]
    for c in candidates:
        if os.path.exists(c):
            try:
                return ImageFont.truetype(c, size)
            except Exception:
                pass
    return ImageFont.load_default()


def process_blueprints(shops_data: list[dict]):
    x0, y0, x1, y1 = CROP_BOX
    crop_w = x1 - x0
    crop_h = y1 - y0
    font_grid = get_font(16)
    font_pin = get_font(15)

    for floor, url in BLUEPRINTS.items():
        cache_file = CACHE_DIR / f"{floor}.png"
        if not cache_file.exists():
            print(f"Downloading {floor} blueprint...")
            raw = download_bytes(url, timeout=60)
            cache_file.write_bytes(raw)
            del raw
            gc.collect()
        else:
            print(f"Using cached {floor} blueprint ({cache_file.stat().st_size // 1024} KB)")

        img = Image.open(cache_file)
        print(f"{floor} original size={img.size} mode={img.mode}")
        cropped = img.crop(CROP_BOX)
        del img
        gc.collect()

        # Composite onto crisp warm off-white if transparent for clean inspection,
        # while keeping RGBA transparent outside building for WebP texture!
        webp_img = cropped.resize((2048, 1257), Image.Resampling.LANCZOS)
        webp_path = MAPS_DIR / f"{floor}.webp"
        webp_img.save(webp_path, "WEBP", quality=88, method=4)
        print(f"Saved {webp_path} ({webp_path.stat().st_size // 1024} KB)")
        del webp_img

        # Build diagnostic grid image (1600 x 982) on white background
        diag_w, diag_h = 1600, 982
        diag_rgba = cropped.resize((diag_w, diag_h), Image.Resampling.BILINEAR).convert("RGBA")
        del cropped
        gc.collect()

        bg = Image.new("RGBA", (diag_w, diag_h), (255, 255, 255, 255))
        diag = Image.alpha_composite(bg, diag_rgba).convert("RGB")
        del bg, diag_rgba

        draw = ImageDraw.Draw(diag)
        sx = diag_w / crop_w
        sy = diag_h / crop_h

        # Draw coordinate grid every 500 full-image pixels
        for gx in range(1500, 10000, 500):
            dx = (gx - x0) * sx
            draw.line([(dx, 0), (dx, diag_h)], fill=(190, 60, 60) if gx % 1000 == 0 else (210, 150, 150), width=1)
            draw.rectangle([dx + 2, 4, dx + 52, 22], fill=(255, 255, 255))
            draw.text((dx + 4, 5), f"X={gx}", fill=(160, 20, 20), font=font_grid)

        for gy in range(3000, 8100, 500):
            dy = (gy - y0) * sy
            draw.line([(0, dy), (diag_w, dy)], fill=(40, 90, 180) if gy % 1000 == 0 else (150, 180, 225), width=1)
            draw.rectangle([4, dy + 2, 66, dy + 20], fill=(255, 255, 255))
            draw.text((6, dy + 3), f"Y={gy}", fill=(20, 60, 160), font=font_grid)

        # Plot anchor shops for this floor using (px, py)
        floor_shops = [s for s in shops_data if s["floor"] == floor and s["px"] > 0 and s["py"] > 0]
        keywords = ANCHOR_KEYWORDS.get(floor, [])
        plotted = 0
        for s in floor_shops:
            if any(k.lower() in s["nameEn"].lower() for k in keywords) or plotted < 4:
                dx = (s["px"] - x0) * sx
                dy = (s["py"] - y0) * sy
                r = 6
                draw.ellipse([dx - r, dy - r, dx + r, dy + r], fill=(220, 25, 25), outline=(255, 255, 255), width=2)
                label = f"{s['nameEn'][:18]} ({s['unit']})"
                draw.rectangle([dx + 8, dy - 10, dx + 14 + len(label) * 7.5, dy + 10], fill=(255, 248, 220), outline=(180, 30, 30))
                draw.text((dx + 11, dy - 8), label, fill=(20, 20, 20), font=font_pin)
                plotted += 1

        draw.rectangle([diag_w - 260, diag_h - 34, diag_w - 8, diag_h - 8], fill=(20, 30, 40))
        draw.text((diag_w - 250, diag_h - 30), f"{floor} | {len(floor_shops)} shops plotted", fill=(255, 255, 255), font=font_grid)

        grid_path = SCRATCH_DIR / f"grid_{floor}.png"
        diag.save(grid_path, "PNG")
        print(f"Saved diagnostic grid {grid_path}")
        del diag, draw
        gc.collect()


def fetch_photos():
    for fname, url in PHOTOS.items():
        out = PHOTOS_DIR / fname
        try:
            raw = download_bytes(url, timeout=45)
            img = Image.open(io.BytesIO(raw)).convert("RGB")
            if img.width > 1200:
                new_h = int(img.height * (1200 / img.width))
                img = img.resize((1200, new_h), Image.Resampling.LANCZOS)
            img.save(out, "WEBP", quality=85, method=4)
            print(f"Saved {out} ({out.stat().st_size // 1024} KB, {img.size})")
        except Exception as e:
            print(f"Warning: photo {fname} failed ({e})")


def main():
    shops_res = fetch_all_shops()
    process_blueprints(shops_res["shops"])
    fetch_photos()
    print("STEP 1 COMPLETE.")


if __name__ == "__main__":
    main()
