#!/usr/bin/env python3
"""
BloomCraft AI - Catalog Preset Layout Calibration v3 (Photo-Accurate 500px Bouquet Geometry)
============================================================================================
Menyesuaikan ulang posisi `(x, y)`, `rotation`, dan `zIndex` (dengan `scale: 1` tetap)
untuk seluruh 32 produk katalog berdasarkan:
1. Geometri aktual layer depan wrapping (`*_Depan.webp`) pada kanvas ~500 px:
   - Mahkota buket (area bunga): x ≈ 175..325, y ≈ 195..290 (tangkai masuk rapi
     ke dalam kerah V wrapping depan pada y ≈ 270..365).
   - Titik ikat tangkai (handle knot): y ≈ 365..395 (pita satin diletakkan tepat
     pada ikatan tangkai di y ≈ 395..410).
2. Komposisi visual masing-masing foto katalog (dome cluster, asymmetric editorial,
   focal center, dll.) dengan rotasi radial yang mengarah natural ke titik ikat `(250, 390)`.
3. Jumlah & jenis bunga di `builderPreset.items` tetap 100% cocok 1-to-1 dengan `flowersIncluded`.
"""

from __future__ import annotations

import collections
import math
import os
import sys
from typing import Any, Dict, List, Tuple

from scripts.reconcile_ground_truth_assets import AdminApiClient

# Profil geometri aktual per wrapping hasil inspeksi visual langsung pada
# https://dev-client-bloom.perdfolio.space (kanvas ~540x540, true center x=270):
# (cluster_cx, x_scale_factor, ribbon_x, ribbon_y)
WRAPPING_PROFILES: Dict[str, Tuple[int, float, int, int]] = {
    "Kuning Wrap":          (270, 0.96, 270, 408),
    "Kertas Coklat":        (270, 0.94, 270, 408),
    "Kertas Biru":          (270, 0.96, 270, 408),
    "Hijau Sage":           (270, 0.94, 270, 408),
    "Gingham Kotak Pastel": (272, 0.96, 272, 408),
    "Ungu Lilac Pastel":    (272, 0.96, 272, 408),
    "Matte Black":          (270, 0.98, 270, 390),
    "Sayap Malaikat":       (270, 0.96, 270, 404),
    "Soft Pink":            (278, 0.92, 276, 410),
    "Putih Polkadot":       (292, 0.72, 290, 428),
    "Polkadot Wrap":        (288, 0.78, 286, 424),
}

# Slot dome/cluster realistis untuk jumlah bunga N = 1..16 pada kanvas 500px
# Setiap tuple: (x, y, zIndex) — disusun dari focal point / cluster alami buket,
# bukan garis horizontal datar!
DOME_LAYOUTS: Dict[int, List[Tuple[int, int, int]]] = {
    1: [(250, 240, 5)],
    2: [(224, 244, 4), (276, 244, 5)],
    3: [(250, 232, 5), (208, 256, 4), (292, 256, 4)],
    4: [(222, 224, 4), (278, 224, 4), (210, 266, 5), (290, 266, 5)],
    5: [(250, 214, 4), (202, 238, 4), (298, 238, 4), (222, 272, 5), (278, 272, 5)],
    6: [
        (222, 210, 3), (278, 210, 3),
        (192, 248, 4), (250, 244, 5), (308, 248, 4),
        (250, 280, 5),
    ],
    7: [
        (204, 210, 3), (250, 200, 3), (296, 210, 3),
        (186, 248, 4), (250, 242, 5), (314, 248, 4),
        (250, 282, 5),
    ],
    8: [
        (202, 206, 3), (250, 198, 3), (298, 206, 3),
        (184, 244, 4), (232, 240, 5), (268, 240, 5), (316, 244, 4),
        (250, 278, 5),
    ],
    9: [
        (202, 204, 3), (250, 196, 3), (298, 204, 3),
        (182, 242, 4), (250, 236, 5), (318, 242, 4),
        (206, 276, 5), (250, 282, 5), (294, 276, 5),
    ],
    10: [
        (194, 204, 3), (232, 196, 3), (268, 196, 3), (306, 204, 3),
        (182, 242, 4), (228, 238, 5), (272, 238, 5), (318, 242, 4),
        (222, 278, 5), (278, 278, 5),
    ],
    11: [
        (194, 204, 3), (232, 196, 3), (268, 196, 3), (306, 204, 3),
        (180, 240, 4), (226, 236, 4), (274, 236, 4), (320, 240, 4),
        (206, 276, 5), (250, 282, 5), (294, 276, 5),
    ],
    12: [
        (192, 202, 3), (230, 194, 3), (270, 194, 3), (308, 202, 3),
        (178, 238, 4), (226, 234, 4), (274, 234, 4), (322, 238, 4),
        (196, 274, 5), (234, 280, 5), (266, 280, 5), (304, 274, 5),
    ],
    13: [
        (192, 200, 3), (230, 192, 3), (270, 192, 3), (308, 200, 3),
        (176, 236, 4), (214, 232, 4), (250, 228, 5), (286, 232, 4), (324, 236, 4),
        (196, 274, 5), (234, 280, 5), (266, 280, 5), (304, 274, 5),
    ],
    16: [
        (186, 198, 3), (218, 190, 3), (250, 186, 3), (282, 190, 3), (314, 198, 3),
        (174, 234, 4), (208, 228, 4), (250, 224, 5), (292, 228, 4), (326, 234, 4),
        (184, 268, 5), (214, 274, 5), (250, 278, 5), (286, 274, 5), (316, 268, 5),
        (250, 250, 5),
    ],
}

