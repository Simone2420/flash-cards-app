from typing import List
from sqlalchemy.orm import Session
from schemas import (
    DeckCreate,
    DeckResponse,
    CardCreate,
    CardResponse,
    SyncPayload,
    CardGenRequest
)
from models import Card
from services import DeckService, CardService, SyncService


class DeckController:
    @staticmethod
    def get_decks(db: Session) -> List[DeckResponse]:
        deck_service = DeckService(db)
        decks = deck_service.get_all()
        return [DeckResponse.model_validate(d) for d in decks]

    @staticmethod
    def create_deck(deck_create: DeckCreate, db: Session) -> DeckResponse:
        deck_service = DeckService(db)
        created_deck = deck_service.create(deck_create)
        return DeckResponse.model_validate(created_deck)

    @staticmethod
    def get_deck_cards(deck_id: str, db: Session) -> List[CardResponse]:
        deck_service = DeckService(db)
        cards = deck_service.get_cards_by_deck_id(deck_id)
        return [CardResponse.model_validate(c) for c in cards]

    @staticmethod
    def save_deck_cards(deck_id: str, cards_in: List[CardCreate], db: Session) -> List[CardResponse]:
        deck_service = DeckService(db)
        cards_entities = [Card(**card.model_dump()) for card in cards_in]
        saved_cards = deck_service.save_deck_cards(deck_id, cards_entities)
        return [CardResponse.model_validate(c) for c in saved_cards]


class CardController:
    @staticmethod
    def generate_cards(card_gen_request: CardGenRequest, base_url: str, db: Session) -> dict:
        card_service = CardService(db)
        generated_cards = card_service.generate_cards(card_gen_request, base_url)
        return {"cards": generated_cards}


class SyncController:
    @staticmethod
    def sync(sync_payload: SyncPayload, db: Session) -> dict:
        sync_service = SyncService(db)
        return sync_service.sync(sync_payload)
