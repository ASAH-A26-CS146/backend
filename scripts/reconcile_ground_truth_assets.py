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


def main() -> int:
    parser = argparse.ArgumentParser(description="BloomCraft Ground Truth Asset Reconciler")
    parser.add_argument("--api-base-url", default=os.environ.get("API_BASE_URL", "https://apibloom.perdfolio.space"))
    parser.add_argument("--api-prefix", default=os.environ.get("API_PREFIX", "/api/v1"))
    parser.add_argument("--from-snapshot", default="tmp/prod_live_investigation.json")
    parser.add_argument("--fetch-live", action="store_true", help="Ambil ulang data GET dari API production")
    parser.add_argument("--output", default="tmp/ground_truth_reconciliation_report.json")
    args = parser.parse_args()

    root = Path(".").resolve()
    ground_truth = {cat: inventory_category(root, cat) for cat in ("flowers", "fillers", "others", "wrappings")}

    snapshot_path = Path(args.from_snapshot)
    if args.fetch_live or not snapshot_path.is_file():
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
    print(" GROUND TRUTH RECONCILIATION SUMMARY (READ-ONLY / PRODUCTION SAFE)")
    print("=" * 76)
    for cat, s in report["summaryCounts"].items():
        print(
            f"  {cat.ljust(10)} | GT={s['groundTruth']:2d} | ProdAPI={s['productionApi']:2d} | "
            f"Matched={s['matched']:2d} | MissingInAPI={s['missingInApi']:2d} | "
            f"Orphans={s['orphansInApi']:2d} | Incomplete={s['incomplete']:2d}"
        )
    print(f"\nLaporan lengkap tersimpan di: {out_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
