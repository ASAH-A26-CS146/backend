#!/usr/bin/env python3
"""
BloomCraft API Bulk Asset Seeder
================================
Script mandiri (tanpa dependency eksternal / pure Python stdlib) untuk mengunggah
gambar bunga (flowers) dan wrapping secara bulk ke BloomCraft Backend API.

Alur kerja mengikuti ketentuan BloomCraft API:
1. Login admin via POST {API_PREFIX}/admin/auth/login -> ambil JWT Bearer token.
2. (Opsional) Cek aset yang sudah ada via GET /admin/assets/flowers & /wrappings
   untuk mencegah duplikasi saat SKIP_EXISTING = True.
3. Scan folder lokal:
   - {ASSETS_ROOT_DIR}/{FLOWERS_SUBDIR}/   -> hanya .png / .webp (maks 5 MB)
     * Opsional: subfolder {FLOWERS_SUBDIR}/thumbs/ dengan nama file sama untuk thumbnailUrl.
   - {ASSETS_ROOT_DIR}/{WRAPPINGS_SUBDIR}/ -> hanya .png / .webp (maks 5 MB)
     Mendukung 2 struktur folder wrapping:
       (A) Per subfolder:
           wrapping/soft-pink/depan.png & belakang.png
           (atau front.png & back.png, atau *_depan.png & *_belakang.png)
       (B) File flat berpasangan di dalam folder wrapping/:
           wrapping/soft-pink-depan.png & soft-pink-belakang.png
           (atau soft-pink_front.png & soft-pink_back.png)
4. Upload gambar ke POST {API_PREFIX}/admin/media/upload (multipart/form-data)
   dengan field `folder` = "flowers" atau "wrappings" dan `file`.
5. Khusus wrapping: validasi dimensi (width x height) gambar depan & belakang
   wajib identik sesuai aturan API sebelum membuat aset.
6. Buat entri aset via:
   - POST {API_PREFIX}/admin/assets/flowers   (application/json)
   - POST {API_PREFIX}/admin/assets/wrappings (application/json)
7. Logout token via POST {API_PREFIX}/admin/auth/logout.

Cara menjalankan:
    python3 scripts/seed_api.py
"""

from __future__ import annotations

import json
import mimetypes
import re
import sys
import time
import urllib.error
import urllib.request
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


# ==============================================================================
# KONFIGURASI (Silakan sesuaikan nilai di bawah ini sebelum menjalankan script)
# ==============================================================================

# 1. Konfigurasi API
API_NAME = "BloomCraft Backend API"
API_BASE_URL = "https://apibloom.perdfolio.space"  # Ganti dengan URL server API Anda
API_PREFIX = "/api/v1"                  # Sesuai env API_PREFIX di backend
REQUEST_TIMEOUT_SECONDS = 30

# 2. Konfigurasi Akun Admin (default sesuai prisma/seed.ts)
ADMIN_EMAIL = "owner@bloomcraft.id"
ADMIN_PASSWORD = "bloomcraftjaya123"

# 3. Konfigurasi Folder Aset Lokal
# Contoh struktur:
#   ./seed-assets/
#   ├── bunga/
#   │   ├── mawar-merah.png
#   │   ├── babys-breath.webp
#   │   └── thumbs/               (opsional)
#   │       └── mawar-merah.png
#   └── wrapping/
#       ├── soft-pink/
#       │   ├── depan.png
#       │   └── belakang.png
#       └── black-matte-gold-depan.png + black-matte-gold-belakang.png
ASSETS_ROOT_DIR = "/Users/perdianaka/Desktop/data_elemen"
FLOWERS_SUBDIR = "bunga"
FILLERS_SUBDIR = "filler"
OTHERS_SUBDIR = "others"
WRAPPINGS_SUBDIR = "wrapping"
THUMBS_SUBDIR = "thumbs"  # Subfolder opsional di dalam folder bunga/filler/others