# Tata letak khusus sesuai foto katalog untuk produk-produk dengan komposisi unik/asimetris
# Format: list of (flower_name, x, y, rotation, zIndex)
CUSTOM_PHOTO_LAYOUTS: Dict[str, List[Tuple[str, int, int, int, int]]] = {
    "Ivory Tropics Anthurium & Tulip Bouquet": [
        ("Calla Lily Putih", 212, 218, -18, 3),
        ("Calla Lily Putih", 244, 208, -4, 4),
        ("Calla Lily Putih", 276, 220, 14, 3),
        ("Anthurium Putih", 268, 270, 12, 5),
    ],
    "Chic Polka Stargazer & Anthurium Bouquet": [
        ("Anthurium Pink Fuschia", 214, 206, -18, 3),
        ("Anyelir Pompom Pink", 240, 204, -8, 3),
        ("Lily Stargazer Pink", 264, 212, 6, 4),
        ("Lily Stargazer Pink", 294, 222, 18, 4),
        ("Anyelir Pompom Pink", 228, 240, -14, 4),
        ("Lily Stargazer Pink", 258, 246, 4, 5),
        ("Anyelir Pompom Pink", 288, 254, 14, 4),
        ("Anthurium Putih", 218, 256, -16, 5),
        ("Lily Stargazer Pink", 268, 274, 8, 5),
    ],
    "Crimson Polka Glamour Bouquet": [
        ("Anthurium Merah", 232, 194, -8, 3),
        ("Calla Lily Maroon", 268, 196, 10, 3),
        ("Anthurium Merah", 180, 226, -30, 3),
        ("Mawar Burgundy", 306, 214, 22, 4),
        ("Peony Merah", 214, 224, -14, 4),
        ("Lily Stargazer Pink", 254, 228, 2, 4),
        ("Lily Stargazer Pink", 294, 244, 18, 4),
        ("Lily Stargazer Pink", 218, 256, -12, 5),
        ("Peony Merah", 266, 258, 8, 5),
        ("Peony Merah", 188, 272, -26, 5),
        ("Mawar Burgundy", 228, 286, -10, 5),
        ("Lily Stargazer Pink", 278, 282, 14, 5),
        ("Mawar Burgundy", 308, 274, 24, 5),
    ],
    "Burgundy Velvet & Blush Orchid Bouquet": [
        ("Anthurium Maroon", 188, 206, -24, 3),
        ("Mawar Burgundy", 242, 214, -4, 4),
        ("Orchid Pink", 296, 208, 18, 3),
        ("Lily Maroon", 184, 252, -28, 4),
        ("Lily Maroon", 224, 246, -12, 4),
        ("Peony Pink", 306, 244, 22, 4),
        ("Mawar Burgundy", 254, 262, 4, 5),
        ("Peony Pink", 256, 294, 4, 5),
    ],
    "Velvet Crimson & Orchid Noir Bouquet": [
        ("Peony Merah", 210, 200, -16, 3),
        ("Matahari Maroon", 252, 208, 2, 4),
        ("Peony Merah", 296, 218, 20, 3),
        ("Mawar Burgundy", 188, 246, -26, 4),
        ("Gerbera Daisy Putih", 232, 252, -8, 5),
        ("Matahari Maroon", 282, 252, 16, 5),
        ("Mawar Burgundy", 216, 284, -16, 5),
        ("Peony Merah", 288, 284, 20, 5),
    ],
    "Tangerine Sunset Rustic Bouquet": [
        ("Anthurium Putih", 214, 204, -16, 3),
        ("Peony Putih", 278, 204, 14, 3),
        ("Mawar Oranye", 222, 242, -12, 4),
        ("Peony Putih", 262, 236, 4, 4),
        ("Mawar Oranye", 298, 248, 20, 5),
        ("Peony Putih", 192, 274, -24, 5),
        ("Lily Oranye", 258, 278, 6, 5),
    ],
    "Petite Single Sunflower Cheer": [
        ("Matahari Kuning", 250, 236, 0, 5),
        ("Gerbera Daisy Putih", 206, 254, -22, 4),
        ("Gerbera Daisy Putih", 294, 254, 22, 4),
    ],
    "Scarlet Passion Chenille Lily Bouquet": [
        ("Lily Maroon", 224, 202, -14, 3),
        ("Lily Maroon", 278, 222, 16, 4),
        ("Lily Maroon", 214, 242, -20, 4),
        ("Lily Maroon", 202, 278, -28, 5),
        ("Lily Maroon", 260, 276, 8, 5),
    ],
    "Blush Angel Wing White Lily Bouquet": [
        ("Orchid Pink", 282, 206, 16, 3),
        ("Peony Pink", 244, 220, -4, 4),
        ("Lily Putih", 202, 244, -20, 5),
        ("Peony Pink", 254, 258, 2, 5),
        ("Orchid Pink", 298, 254, 22, 5),
    ],
    "Iridescent Fairy Wing Lilac Bouquet": [
        ("Peony Pink", 206, 214, -18, 3),
        ("Peony Lilac", 252, 212, 0, 4),
        ("Orchid Pink", 296, 216, 18, 3),
        ("Lily Stargazer Pink", 202, 258, -22, 5),
        ("Peony Lilac", 250, 256, 0, 5),
        ("Orchid Pink", 294, 260, 20, 5),
    ],
    "Midnight Sapphire Chenille Bouquet": [
        ("Calla Lily Putih", 244, 200, -4, 3),
        ("Lili Kawatbulu Biru", 204, 230, -20, 4),
        ("Lili Kawatbulu Biru", 276, 232, 14, 4),
        ("Calla Lily Putih", 196, 274, -26, 5),
        ("Lili Kawatbulu Biru", 268, 278, 10, 5),
    ],
}


