"""Application configuration loaded from environment variables / .env file.

Every secret (JWT key, OAuth client secrets, API keys) is read from the
environment only. Nothing secret is ever hard-coded or committed.
"""
from __future__ import annotations

import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path


def _load_dotenv(path: Path) -> None:
    """Minimal .env loader (KEY=VALUE lines). Existing env vars win."""
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key.strip(), value)


BACKEND_DIR = Path(__file__).resolve().parent.parent
_load_dotenv(BACKEND_DIR / ".env")


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default)


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def _env_bool(name: str, default: bool) -> bool:
    v = os.environ.get(name)
    if v is None:
        return default
    return v.strip().lower() in {"1", "true", "yes", "on"}


@dataclass
class Settings:
    data_dir: Path = field(default_factory=lambda: Path(_env("VS_DATA_DIR", str(BACKEND_DIR / "data"))).resolve())
    secret_key: str = field(default_factory=lambda: _env("VS_SECRET_KEY"))
    access_token_minutes: int = field(default_factory=lambda: _env_int("VS_ACCESS_TOKEN_MINUTES", 720))
    max_upload_mb: int = field(default_factory=lambda: _env_int("VS_MAX_UPLOAD_MB", 10240))
    chunk_size_mb: int = field(default_factory=lambda: _env_int("VS_CHUNK_SIZE_MB", 8))
    worker_threads: int = field(default_factory=lambda: _env_int("VS_WORKER_THREADS", 2))
    allow_registration: bool = field(default_factory=lambda: _env_bool("VS_ALLOW_REGISTRATION", True))
    use_hwaccel: bool = field(default_factory=lambda: _env_bool("VS_USE_HWACCEL", True))
    proxy_height: int = field(default_factory=lambda: _env_int("VS_PROXY_HEIGHT", 540))
    temp_max_age_hours: int = field(default_factory=lambda: _env_int("VS_TEMP_MAX_AGE_HOURS", 48))
    backup_keep: int = field(default_factory=lambda: _env_int("VS_BACKUP_KEEP", 14))
    cors_origins: list[str] = field(default_factory=lambda: [o for o in _env("VS_CORS_ORIGINS", "http://localhost:5173").split(",") if o])
    public_base_url: str = field(default_factory=lambda: _env("VS_PUBLIC_BASE_URL", "http://localhost:8000"))

    # AI
    whisper_model: str = field(default_factory=lambda: _env("VS_WHISPER_MODEL", "small"))
    whisper_device: str = field(default_factory=lambda: _env("VS_WHISPER_DEVICE", "auto"))
    anthropic_api_key: str = field(default_factory=lambda: _env("ANTHROPIC_API_KEY"))
    anthropic_model: str = field(default_factory=lambda: _env("VS_ANTHROPIC_MODEL", "claude-opus-5-5"))
    piper_voice_dir: Path = field(default_factory=lambda: Path(_env("VS_PIPER_VOICE_DIR", "")) if _env("VS_PIPER_VOICE_DIR") else Path())

    # OAuth / publishing (official APIs only)
    google_client_id: str = field(default_factory=lambda: _env("GOOGLE_CLIENT_ID"))
    google_client_secret: str = field(default_factory=lambda: _env("GOOGLE_CLIENT_SECRET"))
    meta_app_id: str = field(default_factory=lambda: _env("META_APP_ID"))
    meta_app_secret: str = field(default_factory=lambda: _env("META_APP_SECRET"))
    meta_graph_version: str = field(default_factory=lambda: _env("META_GRAPH_VERSION", "v21.0"))
    tiktok_client_key: str = field(default_factory=lambda: _env("TIKTOK_CLIENT_KEY"))
    tiktok_client_secret: str = field(default_factory=lambda: _env("TIKTOK_CLIENT_SECRET"))

    def __post_init__(self) -> None:
        for sub in ("originals", "derived", "proxies", "thumbs", "uploads", "tmp", "exports", "backups", "music", "voices", "logs", "fonts", "models"):
            (self.data_dir / sub).mkdir(parents=True, exist_ok=True)
        if not self.piper_voice_dir or str(self.piper_voice_dir) in ("", "."):
            self.piper_voice_dir = self.data_dir / "voices"
        if not self.secret_key:
            # Persist a generated key so tokens survive restarts; never committed (data/ is git-ignored).
            key_file = self.data_dir / ".secret_key"
            if key_file.exists():
                self.secret_key = key_file.read_text().strip()
            else:
                self.secret_key = secrets.token_urlsafe(48)
                key_file.write_text(self.secret_key)
                try:
                    key_file.chmod(0o600)
                except OSError:
                    pass

    @property
    def db_path(self) -> Path:
        return self.data_dir / "studio.db"

    def dir(self, name: str) -> Path:
        return self.data_dir / name


settings = Settings()
