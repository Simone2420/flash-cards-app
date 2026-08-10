import os
import random
import urllib.parse
from typing import Optional
import requests
from config import settings


def generate_pollinations_image(prompt_text: str, output_path: str) -> Optional[str]:
    """
    Downloads an AI generated illustration from Pollinations.ai (Turbo / Flux)
    and saves the binary image to output_path.
    """
    try:
        encoded_prompt = urllib.parse.quote(prompt_text)
        seed = random.randint(1, 9999999)
        model = settings.POLLINATIONS_MODEL if settings.POLLINATIONS_MODEL else "turbo"
        
        url = f"https://image.pollinations.ai/prompt/{encoded_prompt}?width=512&height=512&nologo=true&model={model}&seed={seed}"
        print(f"Descargando imagen de Pollinations.ai ({model})...")
        
        res = requests.get(url, timeout=15)
        if res.status_code == 200:
            os.makedirs(os.path.dirname(output_path), exist_ok=True)
            with open(output_path, "wb") as f:
                f.write(res.content)
            print(f"Imagen de Pollinations guardada con éxito en: {output_path}")
            return os.path.basename(output_path)
        else:
            print(f"Error descargando de Pollinations.ai ({res.status_code})")
            return None
    except Exception as e:
        print(f"Fallo al conectar con Pollinations.ai: {str(e)}")
        return None
