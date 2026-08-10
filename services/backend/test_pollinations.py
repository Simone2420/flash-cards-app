import os
import time
import urllib.parse
import requests

def test_pollinations(
    prompt: str = "a colorful educational flashcard illustration of a cat",
    model: str = "turbo",
    timeout: int = 30,
    output_path: str = "test_pollinations_output.jpg"
):
    print("=" * 60)
    print("🧪 PROBANDO CONEXIÓN CON POLLINATIONS.AI")
    print("=" * 60)
    print(f"📝 Prompt:   '{prompt}'")
    print(f"🤖 Modelo:   {model}")
    print(f"⏱️  Timeout:  {timeout} segundos")
    print(f"💾 Destino:  {output_path}")
    print("-" * 60)

    encoded_prompt = urllib.parse.quote(prompt)
    seed = int(time.time())
    url = f"https://image.pollinations.ai/prompt/{encoded_prompt}?width=512&height=512&nologo=true&model={model}&seed={seed}"
    print(f"🔗 URL: {url}\n")

    headers = {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    }

    start_time = time.time()
    try:
        print("⏳ Enviando solicitud a Pollinations.ai...")
        response = requests.get(url, headers=headers, timeout=timeout)
        elapsed = time.time() - start_time
        
        print(f"⏱️  Tiempo de respuesta: {elapsed:.2f} segundos")
        print(f"📡 Código HTTP: {response.status_code}")

        if response.status_code == 200:
            content_type = response.headers.get("Content-Type", "desconocido")
            size_kb = len(response.content) / 1024
            print(f"📦 Tipo de contenido: {content_type}")
            print(f"📊 Tamaño: {size_kb:.2f} KB")

            os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
            with open(output_path, "wb") as f:
                f.write(response.content)

            print(f"✅ ¡ÉXITO! Imagen guardada correctamente en: {output_path}")
            return True
        else:
            print(f"❌ Error del servidor: HTTP {response.status_code}")
            print(f"📄 Respuesta: {response.text[:200]}")
            return False

    except requests.exceptions.Timeout:
        elapsed = time.time() - start_time
        print(f"❌ ERROR: Timeout tras {elapsed:.2f}s (el servidor tardó más de {timeout}s en responder).")
        print("💡 Sugerencia: Aumenta el timeout (ej. a 30 o 45 segundos) o usa el modelo 'turbo'.")
        return False
    except requests.exceptions.RequestException as e:
        elapsed = time.time() - start_time
        print(f"❌ ERROR de conexión ({elapsed:.2f}s): {e}")
        return False

if __name__ == "__main__":
    # Test básico con modelo turbo y timeout de 30s
    test_pollinations()
