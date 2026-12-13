#!/usr/bin/env python3
"""
BloomCraft AI - Catalog Preset Upgrade v2 (Full 59 Ground Truth Assets + Radial Rotation)
=========================================================================================
Memperbarui seluruh 32 produk katalog di server production agar:
1. Memanfaatkan 100% aset baru hasil Ground Truth (`Lily Stargazer Pink`,
   `Matahari Maroon`, `Lili Kawatbulu Ungu Lilac`, `Mawar Oranye`, `Calla Lily Maroon`,
   `Hijau Sage`, `Kuning Wrap`, `Putih Polkadot`, `Polkadot Wrap`) sesuai hasil
   image understanding masing-masing foto produk.
2. Jumlah & jenis bunga pada `builderPreset.items` (`type="flower"`) 100% cocok 1-to-1
   dengan `flowersIncluded`, dengan penyusunan interleave simetris untuk buket campuran.
3. Rotasi setiap tangkai bunga & filler dihitung secara radial dari titik ikat buket
   `(250, 345)` sehingga seluruh tangkai mengarah natural ke pangkal wrapping,
   dan seluruh elemen tetap menggunakan `scale: 1`.
"""

from __future__ import annotations

import collections
import math
import os
import sys
from typing import Any, Dict, List, Tuple

from scripts.reconcile_ground_truth_assets import AdminApiClient

