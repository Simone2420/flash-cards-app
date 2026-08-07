import json
import os
import uuid
import urllib.parse
from typing import List, Optional
import requests
from fastapi import FastAPI, HTTPException, Depends, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database import engine, Base, get_db
import models
from comfy_client import generate_local_image

# Initialize SQLite tables
Base.metadata.create_all(bind=engine)

# Create static directories
os.makedirs("static/images", exist_ok=True)

app = FastAPI(title="Local Flashcards API")

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static files to serve generated images
app.mount("/static", StaticFiles(directory="static"), name="static")

# Ollama local configuration
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434/api/generate")
MODEL_NAME = "gemma4:latest"
TIME_OUT = 1200
# --- PYDANTIC SCHEMAS ---

class DeckCreate(BaseModel):
    id: str
    title: str
    description: Optional[str] = None

class DeckResponse(BaseModel):
    id: str
    title: str
    description: Optional[str] = None
    created_at: str

    class Config:
        from_attributes = True

class CardCreate(BaseModel):
    id: str
    deck_id: str
    card_type: str # 'cloze' | 'standard'
    front_text: str
    cloze_text: Optional[str] = None
    back_text: Optional[str] = None
    image_url: Optional[str] = None
    emoji: Optional[str] = None
    
    # FSRS parameters
    difficulty: float = 0.0
    stability: float = 0.0
    elapsed_days: int = 0
    scheduled_days: int = 0
    learning_steps: int = 0
    reps: int = 0
    lapses: int = 0
    state: int = 0
    last_review: Optional[str] = None

class CardResponse(BaseModel):
    id: str
    deck_id: str
    card_type: str
    front_text: str
    cloze_text: Optional[str] = None
    back_text: Optional[str] = None
    image_url: Optional[str] = None
    emoji: Optional[str] = None
    difficulty: float
    stability: float
    elapsed_days: int
    scheduled_days: int
    learning_steps: int
    reps: int
    lapses: int
    state: int
    last_review: Optional[str] = None

    class Config:
        from_attributes = True

class ReviewLogCreate(BaseModel):
    id: str
    card_id: str
    rating: int
    state: int
    reviewed_at: str # ISO Date string
    elapsed_days: int
    scheduled_days: int

class ReviewLogResponse(BaseModel):
    id: str
    card_id: str
    rating: int
    state: int
    reviewed_at: str
    elapsed_days: int
    scheduled_days: int

    class Config:
        from_attributes = True

class SyncPayload(BaseModel):
    decks: List[DeckCreate]
    cards: List[CardCreate]
    review_logs: List[ReviewLogCreate]

class CardGenRequest(BaseModel):
    topic: str
    count: int = 5
    model: Optional[str] = None

# --- REST ENDPOINTS ---

@app.get("/")
def read_root():
    return {"status": "ok", "message": "Local Flashcards API is running"}

@app.get("/api/decks", response_model=List[DeckResponse])
def get_decks(db: Session = Depends(get_db)):
    decks = db.query(models.Deck).all()
    res = []
    for d in decks:
        res.append({
            "id": d.id,
            "title": d.title,
            "description": d.description,
            "created_at": d.created_at.isoformat()
        })
    return res

@app.post("/api/decks", response_model=DeckResponse)
def create_deck(deck: DeckCreate, db: Session = Depends(get_db)):
    db_deck = db.query(models.Deck).filter(models.Deck.id == deck.id).first()
    if db_deck:
        raise HTTPException(status_code=400, detail="Deck already exists")
    new_deck = models.Deck(
        id=deck.id,
        title=deck.title,
        description=deck.description
    )
    db.add(new_deck)
    db.commit()
    db.refresh(new_deck)
    return {
        "id": new_deck.id,
        "title": new_deck.title,
        "description": new_deck.description,
        "created_at": new_deck.created_at.isoformat()
    }

@app.get("/api/decks/{deck_id}/cards", response_model=List[CardResponse])
def get_deck_cards(deck_id: str, db: Session = Depends(get_db)):
    deck = db.query(models.Deck).filter(models.Deck.id == deck_id).first()
    if not deck:
        raise HTTPException(status_code=404, detail="Deck not found")
    return deck.cards

@app.post("/api/decks/{deck_id}/cards", response_model=List[CardResponse])
def save_deck_cards(deck_id: str, cards: List[CardCreate], db: Session = Depends(get_db)):
    deck = db.query(models.Deck).filter(models.Deck.id == deck_id).first()
    if not deck:
        raise HTTPException(status_code=404, detail="Deck not found")
        
    db_cards = []
    for c in cards:
        existing = db.query(models.Card).filter(models.Card.id == c.id).first()
        if existing:
            existing.deck_id = deck_id
            existing.card_type = c.card_type
            existing.front_text = c.front_text
            existing.cloze_text = c.cloze_text
            existing.back_text = c.back_text
            existing.image_url = c.image_url
            existing.emoji = c.emoji
            existing.difficulty = c.difficulty
            existing.stability = c.stability
            existing.elapsed_days = c.elapsed_days
            existing.scheduled_days = c.scheduled_days
            existing.learning_steps = c.learning_steps
            existing.reps = c.reps
            existing.lapses = c.lapses
            existing.state = c.state
            existing.last_review = c.last_review
            db_cards.append(existing)
        else:
            new_card = models.Card(
                id=c.id,
                deck_id=deck_id,
                card_type=c.card_type,
                front_text=c.front_text,
                cloze_text=c.cloze_text,
                back_text=c.back_text,
                image_url=c.image_url,
                emoji=c.emoji,
                difficulty=c.difficulty,
                stability=c.stability,
                elapsed_days=c.elapsed_days,
                scheduled_days=c.scheduled_days,
                learning_steps=c.learning_steps,
                reps=c.reps,
                lapses=c.lapses,
                state=c.state,
                last_review=c.last_review
            )
            db.add(new_card)
            db_cards.append(new_card)
            
    db.commit()
    return db_cards

