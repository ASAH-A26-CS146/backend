#!/usr/bin/env python3
"""
BloomCraft AI - Ground Truth Asset Reconciliation & Sync Script
===============================================================
Mengikuti `production_ready_instruction.md`:
- Ground Truth directories:
  - Bunga_Full/    (full/<Nama>.webp + preview/<Nama>.webp)
  - Fillers_Full/  (full/<Nama>.webp + preview/<Nama>.webp)
  - Others_Full/   (full/<Nama>.webp + preview/<Nama>.webp)
  - Wrapping_Full/ (full/<Nama>_Depan.webp + full/<Nama>_Belakang.webp + preview/<Nama>.webp)
- Mode default (READ-ONLY / SAFE):
  - Menginventarisasi 100% file Ground Truth beserta dimensi & integritas.
  - Melakukan rekonsiliasi 3 arah dengan data GET API production
    (tanpa mengubah/menghapus data production).
  - Menyimpan laporan lengkap ke `tmp/ground_truth_reconciliation_report.json`.
- Mode `--apply` (HANYA bila diotorisasi eksplisit secara terpisah):
  - Mengunggah gambar full & preview ke `POST /api/v1/admin/media/upload`
  - Memperbarui aset yang cocok via `PUT` (mempertahankan stable ID & metadata bisnis)
  - Menambahkan aset baru (`MISSING_IN_API`) via `POST`
  - Tidak pernah membuat duplikasi atau menghapus record secara diam-diam.
"""

from __future__ import annotations

import argparse
import datetime
import json
import mimetypes
import os
import re
import struct
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

# Pemetaan terverifikasi untuk NAME_MISMATCH antara nama file Ground Truth dan nama di Production API
# (Key: stem file Ground Truth -> Value: nama resmi pada Production API yang sudah diverifikasi)
VERIFIED_NAME_MAPPINGS: Dict[str, Dict[str, str]] = {
    "flowers": {
        "Anthurium_Orange": "Anthurium Oranye",
        "Anthurium_Pink": "Anthurium Pink Fuschia",
        "Calla_Lily_Orange": "Calla Lily Oranye",
        "LilyKB_Biru": "Lili Kawatbulu Biru",
        "Lily_Orange": "Lily Oranye",
        "Tulip_Orange": "Tulip Oranye",
    },
    "fillers": {
        "Daisy_BabysBreath": "Daisy Mini",
        "KawatBulu_Spiral": "Kawat Bulu Spiral",
        "Monstera_Eukaliptus": "Daun Eukaliptus",
    },
    "others": {
        "Pita_Biru": "Pita Satin Biru",
        "Pita_Burgundy": "Pita Satin Burgundy",
        "Pita_Hitam": "Pita Satin Hitam",
        "Pita_Krem": "Pita Satin Putih",
        "Pita_Pink": "Pita Satin Pink",
        "Pita_Ungu": "Pita Satin Ungu",
    },
    "wrappings": {
        "Biru_Wrap": "Kertas Biru",
        "Coklat_Sampul": "Kertas Coklat",
        "Gingham_Pastel": "Gingham Kotak Pastel",
        "Hitam_Matte": "Matte Black",
        "Pink_Holografik": "Soft Pink",
        "Ungu_Lilac": "Ungu Lilac Pastel",
    },
}

DEFAULT_NEW_PRICES = {
    "flowers": 15000,
    "fillers": 10000,
    "others": 12000,
    "wrappings": 25000,
}
DEFAULT_HEIGHT_PX = {
    "flowers": 150,
    "fillers": 140,
    "others": 120,
}

CATEGORY_DIRS = {
    "flowers": "Bunga_Full",
    "fillers": "Fillers_Full",
    "others": "Others_Full",
    "wrappings": "Wrapping_Full",
}


def humanize_stem(stem: str) -> str:
    special = {
        "LilyKB_Ungu_Lilac": "Lili Kawatbulu Ungu Lilac",
        "Mawar_Orange": "Mawar Oranye",
    }
    if stem in special:
        return special[stem]
    return re.sub(r"[_-]+", " ", stem).strip()


