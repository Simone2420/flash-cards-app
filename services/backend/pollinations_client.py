import os
import random
import urllib.parse
from typing import Optional
import requests
from config import settings


def generate_pollinations_image(prompt_text: str, output_path: str, retries: int = 2) -> Optional[str]:
    """
    Downloads an AI generated illustration from Pollinations.ai (Turbo / Flux)
    and saves the binary image to output_path.
    """
    model = getattr(settings, "POLLINATIONS_MODEL", "turbo") or "turbo"
    timeout = getattr(settings, "POLLINATIONS_TIMEOUT", 60) or 60
    headers = {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    }

    for attempt in range(1, retries + 1):
        try:
            encoded_prompt = urllib.parse.quote(prompt_text)
            seed = random.randint(1, 9999999)
            url = f"https://image.pollinations.ai/prompt/{encoded_prompt}?width=512&height=512&nologo=true&model={model}&seed={seed}"
            
            print(f"Descargando imagen de Pollinations.ai ({model}, intento {attempt}/{retries}, timeout={timeout}s)...")
            res = requests.get(url, headers=headers, timeout=timeout)
            
            if res.status_code == 200:
                os.makedirs(os.path.dirname(output_path), exist_ok=True)
                with open(output_path, "wb") as f:
                    f.write(res.content)
                print(f"Imagen de Pollinations guardada con éxito en: {output_path}")
                return os.path.basename(output_path)
            else:
                print(f"Error descargando de Pollinations.ai ({res.status_code}): {res.text[:150]}")
        except requests.exceptions.Timeout:
            print(f"Timeout en Pollinations.ai (intento {attempt}/{retries} superó los {timeout}s)")
        except Exception as e:
            print(f"Fallo al conectar con Pollinations.ai (intento {attempt}/{retries}): {str(e)}")

    print(f"No se pudo generar la imagen de Pollinations tras {retries} intentos.")
    return None