# Pemetaan visual yang diperbarui untuk produk yang kini memiliki aset Ground Truth
# lebih akurat (bunga baru & wrapping baru):
VISUAL_UPGRADES_BY_NAME: Dict[str, Dict[str, Any]] = {
    "Lavender Whisper Chenille Bouquet": {
        "flowersIncluded": [
            {"name": "Lili Kawatbulu Ungu Lilac", "quantity": 4},
            {"name": "Peony Lilac", "quantity": 2},
            {"name": "Lily Stargazer Pink", "quantity": 1},
        ],
        "wrappingName": "Ungu Lilac Pastel",
        "fillerNames": ["Kawat Bulu Spiral", "Daisy Mini"],
        "otherNames": ["Pita Satin Putih"],
    },
    "Holographic Sunshine Chenille Bouquet": {
        "flowersIncluded": [
            {"name": "Tulip Oranye", "quantity": 5},
            {"name": "Lily Oranye", "quantity": 2},
            {"name": "Lily Putih", "quantity": 2},
        ],
        "wrappingName": "Kuning Wrap",
        "fillerNames": ["Daisy Mini", "Kawat Bulu Spiral"],
        "otherNames": ["Pita Satin Pink"],
    },
    "Golden Meadow Sunflower Chenille Bouquet": {
        "flowersIncluded": [
            {"name": "Matahari Kuning", "quantity": 9},
        ],
        "wrappingName": "Hijau Sage",
        "fillerNames": ["Daun Eukaliptus"],
        "otherNames": ["Pita Satin Putih"],
    },
    "Ivory Tropics Anthurium & Tulip Bouquet": {
        "flowersIncluded": [
            {"name": "Anthurium Putih", "quantity": 1},
            {"name": "Calla Lily Putih", "quantity": 3},
        ],
        "wrappingName": "Kuning Wrap",
        "fillerNames": ["Chamomile", "Daun Eukaliptus"],
        "otherNames": ["Pita Satin Putih"],
    },
    "Tangerine Sunset Rustic Bouquet": {
        "flowersIncluded": [
            {"name": "Mawar Oranye", "quantity": 2},
            {"name": "Lily Oranye", "quantity": 1},
            {"name": "Peony Putih", "quantity": 3},
            {"name": "Anthurium Putih", "quantity": 1},
        ],
        "wrappingName": "Kertas Coklat",
        "fillerNames": ["Daun Eukaliptus"],
        "otherNames": ["Pita Satin Putih"],
    },
    "Radiant Garden Fiesta Grand Bouquet": {
        "flowersIncluded": [
            {"name": "Matahari Kuning", "quantity": 2},
            {"name": "Lily Stargazer Pink", "quantity": 2},
            {"name": "Peony Merah", "quantity": 1},
            {"name": "Tulip Pink", "quantity": 2},
            {"name": "Peony Putih", "quantity": 2},
        ],
        "wrappingName": "Soft Pink",
        "fillerNames": ["Daisy Mini"],
        "otherNames": ["Pita Satin Putih"],
    },
    "Blush & Lilac Fairy Chenille Bouquet": {
        "flowersIncluded": [
            {"name": "Lili Kawatbulu Ungu Lilac", "quantity": 3},
            {"name": "Lily Stargazer Pink", "quantity": 1},
            {"name": "Peony Pink", "quantity": 1},
            {"name": "Peony Lilac", "quantity": 2},
        ],
        "wrappingName": "Ungu Lilac Pastel",
        "fillerNames": ["Daisy Mini"],
        "otherNames": ["Pita Satin Pink"],
    },
    "Chic Polka Stargazer & Anthurium Bouquet": {
        "flowersIncluded": [
            {"name": "Lily Stargazer Pink", "quantity": 4},
            {"name": "Anthurium Pink Fuschia", "quantity": 1},
            {"name": "Anthurium Putih", "quantity": 1},
            {"name": "Anyelir Pompom Pink", "quantity": 3},
        ],
        "wrappingName": "Putih Polkadot",
        "fillerNames": ["Daun Eukaliptus"],
        "otherNames": ["Pita Satin Pink"],
    },
    "Crimson Polka Glamour Bouquet": {
        "flowersIncluded": [
            {"name": "Lily Stargazer Pink", "quantity": 4},
            {"name": "Anthurium Merah", "quantity": 2},
            {"name": "Calla Lily Maroon", "quantity": 1},
            {"name": "Mawar Burgundy", "quantity": 3},
            {"name": "Peony Merah", "quantity": 3},
        ],
        "wrappingName": "Polkadot Wrap",
        "fillerNames": ["Daun Eukaliptus"],
        "otherNames": ["Pita Satin Burgundy"],
    },
    "Sunny Sage 7-Sunflower Bouquet": {
        "flowersIncluded": [
            {"name": "Matahari Kuning", "quantity": 7},
        ],
        "wrappingName": "Hijau Sage",
        "fillerNames": ["Kawat Bulu Spiral", "Daun Eukaliptus", "Daisy Mini"],
        "otherNames": ["Pita Satin Putih"],
    },
    "Petite Single Sunflower Cheer": {
        "flowersIncluded": [
            {"name": "Matahari Kuning", "quantity": 1},
            {"name": "Gerbera Daisy Putih", "quantity": 2},
        ],
        "wrappingName": "Kuning Wrap",
        "fillerNames": ["Daisy Mini", "Daun Eukaliptus"],
        "otherNames": ["Pita Satin Putih"],
    },
    "Velvet Crimson & Orchid Noir Bouquet": {
        "flowersIncluded": [
            {"name": "Matahari Maroon", "quantity": 2},
            {"name": "Peony Merah", "quantity": 3},
            {"name": "Gerbera Daisy Putih", "quantity": 1},
            {"name": "Mawar Burgundy", "quantity": 2},
        ],
        "wrappingName": "Matte Black",
        "fillerNames": ["Tangkai Berry", "Daun Eukaliptus"],
        "otherNames": ["Pita Satin Pink"],
    },
    "Sage Heart Tropical Bloom Bouquet": {
        "flowersIncluded": [
            {"name": "Lily Stargazer Pink", "quantity": 1},
            {"name": "Anthurium Pink Fuschia", "quantity": 1},
            {"name": "Anthurium Kuning", "quantity": 1},
            {"name": "Matahari Hijau", "quantity": 3},
            {"name": "Peony Putih", "quantity": 1},
        ],
        "wrappingName": "Hijau Sage",
        "fillerNames": ["Daun Eukaliptus"],
        "otherNames": ["Pita Satin Pink"],
    },
    "Peach Gingham Sweet Lily Bouquet": {
        "flowersIncluded": [
            {"name": "Anthurium Kuning", "quantity": 1},
            {"name": "Lily Stargazer Pink", "quantity": 1},
            {"name": "Matahari Hijau", "quantity": 1},
            {"name": "Peony Pink", "quantity": 1},
        ],
        "wrappingName": "Gingham Kotak Pastel",
        "fillerNames": ["Kawat Bulu Spiral", "Daisy Mini"],
        "otherNames": ["Pita Satin Putih"],
    },
    "Pastel Orchid Prism Mini Bouquet": {
        "flowersIncluded": [
            {"name": "Orchid Pink", "quantity": 2},
            {"name": "Lily Stargazer Pink", "quantity": 1},
            {"name": "Orchid Ungu", "quantity": 1},
        ],
        "wrappingName": "Ungu Lilac Pastel",
        "fillerNames": ["Chamomile"],
        "otherNames": ["Pita Satin Pink"],
    },
    "Aurora Rainbow Holographic Bouquet": {
        "flowersIncluded": [
            {"name": "Anthurium Kuning", "quantity": 1},
            {"name": "Matahari Kuning", "quantity": 1},
            {"name": "Lily Stargazer Pink", "quantity": 1},
            {"name": "Peony Lilac", "quantity": 2},
        ],
        "wrappingName": "Soft Pink",
        "fillerNames": ["Daisy Mini"],
        "otherNames": ["Pita Satin Pink"],
    },
    "Iridescent Fairy Wing Lilac Bouquet": {
        "flowersIncluded": [
            {"name": "Lily Stargazer Pink", "quantity": 1},
            {"name": "Orchid Pink", "quantity": 2},
            {"name": "Peony Lilac", "quantity": 2},
            {"name": "Peony Pink", "quantity": 1},
        ],
        "wrappingName": "Sayap Malaikat",
        "fillerNames": ["Kawat Bulu Spiral", "Daisy Mini"],
        "otherNames": ["Pita Satin Ungu"],
    },
    "Sweet Blush Gingham Orchid Bouquet": {
        "flowersIncluded": [
            {"name": "Lily Stargazer Pink", "quantity": 1},
            {"name": "Orchid Pink", "quantity": 2},
            {"name": "Peony Pink", "quantity": 3},
            {"name": "Peony Putih", "quantity": 1},
        ],
        "wrappingName": "Gingham Kotak Pastel",
        "fillerNames": ["Chamomile"],
        "otherNames": ["Pita Satin Pink"],
    },
    "Coral Glow Luxury Lily & Anthurium Bouquet": {
        "flowersIncluded": [
            {"name": "Lily Stargazer Pink", "quantity": 3},
            {"name": "Lily Putih", "quantity": 1},
            {"name": "Anthurium Pink Fuschia", "quantity": 1},
            {"name": "Orchid Pink", "quantity": 2},
            {"name": "Gerbera Daisy Putih", "quantity": 2},
            {"name": "Peony Pink", "quantity": 2},
        ],
        "wrappingName": "Soft Pink",
        "fillerNames": ["Chamomile", "Kawat Bulu Spiral"],
        "otherNames": ["Pita Satin Pink"],
    },
    "Rose Quartz Frosted Lily Bouquet": {
        "flowersIncluded": [
            {"name": "Lily Stargazer Pink", "quantity": 3},
            {"name": "Gerbera Daisy Putih", "quantity": 2},
            {"name": "Peony Pink", "quantity": 3},
        ],
        "wrappingName": "Soft Pink",
        "fillerNames": ["Kawat Bulu Spiral"],
        "otherNames": ["Pita Satin Pink"],
    },
    "Amber Autumn Lily & Dahlia Bouquet": {
        "flowersIncluded": [
            {"name": "Lily Oranye", "quantity": 2},
            {"name": "Calla Lily Oranye", "quantity": 2},
            {"name": "Lily Putih", "quantity": 2},
            {"name": "Tulip Oranye", "quantity": 2},
        ],
        "wrappingName": "Kuning Wrap",
        "fillerNames": ["Daun Eukaliptus"],
        "otherNames": ["Pita Satin Burgundy"],
    },
}


