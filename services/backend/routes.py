from typing import List
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from database import get_db
from schemas import (
    DeckCreate,
    DeckResponse,
    CardCreate,
    CardResponse,
    SyncPayload,
    CardGenRequest
)
from controllers import DeckController, CardController, SyncController

router = APIRouter()

# --- DECK ROUTES ---

@router.get("/api/decks", response_model=List[DeckResponse], tags=["Decks"])
def get_decks(db: Session = Depends(get_db)):
    return DeckController.get_decks(db)


@router.post("/api/decks", response_model=DeckResponse, tags=["Decks"])
def create_deck(deck: DeckCreate, db: Session = Depends(get_db)):
    return DeckController.create_deck(deck, db)


@router.get("/api/decks/{deck_id}/cards", response_model=List[CardResponse], tags=["Decks"])
def get_deck_cards(deck_id: str, db: Session = Depends(get_db)):
    return DeckController.get_deck_cards(deck_id, db)


@router.post("/api/decks/{deck_id}/cards", response_model=List[CardResponse], tags=["Decks"])
def save_deck_cards(deck_id: str, cards: List[CardCreate], db: Session = Depends(get_db)):
    return DeckController.save_deck_cards(deck_id, cards, db)


# --- CARD GENERATION ROUTES ---

@router.post("/api/cards/generate", tags=["Cards"])
def generate_cards(data: CardGenRequest, request: Request, db: Session = Depends(get_db)):
    base_url = str(request.base_url).rstrip("/")
    return CardController.generate_cards(data, base_url, db)


# --- SYNC ROUTES ---

@router.post("/api/sync", tags=["Sync"])
def sync_local_data(payload: SyncPayload, db: Session = Depends(get_db)):
    return SyncController.sync(payload, db)
