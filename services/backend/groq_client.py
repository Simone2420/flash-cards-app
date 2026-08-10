import json
from typing import Optional, Tuple
import requests
from fastapi import HTTPException
from config import settings

GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"


def generate_groq_cards(prompt_text: str, model_name: Optional[str] = None) -> Tuple[str, int]:
    """
    Calls the Groq Cloud API using Llama 3.3 70B with JSON Mode.
    Returns the raw JSON response text string and HTTP status code.
    """
    if not settings.GROQ_API_KEY:
        raise HTTPException(
            status_code=500,
            detail="GROQ_API_KEY no configurada. Por favor añade tu clave en el archivo .env"
        )
        
    # Si el frontend envía un tag de modelo local de Ollama (ej. 'gemma4:latest'), usar el modelo Groq configurado
    if not model_name or ":" in model_name or model_name.startswith("gemma4"):
        model = settings.GROQ_MODEL
    else:
        model = model_name
    
    headers = {
        "Authorization": f"Bearer {settings.GROQ_API_KEY}",
        "Content-Type": "application/json"
    }
    
    payload = {
        "model": model,
        "messages": [
            {
                "role": "system",
                "content": "Eres un tutor educativo experto. Genera flashcards educativas en formato JSON válido según las instrucciones."
            },
            {
                "role": "user",
                "content": prompt_text
            }
        ],
        "response_format": {"type": "json_object"},
        "temperature": 0.5
    }
    
    try:
        print(f"Enviando petición a Groq Cloud ({model})...")
        response = requests.post(
            GROQ_API_URL,
            headers=headers,
            json=payload,
            timeout=settings.GROQ_TIMEOUT
        )
        
        if response.status_code != 200:
            print(f"Error de Groq API ({response.status_code}): {response.text}")
            raise HTTPException(
                status_code=response.status_code,
                detail=f"Error en Groq API ({response.status_code}): {response.text}"
            )
            
        data = response.json()
        content = data["choices"][0]["message"]["content"]
        print("Respuesta de Groq recibida con éxito.")
        return content, 200
        
    except requests.exceptions.Timeout:
        raise HTTPException(status_code=504, detail="Tiempo de espera agotado con Groq Cloud")
    except requests.exceptions.ConnectionError:
        raise HTTPException(status_code=503, detail="No se pudo conectar a la API de Groq Cloud")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error al llamar a Groq Cloud: {str(e)}")
