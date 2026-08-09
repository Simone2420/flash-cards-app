import os
from typing import Optional
import requests
from config import settings

FAST_IMAGE_URL = settings.FAST_IMAGE_URL


def generate_fast_image(prompt_text: str, output_path: str) -> Optional[str]:
    """
    Submits a text prompt to the fast-image LCM microservice (port 8010)
    and saves the binary PNG image directly to output_path.
    """
    try:
        print(f"Enviando petición a fast-image ({FAST_IMAGE_URL}/generate)...")
        res = requests.post(
            f"{FAST_IMAGE_URL}/generate",
            json={
                "prompt": prompt_text,
                "num_inference_steps": 4,
                "guidance_scale": 1.0,
                "width": 512,
                "height": 512
            },
            timeout=120
        )
        if res.status_code == 200:
            os.makedirs(os.path.dirname(output_path), exist_ok=True)
            with open(output_path, "wb") as f:
                f.write(res.content)
            print(f"Imagen generada rápidamente y guardada en: {output_path}")
            return os.path.basename(output_path)
        else:
            print(f"Error en fast-image: {res.status_code} - {res.text}")
            return None
    except Exception as e:
        print(f"No se pudo conectar a fast-image en {FAST_IMAGE_URL}: {str(e)}")
        return None
