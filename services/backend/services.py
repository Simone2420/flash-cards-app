import os
import json
import uuid
from typing import List, Optional
import requests
from fastapi import HTTPException
from sqlalchemy.orm import Session

from repositories import DeckRepository, CardRepository, ReviewLogRepository
from models import Deck, Card, ReviewLog
from schemas import SyncPayload, CardGenRequest
from comfy_client import generate_local_image
from fast_image_client import generate_fast_image
from pollinations_client import generate_pollinations_image
from groq_client import generate_groq_cards

from config import settings

# Configuración de Ollama desde settings
OLLAMA_URL = settings.OLLAMA_URL
MODEL_NAME = settings.OLLAMA_MODEL
TIME_OUT = settings.OLLAMA_TIMEOUT


class RequestService: 
    def __init__(self, model_name: Optional[str] = None, prompt: str = ""):
        self.model_name = model_name
        self.prompt = prompt

    def invoke_model(self):
        # 1. Groq Cloud LLM (Default)
        if settings.LLM_PROVIDER == "groq":
            try:
                return generate_groq_cards(self.prompt, self.model_name)
            except Exception as e:
                print(f"Groq API no disponible ({str(e)}). Conmutando automáticamente a Ollama local...")
            
        # 2. Local Ollama Fallback
        try:
            print("Iniciando petición a Ollama...")
            model = self.model_name if self.model_name else settings.OLLAMA_MODEL
            response = requests.post(
                settings.OLLAMA_URL,
                json={
                    "model": model,
                    "prompt": self.prompt,
                    "format": "json",
                    "stream": False
                },
                timeout=settings.OLLAMA_TIMEOUT
            )
            print("Finalizada petición a Ollama...")
            if response.status_code != 200:
                raise HTTPException(status_code=response.status_code, detail=f"Ollama error: {response.text}")
            data = response.json()
            return data.get("response", ""), 200
        except requests.exceptions.ConnectionError:
            raise HTTPException(
                status_code=503,
                detail="No se pudo conectar con Ollama. Asegúrate de que Ollama esté corriendo en local."
            )
        except requests.exceptions.Timeout:
            raise HTTPException(
                status_code=504,
                detail="Tiempo de espera agotado con el modelo de Ollama."
            )


class ImageService: 
    @staticmethod    
    def save_image(image_prompt: Optional[str], base_url: str) -> Optional[str]:
        if not image_prompt or settings.IMAGE_GENERATOR_TYPE == "none":
            return None
        
        uuid_name = str(uuid.uuid4())
        output_filename = f"{uuid_name}.png"
        output_path = os.path.join("static", "images", output_filename)
        
        if settings.IMAGE_GENERATOR_TYPE == "pollinations":
            image_filename = generate_pollinations_image(image_prompt, output_path)
            # Fallback a fast-image local si la descarga de la nube falla
            if not image_filename:
                print("Pollinations falló. Conmutando a fast-image local...")
                image_filename = generate_fast_image(image_prompt, output_path)
        elif settings.IMAGE_GENERATOR_TYPE == "fast_image":
            image_filename = generate_fast_image(image_prompt, output_path)
        elif settings.IMAGE_GENERATOR_TYPE == "comfyui":
            image_filename = generate_local_image(image_prompt, output_path)
        else:
            image_filename = generate_pollinations_image(image_prompt, output_path)
            
        if image_filename:
            return f"{base_url}/static/images/{output_filename}"
        return None


class DeckService:
    def __init__(self, session: Session):
        self.deck_repository = DeckRepository(session)
        self.card_repository = CardRepository(session)
        self.session = session

    def get_all(self):
        decks = self.deck_repository.get_all()
        return [
            {
                "id": d.id,
                "title": d.title,
                "description": d.description,
                "created_at": d.created_at.isoformat() if hasattr(d.created_at, "isoformat") else str(d.created_at)
            }
            for d in decks
        ]
    
    def get_by_id(self, id: str):
        deck = self.deck_repository.get_by_id(id)
        if not deck:
            raise HTTPException(status_code=404, detail="Deck not found")
        return deck

    def create(self, deck_data):
        existing = self.deck_repository.get_by_id(deck_data.id)
        if existing:
            raise HTTPException(status_code=400, detail="Deck already exists")
        new_deck = Deck(
            id=deck_data.id,
            title=deck_data.title,
            description=deck_data.description
        )
        created = self.deck_repository.create(new_deck)
        return {
            "id": created.id,
            "title": created.title,
            "description": created.description,
            "created_at": created.created_at.isoformat() if hasattr(created.created_at, "isoformat") else str(created.created_at)
        }

    def get_cards_by_deck_id(self, deck_id: str):
        deck = self.deck_repository.get_by_id(deck_id)
        if not deck:
            raise HTTPException(status_code=404, detail="Deck not found")
        return self.deck_repository.get_cards_by_deck_id(deck_id)
        
    def save_deck_cards(self, deck_id: str, cards: List[Card]):
        deck = self.deck_repository.get_by_id(deck_id)
        if not deck:
            raise HTTPException(status_code=404, detail="Deck not found")
            
        for card in cards:
            card.deck_id = deck_id
            
        return self.card_repository.save_many(cards)