def compute_radial_rotation(x: int, y: int, *, is_landscape_orchid: bool = False) -> int:
    """Rotasi tangkai radial mengarah langsung ke titik ikat wrapping (250, 390)."""
    dx = x - 250
    dy = max(80, 390 - y)
    deg = math.degrees(math.atan2(dx, dy)) * 0.92
    limit = 12 if is_landscape_orchid else 30
    return max(-limit, min(limit, round(deg)))


def interleave_for_dome(groups: List[Tuple[str, int]]) -> List[str]:
    """Interleave jenis bunga agar tersebar seimbang di seluruh dome buket."""
    flat: List[str] = []
    rem = [[aid, qty] for aid, qty in groups if qty > 0]
    while rem:
        nxt = []
        for pair in rem:
            flat.append(pair[0])
            pair[1] -= 1
            if pair[1] > 0:
                nxt.append(pair)
        rem = nxt
    return flat


def build_layout_v3(
    prod: Dict[str, Any],
    flw_by_name: Dict[str, Dict[str, Any]],
    flr_by_id: Dict[str, Dict[str, Any]],
    oth_by_id: Dict[str, Dict[str, Any]],
    wrp_by_id: Dict[str, Dict[str, Any]],
    orchid_biru_id: str,
) -> Dict[str, Any]:
    bp = prod.get("builderPreset") or {}
    wrapping_id = bp["wrappingId"]
    wrapping_name = wrp_by_id[wrapping_id]["name"]

    existing_items = bp.get("items") or []
    filler_ids = list(
        dict.fromkeys(
            it["assetId"]
            for it in existing_items
            if it.get("type") == "filler" and it.get("assetId") in flr_by_id
        )
    )
    other_ids = list(
        dict.fromkeys(
            it["assetId"]
            for it in existing_items
            if it.get("type") == "other" and it.get("assetId") in oth_by_id
        )
    )

    items: List[Dict[str, Any]] = []
    cluster_cx, x_scale, ribbon_x, ribbon_y = WRAPPING_PROFILES.get(
        wrapping_name, (270, 0.96, 270, 408)
    )

    def map_x(raw_x: int) -> int:
        """Transformasi x berbasis 250 ke pusat aktual wrapping & lebar kerah wrapping."""
        return round(cluster_cx + (raw_x - 250) * x_scale)

    # 1. Fillers membingkai mahkota buket dari belakang (zIndex 1-2, scale=1)
    filler_slots = [
        (192, 218, -24, 1),
        (308, 218, 24, 1),
        (250, 188, 0, 2),
    ]
    for idx, fid in enumerate(filler_ids[:3]):
        fx, fy, frot, fz = filler_slots[idx]
        items.append(
            {
                "type": "filler",
                "assetId": fid,
                "x": map_x(fx),
                "y": fy,
                "scale": 1,
                "rotation": round(frot * x_scale),
                "zIndex": fz,
            }
        )

    # 2. Flowers: pakai custom photo layout jika ada, atau dome cluster proporsional
    name = prod["name"]
    flowers_inc = prod["flowersIncluded"]
    if name in CUSTOM_PHOTO_LAYOUTS:
        for fname, fx, fy, frot, fz in CUSTOM_PHOTO_LAYOUTS[name]:
            aid = flw_by_name[fname]["id"]
            items.append(
                {
                    "type": "flower",
                    "assetId": aid,
                    "x": map_x(fx),
                    "y": fy,
                    "scale": 1,
                    "rotation": round(frot * (0.85 if x_scale < 0.85 else 1.0)),
                    "zIndex": fz,
                }
            )
    else:
        groups = [(flw_by_name[f["name"]]["id"], int(f["quantity"])) for f in flowers_inc]
        ordered = interleave_for_dome(groups)
        total = len(ordered)
        slots = DOME_LAYOUTS.get(total)
        if not slots:
            slots = []
            for i in range(total):
                row = i // 5
                col = i % 5
                x = 182 + col * 34
                y = 200 + row * 36
                slots.append((x, y, 3 + min(2, row)))
        for aid, (fx, fy, fz) in zip(ordered, slots):
            mx = map_x(fx)
            frot = compute_radial_rotation(
                round(250 + (mx - cluster_cx)),
                fy,
                is_landscape_orchid=(aid == orchid_biru_id),
            )
            items.append({"type": "flower", "assetId": aid, "x": mx, "y": fy, "scale": 1, "rotation": frot, "zIndex": fz})

    # 3. Pita Satin tepat pada ikatan handle wrapping (zIndex 6, rotation=0, scale=1)
    for idx, oid in enumerate(other_ids[:1]):
        items.append(
            {
                "type": "other",
                "assetId": oid,
                "x": ribbon_x,
                "y": ribbon_y,
                "scale": 1,
                "rotation": 0,
                "zIndex": 6 + idx,
            }
        )

    # Pastikan tidak ada koordinat (x, y) identik
    seen = set()
    for it in items:
        while (it["x"], it["y"]) in seen:
            it["y"] += 4
        seen.add((it["x"], it["y"]))

    return {"wrappingId": wrapping_id, "items": items}


