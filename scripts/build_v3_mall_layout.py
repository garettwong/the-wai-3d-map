import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

BASE_DIR = Path(r"c:\Antigravity\New Course - OpenCode\the-wai-3d-map")
DATA_DIR = BASE_DIR / "data"
TEX_DIR = BASE_DIR / "textures"
TEX_DIR.mkdir(parents=True, exist_ok=True)

SIGN_ATLAS_W = 2048
SIGN_ATLAS_H = 1024
COLS = 8
ROWS = 11
SLOT_W = 256
SLOT_H = 93  # 11 * 93 = 1023 <= 1024
PER_ATLAS = COLS * ROWS  # 88

FLOOR_H = 7.4
FLOORS = ["L2", "L3", "L4", "L5"]
FLOOR_Y = {"L2": 0.0, "L3": 7.4, "L4": 14.8, "L5": 22.2}

# Flagship keywords placed prominently around the Grand Central Atrium
ATRIUM_PRIORITY = [
    "muji", "agnès b.", "godiva", "chow tai fook", "pedro", "lukfook",
    "chatterbox", "3coins", "adidas", "mannings", "puma", "louder",
    "market place", "aburi", "sanrio", "bauhaus", "matsumoto",
    "emperor cinemas", "eslite", "fortress", "watsons", "osim", "bruno",
]

# Walkable corridor rectangles in ArchViz local coords [x0, z0, x1, z1]
CORRIDOR_RECTS = [
    [-17.2, -13.2, 17.2, 13.2],   # Central Atrium Plaza (L2 floor; L3-L5 use perimeter gallery)
    [-77.0, -5.2, -16.5, 5.2],    # West Wing
    [16.5, -5.2, 77.0, 5.2],      # East Wing
    [-5.4, -49.0, 5.4, -12.5],    # North Concourse
    [-5.4, 12.5, 5.4, 39.0],      # South Gallery
]

# Upper floor (L3-L5) walkable perimeter around the 22x16 central atrium void
UPPER_GALLERY_RECTS = [
    [-17.2, -13.2, 17.2, -7.8],   # North Gallery
    [-17.2, 7.8, 17.2, 13.2],     # South Gallery
    [-17.2, -13.2, -10.8, 13.2],  # West Gallery
    [10.8, -13.2, 17.2, 13.2],    # East Gallery
    [-77.0, -5.2, -16.5, 5.2],    # West Wing
    [16.5, -5.2, 77.0, 5.2],      # East Wing
    [-5.4, -49.0, 5.4, -12.5],    # North Concourse
    [-5.4, 12.5, 5.4, 39.0],      # South Gallery
]