# 4. Nilai Default Metadata Aset (berlaku jika tidak ada di *_OVERRIDES)
DEFAULT_FLOWER_UNIT_PRICE = 15000           # integer >= 0 (Rupiah)
DEFAULT_FLOWER_HEIGHT_PX = 150              # integer >= 1
DEFAULT_FILLER_UNIT_PRICE = 10000           # integer >= 0 (Rupiah)
DEFAULT_FILLER_HEIGHT_PX = 140              # integer >= 1
DEFAULT_OTHER_UNIT_PRICE = 8000             # integer >= 0 (Rupiah)
DEFAULT_OTHER_HEIGHT_PX = 120               # integer >= 1
DEFAULT_WRAPPING_BASE_PRICE = 25000         # integer >= 0 (Rupiah)
DEFAULT_WRAPPING_FRONT_LAYER_OPACITY = 1.0  # float 0.0 - 1.0 (opacity layer depan)
DEFAULT_IS_ACTIVE = True

# 5. Override Metadata per Item (opsional)
# Key adalah nama file tanpa ekstensi (lowercase) untuk bunga,
# atau nama subfolder / prefix file (lowercase) untuk wrapping.
FLOWER_OVERRIDES: Dict[str, Dict[str, Any]] = {
    # Contoh:
    # "mawar-merah": {
    #     "name": "Mawar Merah",
    #     "unitPrice": 15000,
    #     "defaultHeightPx": 150,
    #     "isActive": True,
    # },
}

FILLER_OVERRIDES: Dict[str, Dict[str, Any]] = {
    # Contoh:
    # "daun-eucalyptus": {
    #     "name": "Daun Eucalyptus",
    #     "unitPrice": 10000,
    #     "defaultHeightPx": 140,
    #     "isActive": True,
    # },
}

OTHER_OVERRIDES: Dict[str, Dict[str, Any]] = {
    # Contoh:
    # "pita-satin-cream": {
    #     "name": "Pita Satin Cream",
    #     "unitPrice": 8000,
    #     "defaultHeightPx": 120,
    #     "isActive": True,
    # },
}

WRAPPING_OVERRIDES: Dict[str, Dict[str, Any]] = {
    # Contoh:
    # "soft-pink": {
    #     "name": "Soft Pink",
    #     "frontLayerOpacity": 0.85,
    #     "basePrice": 25000,
    #     "isActive": True,
    # },
    # "black-matte-gold": {
    #     "name": "Black Matte Gold",
    #     "frontLayerOpacity": 1.0,
    #     "basePrice": 30000,
    #     "isActive": True,
    # },
}

# 6. Perilaku Eksekusi & Rate Limit Guard
SKIP_EXISTING = True          # True = lewati aset yang namanya sudah ada di API
DRY_RUN = False               # True = hanya simulasi scan & tampilkan rencana tanpa POST
LOGOUT_ON_FINISH = True       # True = revoke token setelah seeding selesai
REQUEST_DELAY_SECONDS = 0.25  # Jeda antar request agar aman dari rate limiter (120 req/menit)
MAX_RETRIES_ON_429 = 3        # Retry otomatis jika terkena HTTP 429 Too Many Requests

# 7. Batasan API (mengikuti src/modules/media/media.service.ts & src/config/env.ts)
CANVAS_ALLOWED_EXTENSIONS = {".png", ".webp"}
MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB


# ==============================================================================
# DATA MODELS & HELPER FUNCTIONS
# ==============================================================================

@dataclass
class FlowerItem:
    key: str
    name: str
    image_path: Path
    thumbnail_path: Optional[Path]
    unit_price: int
    default_height_px: int
    is_active: bool


@dataclass
class WrappingItem:
    key: str
    name: str
    front_image_path: Path
    back_image_path: Path
    front_layer_opacity: float
    base_price: int
    is_active: bool


class ApiError(RuntimeError):
    def __init__(self, status_code: int, message: str, raw_body: str = "") -> None:
        super().__init__(f"HTTP {status_code}: {message}")
        self.status_code = status_code
        self.message = message
        self.raw_body = raw_body


def humanize_name(raw_key: str) -> str:
    """Ubah slug/nama file (mis. 'mawar-merah_01') menjadi 'Mawar Merah 01'."""
    cleaned = re.sub(r"[-_]+", " ", raw_key).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned.title() if cleaned else "Untitled Asset"