def main() -> int:
    base_url = os.environ.get("API_BASE_URL", "https://apibloom.perdfolio.space")
    email = os.environ.get("ADMIN_EMAIL", "")
    password = os.environ.get("ADMIN_PASSWORD", "")
    if not email or not password:
        print("[ERROR] Set ADMIN_EMAIL & ADMIN_PASSWORD.")
        return 1

    client = AdminApiClient(base_url, "/api/v1")
    client.login(email, password)

    try:
        assets = {}
        for kind in ("flowers", "fillers", "others", "wrappings"):
            _, res = client.request_json("GET", f"/assets/{kind}", require_auth=False)
            assets[kind] = list(res.get("data") or [])

        flw_by_name = {x["name"]: x for x in assets["flowers"]}
        flr_by_id = {x["id"]: x for x in assets["fillers"]}
        oth_by_id = {x["id"]: x for x in assets["others"]}
        wrp_by_id = {x["id"]: x for x in assets["wrappings"]}
        orchid_biru_id = flw_by_name["Orchid Biru"]["id"]

        _, cat_res = client.request_json("GET", "/admin/catalog")
        catalog = list(cat_res.get("data") or [])
        print(f"Menyesuaikan posisi (x, y) & rotasi untuk {len(catalog)} produk katalog...\n")

        updated = 0
        failed = 0
        for idx, prod in enumerate(catalog, 1):
            preset = build_layout_v3(prod, flw_by_name, flr_by_id, oth_by_id, wrp_by_id, orchid_biru_id)

            # Verifikasi lokal 1-to-1 sebelum PUT
            exp = collections.Counter()
            for f in prod["flowersIncluded"]:
                exp[flw_by_name[f["name"]]["id"]] += int(f["quantity"])
            act = collections.Counter(it["assetId"] for it in preset["items"] if it["type"] == "flower")
            if exp != act:
                raise RuntimeError(f"Mismatch jumlah bunga pada '{prod['name']}': exp={exp} != act={act}")

            payload = {
                "imageUrl": prod["imageUrl"],
                "name": prod["name"],
                "slug": prod["slug"],
                "shortDescription": prod["shortDescription"],
                "description": prod["description"],
                "price": int(prod["price"]),
                "discountPrice": int(prod["discountPrice"]) if prod.get("discountPrice") is not None else None,
                "currency": prod.get("currency", "IDR"),
                "category": prod["category"],
                "occasion": list(prod["occasion"]),
                "tags": list(prod["tags"]),
                "flowersIncluded": prod["flowersIncluded"],
                "wrappingColor": prod["wrappingColor"],
                "size": prod["size"],
                "builderPreset": preset,
                "isActive": bool(prod.get("isActive", True)),
            }
            try:
                _, upd = client.request_json("PUT", f"/admin/catalog/{prod['id']}", payload)
                saved = upd["data"]
                updated += 1
                mode = "CUSTOM-PHOTO" if prod["name"] in CUSTOM_PHOTO_LAYOUTS else "DOME-CLUSTER"
                flw_its = [it for it in preset["items"] if it["type"] == "flower"]
                y_range = f"y={min(i['y'] for i in flw_its)}..{max(i['y'] for i in flw_its)}"
                r_range = f"rot={min(i['rotation'] for i in flw_its)}..{max(i['rotation'] for i in flw_its)}"
                print(f"  [{idx:02d}/{len(catalog)}] 200 OK [{mode}] | {saved['name']} | {y_range} | {r_range}")
            except Exception as exc:
                failed += 1
                print(f"  [{idx:02d}/{len(catalog)}] GAGAL | {prod['name']}: {exc}")

        print("\n" + "=" * 76)
        print(f" SELESAI | Updated={updated}/{len(catalog)} | Failed={failed} (all scale=1)")
        print("=" * 76)
        return 0 if failed == 0 else 2
    finally:
        client.logout()


if __name__ == "__main__":
    sys.exit(main())