class CardService:
    def __init__(self, session: Session):
        self.card_repository = CardRepository(session)
        self.session = session

    def get_all(self):
        return self.card_repository.get_all()

    def get_by_id(self, id: str):
        return self.card_repository.get_by_id(id)

    def generate_cards(self, data: CardGenRequest, base_url: str):
        prompt = f"""Eres un tutor educativo. Genera {data.count} tarjetas didácticas sobre el tema: '{data.topic}'.
Genera una mezcla de tarjetas tipo 'cloze' (para completar huecos usando la sintaxis {{{{c1::respuesta}}}}) y tipo 'standard' (pregunta/respuesta).
Responde EXCLUSIVAMENTE en formato JSON con la siguiente estructura de ejemplo (no agregues texto explicativo fuera del JSON):
{{
  "cards": [
    {{
      "card_type": "cloze",
      "cloze_text": "El concepto de {{{{c1::FSRS}}}} es...",
      "front_text": "El concepto de ______ es...",
      "back_text": "Explicación breve del concepto.",
      "emoji": "🧠",
      "image_prompt": "highly detailed 3d digital illustration of a glowing human brain, clean dark background"
    }},
    {{
      "card_type": "standard",
      "front_text": "¿Cuál es la capital de Francia?",
      "back_text": "La capital de Francia es París.",
      "emoji": "🗼",
      "image_prompt": "beautiful digital drawing of the eiffel tower in paris, sunset lighting"
    }}
  ]
}}
"""
        req_service = RequestService(model_name=data.model, prompt=prompt)
        response_text, status_code = req_service.invoke_model()
        
        if status_code != 200:
            raise HTTPException(status_code=status_code, detail=f"Error en generación de tarjetas: {status_code}")
            
        try: 
            parsed_data = json.loads(response_text)
        except Exception as parse_err:
            raise HTTPException(status_code=500, detail=f"Error al parsear JSON del modelo: {str(parse_err)}")
            
        cards = parsed_data.get("cards", [])
        
        # Generación de imágenes con ComfyUI
        for card in cards:
            img_prompt = card.get("image_prompt")
            card["image_url"] = ImageService.save_image(img_prompt, base_url)
            
            # Limpieza de campo temporal
            if "image_prompt" in card:
                del card["image_prompt"]

        return cards


class SyncService:
    def __init__(self, session: Session):
        self.session = session
        self.deck_repository = DeckRepository(session)
        self.card_repository = CardRepository(session)
        self.review_log_repository = ReviewLogRepository(session)

    def sync(self, sync_payload: SyncPayload):
        # 1. Sync Decks (Upsert)
        decks = [Deck(id=d.id, title=d.title, description=d.description) for d in sync_payload.decks]
        self.deck_repository.sync_many(decks, autocommit=False)

        # 2. Sync Cards (Last-write-wins con validación de timestamps)
        cards = [
            Card(
                id=c.id, deck_id=c.deck_id, card_type=c.card_type, front_text=c.front_text,
                cloze_text=c.cloze_text, back_text=c.back_text, image_url=c.image_url,
                emoji=c.emoji, difficulty=c.difficulty, stability=c.stability,
                elapsed_days=c.elapsed_days, scheduled_days=c.scheduled_days,
                learning_steps=c.learning_steps, reps=c.reps, lapses=c.lapses,
                state=c.state, last_review=c.last_review
            )
            for c in sync_payload.cards
        ]
        self.card_repository.sync_many(cards, autocommit=False)

        # 3. Sync Review Logs (Inserta nuevos logs)
        logs = [
            ReviewLog(
                id=r.id, card_id=r.card_id, rating=r.rating, state=r.state,
                reviewed_at=r.reviewed_at, elapsed_days=r.elapsed_days,
                scheduled_days=r.scheduled_days
            )
            for r in sync_payload.review_logs
        ]
        self.review_log_repository.sync_many(logs, autocommit=False)

        self.session.commit()
        return {"status": "success", "message": "Synchronization completed successfully"}