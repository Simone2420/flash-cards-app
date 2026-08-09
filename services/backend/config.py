import os
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    DATABASE_URL: str = "sqlite:///./db.sqlite3"
    OLLAMA_URL: str = "http://localhost:11434/api/generate"
    OLLAMA_MODEL: str = "gemma4:latest"
    OLLAMA_TIMEOUT: int = 1200
    COMFYUI_URL: str = "http://localhost:8188"
    COMFYUI_TIMEOUT: int = 480
    FAST_IMAGE_URL: str = "http://localhost:8010"
    IMAGE_GENERATOR_TYPE: str = "fast_image"  # "fast_image" | "comfyui" | "none"

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
