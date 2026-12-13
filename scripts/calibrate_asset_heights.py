#!/usr/bin/env python3
"""
BloomCraft AI - Canvas Proportional Height Calibration (~500px Canvas)
======================================================================
Memperbarui `defaultHeightPx` untuk seluruh 48 aset kanvas aktif
(37 flowers, 5 fillers, 6 others) di server production agar tinggi & lebar
proporsionalnya realistis secara botani pada kanvas ~500 px (scale = 1).

Keamanan:
- Tidak ada kredensial hardcoded. Baca API_BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD
  (atau ADMIN_TOKEN) dari environment variables.
- Mempertahankan utuh `name`, `imageUrl`, `thumbnailUrl`, `unitPrice`, `isActive`.
"""

from __future__ import annotations

import os
import sys
from typing import Dict

from scripts.reconcile_ground_truth_assets import AdminApiClient

# Tinggi proporsional terkalibrasi (px) untuk kanvas ~500 px berdasarkan
# rasio aspek aktual file .webp dan ukuran botani (kelopak + tangkai):
CALIBRATED_HEIGHTS: Dict[str, Dict[str, int]] = {
    "flowers": {
        # Anthurium (heart spathe + long slender stem)
        "Anthurium Kuning": 205,
        "Anthurium Maroon": 205,
        "Anthurium Merah": 210,
        "Anthurium Oranye": 205,
        "Anthurium Pink Fuschia": 205,
        "Anthurium Putih": 215,
        # Anyelir & Gerbera (medium round bloom + stem)
        "Anyelir Pompom Pink": 185,
        "Gerbera Daisy Putih": 195,
        # Calla Lily (slender trumpet bloom + long stem)
        "Calla Lily Maroon": 225,
        "Calla Lily Oranye": 215,
        "Calla Lily Putih": 215,
        # Lili Kawat Bulu (handmade chenille lily)
        "Lili Kawatbulu Biru": 210,
        "Lili Kawatbulu Ungu Lilac": 205,
        # Lily & Stargazer (large focal trumpet bloom + leaves)
        "Lily Biru": 220,
        "Lily Dongker": 220,
        "Lily Maroon": 220,
        "Lily Oranye": 215,
        "Lily Putih": 220,
        "Lily Stargazer Pink": 220,
        # Matahari / Sunflower (bold large focal bloom)
        "Matahari Hijau": 220,
        "Matahari Kuning": 220,
        "Matahari Maroon": 220,
        # Mawar / Rose (classic medium-large bloom + stem)
        "Mawar Burgundy": 200,
        "Mawar Oranye": 200,
        # Orchid (multi-bloom arching sprays; Orchid Biru is landscape 2048x1536)
        "Orchid Biru": 165,
        "Orchid Pink": 240,
        "Orchid Putih": 225,
        "Orchid Ungu": 240,
        # Peony (Peony Maroon & Putih are wider 1536x2048; Lilac/Merah/Pink are 1024x2048)
        "Peony Lilac": 205,
        "Peony Maroon": 155,
        "Peony Merah": 205,
        "Peony Pink": 205,
        "Peony Putih": 155,
        # Tulip (Tulip Oranye has wider foliage 1365x2048)
        "Tulip Biru": 200,
        "Tulip Maroon": 200,
        "Tulip Oranye": 185,
        "Tulip Pink": 205,
    },
    "fillers": {
        "Daun Eukaliptus": 260,     # Monstera + Eucalyptus backdrop spray
        "Daisy Mini": 245,          # Tall delicate baby's breath / daisy stems
        "Chamomile": 225,           # Wide bushy chamomile spray (1638x2048)
        "Tangkai Berry": 230,       # Slender tall berry stem (732x2048)
        "Kawat Bulu Spiral": 210,   # Playful chenille spiral accent
    },
    "others": {
        "Pita Satin Biru": 155,
        "Pita Satin Burgundy": 150,
        "Pita Satin Hitam": 160,
        "Pita Satin Pink": 160,
        "Pita Satin Putih": 155,
        "Pita Satin Ungu": 160,
    },
}


def main() -> int:
    base_url = os.environ.get("API_BASE_URL", "https://apibloom.perdfolio.space")
    email = os.environ.get("ADMIN_EMAIL", "")
    password = os.environ.get("ADMIN_PASSWORD", "")
    token = os.environ.get("ADMIN_TOKEN", "")

    client = AdminApiClient(base_url, "/api/v1")
    if token:
        client.token = token
    else:
        if not email or not password:
            print("[ERROR] Set ADMIN_EMAIL & ADMIN_PASSWORD atau ADMIN_TOKEN.")
            return 1
        client.login(email, password)

    updated = 0
    failed = 0
    try:
        for category in ("flowers", "fillers", "others"):
            _, res = client.request_json("GET", f"/assets/{category}", require_auth=False)
            items = list(res.get("data") or [])
            targets = CALIBRATED_HEIGHTS[category]
            print(f"\n[{category.upper()}] Memperbarui {len(items)} aset aktif...")
            for idx, item in enumerate(items, 1):
                name = item["name"]
                new_h = targets.get(name)
                if new_h is None:
                    print(f"  [WARN] '{name}' tidak ada di tabel kalibrasi, dilewati.")
                    continue
                old_h = item.get("defaultHeightPx")
                payload = {
                    "name": item["name"],
                    "imageUrl": item["imageUrl"],
                    "thumbnailUrl": item.get("thumbnailUrl"),
                    "unitPrice": int(item["unitPrice"]),
                    "defaultHeightPx": int(new_h),
                    "isActive": bool(item.get("isActive", True)),
                }
                try:
                    _, upd = client.request_json("PUT", f"/admin/assets/{category}/{item['id']}", payload)
                    saved = upd["data"]
                    updated += 1
                    print(f"  [{idx:02d}/{len(items)}] 200 OK | {saved['name']} | {old_h}px -> {saved['defaultHeightPx']}px")
                except Exception as exc:
                    failed += 1
                    print(f"  [{idx:02d}/{len(items)}] GAGAL | {name}: {exc}")

        print("\n" + "=" * 68)
        print(f" SELESAI | Updated={updated} | Failed={failed}")
        print("=" * 68)
        return 0 if failed == 0 else 2
    finally:
        client.logout()


if __name__ == "__main__":
    sys.exit(main())