def interleave_symmetrically(groups: List[Tuple[str, int]]) -> List[str]:
    """
    Distribusikan berbagai jenis bunga secara seimbang (round-robin) lalu tata
    dari tengah keluar agar kedua sisi kiri & kanan buket terlihat simetris & natural.
    """
    flat: List[str] = []
    remaining = [[aid, qty] for aid, qty in groups if qty > 0]
    while remaining:
        next_rem = []
        for pair in remaining:
            flat.append(pair[0])
            pair[1] -= 1
            if pair[1] > 0:
                next_rem.append(pair)
        remaining = next_rem

    # Tata center-out: elemen pertama di tengah, berikutnya bergantian kiri & kanan
    n = len(flat)
    arranged: List[str] = [""] * n
    center = n // 2
    for idx, aid in enumerate(flat):
        if idx == 0:
            pos = center
        else:
            step = (idx + 1) // 2
            pos = center - step if idx % 2 == 1 else center + step
            if pos < 0 or pos >= n:
                # Fallback slot kosong pertama
                pos = arranged.index("")
        arranged[pos] = aid
    return arranged


def radial_rotation(x: int, y: int, *, is_landscape_orchid: bool = False, max_deg: int = 26) -> int:
    """
    Hitung rotasi natural tangkai dari titik ikat buket (250, 345) agar
    semua tangkai mengarah rapi ke pangkal wrapping.
    """
    dx = x - 250
    dy = max(60, 345 - y)
    deg = math.degrees(math.atan2(dx, dy)) * 0.68
    limit = 10 if is_landscape_orchid else max_deg
    return max(-limit, min(limit, round(deg)))