def normalize_key(text: str) -> str:
    return text.strip().lower()


def validate_canvas_image_file(file_path: Path) -> Optional[str]:
    """Validasi awal sisi klien sesuai aturan folder flowers/wrappings di API."""
    if not file_path.is_file():
        return f"File tidak ditemukan: {file_path}"

    ext = file_path.suffix.lower()
    if ext not in CANVAS_ALLOWED_EXTENSIONS:
        return (
            f"Ekstensi '{ext}' tidak didukung untuk aset kanvas "
            f"(hanya {', '.join(sorted(CANVAS_ALLOWED_EXTENSIONS))})."
        )

    size_bytes = file_path.stat().st_size
    if size_bytes == 0:
        return "File kosong (0 bytes)."
    if size_bytes > MAX_UPLOAD_SIZE_BYTES:
        mb = size_bytes / (1024 * 1024)
        max_mb = MAX_UPLOAD_SIZE_BYTES / (1024 * 1024)
        return f"Ukuran file {mb:.2f} MB melebihi batas maksimal {max_mb:.0f} MB."

    return None


def encode_multipart_formdata(
    fields: Dict[str, str],
    file_field: str,
    file_path: Path,
) -> Tuple[bytes, str]:
    """Bangun body multipart/form-data sesuai RFC 7578 menggunakan Python stdlib."""
    boundary = f"----BloomCraftSeedBoundary{uuid.uuid4().hex}"
    crlf = b"\r\n"
    parts: List[bytes] = []

    for name, value in fields.items():
        parts.append(f"--{boundary}".encode("utf-8"))
        parts.append(f'Content-Disposition: form-data; name="{name}"'.encode("utf-8"))
        parts.append(b"")
        parts.append(str(value).encode("utf-8"))

    mime_type, _ = mimetypes.guess_type(str(file_path))
    if not mime_type:
        mime_type = "image/webp" if file_path.suffix.lower() == ".webp" else "image/png"

    file_bytes = file_path.read_bytes()
    parts.append(f"--{boundary}".encode("utf-8"))
    parts.append(
        (
            f'Content-Disposition: form-data; name="{file_field}"; '
            f'filename="{file_path.name}"'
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


# ==============================================================================
# API CLIENT
# ==============================================================================

class BloomCraftApiClient:
    def __init__(self, base_url: str, api_prefix: str, timeout: int = 30) -> None:
        clean_base = base_url.rstrip("/")
        clean_prefix = "/" + api_prefix.strip("/") if api_prefix.strip("/") else ""
        self.api_root = f"{clean_base}{clean_prefix}"
        self.timeout = timeout
        self.token: Optional[str] = None

    def _request(
        self,
        method: str,
        path: str,
        *,
        body: Optional[bytes] = None,
        content_type: Optional[str] = None,
        require_auth: bool = True,
    ) -> Dict[str, Any]:
        url = f"{self.api_root}{path}"
        headers: Dict[str, str] = {"Accept": "application/json"}

        if content_type:
            headers["Content-Type"] = content_type
        if require_auth:
            if not self.token:
                raise RuntimeError("Token autentikasi belum tersedia. Lakukan login terlebih dahulu.")
            headers["Authorization"] = f"Bearer {self.token}"

        for attempt in range(MAX_RETRIES_ON_429 + 1):
            req = urllib.request.Request(url=url, data=body, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    raw = resp.read().decode("utf-8", errors="replace")
                    if REQUEST_DELAY_SECONDS > 0:
                        time.sleep(REQUEST_DELAY_SECONDS)
                    return json.loads(raw) if raw else {}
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
                    retry_after_header = exc.headers.get("Retry-After")
                    wait_seconds = (
                        int(retry_after_header)
                        if retry_after_header and retry_after_header.isdigit()
                        else 15 * (attempt + 1)
                    )
                    print(
                        f"  [RATE LIMIT 429] Menunggu {wait_seconds} detik sebelum retry "
                        f"({attempt + 1}/{MAX_RETRIES_ON_429})..."
                    )
                    time.sleep(wait_seconds)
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
    ) -> Dict[str, Any]:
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
        res = self._request_json(
            "POST",
            "/admin/auth/login",
            {"email": email, "password": password},
            require_auth=False,
        )
        data = res.get("data") or {}
        token = data.get("token")
        if not token:
            raise RuntimeError(f"Respons login tidak mengembalikan token: {res}")
        self.token = token
        return data

    def logout(self) -> None:
        if not self.token:
            return
        try:
            self._request_json("POST", "/admin/auth/logout", {}, require_auth=True)
        finally:
            self.token = None

    def list_flowers(self) -> List[Dict[str, Any]]:
        res = self._request_json("GET", "/admin/assets/flowers", require_auth=True)
        return list(res.get("data") or [])

    def list_fillers(self) -> List[Dict[str, Any]]:
        res = self._request_json("GET", "/admin/assets/fillers", require_auth=True)
        return list(res.get("data") or [])

    def list_others(self) -> List[Dict[str, Any]]:
        res = self._request_json("GET", "/admin/assets/others", require_auth=True)
        return list(res.get("data") or [])

    def list_wrappings(self) -> List[Dict[str, Any]]:
        res = self._request_json("GET", "/admin/assets/wrappings", require_auth=True)
        return list(res.get("data") or [])

    def upload_media(self, file_path: Path, folder: str) -> Dict[str, Any]:
        body, content_type = encode_multipart_formdata(
            fields={"folder": folder},
            file_field="file",
            file_path=file_path,
        )
        res = self._request(
            "POST",
            "/admin/media/upload",
            body=body,
            content_type=content_type,
            require_auth=True,
        )
        data = res.get("data")
        if not isinstance(data, dict) or not data.get("url"):
            raise RuntimeError(f"Respons upload media tidak valid: {res}")
        return data

    def create_flower(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        res = self._request_json("POST", "/admin/assets/flowers", payload, require_auth=True)
        return dict(res.get("data") or {})

    def create_filler(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        res = self._request_json("POST", "/admin/assets/fillers", payload, require_auth=True)
        return dict(res.get("data") or {})

    def create_other(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        res = self._request_json("POST", "/admin/assets/others", payload, require_auth=True)
        return dict(res.get("data") or {})

    def create_wrapping(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        res = self._request_json("POST", "/admin/assets/wrappings", payload, require_auth=True)
        return dict(res.get("data") or {})


# ==============================================================================
# FOLDER SCANNER (BUNGA & WRAPPING)
# ==============================================================================

def _find_thumbnail(thumbs_dir: Path, stem_key: str) -> Optional[Path]:
    if not thumbs_dir.is_dir():
        return None
    for ext in sorted(CANVAS_ALLOWED_EXTENSIONS):
        candidate = thumbs_dir / f"{stem_key}{ext}"
        if candidate.is_file():
            return candidate
    for p in sorted(thumbs_dir.iterdir()):
        if p.is_file() and normalize_key(p.stem) == stem_key and p.suffix.lower() in CANVAS_ALLOWED_EXTENSIONS:
            return p
    return None


def scan_single_image_assets(
    asset_dir: Path,
    label: str,
    overrides: Dict[str, Dict[str, Any]],
    default_unit_price: int,
    default_height_px: int,
) -> Tuple[List[FlowerItem], List[str]]:
    items: List[FlowerItem] = []
    warnings: List[str] = []

    if not asset_dir.is_dir():
        warnings.append(f"Folder {label} tidak ditemukan (dilewati): {asset_dir}")
        return items, warnings

    thumbs_dir = asset_dir / THUMBS_SUBDIR

    for entry in sorted(asset_dir.iterdir()):
        if entry.name.startswith(".") or entry.is_dir():
            continue

        err = validate_canvas_image_file(entry)
        if err:
            warnings.append(f"[SKIP {label}] {entry.name}: {err}")
            continue

        key = normalize_key(entry.stem)
        override = overrides.get(key, {})

        thumb_path = _find_thumbnail(thumbs_dir, key)
        if thumb_path:
            thumb_err = validate_canvas_image_file(thumb_path)
            if thumb_err:
                warnings.append(f"[WARN thumbnail {label}] {thumb_path.name}: {thumb_err} (diabaikan)")
                thumb_path = None

        items.append(
            FlowerItem(
                key=key,
                name=str(override.get("name") or humanize_name(entry.stem))[:150],
                image_path=entry,
                thumbnail_path=thumb_path,
                unit_price=int(override.get("unitPrice", default_unit_price)),
                default_height_px=int(override.get("defaultHeightPx", default_height_px)),
                is_active=bool(override.get("isActive", DEFAULT_IS_ACTIVE)),
            )
        )

    return items, warnings


def _classify_wrapping_side(stem: str) -> Tuple[Optional[str], Optional[str]]:
    """
    Deteksi sisi wrapping ('front' atau 'back') dan base key-nya dari nama file.
    Mendukung:
      - depan / front  -> ('front', '')
      - belakang / back -> ('back', '')
      - <nama>-depan / <nama>_front -> ('front', '<nama>')
      - <nama>-belakang / <nama>_back -> ('back', '<nama>')
    """
    lower = normalize_key(stem)
    if lower in {"depan", "front"}:
        return "front", ""
    if lower in {"belakang", "back"}:
        return "back", ""

    match_front = re.match(r"^(.+?)[-_ ](depan|front)$", lower)
    if match_front:
        return "front", match_front.group(1).strip()

    match_back = re.match(r"^(.+?)[-_ ](belakang|back)$", lower)
    if match_back:
        return "back", match_back.group(1).strip()

    return None, None


def scan_wrappings(wrappings_dir: Path) -> Tuple[List[WrappingItem], List[str]]:
    items: List[WrappingItem] = []
    warnings: List[str] = []

    if not wrappings_dir.is_dir():
        warnings.append(f"Folder wrapping tidak ditemukan: {wrappings_dir}")
        return items, warnings

    # Pola A: Subfolder per wrapping (mis. wrapping/soft-pink/depan.png & belakang.png)
    for sub in sorted(wrappings_dir.iterdir()):
        if sub.name.startswith(".") or not sub.is_dir():
            continue

        front_file: Optional[Path] = None
        back_file: Optional[Path] = None

        for file_path in sorted(sub.iterdir()):
            if file_path.name.startswith(".") or not file_path.is_file():
                continue
            err = validate_canvas_image_file(file_path)
            if err:
                warnings.append(f"[SKIP wrapping] {sub.name}/{file_path.name}: {err}")
                continue

            side, _ = _classify_wrapping_side(file_path.stem)
            if side == "front" and front_file is None:
                front_file = file_path
            elif side == "back" and back_file is None:
                back_file = file_path

        if not front_file or not back_file:
            warnings.append(
                f"[SKIP wrapping] Subfolder '{sub.name}' harus memiliki pasangan gambar "
                f"depan (depan/front) dan belakang (belakang/back)."
            )
            continue

        key = normalize_key(sub.name)
        override = WRAPPING_OVERRIDES.get(key, {})
        items.append(
            WrappingItem(
                key=key,
                name=str(override.get("name") or humanize_name(sub.name))[:150],
                front_image_path=front_file,
                back_image_path=back_file,
                front_layer_opacity=float(
                    override.get("frontLayerOpacity", DEFAULT_WRAPPING_FRONT_LAYER_OPACITY)
                ),
                base_price=int(override.get("basePrice", DEFAULT_WRAPPING_BASE_PRICE)),
                is_active=bool(override.get("isActive", DEFAULT_IS_ACTIVE)),
            )
        )

    # Pola B: File flat berpasangan di dalam wrapping/ (mis. soft-pink-depan.png & soft-pink-belakang.png)
    paired_flat: Dict[str, Dict[str, Path]] = {}
    for entry in sorted(wrappings_dir.iterdir()):
        if entry.name.startswith(".") or not entry.is_file():
            continue

        err = validate_canvas_image_file(entry)
        if err:
            warnings.append(f"[SKIP wrapping] {entry.name}: {err}")
            continue

        side, base_key = _classify_wrapping_side(entry.stem)
        if not side or not base_key:
            warnings.append(
                f"[SKIP wrapping] {entry.name}: Nama file tidak mengikuti pola "
                f"<nama>-depan.png & <nama>-belakang.png (atau _front/_back)."
            )
            continue

        paired_flat.setdefault(base_key, {})[side] = entry

    existing_keys = {item.key for item in items}
    for base_key, sides in sorted(paired_flat.items()):
        if base_key in existing_keys:
            warnings.append(f"[SKIP wrapping] Duplikat key '{base_key}' antara subfolder dan file flat.")
            continue
        if "front" not in sides or "back" not in sides:
            warnings.append(
                f"[SKIP wrapping] Pasangan tidak lengkap untuk '{base_key}' "
                f"(ditemukan: {', '.join(sides.keys())})."
            )
            continue

        override = WRAPPING_OVERRIDES.get(base_key, {})
        items.append(
            WrappingItem(
                key=base_key,
                name=str(override.get("name") or humanize_name(base_key))[:150],
                front_image_path=sides["front"],
                back_image_path=sides["back"],
                front_layer_opacity=float(
                    override.get("frontLayerOpacity", DEFAULT_WRAPPING_FRONT_LAYER_OPACITY)
                ),
                base_price=int(override.get("basePrice", DEFAULT_WRAPPING_BASE_PRICE)),
                is_active=bool(override.get("isActive", DEFAULT_IS_ACTIVE)),
            )
        )

    return items, warnings


# ==============================================================================
# MAIN SEEDER WORKFLOW
# ==============================================================================

def main() -> int:
    root_dir = Path(ASSETS_ROOT_DIR).expanduser().resolve()
    flowers_dir = root_dir / FLOWERS_SUBDIR
    fillers_dir = root_dir / FILLERS_SUBDIR
    others_dir = root_dir / OTHERS_SUBDIR
    wrappings_dir = root_dir / WRAPPINGS_SUBDIR

    print("=" * 64)
    print(f" {API_NAME} - Bulk Asset Seeder")
    print("=" * 64)
    print(f"Target API      : {API_BASE_URL.rstrip('/')}{API_PREFIX}")
    print(f"Admin Email     : {ADMIN_EMAIL}")
    print(f"Folder Aset     : {root_dir}")
    print(f"  - Bunga       : {flowers_dir}")
    print(f"  - Filler      : {fillers_dir}")
    print(f"  - Others      : {others_dir}")
    print(f"  - Wrapping    : {wrappings_dir}")
    print(f"Mode Dry Run    : {DRY_RUN}")
    print(f"Skip Existing   : {SKIP_EXISTING}")
    print("-" * 64)

    flowers, flower_warnings = scan_single_image_assets(
        flowers_dir, "bunga", FLOWER_OVERRIDES, DEFAULT_FLOWER_UNIT_PRICE, DEFAULT_FLOWER_HEIGHT_PX
    )
    fillers, filler_warnings = scan_single_image_assets(
        fillers_dir, "filler", FILLER_OVERRIDES, DEFAULT_FILLER_UNIT_PRICE, DEFAULT_FILLER_HEIGHT_PX
    )
    others, other_warnings = scan_single_image_assets(
        others_dir, "others", OTHER_OVERRIDES, DEFAULT_OTHER_UNIT_PRICE, DEFAULT_OTHER_HEIGHT_PX
    )
    wrappings, wrapping_warnings = scan_wrappings(wrappings_dir)

    for warn in flower_warnings + filler_warnings + other_warnings + wrapping_warnings:
        print(f"  {warn}")

    print(
        f"\nDitemukan {len(flowers)} bunga, {len(fillers)} filler, "
        f"{len(others)} others, dan {len(wrappings)} wrapping siap diproses."
    )

    if not flowers and not fillers and not others and not wrappings:
        print("\nTidak ada aset valid untuk diunggah. Pastikan folder dan file .png/.webp sudah tersedia.")
        return 1

    if DRY_RUN:
        for label, group in [("bunga", flowers), ("filler", fillers), ("others", others)]:
            print(f"\n[DRY RUN] Daftar {label} yang akan diunggah:")
            for item in group:
                thumb_info = f" | thumb={item.thumbnail_path.name}" if item.thumbnail_path else ""
                print(
                    f"  - {item.name} | file={item.image_path.name}{thumb_info} "
                    f"| price={item.unit_price} | height={item.default_height_px}px"
                )
        print("\n[DRY RUN] Daftar wrapping yang akan diunggah:")
        for item in wrappings:
            print(
                f"  - {item.name} | front={item.front_image_path.name} "
                f"| back={item.back_image_path.name} "
                f"| opacity={item.front_layer_opacity} | basePrice={item.base_price}"
            )
        print("\n[DRY RUN] Selesai tanpa mengirim request ke API.")
        return 0

    client = BloomCraftApiClient(
        base_url=API_BASE_URL,
        api_prefix=API_PREFIX,
        timeout=REQUEST_TIMEOUT_SECONDS,
    )

    stats = {
        "flowers_created": 0, "flowers_skipped": 0, "flowers_failed": 0,
        "fillers_created": 0, "fillers_skipped": 0, "fillers_failed": 0,
        "others_created": 0, "others_skipped": 0, "others_failed": 0,
        "wrappings_created": 0, "wrappings_skipped": 0, "wrappings_failed": 0,
    }

    try:
        print("\n[1/6] Login admin...")
        login_data = client.login(ADMIN_EMAIL, ADMIN_PASSWORD)
        admin_info = login_data.get("admin") or {}
        print(f"  Berhasil login sebagai: {admin_info.get('name', ADMIN_EMAIL)} ({admin_info.get('role', 'admin')})")

        existing_flower_names = set()
        existing_filler_names = set()
        existing_other_names = set()
        existing_wrapping_names = set()
        if SKIP_EXISTING:
            print("\n[2/6] Memuat daftar aset yang sudah ada untuk cek duplikasi...")
            existing_flower_names = {normalize_key(str(r.get("name", ""))) for r in client.list_flowers()}
            existing_filler_names = {normalize_key(str(r.get("name", ""))) for r in client.list_fillers()}
            existing_other_names = {normalize_key(str(r.get("name", ""))) for r in client.list_others()}
            existing_wrapping_names = {normalize_key(str(r.get("name", ""))) for r in client.list_wrappings()}
            print(
                f"  Aset eksisting: {len(existing_flower_names)} bunga, "
                f"{len(existing_filler_names)} filler, {len(existing_other_names)} others, "
                f"{len(existing_wrapping_names)} wrapping."
            )
        else:
            print("\n[2/6] Cek duplikasi dilewati (SKIP_EXISTING = False).")

        single_groups = [
            ("[3/6]", "Bunga", "flowers", flowers, existing_flower_names, client.create_flower, "flowers"),
            ("[4/6]", "Filler", "fillers", fillers, existing_filler_names, client.create_filler, "fillers"),
            ("[5/6]", "Other", "others", others, existing_other_names, client.create_other, "others"),
        ]
        for step_tag, label, upload_folder, group_items, existing_names, create_fn, stat_prefix in single_groups:
            print(f"\n{step_tag} Memproses {len(group_items)} aset {label.lower()}...")
            for idx, item in enumerate(group_items, start=1):
                prefix = f"  [{idx}/{len(group_items)}] {label} '{item.name}'"
                if SKIP_EXISTING and normalize_key(item.name) in existing_names:
                    print(f"{prefix} -> SKIP (sudah ada di API)")
                    stats[f"{stat_prefix}_skipped"] += 1
                    continue

                try:
                    uploaded_main = client.upload_media(item.image_path, folder=upload_folder)
                    thumbnail_url: Optional[str] = None
                    if item.thumbnail_path:
                        uploaded_thumb = client.upload_media(item.thumbnail_path, folder=upload_folder)
                        thumbnail_url = uploaded_thumb["url"]

                    payload = {
                        "name": item.name,
                        "imageUrl": uploaded_main["url"],
                        "thumbnailUrl": thumbnail_url,
                        "unitPrice": item.unit_price,
                        "defaultHeightPx": item.default_height_px,
                        "isActive": item.is_active,
                    }
                    created = create_fn(payload)
                    existing_names.add(normalize_key(item.name))
                    stats[f"{stat_prefix}_created"] += 1
                    print(
                        f"{prefix} -> OK (id={created.get('id')}, "
                        f"{uploaded_main.get('width')}x{uploaded_main.get('height')}px)"
                    )
                except (ApiError, RuntimeError) as exc:
                    stats[f"{stat_prefix}_failed"] += 1
                    print(f"{prefix} -> GAGAL: {exc}")

        # --- SEED WRAPPINGS ---
        print(f"\n[6/6] Memproses {len(wrappings)} aset wrapping...")
        for idx, wrapping in enumerate(wrappings, start=1):
            prefix = f"  [{idx}/{len(wrappings)}] Wrapping '{wrapping.name}'"
            if SKIP_EXISTING and normalize_key(wrapping.name) in existing_wrapping_names:
                print(f"{prefix} -> SKIP (sudah ada di API)")
                stats["wrappings_skipped"] += 1
                continue

            try:
                uploaded_front = client.upload_media(wrapping.front_image_path, folder="wrappings")
                uploaded_back = client.upload_media(wrapping.back_image_path, folder="wrappings")

                front_dim = (uploaded_front.get("width"), uploaded_front.get("height"))
                back_dim = (uploaded_back.get("width"), uploaded_back.get("height"))
                if front_dim != back_dim:
                    raise RuntimeError(
                        f"Dimensi depan ({front_dim[0]}x{front_dim[1]}px) tidak sama dengan "
                        f"belakang ({back_dim[0]}x{back_dim[1]}px). API mewajibkan dimensi identik."
                    )

                payload = {
                    "name": wrapping.name,
                    "frontImageUrl": uploaded_front["url"],
                    "backImageUrl": uploaded_back["url"],
                    "frontLayerOpacity": wrapping.front_layer_opacity,
                    "basePrice": wrapping.base_price,
                    "isActive": wrapping.is_active,
                }
                created = client.create_wrapping(payload)
                existing_wrapping_names.add(normalize_key(wrapping.name))
                stats["wrappings_created"] += 1
                print(
                    f"{prefix} -> OK (id={created.get('id')}, "
                    f"{front_dim[0]}x{front_dim[1]}px)"
                )
            except (ApiError, RuntimeError) as exc:
                stats["wrappings_failed"] += 1
                print(f"{prefix} -> GAGAL: {exc}")

    except (ApiError, RuntimeError) as exc:
        print(f"\n[ERROR FATAL] {exc}")
        return 1
    finally:
        if LOGOUT_ON_FINISH and client.token:
            try:
                client.logout()
                print("\nSesi admin berhasil logout.")
            except Exception as exc:  # noqa: BLE001
                print(f"\n[WARN] Gagal logout sesi admin: {exc}")

    print("\n" + "=" * 64)
    print(" RINGKASAN SEEDING")
    print("=" * 64)
    print(
        f"Bunga    : {stats['flowers_created']} berhasil | "
        f"{stats['flowers_skipped']} dilewati | {stats['flowers_failed']} gagal"
    )
    print(
        f"Filler   : {stats['fillers_created']} berhasil | "
        f"{stats['fillers_skipped']} dilewati | {stats['fillers_failed']} gagal"
    )
    print(
        f"Others   : {stats['others_created']} berhasil | "
        f"{stats['others_skipped']} dilewati | {stats['others_failed']} gagal"
    )
    print(
        f"Wrapping : {stats['wrappings_created']} berhasil | "
        f"{stats['wrappings_skipped']} dilewati | {stats['wrappings_failed']} gagal"
    )
    print("=" * 64)

    has_failures = (
        stats["flowers_failed"]
        + stats["fillers_failed"]
        + stats["others_failed"]
        + stats["wrappings_failed"]
    ) > 0
    return 1 if has_failures else 0


if __name__ == "__main__":
    sys.exit(main())
