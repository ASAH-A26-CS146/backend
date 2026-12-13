#!/usr/bin/env python3
"""
BloomCraft AI - Bulk Catalog Ingestion & Official Asset Sync Script
===================================================================
1. Mengambil referensi aset resmi dari server:
   - GET /api/v1/assets/flowers   (unique ID + nama bunga resmi)
   - GET /api/v1/assets/fillers   (unique ID filler resmi)
   - GET /api/v1/assets/others    (unique ID aksesoris/pita resmi)
   - GET /api/v1/assets/wrappings (unique ID wrapping resmi)
2. Memindai seluruh foto di dalam folder `01_Product_Images` secara rekursif.
3. Memvalidasi 100% metadata katalog di `scripts/catalog_products_data.json` agar:
   - Setiap item `flowersIncluded` wajib merujuk ke `flowerId` & `name` resmi dari
     endpoint `/api/v1/assets/flowers` (tanpa mengarang ID/nama bunga palsu).
   - `builderPreset` disusun otomatis menggunakan `wrappingId` dan `assetId` resmi
     dari endpoint aset agar terhubung langsung dengan fitur 2D Bouquet Builder & AI.
4. Mengunggah foto ke `POST /api/v1/admin/media/upload` (`folder="catalog"`) dan
   mem-POST produk ke `POST /api/v1/admin/catalog` (atau memperbarui produk yang sudah
   ada via `PUT /api/v1/admin/catalog/:id` bila `--sync-existing` aktif).

Keamanan & Idempotensi:
- Tidak ada kredensial/token hardcoded. Gunakan environment variables atau argumen CLI:
  API_BASE_URL, API_PREFIX, ADMIN_EMAIL, ADMIN_PASSWORD, atau ADMIN_TOKEN.
- State lokal disimpan di `tmp/catalog_ingest_manifest.json` (di-ignore Git).
"""

from __future__ import annotations

import argparse
import datetime
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
IGNORED_SYSTEM_FILES = {".ds_store", "thumbs.db", ".gitkeep", "desktop.ini"}
MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB sesuai src/config/env.ts
REQUEST_DELAY_SECONDS = 0.2
MAX_RETRIES_ON_429 = 3

FLOWER_LAYOUT = [
    {"x": 250, "y": 175, "scale": 1.0, "rotation": 0, "zIndex": 5},
    {"x": 205, "y": 195, "scale": 0.95, "rotation": -16, "zIndex": 4},
    {"x": 295, "y": 195, "scale": 0.95, "rotation": 16, "zIndex": 4},
    {"x": 225, "y": 150, "scale": 0.9, "rotation": -8, "zIndex": 3},
    {"x": 275, "y": 150, "scale": 0.9, "rotation": 8, "zIndex": 3},
]
FILLER_LAYOUT = [
    {"x": 180, "y": 210, "scale": 0.9, "rotation": -24, "zIndex": 2},
    {"x": 320, "y": 210, "scale": 0.9, "rotation": 24, "zIndex": 2},
    {"x": 250, "y": 140, "scale": 0.85, "rotation": 0, "zIndex": 1},
]
OTHER_LAYOUT = [
    {"x": 250, "y": 310, "scale": 0.95, "rotation": 0, "zIndex": 6},
]


class ApiError(RuntimeError):
    def __init__(self, status_code: int, message: str, raw_body: str = "") -> None:
        super().__init__(f"HTTP {status_code}: {message}")
        self.status_code = status_code
        self.message = message
        self.raw_body = raw_body


def normalize_key(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower())


def encode_multipart_formdata(
    fields: Dict[str, str],
    file_field: str,
    file_path: Path,
    upload_filename: str,
) -> Tuple[bytes, str]:
    boundary = f"----BloomCraftCatalogBoundary{uuid.uuid4().hex}"
    crlf = b"\r\n"
    parts: List[bytes] = []

    for name, value in fields.items():
        parts.append(f"--{boundary}".encode("utf-8"))
        parts.append(f'Content-Disposition: form-data; name="{name}"'.encode("utf-8"))
        parts.append(b"")
        parts.append(str(value).encode("utf-8"))

    mime_type, _ = mimetypes.guess_type(str(file_path))
    if not mime_type:
        ext = file_path.suffix.lower()
        mime_type = {".png": "image/png", ".webp": "image/webp"}.get(ext, "image/jpeg")

    file_bytes = file_path.read_bytes()
    parts.append(f"--{boundary}".encode("utf-8"))
    parts.append(
        (
            f'Content-Disposition: form-data; name="{file_field}"; '
            f'filename="{upload_filename}"'
        ).encode("utf-8")
    )
    parts.append(f"Content-Type: {mime_type}".encode("utf-8"))
    parts.append(b"")
    parts.append(file_bytes)

    parts.append(f"--{boundary}--".encode("utf-8"))
    parts.append(b"")

    body = crlf.join(parts)
    content_type = f"multipart/form-data; boundary={boundary}"
    return body, content_type


