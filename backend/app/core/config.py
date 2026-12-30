"""Application configuration for Apne Pal backend."""

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    """Environment-driven settings with safe localhost defaults."""

    app_name: str = "Apne Pal API"
    app_version: str = "0.3.0"
    app_env: str = "development"
    allowed_origins: str = "http://localhost:3000,http://localhost:3001"
    templates_data_dir: str = str(REPO_ROOT / "shared" / "templates")

    # Optional Gemini AI Director settings (backend-only)
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    enable_gemini: bool = False
    enable_multimodal_reference_analysis: bool = False
    daily_gemini_budget: int = 250
    director_timeout_sec: float = 12.0
    max_reference_keyframes: int = 10

    # Public reference video URL validation & streaming limits (zero disk retention)
    max_reference_url_bytes: int = 120 * 1024 * 1024
    url_fetch_timeout_sec: float = 15.0
    max_url_redirects: int = 5

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins(self) -> list[str]:
        """Parse comma-separated CORS origins."""
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def templates_path(self) -> Path:
        """Resolve templates directory path."""
        raw = Path(self.templates_data_dir)
        if raw.is_absolute():
            return raw
        return (BACKEND_DIR / raw).resolve()

    @property
    def is_gemini_ready(self) -> bool:
        """True only when Gemini is explicitly enabled and an API key is set."""
        return bool(self.enable_gemini and self.gemini_api_key.strip())


settings = Settings()
