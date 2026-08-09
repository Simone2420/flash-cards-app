import os
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    DATABASE_URL: str = "sqlite:///./db.sqlite3"
    
    # LLM Settings (Ollama / Groq)
    LLM_PROVIDER: str = "groq"  # "groq" | "ollama"
    OLLAMA_URL: str = "http://localhost:11434/api/generate"
    OLLAMA_MODEL: str = "gemma4:latest"
    OLLAMA_TIMEOUT: int = 1200
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "llama-3.3-70b-versatile"
    GROQ_TIMEOUT: int = 30
    
    # Image Generation Settings (Pollinations / Fast-Image / ComfyUI / None)
    IMAGE_GENERATOR_TYPE: str = "pollinations"  # "pollinations" | "fast_image" | "comfyui" | "none"
    FAST_IMAGE_URL: str = "http://localhost:8010"
    COMFYUI_URL: str = "http://localhost:8188"
    COMFYUI_TIMEOUT: int = 480
    POLLINATIONS_MODEL: str = "flux"  # "flux" | "turbo"

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