def normalize_name(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def read_webp_dimensions(path: Path) -> Tuple[int, int]:
    """Baca dimensi asli (width, height) dari header RIFF/WEBP (VP8, VP8L, VP8X)."""
    data = path.read_bytes()
    if len(data) < 30 or data[0:4] != b"RIFF" or data[8:12] != b"WEBP":
        raise ValueError(f"Bukan file WEBP valid: {path}")
    chunk = data[12:16]
    if chunk == b"VP8X":
        w = 1 + int.from_bytes(data[24:27], "little")
        h = 1 + int.from_bytes(data[27:30], "little")
        return w, h
    if chunk == b"VP8 ":
        w = struct.unpack("<H", data[26:28])[0] & 0x3FFF
        h = struct.unpack("<H", data[28:30])[0] & 0x3FFF
        return w, h
    if chunk == b"VP8L":
        bits = struct.unpack("<I", data[21:25])[0]
        w = (bits & 0x3FFF) + 1
        h = ((bits >> 14) & 0x3FFF) + 1
        return w, h
    raise ValueError(f"Header WEBP tidak dikenali ({chunk!r}): {path}")


def inventory_category(root: Path, category: str) -> Dict[str, Any]:
    cat_dir = root / CATEGORY_DIRS[category]
    full_dir = cat_dir / "full"
    preview_dir = cat_dir / "preview"

    items: List[Dict[str, Any]] = []
    issues: List[str] = []

    if category != "wrappings":
        full_files = {p.stem: p for p in sorted(full_dir.glob("*.webp"))} if full_dir.is_dir() else {}
        prev_files = {p.stem: p for p in sorted(preview_dir.glob("*.webp"))} if preview_dir.is_dir() else {}
        all_stems = sorted(set(full_files.keys()) | set(prev_files.keys()))

        for stem in all_stems:
            fp = full_files.get(stem)
            pp = prev_files.get(stem)
            full_dim = read_webp_dimensions(fp) if fp else None
            prev_dim = read_webp_dimensions(pp) if pp else None
            if not fp:
                issues.append(f"{category}/{stem}: missing full image")
            if not pp:
                issues.append(f"{category}/{stem}: missing preview image")
            items.append(
                {
                    "stem": stem,
                    "displayName": humanize_stem(stem),
                    "normalizedName": normalize_name(stem),
                    "fullPath": fp.relative_to(root).as_posix() if fp else None,
                    "previewPath": pp.relative_to(root).as_posix() if pp else None,
                    "fullSizeBytes": fp.stat().st_size if fp else 0,
                    "previewSizeBytes": pp.stat().st_size if pp else 0,
                    "fullDimensions": f"{full_dim[0]}x{full_dim[1]}" if full_dim else None,
                    "previewDimensions": f"{prev_dim[0]}x{prev_dim[1]}" if prev_dim else None,
                    "format": "webp",
                    "complete": bool(fp and pp),
                }
            )
    else:
        prev_files = {p.stem: p for p in sorted(preview_dir.glob("*.webp"))} if preview_dir.is_dir() else {}
        front_files: Dict[str, Path] = {}
        back_files: Dict[str, Path] = {}
        if full_dir.is_dir():
            for p in sorted(full_dir.glob("*.webp")):
                if p.stem.endswith("_Depan"):
                    front_files[p.stem[: -len("_Depan")]] = p
                elif p.stem.endswith("_Belakang"):
                    back_files[p.stem[: -len("_Belakang")]] = p
                else:
                    issues.append(f"wrappings/{p.name}: tidak mengikuti pola _Depan/_Belakang")

        all_stems = sorted(set(prev_files.keys()) | set(front_files.keys()) | set(back_files.keys()))
        for stem in all_stems:
            pp = prev_files.get(stem)
            fp = front_files.get(stem)
            bp = back_files.get(stem)
            prev_dim = read_webp_dimensions(pp) if pp else None
            front_dim = read_webp_dimensions(fp) if fp else None
            back_dim = read_webp_dimensions(bp) if bp else None
            dims_match = bool(front_dim and back_dim and front_dim == back_dim)
            if not (pp and fp and bp):
                issues.append(f"wrappings/{stem}: incomplete layers (prev={bool(pp)}, front={bool(fp)}, back={bool(bp)})")
            if fp and bp and not dims_match:
                issues.append(f"wrappings/{stem}: front ({front_dim}) != back ({back_dim})")
            items.append(
                {
                    "stem": stem,
                    "displayName": humanize_stem(stem),
                    "normalizedName": normalize_name(stem),
                    "thumbnailPath": pp.relative_to(root).as_posix() if pp else None,
                    "frontPath": fp.relative_to(root).as_posix() if fp else None,
                    "backPath": bp.relative_to(root).as_posix() if bp else None,
                    "thumbnailDimensions": f"{prev_dim[0]}x{prev_dim[1]}" if prev_dim else None,
                    "frontDimensions": f"{front_dim[0]}x{front_dim[1]}" if front_dim else None,
                    "backDimensions": f"{back_dim[0]}x{back_dim[1]}" if back_dim else None,
                    "identicalLayerDimensions": dims_match,
                    "format": "webp",
                    "complete": bool(pp and fp and bp and dims_match),
                }
            )

    return {"items": items, "issues": issues}


def reconcile(
    ground_truth: Dict[str, Dict[str, Any]],
    prod_data: Dict[str, List[Dict[str, Any]]],
) -> Dict[str, Any]:
    report: Dict[str, Any] = {
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "categories": {},
        "summaryCounts": {},
    }

    for category in ("flowers", "fillers", "others", "wrappings"):
        gt_items = ground_truth[category]["items"]
        api_items = prod_data.get(category) or []
        api_by_exact_norm = {normalize_name(x["name"]): x for x in api_items}
        api_by_name = {x["name"]: x for x in api_items}
        matched_api_ids = set()
        rows: List[Dict[str, Any]] = []

        for gt in gt_items:
            stem = gt["stem"]
            mapped_api_name = VERIFIED_NAME_MAPPINGS.get(category, {}).get(stem)
            matched: Optional[Dict[str, Any]] = None
            status = "MISSING_IN_API"

            if not gt["complete"]:
                status = "INCOMPLETE_WRAPPING" if category == "wrappings" else "NEEDS_MANUAL_REVIEW"
            elif gt["normalizedName"] in api_by_exact_norm:
                matched = api_by_exact_norm[gt["normalizedName"]]
                status = "REPLACEMENT_REQUIRED"
            elif mapped_api_name and mapped_api_name in api_by_name:
                matched = api_by_name[mapped_api_name]
                status = "NAME_MISMATCH"

            if matched:
                matched_api_ids.add(matched["id"])

            rows.append(
                {
                    "groundTruthStem": stem,
                    "groundTruthDisplayName": gt["displayName"],
                    "status": status,
                    "matchedApiId": matched["id"] if matched else None,
                    "matchedApiName": matched["name"] if matched else None,
                    "preservedPrice": (
                        (matched.get("basePrice") if category == "wrappings" else matched.get("unitPrice"))
                        if matched
                        else DEFAULT_NEW_PRICES[category]
                    ),
                    "preservedOpacity": matched.get("frontLayerOpacity", 1.0) if (matched and category == "wrappings") else None,
                    "files": gt,
                }
            )

        orphans = [
            {"id": x["id"], "name": x["name"], "status": "ORPHANED_ASSET"}
            for x in api_items
            if x["id"] not in matched_api_ids
        ]

        report["categories"][category] = {
            "groundTruthCount": len(gt_items),
            "productionApiCount": len(api_items),
            "matchedCount": len(matched_api_ids),
            "missingInApiCount": sum(1 for r in rows if r["status"] == "MISSING_IN_API"),
            "nameMismatchCount": sum(1 for r in rows if r["status"] == "NAME_MISMATCH"),
            "replacementRequiredCount": sum(1 for r in rows if r["status"] in {"REPLACEMENT_REQUIRED", "NAME_MISMATCH"}),
            "orphanedInApiCount": len(orphans),
            "issues": ground_truth[category]["issues"],
            "reconciliation": rows,
            "orphans": orphans,
        }
        report["summaryCounts"][category] = {
            "groundTruth": len(gt_items),
            "productionApi": len(api_items),
            "matched": len(matched_api_ids),
            "missingInApi": sum(1 for r in rows if r["status"] == "MISSING_IN_API"),
            "orphansInApi": len(orphans),
            "incomplete": len(ground_truth[category]["issues"]),
        }

    return report


def encode_multipart_formdata(fields: Dict[str, str], file_field: str, file_path: Path) -> Tuple[bytes, str]:
    boundary = f"----BloomCraftReconcile{uuid.uuid4().hex}"
    crlf = b"\r\n"
    parts: List[bytes] = []
    for k, v in fields.items():
        parts.extend([f"--{boundary}".encode(), f'Content-Disposition: form-data; name="{k}"'.encode(), b"", str(v).encode()])
    mime_type, _ = mimetypes.guess_type(str(file_path))
    mime_type = mime_type or "image/webp"
    parts.extend(
        [
            f"--{boundary}".encode(),
            f'Content-Disposition: form-data; name="{file_field}"; filename="{file_path.name}"'.encode(),
            f"Content-Type: {mime_type}".encode(),
            b"",
            file_path.read_bytes(),
            f"--{boundary}--".encode(),
            b"",
        ]
    )
    return crlf.join(parts), f"multipart/form-data; boundary={boundary}"


class AdminApiClient:
    def __init__(self, base_url: str, api_prefix: str = "/api/v1", timeout: int = 60) -> None:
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
        *,
        body: Optional[bytes] = None,
        content_type: Optional[str] = None,
        require_auth: bool = True,
    ) -> Tuple[int, Dict[str, Any]]:
        url = f"{self.api_root}{path}"
        headers: Dict[str, str] = {"Accept": "application/json"}
        if content_type:
            headers["Content-Type"] = content_type
        if require_auth:
            if not self.token:
                raise RuntimeError("Token admin belum tersedia.")
            headers["Authorization"] = f"Bearer {self.token}"

        for attempt in range(5):
            req = urllib.request.Request(url=url, data=body, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    status = resp.getcode()
                    raw = resp.read().decode("utf-8", errors="replace")
                    time.sleep(0.2)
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
                if exc.code == 429 and attempt < 4:
                    ra = exc.headers.get("Retry-After")
                    wait_sec = int(ra) if ra and ra.isdigit() else 15 * (attempt + 1)
                    print(f"  [RATE LIMIT 429] Menunggu {wait_sec}s sebelum retry...")
                    time.sleep(wait_sec)
                    continue
                raise RuntimeError(f"HTTP {exc.code} {method} {path}: {msg}") from exc
            except urllib.error.URLError as exc:
                raise RuntimeError(f"Gagal terhubung ke {url}: {exc.reason}") from exc

        raise RuntimeError(f"Request gagal setelah retry: {url}")

    def request_json(
        self,
        method: str,
        path: str,
        payload: Optional[Dict[str, Any]] = None,
        require_auth: bool = True,
    ) -> Tuple[int, Dict[str, Any]]:
        body = None
        ct = None
        if method in {"POST", "PUT", "PATCH"}:
            body = json.dumps(payload if payload is not None else {}).encode("utf-8")
            ct = "application/json"
        return self._request(method, path, body=body, content_type=ct, require_auth=require_auth)

    def login(self, email: str, password: str) -> None:
        status, res = self.request_json(
            "POST", "/admin/auth/login", {"email": email, "password": password}, require_auth=False
        )
        token = (res.get("data") or {}).get("token")
        if status != 200 or not token:
            raise RuntimeError(f"Login gagal: {res}")
        self.token = token
        self.logged_in = True

    def logout(self) -> None:
        if not self.token or not self.logged_in:
            return
        try:
            self.request_json("POST", "/admin/auth/logout", {}, require_auth=True)
        finally:
            self.token = None
            self.logged_in = False

    def upload_media(self, file_path: Path, folder: str) -> Dict[str, Any]:
        body, ct = encode_multipart_formdata({"folder": folder}, "file", file_path)
        status, res = self._request("POST", "/admin/media/upload", body=body, content_type=ct, require_auth=True)
        data = res.get("data")
        if status != 201 or not isinstance(data, dict) or not data.get("url"):
            raise RuntimeError(f"Upload gagal ({file_path.name}): {res}")
        return data


def apply_reconciliation(
    root: Path,
    report: Dict[str, Any],
    client: AdminApiClient,
    manifest_path: Path,
) -> Dict[str, Any]:
    manifest: Dict[str, Any] = {"items": {}}
    if manifest_path.is_file():
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            manifest = {"items": {}}
    synced = manifest.setdefault("items", {})

    stats = {"updated": 0, "created": 0, "skipped": 0, "deactivated_orphans": 0, "failed": []}

    for category in ("flowers", "fillers", "others", "wrappings"):
        cat_report = report["categories"][category]
        rows = cat_report["reconciliation"]
        print(f"\n[SYNC {category.upper()}] Memproses {len(rows)} aset Ground Truth...")

        for idx, row in enumerate(rows, 1):
            stem = row["groundTruthStem"]
            mkey = f"{category}:{stem}"
            tag = f"  [{idx:02d}/{len(rows)}] {category}/{stem}"

            if mkey in synced and synced[mkey].get("done"):
                print(f"{tag} -> SKIP (sudah tersinkron di manifest: id={synced[mkey].get('id')})")
                stats["skipped"] += 1
                continue

            try:
                files = row["files"]
                existing_id = row["matchedApiId"]
                display_name = row["matchedApiName"] or row["groundTruthDisplayName"]

                if category != "wrappings":
                    up_full = client.upload_media(root / files["fullPath"], folder=category)
                    up_prev = client.upload_media(root / files["previewPath"], folder=category)
                    payload = {
                        "name": display_name,
                        "imageUrl": up_full["url"],
                        "thumbnailUrl": up_prev["url"],
                        "unitPrice": int(row["preservedPrice"]),
                        "defaultHeightPx": DEFAULT_HEIGHT_PX[category],
                        "isActive": True,
                    }
                    if existing_id:
                        _, res = client.request_json("PUT", f"/admin/assets/{category}/{existing_id}", payload)
                        saved = res["data"]
                        stats["updated"] += 1
                        action = "200 UPDATED"
                    else:
                        _, res = client.request_json("POST", f"/admin/assets/{category}", payload)
                        saved = res["data"]
                        stats["created"] += 1
                        action = "201 CREATED"
                else:
                    up_front = client.upload_media(root / files["frontPath"], folder="wrappings")
                    up_back = client.upload_media(root / files["backPath"], folder="wrappings")
                    up_thumb = client.upload_media(root / files["thumbnailPath"], folder="wrappings")
                    payload = {
                        "name": display_name,
                        "frontImageUrl": up_front["url"],
                        "backImageUrl": up_back["url"],
                        "thumbnailUrl": up_thumb["url"],
                        "frontLayerOpacity": float(row["preservedOpacity"] if row["preservedOpacity"] is not None else 1.0),
                        "basePrice": int(row["preservedPrice"]),
                        "isActive": True,
                    }
                    if existing_id:
                        _, res = client.request_json("PUT", f"/admin/assets/wrappings/{existing_id}", payload)
                        saved = res["data"]
                        stats["updated"] += 1
                        action = "200 UPDATED"
                    else:
                        _, res = client.request_json("POST", "/admin/assets/wrappings", payload)
                        saved = res["data"]
                        stats["created"] += 1
                        action = "201 CREATED"

                synced[mkey] = {
                    "done": True,
                    "action": action,
                    "id": saved["id"],
                    "name": saved["name"],
                    "saved": saved,
                    "syncedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                }
                manifest_path.parent.mkdir(parents=True, exist_ok=True)
                manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
                print(f"{tag} -> {action} | id={saved['id']} | name='{saved['name']}'")
            except Exception as exc:
                stats["failed"].append({"category": category, "stem": stem, "error": str(exc)})
                print(f"{tag} -> GAGAL: {exc}")

        # Nonaktifkan aset yatim secara non-destruktif agar tidak aktif di publik
        for orphan in cat_report.get("orphans") or []:
            oid = orphan["id"]
            oname = orphan["name"]
            try:
                client.request_json("PATCH", f"/admin/assets/{category}/{oid}/status", {"isActive": False})
                stats["deactivated_orphans"] += 1
                print(f"  [ORPHAN] {category}/{oid} ('{oname}') -> isActive=false (non-destruktif)")
            except Exception as exc:
                stats["failed"].append({"category": category, "orphanId": oid, "error": str(exc)})
                print(f"  [ORPHAN GAGAL] {category}/{oid}: {exc}")

    return stats


def main() -> int:
    parser = argparse.ArgumentParser(description="BloomCraft Ground Truth Asset Reconciler & Syncer")
    parser.add_argument("--api-base-url", default=os.environ.get("API_BASE_URL", "https://apibloom.perdfolio.space"))
    parser.add_argument("--api-prefix", default=os.environ.get("API_PREFIX", "/api/v1"))
    parser.add_argument("--admin-email", default=os.environ.get("ADMIN_EMAIL", ""))
    parser.add_argument("--admin-password", default=os.environ.get("ADMIN_PASSWORD", ""))
    parser.add_argument("--admin-token", default=os.environ.get("ADMIN_TOKEN", ""))
    parser.add_argument("--from-snapshot", default="tmp/prod_live_investigation.json")
    parser.add_argument("--fetch-live", action="store_true", help="Ambil ulang data GET dari API production")
    parser.add_argument("--apply", action="store_true", help="Eksekusi upload & PUT/POST ke API production")
    parser.add_argument("--output", default="tmp/ground_truth_reconciliation_report.json")
    parser.add_argument("--manifest", default="tmp/ground_truth_sync_manifest.json")
    args = parser.parse_args()

    root = Path(".").resolve()
    ground_truth = {cat: inventory_category(root, cat) for cat in ("flowers", "fillers", "others", "wrappings")}

    snapshot_path = Path(args.from_snapshot)
    if args.fetch_live or args.apply or not snapshot_path.is_file():
        api_root = f"{args.api_base_url.rstrip('/')}/{args.api_prefix.strip('/')}"
        prod_data: Dict[str, List[Dict[str, Any]]] = {}
        for cat in ("flowers", "fillers", "others", "wrappings"):
            with urllib.request.urlopen(f"{api_root}/assets/{cat}", timeout=30) as resp:
                prod_data[cat] = list(json.loads(resp.read().decode("utf-8")).get("data") or [])
        snapshot_path.parent.mkdir(parents=True, exist_ok=True)
        snapshot_path.write_text(json.dumps(prod_data, indent=2, ensure_ascii=False), encoding="utf-8")
    else:
        prod_data = json.loads(snapshot_path.read_text(encoding="utf-8"))

    report = reconcile(ground_truth, prod_data)
    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    print("=" * 76)
    print(" GROUND TRUTH RECONCILIATION SUMMARY")
    print("=" * 76)
    for cat, s in report["summaryCounts"].items():
        print(
            f"  {cat.ljust(10)} | GT={s['groundTruth']:2d} | ProdAPI={s['productionApi']:2d} | "
            f"Matched={s['matched']:2d} | MissingInAPI={s['missingInApi']:2d} | "
            f"Orphans={s['orphansInApi']:2d} | Incomplete={s['incomplete']:2d}"
        )
    print(f"\nLaporan lengkap tersimpan di: {out_path}")

    if not args.apply:
        return 0

    client = AdminApiClient(base_url=args.api_base_url, api_prefix=args.api_prefix)
    if args.admin_token:
        client.token = args.admin_token
    else:
        if not args.admin_email or not args.admin_password:
            print("\n[ERROR] Set ADMIN_EMAIL & ADMIN_PASSWORD atau ADMIN_TOKEN untuk --apply.")
            return 1
        print(f"\n[AUTH] Login admin sebagai {args.admin_email}...")
        client.login(args.admin_email, args.admin_password)
        print("  Berhasil login!")

    try:
        stats = apply_reconciliation(root, report, client, Path(args.manifest))

        # Verifikasi akhir langsung via GET publik
        print("\n" + "=" * 76)
        print(" VERIFIKASI AKHIR LIVE PRODUCTION (PUBLIC GET)")
        print("=" * 76)
        for cat in ("flowers", "fillers", "others", "wrappings"):
            _, res = client.request_json("GET", f"/assets/{cat}", require_auth=False)
            live_items = list(res.get("data") or [])
            gt_count = report["summaryCounts"][cat]["groundTruth"]
            with_thumb = sum(1 for x in live_items if x.get("thumbnailUrl"))
            print(
                f"  {cat.ljust(10)} | GroundTruth={gt_count:2d} | LiveActive={len(live_items):2d} | "
                f"WithThumbnail={with_thumb:2d}"
            )

        print("\nRingkasan Eksekusi:")
        print(f"  Updated (PUT 200)      : {stats['updated']}")
        print(f"  Created (POST 201)     : {stats['created']}")
        print(f"  Skipped (idempoten)    : {stats['skipped']}")
        print(f"  Orphans deactivated    : {stats['deactivated_orphans']}")
        print(f"  Failed                 : {len(stats['failed'])}")
        if stats["failed"]:
            for f in stats["failed"]:
                print("   -", f)
        return 0 if not stats["failed"] else 2
    finally:
        client.logout()


if __name__ == "__main__":
    sys.exit(main())