def build_flower_arc_radial(
    flower_ids: List[str],
    *,
    orchid_biru_id: str,
    x_min: int,
    x_max: int,
    y_center: int,
    y_edge: int,
    z_base: int,
    max_deg: int,
) -> List[Dict[str, Any]]:
    n = len(flower_ids)
    if n == 0:
        return []
    if n == 1:
        aid = flower_ids[0]
        return [
            {
                "type": "flower",
                "assetId": aid,
                "x": 250,
                "y": y_center,
                "scale": 1,
                "rotation": 0,
                "zIndex": z_base + 1,
            }
        ]

    items: List[Dict[str, Any]] = []
    for idx, aid in enumerate(flower_ids):
        t = idx / (n - 1)  # 0.0 -> 1.0
        norm = (t - 0.5) * 2.0  # -1.0 -> +1.0
        x = round(x_min + t * (x_max - x_min))
        # Lengkungan parabola halus (lebih natural daripada V tajam)
        y = round(y_center + (norm * norm) * (y_edge - y_center))
        rot = radial_rotation(x, y, is_landscape_orchid=(aid == orchid_biru_id), max_deg=max_deg)
        # Tengah sedikit lebih depan daripada tepi
        z = z_base + (2 if abs(norm) < 0.35 else (1 if abs(norm) < 0.75 else 0))
        items.append(
            {
                "type": "flower",
                "assetId": aid,
                "x": x,
                "y": y,
                "scale": 1,
                "rotation": rot,
                "zIndex": z,
            }
        )
    return items


