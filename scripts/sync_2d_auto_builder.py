#!/usr/bin/env python3
"""
BloomCraft AI - 2D Auto-Builder Preset Audit & Sync Script
==========================================================
Mengikuti instruksi pada `feat_2d_auto_builder.md`:
1. GET data katalog aktual dan aset resmi (flowers, fillers, others, wrappings)
   dari API production (`https://apibloom.perdfolio.space/api/v1`) dan simpan
   backup snapshot ke `tmp/prod_catalog_backup.json` & `tmp/prod_assets_snapshot.json`.
2. Audit kesesuaian `flowersIncluded` vs `builderPreset.items` untuk setiap katalog:
   - Jumlah dan jenis bunga di `builderPreset.items` (`type="flower"`) WAJIB
     100% cocok 1-to-1 dengan kuantitas & nama bunga resmi di `flowersIncluded`.
   - Seluruh elemen (`flower`, `filler`, `other`) WAJIB menggunakan `scale: 1`.
   - Tata letak `(x, y, rotation, zIndex)` disusun rapi dalam pola lengkung buket
     (mengikuti geometri kanvas 2D Builder) tanpa koordinat bertumpuk identik.
3. Simpan rencana edit lokal di `tmp/catalog_2d_edit_plan.json` (`--dry-run`),
   lalu eksekusi `PUT /api/v1/admin/catalog/:id` saat `--apply` dijalankan
   (dengan mempertahankan seluruh field katalog eksisting).
4. Verifikasi akhir via GET ulang ke API production.

Keamanan:
- Tidak ada kredensial/token hardcoded. Gunakan environment variables:
  API_BASE_URL, API_PREFIX, ADMIN_EMAIL, ADMIN_PASSWORD, atau ADMIN_TOKEN.
"""

from __future__ import annotations

import argparse
import collections
import datetime
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

REQUEST_DELAY_SECONDS = 0.25
MAX_RETRIES_ON_429 = 3

FILLER_POSITIONS = [
    {"x": 165, "y": 212, "rotation": -26, "zIndex": 1},
    {"x": 335, "y": 212, "rotation": 26, "zIndex": 1},
    {"x": 250, "y": 140, "rotation": 0, "zIndex": 2},
]
OTHER_POSITIONS = [
    {"x": 250, "y": 310, "rotation": 0, "zIndex": 6},
    {"x": 250, "y": 285, "rotation": 0, "zIndex": 7},
]


class ApiError(RuntimeError):
    def __init__(self, status_code: int, message: str, raw_body: str = "") -> None:
        super().__init__(f"HTTP {status_code}: {message}")
        self.status_code = status_code
        self.message = message
        self.raw_body = raw_body