@app.post("/api/sync")
def sync_local_data(payload: SyncPayload, db: Session = Depends(get_db)):
    # 1. Sync Decks
    for d in payload.decks:
        db_deck = db.query(models.Deck).filter(models.Deck.id == d.id).first()
        if not db_deck:
            new_deck = models.Deck(id=d.id, title=d.title, description=d.description)
            db.add(new_deck)
        else:
            db_deck.title = d.title
            db_deck.description = d.description

    db.commit()

    # 2. Sync Cards (Last-write-wins based on last_review timestamp)
    for c in payload.cards:
        db_card = db.query(models.Card).filter(models.Card.id == c.id).first()
        if not db_card:
            new_card = models.Card(
                id=c.id,
                deck_id=c.deck_id,
                card_type=c.card_type,
                front_text=c.front_text,
                cloze_text=c.cloze_text,
                back_text=c.back_text,
                image_url=c.image_url,
                emoji=c.emoji,
                difficulty=c.difficulty,
                stability=c.stability,
                elapsed_days=c.elapsed_days,
                scheduled_days=c.scheduled_days,
                learning_steps=c.learning_steps,
                reps=c.reps,
                lapses=c.lapses,
                state=c.state,
                last_review=c.last_review
            )
            db.add(new_card)
        else:
            # Conflict resolution: update only if client card has a newer review
            should_update = False
            if not db_card.last_review:
                should_update = True
            elif c.last_review and c.last_review > db_card.last_review:
                should_update = True

            if should_update:
                db_card.deck_id = c.deck_id
                db_card.card_type = c.card_type
                db_card.front_text = c.front_text
                db_card.cloze_text = c.cloze_text
                db_card.back_text = c.back_text
                db_card.image_url = c.image_url
                db_card.emoji = c.emoji
                db_card.difficulty = c.difficulty
                db_card.stability = c.stability
                db_card.elapsed_days = c.elapsed_days
                db_card.scheduled_days = c.scheduled_days
                db_card.learning_steps = c.learning_steps
                db_card.reps = c.reps
                db_card.lapses = c.lapses
                db_card.state = c.state
                db_card.last_review = c.last_review

    db.commit()

    # 3. Sync Review Logs
    for r in payload.review_logs:
        db_log = db.query(models.ReviewLog).filter(models.ReviewLog.id == r.id).first()
        if not db_log:
            new_log = models.ReviewLog(
                id=r.id,
                card_id=r.card_id,
                rating=r.rating,
                state=r.state,
                reviewed_at=r.reviewed_at,
                elapsed_days=r.elapsed_days,
                scheduled_days=r.scheduled_days
            )
            db.add(new_log)
            
    db.commit()
    return {"status": "success", "message": "Synchronization completed successfully"}

@app.post("/api/cards/generate")
def generate_cards(data: CardGenRequest, request: Request):
    # Prompt requesting JSON format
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
    model = data.model if data.model else MODEL_NAME
    try:
        print("Aca se inicia la peticion a Ollama...........................")
        response = requests.post(
            OLLAMA_URL,
            json={
                "model": model,
                "prompt": prompt,
                "format": "json",
                "stream": False
            },
            timeout=TIME_OUT
        )
        status_code = response.status_code
        print("Aca termina la peticion a Ollama...........................")
        if status_code != 200:
            raise HTTPException(status_code=status_code, detail=f"Ollama returned error status: {status_code}")
            
        res_json = response.json()
        response_text = res_json.get("response", "")
        
        # Parse the JSON string
        try:
            parsed_data = json.loads(response_text)
        except Exception as parse_err:
            raise HTTPException(status_code=500, detail=f"Failed to parse JSON from Ollama: {response_text}. Error: {str(parse_err)}")
            
        cards = parsed_data.get("cards", [])
        base_url = str(request.base_url).rstrip("/")
        
        # Generate images using ComfyUI client based on image_prompt
        for card in cards:
            img_prompt = card.get("image_prompt")
            if img_prompt:
                uuid_name = str(uuid.uuid4())
                output_filename = f"{uuid_name}.png"
                output_path = os.path.join("static", "images", output_filename)
                
                # Call comfyui local image generator
                comfy_res = generate_local_image(img_prompt, output_path)
                if comfy_res:
                    card["image_url"] = f"{base_url}/static/images/{output_filename}"
                else:
                    card["image_url"] = None
            else:
                card["image_url"] = None
                
            # Remove temp field
            if "image_prompt" in card:
                del card["image_prompt"]
                
        return {"cards": cards}
        
    except requests.exceptions.ConnectionError:
        raise HTTPException(
            status_code=503,
            detail="Could not connect to Ollama. Make sure Ollama is running locally (e.g. `ollama serve`) and the model is downloaded."
        )
    except requests.exceptions.Timeout:
        raise HTTPException(
            status_code=504,
            detail="Request timed out"
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