def build_preset_v2(
    flowers_included: List[Dict[str, Any]],
    wrapping_id: str,
    filler_ids: List[str],
    other_ids: List[str],
    flower_by_name: Dict[str, Dict[str, Any]],
    orchid_biru_id: str,
) -> Dict[str, Any]:
    items: List[Dict[str, Any]] = []

    # 1. Fillers di layer belakang (zIndex 1-2, rotasi radial lembut, scale=1)
    filler_slots = [
        {"x": 170, "y": 198, "rotation": -28, "zIndex": 1},
        {"x": 330, "y": 198, "rotation": 28, "zIndex": 1},
        {"x": 250, "y": 152, "rotation": 0, "zIndex": 2},
    ]
    for idx, fid in enumerate(list(dict.fromkeys(filler_ids))[:3]):
        slot = filler_slots[idx]
        items.append({"type": "filler", "assetId": fid, "scale": 1, **slot})

    # 2. Flowers: exact 1-to-1 quantity, interleaved symmetrically, radial fan rotation, scale=1
    groups = [(flower_by_name[f["name"]]["id"], int(f["quantity"])) for f in flowers_included]
    ordered_ids = interleave_symmetrically(groups)
    total = len(ordered_ids)

    if total <= 6:
        x_span = min(144, max(56, (total - 1) * 28)) if total > 1 else 0
        items.extend(
            build_flower_arc_radial(
                ordered_ids,
                orchid_biru_id=orchid_biru_id,
                x_min=round(250 - x_span / 2),
                x_max=round(250 + x_span / 2),
                y_center=172,
                y_edge=198,
                z_base=3,
                max_deg=24,
            )
        )
    else:
        back_count = math.ceil(total / 2)
        back_ids = ordered_ids[:back_count]
        front_ids = ordered_ids[back_count:]
        items.extend(
            build_flower_arc_radial(
                back_ids,
                orchid_biru_id=orchid_biru_id,
                x_min=168,
                x_max=332,
                y_center=146,
                y_edge=178,
                z_base=3,
                max_deg=28,
            )
        )
        items.extend(
            build_flower_arc_radial(
                front_ids,
                orchid_biru_id=orchid_biru_id,
                x_min=182,
                x_max=318,
                y_center=182,
                y_edge=210,
                z_base=4,
                max_deg=22,
            )
        )

    # 3. Others / Pita Satin di area ikatan bawah (zIndex 6, rotation=0, scale=1)
    for idx, oid in enumerate(list(dict.fromkeys(other_ids))[:1]):
        items.append(
            {
                "type": "other",
                "assetId": oid,
                "x": 250,
                "y": 325,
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
        assets: Dict[str, List[Dict[str, Any]]] = {}
        for kind in ("flowers", "fillers", "others", "wrappings"):
            _, res = client.request_json("GET", f"/assets/{kind}", require_auth=False)
            assets[kind] = list(res.get("data") or [])

        flw_by_name = {x["name"]: x for x in assets["flowers"]}
        flr_by_name = {x["name"]: x for x in assets["fillers"]}
        oth_by_name = {x["name"]: x for x in assets["others"]}
        wrp_by_name = {x["name"]: x for x in assets["wrappings"]}
        flw_by_id = {x["id"]: x for x in assets["flowers"]}
        flr_by_id = {x["id"]: x for x in assets["fillers"]}
        oth_by_id = {x["id"]: x for x in assets["others"]}
        wrp_by_id = {x["id"]: x for x in assets["wrappings"]}
        orchid_biru_id = flw_by_name["Orchid Biru"]["id"]

        _, cat_res = client.request_json("GET", "/admin/catalog")
        catalog = list(cat_res.get("data") or [])
        print(f"Memperbarui preset & elemen untuk {len(catalog)} produk katalog...\n")

        updated = 0
        failed = 0
        for idx, prod in enumerate(catalog, 1):
            name = prod["name"]
            upgrade = VISUAL_UPGRADES_BY_NAME.get(name)

            if upgrade:
                flowers_inc = upgrade["flowersIncluded"]
                wrapping_id = wrp_by_name[upgrade["wrappingName"]]["id"]
                filler_ids = [flr_by_name[n]["id"] for n in upgrade["fillerNames"]]
                other_ids = [oth_by_name[n]["id"] for n in upgrade["otherNames"]]
            else:
                flowers_inc = prod["flowersIncluded"]
                bp = prod.get("builderPreset") or {}
                wrapping_id = bp.get("wrappingId")
                if wrapping_id not in wrp_by_id:
                    wrapping_id = wrp_by_name["Soft Pink"]["id"]
                filler_ids = [
                    it["assetId"]
                    for it in (bp.get("items") or [])
                    if it.get("type") == "filler" and it.get("assetId") in flr_by_id
                ]
                other_ids = [
                    it["assetId"]
                    for it in (bp.get("items") or [])
                    if it.get("type") == "other" and it.get("assetId") in oth_by_id
                ]

            preset = build_preset_v2(
                flowers_inc, wrapping_id, filler_ids, other_ids, flw_by_name, orchid_biru_id
            )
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
                "flowersIncluded": flowers_inc,
                "wrappingColor": prod["wrappingColor"],
                "size": prod["size"],
                "builderPreset": preset,
                "isActive": bool(prod.get("isActive", True)),
            }
            try:
                _, upd = client.request_json("PUT", f"/admin/catalog/{prod['id']}", payload)
                saved = upd["data"]
                updated += 1
                wrp_label = wrp_by_id[preset["wrappingId"]]["name"]
                flw_summary = ", ".join(f"{f['name']}({f['quantity']})" for f in saved["flowersIncluded"])
                print(
                    f"  [{idx:02d}/{len(catalog)}] 200 OK | {saved['name']} | "
                    f"wrp='{wrp_label}' | items={len(preset['items'])} | flowers=[{flw_summary}]"
                )
            except Exception as exc:
                failed += 1
                print(f"  [{idx:02d}/{len(catalog)}] GAGAL | {name}: {exc}")

        # Verifikasi akhir live production
        _, pub = client.request_json("GET", "/catalog", require_auth=False)
        live = list(pub.get("data") or [])
        ok_count = 0
        for p in live:
            bp = p.get("builderPreset") or {}
            its = bp.get("items") or []
            exp = collections.Counter()
            for f in p.get("flowersIncluded") or []:
                exp[flw_by_name[f["name"]]["id"]] += int(f["quantity"])
            act = collections.Counter(it["assetId"] for it in its if it["type"] == "flower")
            if (
                bp.get("wrappingId") in wrp_by_id
                and all(it.get("scale") == 1 for it in its)
                and exp == act
                and len({(it["x"], it["y"]) for it in its}) == len(its)
            ):
                ok_count += 1

        print("\n" + "=" * 76)
        print(f" VERIFIKASI AKHIR | Updated={updated}/{len(catalog)} | Failed={failed} | Compliant={ok_count}/{len(live)}")
        print("=" * 76)
        return 0 if failed == 0 and ok_count == len(live) else 2
    finally:
        client.logout()


if __name__ == "__main__":
    sys.exit(main())
