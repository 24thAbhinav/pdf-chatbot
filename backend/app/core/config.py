from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DATABASE_URL: str = "postgresql+psycopg2://abhinav@localhost:5432/pdf_chatbot"

    OPENCODE_API_KEY: str = ""
    OPENCODE_BASE_URL: str = "https://opencode.ai/inference/openai/v1"
    CHAT_MODEL: str = "gpt-5.4-nano"
    EMBEDDING_MODEL: str = "text-embedding-3-small"
    EMBEDDING_DIMENSIONS: int = 1536

    JWT_SECRET: str = "dev-only-change-me"
    JWT_EXPIRE_DAYS: int = 7

    ADMIN_EMAIL: str = ""
    ADMIN_PASSWORD: str = ""

    CORS_ORIGINS: str = "http://localhost:5173"

    QUOTA_PDFS_PER_USER: int = 3
    QUOTA_PDF_MB: int = 10
    QUOTA_MESSAGES_PER_DAY: int = 30
    QUOTA_TOKENS_PER_MONTH: int = 100_000
    QUOTA_REQUESTS_PER_MINUTE: int = 5

    @property
    def cors_origins_list(self) -> list[str]:
        return [
            origin.strip().rstrip("/")
            for origin in self.CORS_ORIGINS.split(",")
            if origin.strip()
        ]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
