from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class DatabaseSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

    database_url: str = Field(min_length=1)


class Settings(DatabaseSettings):
    allowed_origins: str = "http://localhost:3000"

    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.8-flash"
    gemini_model_deep: str = ""
    gemini_timeout: float = 20.0
    # Local testing only: answer AI requests with canned data instead of calling Gemini.
    gemini_fake: bool = False
    gemini_fake_delay_ms: int = 0
    prompt_version: str = "v6"
    # Uncached AI breakdowns per visitor per week (Monday 00:00 UTC). Stored answers are free.
    ai_credits_per_week: int = 10
    ai_ip_credits_per_week: int = 40
    ai_global_per_day: int = 500
    ai_max_concurrency: int = 4
    ip_hash_secret: str = Field(min_length=1)

    # Popular searches: the top N of the last D days, each reported by enough visitors.
    popular_size: int = 5
    popular_days: int = 7
    popular_min_visitors: int = 3
    # Search reports accepted per visitor per hour; the rest are ignored.
    hits_per_hour: int = 60

    http_cache_enabled: bool = False
    http_cache_ttl: int = 604800

    forwarded_allow_ips: str = "127.0.0.1"
    telegram_bot_token: str = ""
    telegram_bot_username: str = ""
    telegram_webhook_secret: str = ""
    public_site_url: str = ""
    stars_per_credit: int = 3
    admin_telegram_ids: str = ""

    bnkorpus_base_url: str = "https://bnkorpus.info"
    bnkorpus_timeout: float = 6.0
    bnkorpus_enabled: bool = True
    bnkorpus_cache_ttl_found_days: int = 30
    bnkorpus_cache_ttl_empty_days: int = 7
    bnkorpus_max_concurrency: int = 3
    bnkorpus_user_agent: str = "Krynica/1.0 (+https://krynica.essentis.xyz)"

    @property
    def site_url(self) -> str:
        if self.public_site_url.strip():
            return self.public_site_url.strip().rstrip("/")
        for origin in self.origins:
            if origin.startswith("https://"):
                return origin
        return self.origins[0] if self.origins else "https://krynica.essentis.xyz"

    @property
    def admin_tg_ids(self) -> set[int]:
        ids: set[int] = set()
        for raw in self.admin_telegram_ids.split(","):
            raw = raw.strip()
            if raw.isdigit() and int(raw) > 0:
                ids.add(int(raw))
        return ids

    @property
    def origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def effective_prompt_version(self) -> str:
        """Fake answers get their own cache namespace so real mode never serves them."""
        return f"{self.prompt_version}-fake" if self.gemini_fake else self.prompt_version


@lru_cache
def get_settings() -> Settings:
    return Settings()
