import json
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

_BACKEND_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    """Core application settings with environment variable resolution."""

    model_config = SettingsConfigDict(
        validate_default=True,
        env_file=str(_BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Core Application Metadata
    app_name: str = Field(
        default="AETHON Radio Signal Discovery API",
        description="Application title displayed in OpenAPI documentation",
    )
    app_version: str = Field(
        default="0.1.0",
        description="Semantic version string of the backend service",
    )
    app_description: str = Field(
        default=(
            "Scientific radio-signal discovery and anomaly detection backend "
            "for high-cadence astronomical telemetry."
        ),
        description="Detailed description for OpenAPI documentation",
    )
    environment: Literal["development", "test", "production"] = Field(
        default="development",
        description="Deployment environment context",
    )
    debug: bool = Field(
        default=True,
        description="Debug flag controlling stack trace exposure and verbosity",
    )

    # Server Networking
    host: str = Field(
        default="127.0.0.1",
        description="Server host interface binding",
    )
    port: int = Field(
        default=8000,
        description="Server listening port",
    )

    # Routing
    api_prefix: str = Field(
        default="/api",
        description="Predictable URL prefix for application routes",
    )

    # Cross-Origin Resource Sharing (CORS)
    # NoDecode: otherwise the settings loader rejects a comma-separated value before our validator
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
        ],
        description="List of allowed CORS origin URLs for frontend clients",
    )

    # Structured Logging
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = Field(
        default="INFO",
        description="Minimum log level for application loggers",
    )

    # Storage and Ingestion
    data_dir: str = Field(
        default="data",
        description="Base directory for application data and storage",
    )
    observations_dir: str = Field(
        default="data/observations",
        description="Directory for preserved raw astronomical observation files",
    )
    temp_upload_dir: str = Field(
        default="data/tmp",
        description="Directory for staging in-flight uploads and atomic validation",
    )
    db_path: str = Field(
        default="data/aethon.db",
        description="Path to SQLite observation metadata database file",
    )
    max_upload_size_bytes: int = Field(
        default=100 * 1024 * 1024,
        description="Maximum permissible upload size in bytes (default: 100MB)",
    )
    max_slice_cells: int = Field(
        default=250_000,
        description=(
            "Maximum permissible matrix cells in a single spectral slice query (default: 250,000)"
        ),
    )

    # Security & Cryptographic Integrity (Future Authentication / Dossier Signing)
    secret_key: str | None = Field(
        default=None,
        repr=False,
        description=(
            "Optional cryptographic secret key for future session security or signed "
            "dossier validation"
        ),
    )

    # External Astronomical Archives & Integrations (Roadmap Features - Currently Optional)
    astropy_cache_dir: str | None = Field(
        default=None,
        description="Optional directory path for Astropy astronomical cache data",
    )
    breakthrough_listen_archive_url: str | None = Field(
        default="https://seti.berkeley.edu/opendata",
        description="Breakthrough Listen public archive; an empty value switches it off",
    )
    breakthrough_listen_api_key: str | None = Field(
        default=None,
        repr=False,
        description="Optional API access key for external astronomical archives",
    )
    breakthrough_listen_max_import_bytes: int = Field(
        default=83886080,
        ge=1048576,
        le=104857600,
        description="Maximum allowed byte size for remote dataset imports (default: 80 MiB)",
    )
    breakthrough_listen_timeout_seconds: float = Field(
        default=20.0,
        ge=1.0,
        le=120.0,
        description=(
            "Timeout in seconds for external Breakthrough Listen HTTP operations (default: 20s)"
        ),
    )
    breakthrough_listen_catalog_cache_seconds: int = Field(
        default=300,
        ge=0,
        le=3600,
        description="Cache TTL in seconds for public catalog metadata queries (default: 300s)",
    )

    @field_validator("data_dir", "observations_dir", "temp_upload_dir", "db_path")
    @classmethod
    def anchor_storage_path(cls, v: str) -> str:
        """Resolve relative storage paths against backend/ so the launch folder is irrelevant."""
        return str((_BACKEND_DIR / v).resolve())

    @field_validator("cors_origins", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: str | list[str]) -> list[str]:
        """Parse CORS origins whether supplied as JSON array or comma-separated string."""
        if isinstance(v, str):
            v_stripped = v.strip()
            if v_stripped.startswith("[") and v_stripped.endswith("]"):
                try:
                    parsed = json.loads(v_stripped)
                    if isinstance(parsed, list):
                        return [str(origin).strip() for origin in parsed if str(origin).strip()]
                except json.JSONDecodeError:
                    pass
            return [origin.strip() for origin in v_stripped.split(",") if origin.strip()]
        if isinstance(v, list):
            return [origin.strip() for origin in v if origin.strip()]
        return v

    @property
    def is_production(self) -> bool:
        """Helper to determine whether the service is running in production."""
        return self.environment == "production"


settings = Settings()


def get_settings() -> Settings:
    """Retrieve application settings instance."""
    return settings
