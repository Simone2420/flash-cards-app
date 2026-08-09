from typing import List, Optional
from pydantic import BaseModel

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
    decks: List[DeckCreate] = []
    cards: List[CardCreate] = []
    review_logs: List[ReviewLogCreate] = []

class CardGenRequest(BaseModel):
    topic: str
    count: int = 5
    model: Optional[str] = None