def load_font(size: int, bold: bool = True):
    candidates = [
        r"C:\Windows\Fonts\msjhbd.ttc" if bold else r"C:\Windows\Fonts\msjh.ttc",
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
    ]
    for p in candidates:
        if Path(p).exists():
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def render_sign_slot(shop: dict, font_brand, font_brand_sm, font_unit) -> Image.Image:
    im = Image.new("RGB", (SLOT_W, SLOT_H), (42, 34, 30))
    d = ImageDraw.Draw(im)
    # Espresso-bronze gradient-like metallic border hairlines
    d.rectangle([0, 0, SLOT_W - 1, 2], fill=(185, 152, 98))
    d.rectangle([0, SLOT_H - 3, SLOT_W - 1, SLOT_H - 1], fill=(165, 134, 84))

    name = (shop.get("nameEn") or shop.get("nameTc") or "").strip()
    if len(name) > 20:
        name = (shop.get("nameTc") or name).strip()
    if len(name) > 18:
        name = name[:17] + "…"
    display_name = name.upper() if name.isascii() else name

    unit_txt = (shop.get("unit") or "").replace("Kiosk ", "K").strip()
    if len(unit_txt) > 8:
        unit_txt = unit_txt[:8]

    # Unit tag on right in champagne gold
    unit_w = d.textlength(unit_txt, font=font_unit)
    max_title_w = SLOT_W - 28 - unit_w - 14
    d.text((SLOT_W - 14, SLOT_H // 2), unit_txt, fill=(230, 200, 140), font=font_unit, anchor="rm")

    # Brand title left-aligned, auto-fitted so it NEVER collides with unit tag
    fnt = font_brand
    if d.textlength(display_name, font=fnt) > max_title_w:
        fnt = font_brand_sm
    while d.textlength(display_name, font=fnt) > max_title_w and len(display_name) > 5:
        display_name = display_name[:-2] + "…"
    d.text((14, SLOT_H // 2), display_name, fill=(248, 245, 238), font=fnt, anchor="lm")
    return im


def build_bay_slots_for_floor(fl: str) -> dict[str, list[dict]]:
    # Careful non-overlapping bay slots matching the enclosed 4-wing + central atrium architecture
    # Atrium East wall at x = +17.5 (facing -X -> yaw = -pi/2), z = -8.5, -1.5, +5.5? Note East Wing opens z in [-5.5..+5.5]
    # Wait! Wings open at: West (-17.5, z in [-5.5..+5.5]), East (+17.5, z in [-5.5..+5.5]),
    # North (z=-13.5, x in [-5.5..+5.5]), South (z=+13.5, x in [-5.5..+5.5]).
    # So Atrium corner walls sit cleanly OUTSIDE the wing openings!
    atrium_bays = [
        # North-East Atrium wall (z=-13.5, x=+10.5) facing South (+Z -> yaw=0)
        {"wing": "Atrium", "x": 11.2, "z": -13.5, "yaw": 0.0, "w": 6.4, "walk": [11.2, -10.0]},
        # North-West Atrium wall (z=-13.5, x=-10.5) facing South (+Z -> yaw=0)
        {"wing": "Atrium", "x": -11.2, "z": -13.5, "yaw": 0.0, "w": 6.4, "walk": [-11.2, -10.0]},
        # East-North Atrium wall (x=+17.5, z=-9.5) facing West (-X -> yaw=-pi/2)
        {"wing": "Atrium", "x": 17.5, "z": -9.4, "yaw": -math.pi / 2, "w": 5.8, "walk": [14.0, -9.4]},
        # East-South Atrium wall (x=+17.5, z=+9.5) facing West (-X -> yaw=-pi/2)
        {"wing": "Atrium", "x": 17.5, "z": 9.4, "yaw": -math.pi / 2, "w": 5.8, "walk": [14.0, 9.4]},
        # West-North Atrium wall (x=-17.5, z=-9.5) facing East (+X -> yaw=+pi/2)
        {"wing": "Atrium", "x": -17.5, "z": -9.4, "yaw": math.pi / 2, "w": 5.8, "walk": [-14.0, -9.4]},
        # West-South Atrium wall (x=-17.5, z=+9.5) facing East (+X -> yaw=+pi/2)
        {"wing": "Atrium", "x": -17.5, "z": 9.4, "yaw": math.pi / 2, "w": 5.8, "walk": [-14.0, 9.4]},
        # South-East Atrium wall (z=+13.5, x=+11.2) facing North (-Z -> yaw=pi)
        {"wing": "Atrium", "x": 11.2, "z": 13.5, "yaw": math.pi, "w": 6.4, "walk": [11.2, 10.0]},
        # South-West Atrium wall (z=+13.5, x=-11.2) facing North (-Z -> yaw=pi)
        {"wing": "Atrium", "x": -11.2, "z": 13.5, "yaw": math.pi, "w": 6.4, "walk": [-11.2, 10.0]},
    ]

    west_bays = []
    for i in range(9):
        bx = -22.5 - i * 6.0
        west_bays.append({"wing": "West", "x": bx, "z": -5.5, "yaw": 0.0, "w": 5.4, "walk": [bx, -2.5]})
        west_bays.append({"wing": "West", "x": bx, "z": 5.5, "yaw": math.pi, "w": 5.4, "walk": [bx, 2.5]})

    east_bays = []
    for i in range(9):
        bx = 22.5 + i * 6.0
        east_bays.append({"wing": "East", "x": bx, "z": -5.5, "yaw": 0.0, "w": 5.4, "walk": [bx, -2.5]})
        east_bays.append({"wing": "East", "x": bx, "z": 5.5, "yaw": math.pi, "w": 5.4, "walk": [bx, 2.5]})

    north_bays = []
    for i in range(5):
        bz = -18.5 - i * 6.0
        north_bays.append({"wing": "North", "x": -5.6, "z": bz, "yaw": math.pi / 2, "w": 5.4, "walk": [-2.6, bz]})
        north_bays.append({"wing": "North", "x": 5.6, "z": bz, "yaw": -math.pi / 2, "w": 5.4, "walk": [2.6, bz]})

    south_bays = []
    for i in range(4):
        bz = 18.5 + i * 6.0
        south_bays.append({"wing": "South", "x": -5.6, "z": bz, "yaw": math.pi / 2, "w": 5.4, "walk": [-2.6, bz]})
        south_bays.append({"wing": "South", "x": 5.6, "z": bz, "yaw": -math.pi / 2, "w": 5.4, "walk": [2.6, bz]})

    return {
        "Atrium": atrium_bays,
        "West": west_bays,
        "East": east_bays,
        "North": north_bays,
        "South": south_bays,
    }


def main():
    shops_doc = json.loads((DATA_DIR / "shops.json").read_text(encoding="utf-8"))
    shops = shops_doc["shops"]

    # 1. Generate Signboard Atlases (textures/signs_0.webp, textures/signs_1.webp)
    font_brand = load_font(23, bold=True)
    font_brand_sm = load_font(18, bold=True)
    font_unit = load_font(19, bold=True)

    sign_atlases = [
        Image.new("RGB", (SIGN_ATLAS_W, SIGN_ATLAS_H), (42, 34, 30)),
        Image.new("RGB", (SIGN_ATLAS_W, SIGN_ATLAS_H), (42, 34, 30)),
    ]

    for idx, s in enumerate(shops):
        ai = idx // PER_ATLAS
        slot = idx % PER_ATLAS
        col = slot % COLS
        row = slot // COLS
        tile = render_sign_slot(s, font_brand, font_brand_sm, font_unit)
        sign_atlases[ai].paste(tile, (col * SLOT_W, row * SLOT_H))
        s["signIndex"] = ai
        s["signCol"] = col
        s["signRow"] = row

    for ai, im in enumerate(sign_atlases):
        out_p = TEX_DIR / f"signs_{ai}.webp"
        im.save(out_p, "WEBP", quality=88, method=4)
        print(f"Saved {out_p} ({out_p.stat().st_size // 1024} KB)")

    # 2. Assign all 167 real shops cleanly into architectural bays by floor + real directional quadrant
    arch_bays = []
    for fl in FLOORS:
        pool = build_bay_slots_for_floor(fl)
        fl_shops = [s for s in shops if s["floor"] == fl]

        # Score shops for Atrium showcase priority
        def priority_score(s):
            nm = s["nameEn"].lower()
            for rank, kw in enumerate(ATRIUM_PRIORITY):
                if kw in nm:
                    return 100 - rank
            return 0 if s.get("isKiosk") else 10

        fl_shops_sorted = sorted(fl_shops, key=priority_score, reverse=True)

        # Reserve special grand end-cap portals for Market Place (L4 North) & Emperor Cinemas (L5 East)
        used = {k: [] for k in pool}
        for s in fl_shops_sorted:
            nm = s["nameEn"].lower()
            if fl == "L4" and "market place" in nm:
                bay = {"wing": "North", "x": 0.0, "z": -49.2, "yaw": 0.0, "w": 9.8, "walk": [0.0, -45.5]}
            elif fl == "L5" and "emperor cinemas" in nm:
                bay = {"wing": "East", "x": 77.2, "z": 0.0, "yaw": -math.pi / 2, "w": 9.8, "walk": [73.5, 0.0]}
            else:
                # Choose preferred wing based on real blueprint (wx, wz) relative to mall center
                wx, wz = s["wx"], s["wz"]
                if priority_score(s) >= 70 and len(pool["Atrium"]) > 0:
                    pref_order = ["Atrium", "East" if wx >= 0 else "West", "North", "South"]
                else:
                    if abs(wx) > abs(wz) * 1.1:
                        pref_order = ["East" if wx >= 0 else "West", "Atrium", "North" if wz < 0 else "South", "South", "North"]
                    else:
                        pref_order = ["North" if wz < 0 else "South", "East" if wx >= 0 else "West", "Atrium", "West", "East"]

                bay = None
                for wk in pref_order:
                    if pool[wk]:
                        bay = pool[wk].pop(0)
                        break
                if bay is None:
                    # Fallback any remaining bay
                    for wk in pool:
                        if pool[wk]:
                            bay = pool[wk].pop(0)
                            break

            arch_bays.append({
                "id": s["id"],
                "floor": fl,
                "nameEn": s["nameEn"],
                "nameTc": s["nameTc"],
                "unit": s["unit"],
                "categoryGroup": s["categoryGroup"],
                "wing": bay["wing"],
                "x": bay["x"],
                "z": bay["z"],
                "yaw": round(bay["yaw"], 4),
                "width": bay["w"],
                "walkTarget": bay["walk"],
                "atlasIndex": s["atlasIndex"],
                "atlasCol": s["atlasCol"],
                "atlasRow": s["atlasRow"],
                "signIndex": s["signIndex"],
                "signCol": s["signCol"],
                "signRow": s["signRow"],
            })

    # 3. Clean ArchViz Waypoint Graph connecting every wing, atrium gallery, escalator & lift!
    nav_nodes = {}
    nav_edges = []

    def add_node(nid, fl, x, z, kind="walk", label_en="", label_tc=""):
        nav_nodes[nid] = {
            "id": nid, "floor": fl, "x": x, "z": z, "y": FLOOR_Y[fl],
            "kind": kind, "nameEn": label_en, "nameTc": label_tc,
        }

    def add_edge(a, b, kind="walk", label_en="", label_tc=""):
        na, nb = nav_nodes[a], nav_nodes[b]
        dist = math.hypot(na["x"] - nb["x"], na["z"] - nb["z"]) + abs(na["y"] - nb["y"]) * 2.2
        nav_edges.append({"a": a, "b": b, "dist": round(dist, 2), "kind": kind, "nameEn": label_en, "nameTc": label_tc})

    for fl in FLOORS:
        # Atrium ring corners & wing junctions
        add_node(f"{fl}-atr-c", fl, 0.0, 0.0, "hub", f"{fl} Central Atrium", f"{fl} 中庭") if fl == "L2" else None
        add_node(f"{fl}-atr-n", fl, 0.0, -10.2, "walk")
        add_node(f"{fl}-atr-s", fl, 0.0, 10.2, "walk")
        add_node(f"{fl}-atr-w", fl, -13.8, 0.0, "walk")
        add_node(f"{fl}-atr-e", fl, 13.8, 0.0, "walk")
        add_node(f"{fl}-atr-nw", fl, -13.8, -10.2, "walk")
        add_node(f"{fl}-atr-ne", fl, 13.8, -10.2, "walk")
        add_node(f"{fl}-atr-sw", fl, -13.8, 10.2, "walk")
        add_node(f"{fl}-atr-se", fl, 13.8, 10.2, "walk")

        # Perimeter ring edges
        ring = [
            (f"{fl}-atr-n", f"{fl}-atr-ne"), (f"{fl}-atr-ne", f"{fl}-atr-e"),
            (f"{fl}-atr-e", f"{fl}-atr-se"), (f"{fl}-atr-se", f"{fl}-atr-s"),
            (f"{fl}-atr-s", f"{fl}-atr-sw"), (f"{fl}-atr-sw", f"{fl}-atr-w"),
            (f"{fl}-atr-w", f"{fl}-atr-nw"), (f"{fl}-atr-nw", f"{fl}-atr-n"),
        ]
        for a, b in ring:
            add_edge(a, b)
        if fl == "L2":
            for t in (f"{fl}-atr-n", f"{fl}-atr-s", f"{fl}-atr-w", f"{fl}-atr-e"):
                add_edge(f"{fl}-atr-c", t)

        # Wing spines
        add_node(f"{fl}-west-mid", fl, -44.0, 0.0, "walk")
        add_node(f"{fl}-west-end", fl, -74.0, 0.0, "hub", f"{fl} West Wing", f"{fl} 西翼")
        add_edge(f"{fl}-atr-w", f"{fl}-west-mid")
        add_edge(f"{fl}-west-mid", f"{fl}-west-end")

        add_node(f"{fl}-east-mid", fl, 44.0, 0.0, "walk")
        add_node(f"{fl}-east-end", fl, 73.5, 0.0, "hub", f"{fl} East Wing", f"{fl} 東翼")
        add_edge(f"{fl}-atr-e", f"{fl}-east-mid")
        add_edge(f"{fl}-east-mid", f"{fl}-east-end")

        add_node(f"{fl}-north-mid", fl, 0.0, -30.0, "walk")
        add_node(f"{fl}-north-end", fl, 0.0, -45.5, "hub", f"{fl} North Concourse", f"{fl} 北翼")
        add_edge(f"{fl}-atr-n", f"{fl}-north-mid")
        add_edge(f"{fl}-north-mid", f"{fl}-north-end")

        add_node(f"{fl}-south-end", fl, 0.0, 35.5, "hub", f"{fl} South Garden", f"{fl} 南翼花園")
        add_edge(f"{fl}-atr-s", f"{fl}-south-end")

        # Vertical connector stations on each floor
        add_node(f"{fl}-esc-main", fl, -4.5, -9.2, "escalator", "Central Atrium Escalators", "中庭主扶手電梯")
        add_edge(f"{fl}-esc-main", f"{fl}-atr-n")
        add_edge(f"{fl}-esc-main", f"{fl}-atr-nw")

        add_node(f"{fl}-lift-main", fl, -11.5, -10.2, "lift", "Central Lift Lobby", "中庭升降機大堂")
        add_edge(f"{fl}-lift-main", f"{fl}-atr-nw")
        add_edge(f"{fl}-lift-main", f"{fl}-atr-n")

        add_node(f"{fl}-lift-east", fl, 44.0, -4.0, "lift", "East Lift Lobby", "東翼升降機大堂")
        add_edge(f"{fl}-lift-east", f"{fl}-east-mid")

    # Vertical edges between consecutive floors
    for i in range(len(FLOORS) - 1):
        f1, f2 = FLOORS[i], FLOORS[i + 1]
        add_edge(f"{f1}-esc-main", f"{f2}-esc-main", "escalator", "Central Atrium Escalators", "中庭主扶手電梯")
        add_edge(f"{f1}-lift-main", f"{f2}-lift-main", "lift", "Central Lift Lobby", "中庭升降機大堂")
        add_edge(f"{f1}-lift-east", f"{f2}-lift-east", "lift", "East Lift Lobby", "東翼升降機大堂")

    # Notable arrival landmarks in ArchViz coords
    arch_landmarks = [
        {"id": "atrium-l2", "floor": "L2", "x": 0.0, "z": 11.5, "yaw": math.pi, "nameEn": "Central Atrium (L2)", "nameTc": "中庭廣場 (L2)", "nodeId": "L2-atr-c"},
        {"id": "exit-b", "floor": "L2", "x": 0.0, "z": -45.5, "yaw": 0.0, "nameEn": "Tai Wai MTR Exit B", "nameTc": "港鐵大圍站 B 出口", "nodeId": "L2-north-end"},
        {"id": "exit-c", "floor": "L2", "x": -73.0, "z": 0.0, "yaw": math.pi / 2, "nameEn": "Tai Wai MTR Exit C", "nameTc": "港鐵大圍站 C 出口", "nodeId": "L2-west-end"},
        {"id": "exit-h", "floor": "L3", "x": 0.0, "z": -45.5, "yaw": 0.0, "nameEn": "Tai Wai MTR Exit H", "nameTc": "港鐵大圍站 H 出口", "nodeId": "L3-north-end"},
        {"id": "supermarket-l4", "floor": "L4", "x": 0.0, "z": -44.0, "yaw": math.pi, "nameEn": "Market Place Supermarket", "nameTc": "Market Place 超級市場", "nodeId": "L4-north-end"},
        {"id": "cinema-l5", "floor": "L5", "x": 71.0, "z": 0.0, "yaw": -math.pi / 2, "nameEn": "Emperor Cinemas Plus+", "nameTc": "英皇戲院 Plus+", "nodeId": "L5-east-end"},
    ]

    out = {
        "floorHeight": FLOOR_H,
        "floorY": FLOOR_Y,
        "corridorRects": CORRIDOR_RECTS,
        "upperGalleryRects": UPPER_GALLERY_RECTS,
        "signAtlas": {"width": SIGN_ATLAS_W, "height": SIGN_ATLAS_H, "cols": COLS, "rows": ROWS, "slotW": SLOT_W, "slotH": SLOT_H},
        "bays": arch_bays,
        "landmarks": arch_landmarks,
        "navNodes": nav_nodes,
        "navEdges": nav_edges,
    }
    out_path = DATA_DIR / "arch_layout.json"
    out_path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Saved {out_path} ({out_path.stat().st_size // 1024} KB), bays={len(arch_bays)}, nodes={len(nav_nodes)}, edges={len(nav_edges)}")


if __name__ == "__main__":
    main()
