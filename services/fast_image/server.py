import io
import os
import torch
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from diffusers import StableDiffusionPipeline

app = FastAPI(title="Fast Image Generation API (LCM)", version="1.0")

# Support both GPU (CUDA/ROCm) and CPU
device = "cuda" if torch.cuda.is_available() else "cpu"

print(f"Cargando modelo LCM Dreamshaper v7 usando device: {device}...")
MODEL_ID = "SimianLuo/LCM_Dreamshaper_v7"

pipe = StableDiffusionPipeline.from_pretrained(
    MODEL_ID,
    torch_dtype=torch.float16 if device == "cuda" else torch.float32
)
pipe = pipe.to(device)


class GenerationRequest(BaseModel):
    prompt: str
    num_inference_steps: int = 4
    guidance_scale: float = 1.0
    width: int = 512
    height: int = 512


@app.get("/health")
def health():
    return {"status": "ok", "device": device, "model": MODEL_ID}


@app.post("/generate")
def generate_image(req: GenerationRequest):
    try:
        images = pipe(
            prompt=req.prompt,
            num_inference_steps=req.num_inference_steps,
            guidance_scale=req.guidance_scale,
            width=req.width,
            height=req.height
        ).images

        buffer = io.BytesIO()
        images[0].save(buffer, format="PNG")
        buffer.seek(0)

        return Response(content=buffer.getvalue(), media_type="image/png")
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", 8010))
    uvicorn.run(app, host="0.0.0.0", port=port)
