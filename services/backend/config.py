import os

try:
    from pydantic_settings import BaseSettings

    class Settings(BaseSettings):
        DATABASE_URL: str = "sqlite:///./db.sqlite3"
        
        # LLM Settings (Ollama / Groq)
        LLM_PROVIDER: str = "groq"
        OLLAMA_URL: str = "http://localhost:11434/api/generate"
        OLLAMA_MODEL: str = "gemma4:latest"
        OLLAMA_TIMEOUT: int = 1200
        GROQ_API_KEY: str = ""
        GROQ_MODEL: str = "llama-3.3-70b-versatile"
        GROQ_TIMEOUT: int = 30
        
        # Image Generation Settings (Pollinations / Fast-Image / ComfyUI / None)
        IMAGE_GENERATOR_TYPE: str = "pollinations"
        FAST_IMAGE_URL: str = "http://localhost:8010"
        COMFYUI_URL: str = "http://localhost:8188"
        COMFYUI_TIMEOUT: int = 480
        POLLINATIONS_MODEL: str = "turbo"
        POLLINATIONS_TIMEOUT: int = 60

        class Config:
            env_file = ".env"
            extra = "ignore"

    settings = Settings()
except Exception:
    try:
        from dotenv import load_dotenv
        load_dotenv()
    except Exception:
        pass

    class Settings:
        DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./db.sqlite3")
        LLM_PROVIDER: str = os.getenv("LLM_PROVIDER", "groq")
        OLLAMA_URL: str = os.getenv("OLLAMA_URL", "http://localhost:11434/api/generate")
        OLLAMA_MODEL: str = os.getenv("OLLAMA_MODEL", "gemma4:latest")
        OLLAMA_TIMEOUT: int = int(os.getenv("OLLAMA_TIMEOUT", "1200"))
        GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")
        GROQ_MODEL: str = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
        GROQ_TIMEOUT: int = int(os.getenv("GROQ_TIMEOUT", "30"))
        IMAGE_GENERATOR_TYPE: str = os.getenv("IMAGE_GENERATOR_TYPE", "pollinations")
        FAST_IMAGE_URL: str = os.getenv("FAST_IMAGE_URL", "http://localhost:8010")
        COMFYUI_URL: str = os.getenv("COMFYUI_URL", "http://localhost:8188")
        COMFYUI_TIMEOUT: int = int(os.getenv("COMFYUI_TIMEOUT", "480"))
        POLLINATIONS_MODEL: str = os.getenv("POLLINATIONS_MODEL", "turbo")
        POLLINATIONS_TIMEOUT: int = int(os.getenv("POLLINATIONS_TIMEOUT", "60"))

    settings = Settings()