class BloomCraftClient:
    def __init__(self, base_url: str, api_prefix: str = "/api/v1", timeout: int = 45) -> None:
        clean_base = base_url.rstrip("/")
        clean_prefix = "/" + api_prefix.strip("/") if api_prefix.strip("/") else ""
        self.api_root = f"{clean_base}{clean_prefix}"
        self.timeout = timeout
        self.token: Optional[str] = None
        self.logged_in = False

    def _request(
        self,
        method: str,
        path: str,
        payload: Optional[Dict[str, Any]] = None,
        require_auth: bool = True,
    ) -> Tuple[int, Dict[str, Any]]:
        url = f"{self.api_root}{path}"
        headers: Dict[str, str] = {"Accept": "application/json"}
        body: Optional[bytes] = None
        if method in {"POST", "PUT", "PATCH"}:
            body = json.dumps(payload if payload is not None else {}).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if require_auth:
            if not self.token:
                raise RuntimeError("Token admin belum tersedia.")
            headers["Authorization"] = f"Bearer {self.token}"

        for attempt in range(MAX_RETRIES_ON_429 + 1):
            req = urllib.request.Request(url=url, data=body, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    status = resp.getcode()
                    raw = resp.read().decode("utf-8", errors="replace")
                    if REQUEST_DELAY_SECONDS > 0:
                        time.sleep(REQUEST_DELAY_SECONDS)
                    return status, (json.loads(raw) if raw else {})
            except urllib.error.HTTPError as exc:
                raw = exc.read().decode("utf-8", errors="replace")
                msg = raw
                try:
                    parsed = json.loads(raw)
                    if isinstance(parsed, dict) and parsed.get("message"):
                        msg = str(parsed["message"])
                except json.JSONDecodeError:
                    pass
                if exc.code == 429 and attempt < MAX_RETRIES_ON_429:
                    retry_after = exc.headers.get("Retry-After")
                    wait_sec = int(retry_after) if retry_after and retry_after.isdigit() else 15 * (attempt + 1)
                    print(f"  [RATE LIMIT 429] Menunggu {wait_sec}s...")
                    time.sleep(wait_sec)
                    continue
                raise ApiError(exc.code, msg, raw) from exc
            except urllib.error.URLError as exc:
                raise RuntimeError(f"Gagal terhubung ke {url}: {exc.reason}") from exc

        raise RuntimeError(f"Request gagal setelah retry: {url}")

    def login(self, email: str, password: str) -> Dict[str, Any]:
        status, res = self._request("POST", "/admin/auth/login", {"email": email, "password": password}, require_auth=False)
        if status != 200:
            raise ApiError(status, f"Login gagal: {res}")
        data = res.get("data") or {}
        token = data.get("token") or data.get("accessToken")
        if not token:
            raise RuntimeError("Respons login tidak mengembalikan token.")
        self.token = token
        self.logged_in = True
        return data

    def logout(self) -> None:
        if not self.token or not self.logged_in:
            return
        try:
            self._request("POST", "/admin/auth/logout", {}, require_auth=True)
        finally:
            self.token = None
            self.logged_in = False

    def get_assets(self) -> Dict[str, List[Dict[str, Any]]]:
        result: Dict[str, List[Dict[str, Any]]] = {}
        for kind in ("flowers", "fillers", "others", "wrappings"):
            _, res = self._request("GET", f"/assets/{kind}", require_auth=False)
            result[kind] = list(res.get("data") or [])
        return result

    def get_public_catalog(self) -> List[Dict[str, Any]]:
        _, res = self._request("GET", "/catalog", require_auth=False)
        return list(res.get("data") or [])

    def get_admin_catalog(self) -> List[Dict[str, Any]]:
        _, res = self._request("GET", "/admin/catalog", require_auth=True)
        return list(res.get("data") or [])

    def update_catalog(self, product_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        status, res = self._request("PUT", f"/admin/catalog/{product_id}", payload, require_auth=True)
        if status != 200:
            raise ApiError(status, f"Update gagal: {res}")
        return dict(res.get("data") or {})


def place_flower_arc(
    asset_ids: List[str],
    *,
    x_min: int,
    x_max: int,
    y_center: int,
    y_edge: int,
    max_rot: int,
    z_base: int,
) -> List[Dict[str, Any]]:
    """Susun daftar bunga dalam 1 baris lengkung simetris dengan scale=1."""
    n = len(asset_ids)
    items: List[Dict[str, Any]] = []
    if n == 0:
        return items
    if n == 1:
        return [
            {
                "type": "flower",
                "assetId": asset_ids[0],
                "x": round((x_min + x_max) / 2),
                "y": y_center,
                "scale": 1,
                "rotation": 0,
                "zIndex": z_base + 1,
            }
        ]

    for idx, aid in enumerate(asset_ids):
        t = idx / (n - 1)  # 0.0 -> 1.0
        norm = (t - 0.5) * 2.0  # -1.0 -> +1.0
        x = round(x_min + t * (x_max - x_min))
        y = round(y_center + abs(norm) * (y_edge - y_center))
        rot = round(norm * max_rot)
        z = z_base + (idx % 3)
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


def build_flower_items_for_product(
    flowers_included: List[Dict[str, Any]],
    flower_by_name: Dict[str, Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """
    Bangun daftar item `type="flower"` yang 100% cocok 1-to-1 dengan `flowersIncluded`
    (jenis dan kuantitas) dan semuanya memiliki `scale: 1`.
    """
    expanded_ids: List[str] = []
    for entry in flowers_included:
        fname = str(entry["name"])
        qty = int(entry["quantity"])
        if fname not in flower_by_name:
            raise ValueError(f"Nama bunga '{fname}' tidak ditemukan di GET /api/v1/assets/flowers!")
        expanded_ids.extend([flower_by_name[fname]["id"]] * qty)

    total = len(expanded_ids)
    if total <= 7:
        # 1 baris lengkung elegan (sesuai geometri referensi kanvas 2D Builder)
        x_span = min(140, max(50, (total - 1) * 26)) if total > 1 else 0
        x_min = round(250 - x_span / 2)
        x_max = round(250 + x_span / 2)
        y_edge = 175 + min(28, max(10, (total - 1) * 5))
        max_rot = min(22, max(8, (total - 1) * 4))
        return place_flower_arc(
            expanded_ids,
            x_min=x_min,
            x_max=x_max,
            y_center=175,
            y_edge=y_edge,
            max_rot=max_rot,
            z_base=3,
        )

    # > 7 bunga: bagi menjadi 2 baris lengkung konsentris (belakang lebih tinggi, depan lebih rendah)
    back_count = math.ceil(total / 2)
    back_ids = expanded_ids[:back_count]
    front_ids = expanded_ids[back_count:]

    back_items = place_flower_arc(
        back_ids,
        x_min=172,
        x_max=328,
        y_center=148,
        y_edge=178,
        max_rot=24,
        z_base=3,
    )
    front_items = place_flower_arc(
        front_ids,
        x_min=182,
        x_max=318,
        y_center=184,
        y_edge=212,
        max_rot=20,
        z_base=4,
    )
    return back_items + front_items


def is_preset_already_compliant(
    product: Dict[str, Any],
    flower_by_name: Dict[str, Dict[str, Any]],
    assets_by_kind: Dict[str, Dict[str, Dict[str, Any]]],
) -> bool:
    bp = product.get("builderPreset")
    if not isinstance(bp, dict):
        return False
    wid = bp.get("wrappingId")
    if wid not in assets_by_kind["wrappings"]:
        return False
    items = bp.get("items") or []
    if not items:
        return False

    # Semua scale wajib == 1
    if any(it.get("scale") != 1 for it in items):
        return False

    # Tidak boleh ada koordinat (x, y) identik
    coords = [(it.get("x"), it.get("y")) for it in items]
    if len(coords) != len(set(coords)):
        return False

    # Semua assetId wajib valid
    for it in items:
        t = it.get("type")
        aid = it.get("assetId")
        pool = {"flower": assets_by_kind["flowers"], "filler": assets_by_kind["fillers"], "other": assets_by_kind["others"]}.get(t)
        if not pool or aid not in pool:
            return False

    # Kuantitas bunga di preset wajib persis sama dengan flowersIncluded
    expected_counts: Dict[str, int] = collections.Counter()
    for f in product.get("flowersIncluded") or []:
        fname = f.get("name")
        if fname not in flower_by_name:
            return False
        expected_counts[flower_by_name[fname]["id"]] += int(f.get("quantity", 0))

    actual_counts: Dict[str, int] = collections.Counter(
        it["assetId"] for it in items if it.get("type") == "flower"
    )
    return expected_counts == actual_counts


def build_updated_payload(
    product: Dict[str, Any],
    flower_by_name: Dict[str, Dict[str, Any]],
    assets_by_kind: Dict[str, Dict[str, Dict[str, Any]]],
) -> Dict[str, Any]:
    bp = product.get("builderPreset") or {}
    wrapping_id = bp.get("wrappingId")
    if wrapping_id not in assets_by_kind["wrappings"]:
        wrapping_id = next(iter(assets_by_kind["wrappings"].keys()), None)

    existing_items = bp.get("items") or []
    existing_fillers = [
        it["assetId"]
        for it in existing_items
        if it.get("type") == "filler" and it.get("assetId") in assets_by_kind["fillers"]
    ]
    existing_others = [
        it["assetId"]
        for it in existing_items
        if it.get("type") == "other" and it.get("assetId") in assets_by_kind["others"]
    ]
    # Deduplicate sambil mempertahankan urutan
    unique_fillers = list(dict.fromkeys(existing_fillers))
    unique_others = list(dict.fromkeys(existing_others))

    new_items: List[Dict[str, Any]] = []

    # 1. Filler di layer belakang (zIndex 1-2, scale=1)
    for idx, flr_id in enumerate(unique_fillers[: len(FILLER_POSITIONS)]):
        pos = FILLER_POSITIONS[idx]
        new_items.append({"type": "filler", "assetId": flr_id, "scale": 1, **pos})

    # 2. Bunga sesuai exact quantities flowersIncluded (zIndex 3-5, scale=1)
    flower_items = build_flower_items_for_product(product["flowersIncluded"], flower_by_name)
    new_items.extend(flower_items)

    # 3. Others / pita di layer depan (zIndex 6+, scale=1)
    for idx, oth_id in enumerate(unique_others[: len(OTHER_POSITIONS)]):
        pos = OTHER_POSITIONS[idx]
        new_items.append({"type": "other", "assetId": oth_id, "scale": 1, **pos})

    # Pastikan tidak ada bentrok koordinat (x, y) antar semua item
    seen_coords = set()
    for it in new_items:
        while (it["x"], it["y"]) in seen_coords:
            it["y"] += 4
        seen_coords.add((it["x"], it["y"]))

    return {
        "imageUrl": product["imageUrl"],
        "name": product["name"],
        "slug": product["slug"],
        "shortDescription": product["shortDescription"],
        "description": product["description"],
        "price": int(product["price"]),
        "discountPrice": int(product["discountPrice"]) if product.get("discountPrice") is not None else None,
        "currency": product.get("currency", "IDR"),
        "category": product["category"],
        "occasion": list(product["occasion"]),
        "tags": list(product["tags"]),
        "flowersIncluded": [
            {"name": str(f["name"]), "quantity": int(f["quantity"])}
            for f in product["flowersIncluded"]
        ],
        "wrappingColor": product["wrappingColor"],
        "size": product["size"],
        "builderPreset": {
            "wrappingId": wrapping_id,
            "items": new_items,
        },
        "isActive": bool(product.get("isActive", True)),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="BloomCraft 2D Auto-Builder Preset Sync")
    parser.add_argument("--api-base-url", default=os.environ.get("API_BASE_URL", "https://apibloom.perdfolio.space"))
    parser.add_argument("--api-prefix", default=os.environ.get("API_PREFIX", "/api/v1"))
    parser.add_argument("--admin-email", default=os.environ.get("ADMIN_EMAIL", ""))
    parser.add_argument("--admin-password", default=os.environ.get("ADMIN_PASSWORD", ""))
    parser.add_argument("--admin-token", default=os.environ.get("ADMIN_TOKEN", ""))
    parser.add_argument("--from-snapshot", action="store_true", help="Gunakan snapshot lokal di tmp/ tanpa GET ulang")
    parser.add_argument("--apply", action="store_true", help="Eksekusi PUT /api/v1/admin/catalog/:id ke server")
    args = parser.parse_args()

    tmp_dir = Path("tmp")
    tmp_dir.mkdir(exist_ok=True)
    backup_catalog_path = tmp_dir / "prod_catalog_backup.json"
    backup_assets_path = tmp_dir / "prod_assets_snapshot.json"
    plan_path = tmp_dir / "catalog_2d_edit_plan.json"

    client = BloomCraftClient(base_url=args.api_base_url, api_prefix=args.api_prefix)

    if args.from_snapshot and backup_catalog_path.is_file() and backup_assets_path.is_file():
        assets = json.loads(backup_assets_path.read_text(encoding="utf-8"))
        catalog = json.loads(backup_catalog_path.read_text(encoding="utf-8"))
        print(f"[SNAPSHOT] Memuat snapshot lokal ({len(catalog)} produk katalog).")
    else:
        print(f"[GET] Mengambil data aset & katalog aktual dari {args.api_base_url}...")
        assets = client.get_assets()
        catalog = client.get_public_catalog()
        backup_assets_path.write_text(json.dumps(assets, indent=2, ensure_ascii=False), encoding="utf-8")
        backup_catalog_path.write_text(json.dumps(catalog, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"[BACKUP] Tersimpan di {backup_catalog_path} & {backup_assets_path}.")

    assets_by_kind = {
        kind: {item["id"]: item for item in items} for kind, items in assets.items()
    }
    flower_by_name = {item["name"]: item for item in assets["flowers"]}

    edit_plan: List[Dict[str, Any]] = []
    already_ok: List[str] = []

    for prod in catalog:
        if is_preset_already_compliant(prod, flower_by_name, assets_by_kind):
            already_ok.append(prod["id"])
            continue
        updated_payload = build_updated_payload(prod, flower_by_name, assets_by_kind)
        # Validasi ketat hasil staging sebelum masuk edit_plan
        temp_prod = {"id": prod["id"], **updated_payload}
        if not is_preset_already_compliant(temp_prod, flower_by_name, assets_by_kind):
            raise RuntimeError(f"Staging payload untuk '{prod['name']}' gagal validasi compliance!")
        edit_plan.append(
            {
                "id": prod["id"],
                "name": prod["name"],
                "oldFlowerItemCount": len(
                    [it for it in (prod.get("builderPreset") or {}).get("items") or [] if it.get("type") == "flower"]
                ),
                "newFlowerItemCount": len(
                    [it for it in updated_payload["builderPreset"]["items"] if it.get("type") == "flower"]
                ),
                "totalPresetItems": len(updated_payload["builderPreset"]["items"]),
                "payload": updated_payload,
            }
        )

    plan_doc = {
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "totalCatalog": len(catalog),
        "alreadyCompliant": len(already_ok),
        "toUpdate": len(edit_plan),
        "items": edit_plan,
    }
    plan_path.write_text(json.dumps(plan_doc, indent=2, ensure_ascii=False), encoding="utf-8")

    print("=" * 76)
    print(" STAGING RENCANA EDIT 2D AUTO-BUILDER (scale=1 & exact flower match)")
    print("=" * 76)
    print(f"Total katalog diaudit   : {len(catalog)}")
    print(f"Sudah 100% sesuai       : {len(already_ok)}")
    print(f"Perlu di-update (PUT)   : {len(edit_plan)}")
    print(f"File rencana edit       : {plan_path}")
    print("-" * 76)
    for idx, item in enumerate(edit_plan, 1):
        flw_str = ", ".join(f"{f['name']}({f['quantity']})" for f in item["payload"]["flowersIncluded"])
        print(
            f"  [{idx:02d}/{len(edit_plan)}] {item['name']} ({item['id']}) | "
            f"presetFlower: {item['oldFlowerItemCount']} -> {item['newFlowerItemCount']} | "
            f"totalItems={item['totalPresetItems']} | flowers=[{flw_str}]"
        )

    if not args.apply:
        print("\n[DRY RUN] Selesai tanpa mengirim PUT ke server. Jalankan dengan --apply untuk eksekusi.")
        return 0

    if args.admin_token:
        client.token = args.admin_token
    else:
        if not args.admin_email or not args.admin_password:
            print("\n[ERROR] Set ADMIN_EMAIL & ADMIN_PASSWORD atau ADMIN_TOKEN untuk --apply.")
            return 1
        print(f"\n[AUTH] Login admin sebagai {args.admin_email}...")
        client.login(args.admin_email, args.admin_password)

    updated_count = 0
    failed: List[Dict[str, Any]] = []
    try:
        print(f"\n[APPLY] Mengeksekusi PUT untuk {len(edit_plan)} produk katalog...\n")
        for idx, item in enumerate(edit_plan, 1):
            try:
                res = client.update_catalog(item["id"], item["payload"])
                updated_count += 1
                print(
                    f"  [{idx:02d}/{len(edit_plan)}] 200 OK | id={res['id']} | "
                    f"name='{res['name']}' | items={len((res.get('builderPreset') or {}).get('items') or [])} (all scale=1)"
                )
            except (ApiError, RuntimeError) as exc:
                failed.append({"id": item["id"], "name": item["name"], "error": str(exc)})
                print(f"  [{idx:02d}/{len(edit_plan)}] GAGAL | id={item['id']} | {exc}")

        # Verifikasi akhir langsung di production
        print("\n" + "=" * 76)
        print(" VERIFIKASI AKHIR LIVE PRODUCTION")
        print("=" * 76)
        live_catalog = client.get_admin_catalog()
        compliant_final = 0
        non_compliant: List[str] = []
        for p in live_catalog:
            if is_preset_already_compliant(p, flower_by_name, assets_by_kind):
                compliant_final += 1
            else:
                non_compliant.append(f"{p['id']} ({p['name']})")

        print(f"Total produk di GET /api/v1/admin/catalog          : {len(live_catalog)}")
        print(f"Berhasil di-update (200 OK)                        : {updated_count}/{len(edit_plan)}")
        print(f"Gagal                                              : {len(failed)}")
        print(f"Lolos 100% verifikasi (scale=1 & exact flower qty) : {compliant_final}/{len(live_catalog)}")
        if non_compliant:
            print("Belum sesuai:", non_compliant)

        return 0 if not failed and not non_compliant else 2
    finally:
        client.logout()


if __name__ == "__main__":
    sys.exit(main())