class BloomCraftCatalogClient:
    def __init__(self, base_url: str, api_prefix: str, timeout: int = 45) -> None:
        clean_base = base_url.rstrip("/")
        clean_prefix = "/" + api_prefix.strip("/") if api_prefix.strip("/") else ""
        self.api_root = f"{clean_base}{clean_prefix}"
        self.timeout = timeout
        self.token: Optional[str] = None
        self.logged_in_by_client = False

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
                raise RuntimeError("Token autentikasi belum tersedia.")
            headers["Authorization"] = f"Bearer {self.token}"

        for attempt in range(MAX_RETRIES_ON_429 + 1):
            req = urllib.request.Request(url=url, data=body, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    status_code = resp.getcode()
                    raw = resp.read().decode("utf-8", errors="replace")
                    if REQUEST_DELAY_SECONDS > 0:
                        time.sleep(REQUEST_DELAY_SECONDS)
                    return status_code, (json.loads(raw) if raw else {})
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
                    wait_sec = (
                        int(retry_after)
                        if retry_after and retry_after.isdigit()
                        else 15 * (attempt + 1)
                    )
                    print(f"  [RATE LIMIT 429] Menunggu {wait_sec}s sebelum retry...")
                    time.sleep(wait_sec)
                    continue

                raise ApiError(exc.code, msg, raw) from exc
            except urllib.error.URLError as exc:
                raise RuntimeError(f"Gagal terhubung ke {url}: {exc.reason}") from exc

        raise RuntimeError(f"Request ke {url} gagal setelah retry.")

    def _request_json(
        self,
        method: str,
        path: str,
        payload: Optional[Dict[str, Any]] = None,
        require_auth: bool = True,
    ) -> Tuple[int, Dict[str, Any]]:
        body: Optional[bytes] = None
        content_type: Optional[str] = None
        if method in {"POST", "PUT", "PATCH"}:
            body = json.dumps(payload if payload is not None else {}).encode("utf-8")
            content_type = "application/json"
        return self._request(
            method,
            path,
            body=body,
            content_type=content_type,
            require_auth=require_auth,
        )

    def login(self, email: str, password: str) -> Dict[str, Any]:
        status, res = self._request_json(
            "POST",
            "/admin/auth/login",
            {"email": email, "password": password},
            require_auth=False,
        )
        if status != 200:
            raise ApiError(status, f"Login gagal: {res}")
        data = res.get("data") or {}
        token = data.get("token") or data.get("accessToken")
        if not token:
            raise RuntimeError(f"Respons login tidak mengembalikan token: {res}")
        self.token = token
        self.logged_in_by_client = True
        return data

    def logout(self) -> None:
        if not self.token or not self.logged_in_by_client:
            return
        try:
            self._request_json("POST", "/admin/auth/logout", {}, require_auth=True)
        finally:
            self.token = None
            self.logged_in_by_client = False

    def list_flowers(self) -> List[Dict[str, Any]]:
        _, res = self._request_json("GET", "/assets/flowers", require_auth=False)
        return list(res.get("data") or [])

    def list_fillers(self) -> List[Dict[str, Any]]:
        _, res = self._request_json("GET", "/assets/fillers", require_auth=False)
        return list(res.get("data") or [])

    def list_others(self) -> List[Dict[str, Any]]:
        _, res = self._request_json("GET", "/assets/others", require_auth=False)
        return list(res.get("data") or [])

    def list_wrappings(self) -> List[Dict[str, Any]]:
        _, res = self._request_json("GET", "/assets/wrappings", require_auth=False)
        return list(res.get("data") or [])

    def list_admin_catalog(self) -> List[Dict[str, Any]]:
        _, res = self._request_json("GET", "/admin/catalog", require_auth=True)
        return list(res.get("data") or [])

    def list_public_catalog(self) -> List[Dict[str, Any]]:
        _, res = self._request_json("GET", "/catalog", require_auth=False)
        return list(res.get("data") or [])

    def upload_catalog_media(self, file_path: Path, upload_filename: str) -> Tuple[int, Dict[str, Any]]:
        body, content_type = encode_multipart_formdata(
            fields={"folder": "catalog"},
            file_field="file",
            file_path=file_path,
            upload_filename=upload_filename,
        )
        status, res = self._request(
            "POST",
            "/admin/media/upload",
            body=body,
            content_type=content_type,
            require_auth=True,
        )
        data = res.get("data")
        if status != 201 or not isinstance(data, dict) or not data.get("url"):
            raise ApiError(status, f"Upload media tidak valid: {res}")
        return status, data

    def create_catalog_product(self, payload: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
        status, res = self._request_json("POST", "/admin/catalog", payload, require_auth=True)
        data = res.get("data")
        if status != 201 or not isinstance(data, dict) or not data.get("id"):
            raise ApiError(status, f"Pembuatan katalog tidak mengembalikan 201 Created: {res}")
        return status, data

    def update_catalog_product(self, product_id: str, payload: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
        status, res = self._request_json(
            "PUT", f"/admin/catalog/{product_id}", payload, require_auth=True
        )
        data = res.get("data")
        if status != 200 or not isinstance(data, dict) or not data.get("id"):
            raise ApiError(status, f"Pembaruan katalog tidak mengembalikan 200 OK: {res}")
        return status, data


def scan_images_recursive(images_dir: Path) -> Tuple[List[Path], List[str]]:
    valid_images: List[Path] = []
    skipped_files: List[str] = []

    if not images_dir.is_dir():
        raise FileNotFoundError(f"Folder gambar tidak ditemukan: {images_dir}")

    for root, dirs, files in os.walk(images_dir):
        dirs.sort()
        for fname in sorted(files):
            fpath = Path(root) / fname
            rel_path = fpath.relative_to(images_dir).as_posix()
            lower_name = fname.lower()

            if lower_name in IGNORED_SYSTEM_FILES or fname.startswith("."):
                skipped_files.append(f"{rel_path} (file sistem/tersembunyi)")
                continue

            ext = fpath.suffix.lower()
            if ext not in ALLOWED_EXTENSIONS:
                skipped_files.append(f"{rel_path} (ekstensi '{ext}' tidak didukung)")
                continue

            valid_images.append(fpath)

    return valid_images, skipped_files


def prepare_upload_file(original_path: Path, tmp_dir: Path) -> Tuple[Path, bool]:
    size_bytes = original_path.stat().st_size
    if size_bytes <= MAX_UPLOAD_SIZE_BYTES:
        return original_path, False

    tmp_dir.mkdir(parents=True, exist_ok=True)
    compressed_path = tmp_dir / f"compressed_{original_path.stem}.jpg"

    if shutil.which("sips"):
        for max_dim, quality in [(2200, 85), (1800, 82), (1600, 78)]:
            subprocess.run(
                [
                    "sips",
                    "-s",
                    "format",
                    "jpeg",
                    "-s",
                    "formatOptions",
                    str(quality),
                    "-Z",
                    str(max_dim),
                    str(original_path),
                    "--out",
                    str(compressed_path),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            if compressed_path.is_file() and compressed_path.stat().st_size <= MAX_UPLOAD_SIZE_BYTES:
                return compressed_path, True

    if shutil.which("node"):
        node_script = (
            "const sharp = require('sharp');"
            "const [src, dst] = process.argv.slice(1);"
            "sharp(src).rotate().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })"
            ".jpeg({ quality: 82 }).toFile(dst).catch(e => { console.error(e); process.exit(1); });"
        )
        subprocess.run(
            ["node", "-e", node_script, str(original_path), str(compressed_path)],
            check=True,
        )
        if compressed_path.is_file() and compressed_path.stat().st_size <= MAX_UPLOAD_SIZE_BYTES:
            return compressed_path, True

    raise RuntimeError(
        f"Ukuran file {original_path.name} ({size_bytes / (1024*1024):.2f} MB) melebihi 5 MB "
        f"dan gagal dikompresi otomatis."
    )


def build_verified_payload(
    meta: Dict[str, Any],
    image_url: str,
    flowers_by_id: Dict[str, Dict[str, Any]],
    fillers_by_id: Dict[str, Dict[str, Any]],
    others_by_id: Dict[str, Dict[str, Any]],
    wrappings_by_id: Dict[str, Dict[str, Any]],
) -> Tuple[Dict[str, Any], List[str]]:
    """
    Validasi seluruh flowerId / fillerId / otherId / wrappingId terhadap data resmi
    dari endpoint server dan bangun payload POST/PUT /api/v1/admin/catalog.
    """
    verified_flowers: List[Dict[str, Any]] = []
    used_flower_ids: List[str] = []

    for f_entry in meta.get("flowersIncluded") or []:
        fid = str(f_entry.get("flowerId", "")).strip()
        qty = int(f_entry.get("quantity", 1))
        if fid not in flowers_by_id:
            raise ValueError(
                f"flowerId '{fid}' pada '{meta['filename']}' tidak ditemukan di GET /api/v1/assets/flowers!"
            )
        official_flower = flowers_by_id[fid]
        verified_flowers.append({"name": official_flower["name"], "quantity": qty})
        used_flower_ids.append(fid)

    if not verified_flowers:
        raise ValueError(f"flowersIncluded kosong pada '{meta['filename']}'.")

    wrapping_id = meta.get("wrappingId")
    if wrapping_id is not None:
        wrapping_id = str(wrapping_id).strip()
        if wrapping_id not in wrappings_by_id:
            raise ValueError(
                f"wrappingId '{wrapping_id}' pada '{meta['filename']}' tidak ditemukan di GET /api/v1/assets/wrappings!"
            )

    preset_items: List[Dict[str, Any]] = []
    # Tempatkan maksimal 5 posisi bunga sesuai proporsi `flowersIncluded`
    expanded_flower_ids: List[str] = []
    for f_entry in meta.get("flowersIncluded") or []:
        fid = str(f_entry["flowerId"]).strip()
        qty = int(f_entry.get("quantity", 1))
        expanded_flower_ids.extend([fid] * min(qty, 3))
    # Pastikan setiap jenis bunga unik muncul terlebih dahulu
    ordered_flower_ids = list(dict.fromkeys(used_flower_ids))
    for fid in expanded_flower_ids:
        if len(ordered_flower_ids) >= len(FLOWER_LAYOUT):
            break
        if ordered_flower_ids.count(fid) < 2:
            ordered_flower_ids.append(fid)

    for idx, fid in enumerate(ordered_flower_ids[: len(FLOWER_LAYOUT)]):
        pos = FLOWER_LAYOUT[idx]
        preset_items.append({"type": "flower", "assetId": fid, **pos})

    for idx, flr_id in enumerate(meta.get("fillerIds") or []):
        flr_id = str(flr_id).strip()
        if flr_id not in fillers_by_id:
            raise ValueError(
                f"fillerId '{flr_id}' pada '{meta['filename']}' tidak ditemukan di GET /api/v1/assets/fillers!"
            )
        pos = FILLER_LAYOUT[idx % len(FILLER_LAYOUT)]
        preset_items.append({"type": "filler", "assetId": flr_id, **pos})

    for idx, oth_id in enumerate(meta.get("otherIds") or []):
        oth_id = str(oth_id).strip()
        if oth_id not in others_by_id:
            raise ValueError(
                f"otherId '{oth_id}' pada '{meta['filename']}' tidak ditemukan di GET /api/v1/assets/others!"
            )
        pos = OTHER_LAYOUT[idx % len(OTHER_LAYOUT)]
        preset_items.append({"type": "other", "assetId": oth_id, **pos})

    payload: Dict[str, Any] = {
        "imageUrl": image_url,
        "name": str(meta["name"]),
        "shortDescription": str(meta["shortDescription"]),
        "description": str(meta["description"]),
        "price": int(meta["price"]),
        "discountPrice": int(meta["discountPrice"]) if meta.get("discountPrice") is not None else None,
        "currency": str(meta.get("currency", "IDR")),
        "category": str(meta["category"]),
        "occasion": list(meta["occasion"]),
        "tags": list(meta["tags"]),
        "flowersIncluded": verified_flowers,
        "wrappingColor": str(meta["wrappingColor"]),
        "size": str(meta["size"]),
        "builderPreset": {
            "wrappingId": wrapping_id,
            "items": preset_items,
        },
        "isActive": bool(meta.get("isActive", True)),
    }
    return payload, used_flower_ids


def load_manifest(manifest_path: Path) -> Dict[str, Any]:
    if not manifest_path.is_file():
        return {"items": {}}
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("items"), dict):
            return data
    except json.JSONDecodeError:
        pass
    return {"items": {}}


def save_manifest(manifest_path: Path, manifest: Dict[str, Any]) -> None:
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest["updatedAt"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="BloomCraft AI Bulk Catalog Ingestion")
    parser.add_argument("--api-base-url", default=os.environ.get("API_BASE_URL", "http://localhost:3000"))
    parser.add_argument("--api-prefix", default=os.environ.get("API_PREFIX", "/api/v1"))
    parser.add_argument("--admin-email", default=os.environ.get("ADMIN_EMAIL", ""))
    parser.add_argument("--admin-password", default=os.environ.get("ADMIN_PASSWORD", ""))
    parser.add_argument("--admin-token", default=os.environ.get("ADMIN_TOKEN", ""))
    parser.add_argument("--images-dir", default=os.environ.get("IMAGES_DIR", "01_Product_Images"))
    parser.add_argument(
        "--metadata-file",
        default=os.environ.get("METADATA_FILE", "scripts/catalog_products_data.json"),
    )
    parser.add_argument(
        "--manifest-file",
        default=os.environ.get("MANIFEST_FILE", "tmp/catalog_ingest_manifest.json"),
    )
    parser.add_argument(
        "--sync-existing",
        action="store_true",
        help="Perbarui produk eksisting via PUT /api/v1/admin/catalog/:id (menjaga imageUrl & id)",
    )
    parser.add_argument("--force", action="store_true", help="Abaikan manifest lokal & buat baru")
    parser.add_argument("--dry-run", action="store_true", help="Simulasi tanpa upload/POST/PUT ke server")
    args = parser.parse_args()

    images_dir = Path(args.images_dir).resolve()
    metadata_path = Path(args.metadata_file).resolve()
    manifest_path = Path(args.manifest_file).resolve()
    tmp_dir = Path("tmp/catalog_ingest_tmp").resolve()

    print("=" * 76)
    print(" BloomCraft AI - Bulk Catalog Ingestion (Verified Official Flower IDs)")
    print("=" * 76)
    print(f"Target API    : {args.api_base_url.rstrip('/')}{args.api_prefix}")
    print(f"Images Dir    : {images_dir}")
    print(f"Metadata File : {metadata_path}")
    print(f"Manifest File : {manifest_path}")
    print(f"Sync Existing : {args.sync_existing}")
    print(f"Dry Run       : {args.dry_run}")
    print("-" * 76)

    # 1. Scan folder gambar
    image_files, skipped_files = scan_images_recursive(images_dir)
    print(f"Total file gambar valid ditemukan : {len(image_files)}")
    if skipped_files:
        print(f"File dilewati ({len(skipped_files)}):")
        for s in skipped_files:
            print(f"  - {s}")

    # 2. Muat metadata
    metadata_list = json.loads(metadata_path.read_text(encoding="utf-8"))
    metadata_by_rel = {str(entry["filename"]).strip(): entry for entry in metadata_list}

    missing_meta = [
        img.relative_to(images_dir).as_posix()
        for img in image_files
        if img.relative_to(images_dir).as_posix() not in metadata_by_rel
    ]
    if missing_meta:
        print("\n[ERROR] Foto berikut belum memiliki metadata:")
        for m in missing_meta:
            print(f"  - {m}")
        return 1

    client = BloomCraftCatalogClient(base_url=args.api_base_url, api_prefix=args.api_prefix)

    # 3. Ambil referensi resmi bunga, filler, others, wrapping dari endpoint server
    print("\n[DISCOVERY] Mengambil referensi aset resmi dari server...")
    official_flowers = client.list_flowers()
    official_fillers = client.list_fillers()
    official_others = client.list_others()
    official_wrappings = client.list_wrappings()

    flowers_by_id = {item["id"]: item for item in official_flowers}
    fillers_by_id = {item["id"]: item for item in official_fillers}
    others_by_id = {item["id"]: item for item in official_others}
    wrappings_by_id = {item["id"]: item for item in official_wrappings}

    print(f"  GET /api/v1/assets/flowers   : {len(official_flowers)} bunga resmi")
    print(f"  GET /api/v1/assets/fillers   : {len(official_fillers)} filler resmi")
    print(f"  GET /api/v1/assets/others    : {len(official_others)} aksesoris/pita resmi")
    print(f"  GET /api/v1/assets/wrappings : {len(official_wrappings)} wrapping resmi")

    # Validasi seluruh metadata terhadap referensi resmi sebelum mutasi apapun
    all_used_flower_ids = set()
    for img in image_files:
        rel = img.relative_to(images_dir).as_posix()
        _, used_ids = build_verified_payload(
            metadata_by_rel[rel],
            "https://placeholder.local/check.jpg",
            flowers_by_id,
            fillers_by_id,
            others_by_id,
            wrappings_by_id,
        )
        all_used_flower_ids.update(used_ids)

    print(
        f"  Validasi referensi aset      : LULUS 100% "
        f"({len(all_used_flower_ids)} unique flower ID resmi digunakan)"
    )

    if args.dry_run:
        print("\n[DRY RUN] Seluruh 32 item lolos validasi referensi resmi.")
        return 0

    # 4. Autentikasi admin
    if args.admin_token:
        client.token = args.admin_token
        print("\n[AUTH] Menggunakan ADMIN_TOKEN dari environment/argumen.")
    else:
        if not args.admin_email or not args.admin_password:
            print("\n[ERROR] Set ADMIN_EMAIL & ADMIN_PASSWORD atau ADMIN_TOKEN.")
            return 1
        print(f"\n[AUTH] Login admin sebagai {args.admin_email}...")
        login_data = client.login(args.admin_email, args.admin_password)
        admin_info = login_data.get("admin") or {}
        print(f"  Berhasil login: {admin_info.get('name', args.admin_email)} ({admin_info.get('role', 'admin')})")

    manifest = load_manifest(manifest_path)
    manifest_items: Dict[str, Any] = manifest.setdefault("items", {})

    results_created: List[Dict[str, Any]] = []
    results_updated: List[Dict[str, Any]] = []
    results_skipped: List[Dict[str, Any]] = []
    results_failed: List[Dict[str, Any]] = []

    try:
        existing_catalog = client.list_admin_catalog()
        existing_by_id = {str(item.get("id")): item for item in existing_catalog}
        existing_by_name = {normalize_key(str(item.get("name", ""))): item for item in existing_catalog}
        print(f"\n[CHECK] Produk katalog eksisting di server: {len(existing_catalog)} item.")

        print(f"\n[PROCESS] Memproses {len(image_files)} foto...\n")
        for idx, img in enumerate(image_files, start=1):
            rel = img.relative_to(images_dir).as_posix()
            meta = metadata_by_rel[rel]
            product_name = str(meta["name"])
            norm_name = normalize_key(product_name)
            tag = f"[{idx:02d}/{len(image_files)}] {rel}"

            # Cek apakah sudah ada di server (lewat manifest atau nama)
            existing_server_item: Optional[Dict[str, Any]] = None
            prev_manifest = manifest_items.get(rel)
            if prev_manifest and prev_manifest.get("catalogId") in existing_by_id:
                existing_server_item = existing_by_id[prev_manifest["catalogId"]]
            elif norm_name in existing_by_name:
                existing_server_item = existing_by_name[norm_name]

            if existing_server_item and not args.force:
                if args.sync_existing:
                    try:
                        image_url = existing_server_item["imageUrl"]
                        payload, used_flower_ids = build_verified_payload(
                            meta,
                            image_url,
                            flowers_by_id,
                            fillers_by_id,
                            others_by_id,
                            wrappings_by_id,
                        )
                        _, updated = client.update_catalog_product(existing_server_item["id"], payload)
                        record = {
                            "status": "updated",
                            "filename": rel,
                            "imageUrl": updated["imageUrl"],
                            "catalogId": updated["id"],
                            "slug": updated["slug"],
                            "name": updated["name"],
                            "flowerIds": used_flower_ids,
                            "flowersIncluded": updated["flowersIncluded"],
                            "wrappingId": (updated.get("builderPreset") or {}).get("wrappingId"),
                            "updatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                        }
                        manifest_items[rel] = record
                        save_manifest(manifest_path, manifest)
                        results_updated.append(record)
                        flower_summary = ", ".join(
                            f"{f['name']}({f['quantity']})" for f in updated["flowersIncluded"]
                        )
                        print(
                            f"{tag} -> 200 UPDATED | id={updated['id']} | "
                            f"flowers=[{flower_summary}] | flowerIds={used_flower_ids}"
                        )
                    except (ApiError, RuntimeError, ValueError) as exc:
                        results_failed.append({"filename": rel, "name": product_name, "error": str(exc)})
                        print(f"{tag} -> GAGAL UPDATE: {exc}")
                    continue

                print(f"{tag} -> SKIP (sudah ada di server: id={existing_server_item['id']})")
                results_skipped.append(
                    {
                        "filename": rel,
                        "catalogId": existing_server_item["id"],
                        "name": existing_server_item["name"],
                    }
                )
                continue

            # Buat produk baru (Upload media + POST /admin/catalog)
            try:
                upload_path, was_compressed = prepare_upload_file(img, tmp_dir)
                if was_compressed:
                    orig_mb = img.stat().st_size / (1024 * 1024)
                    new_mb = upload_path.stat().st_size / (1024 * 1024)
                    print(f"  [COMPRESS] {rel}: {orig_mb:.2f} MB -> {new_mb:.2f} MB (salinan sementara)")

                _, uploaded = client.upload_catalog_media(upload_path, upload_filename=img.name)
                image_url = uploaded["url"]

                payload, used_flower_ids = build_verified_payload(
                    meta,
                    image_url,
                    flowers_by_id,
                    fillers_by_id,
                    others_by_id,
                    wrappings_by_id,
                )
                _, created = client.create_catalog_product(payload)
                existing_by_id[created["id"]] = created
                existing_by_name[norm_name] = created

                record = {
                    "status": "created",
                    "filename": rel,
                    "imageUrl": created["imageUrl"],
                    "catalogId": created["id"],
                    "slug": created["slug"],
                    "name": created["name"],
                    "flowerIds": used_flower_ids,
                    "flowersIncluded": created["flowersIncluded"],
                    "wrappingId": (created.get("builderPreset") or {}).get("wrappingId"),
                    "createdAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                }
                manifest_items[rel] = record
                save_manifest(manifest_path, manifest)
                results_created.append(record)
                flower_summary = ", ".join(
                    f"{f['name']}({f['quantity']})" for f in created["flowersIncluded"]
                )
                print(
                    f"{tag} -> 201 CREATED | id={created['id']} | "
                    f"flowers=[{flower_summary}] | flowerIds={used_flower_ids}"
                )
            except (ApiError, RuntimeError, ValueError, subprocess.CalledProcessError) as exc:
                results_failed.append({"filename": rel, "name": product_name, "error": str(exc)})
                print(f"{tag} -> GAGAL: {exc}")

        # 5. Verifikasi akhir di server
        print("\n" + "=" * 76)
        print(" VERIFIKASI AKHIR SERVER")
        print("=" * 76)
        admin_final = client.list_admin_catalog()
        public_final = client.list_public_catalog()
        official_flower_names = {f["name"] for f in official_flowers}
        valid_flowers_count = 0
        valid_presets_count = 0
        for prod in admin_final:
            flws = prod.get("flowersIncluded") or []
            if flws and all(f.get("name") in official_flower_names for f in flws):
                valid_flowers_count += 1
            bp = prod.get("builderPreset")
            if isinstance(bp, dict) and bp.get("items"):
                valid_presets_count += 1

        print(f"Total produk di GET /api/v1/admin/catalog          : {len(admin_final)}")
        print(f"Total produk di GET /api/v1/catalog                : {len(public_final)}")
        print(f"Produk dengan flowersIncluded 100% nama bunga resmi: {valid_flowers_count}/{len(admin_final)}")
        print(f"Produk dengan builderPreset (unique ID resmi)      : {valid_presets_count}/{len(admin_final)}")

        print("\n" + "=" * 76)
        print(" RINGKASAN AUDIT LOG")
        print("=" * 76)
        print(f"Endpoint bunga resmi           : GET /api/v1/assets/flowers ({len(official_flowers)} referensi)")
        print(f"Unique flower ID yang dipakai  : {len(all_used_flower_ids)}")
        print(f"Total file di 01_Product_Images: {len(image_files)}")
        print(f"Berhasil dibuat (201 Created)  : {len(results_created)}")
        print(f"Berhasil disinkronkan (200 OK) : {len(results_updated)}")
        print(f"Dilewati                       : {len(results_skipped)}")
        print(f"Gagal                          : {len(results_failed)}")

        if results_failed:
            print("\nDaftar Item Gagal:")
            for f in results_failed:
                print(f"  - {f['filename']} ({f['name']}): {f['error']}")

        return 0 if not results_failed else 2
    finally:
        client.logout()
        if tmp_dir.is_dir():
            shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
