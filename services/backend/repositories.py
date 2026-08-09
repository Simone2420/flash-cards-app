from typing import Generic, TypeVar, Type, List, Optional
from sqlalchemy.orm import Session
from database import Base
from models import Deck, Card, ReviewLog

T = TypeVar("T", bound=Base)

# Base Generic Repository
class BaseRepository(Generic[T]):
    def __init__(self, model: Type[T], session: Session):
        self.model = model
        self.session = session

    def get_all(self) -> List[T]:
        return self.session.query(self.model).all()

    def get_by_id(self, id: str) -> Optional[T]:
        return self.session.query(self.model).filter(self.model.id == id).first()

    def create(self, entity: T, autocommit: bool = True) -> T:
        self.session.add(entity)
        if autocommit:
            self.session.commit()
            self.session.refresh(entity)
        return entity

    def create_many(self, entities: List[T], autocommit: bool = True) -> List[T]:
        self.session.add_all(entities)
        if autocommit:
            self.session.commit()
        return entities

    def update(self, entity: T, autocommit: bool = True) -> T:
        merged = self.session.merge(entity)
        if autocommit:
            self.session.commit()
            self.session.refresh(merged)
        return merged

    def save_many(self, entities: List[T], autocommit: bool = True) -> List[T]:
        merged_entities = [self.session.merge(e) for e in entities]
        if autocommit:
            self.session.commit()
        return merged_entities

    def delete(self, entity: T, autocommit: bool = True) -> T:
        self.session.delete(entity)
        if autocommit:
            self.session.commit()
        return entity


# Specific Repositories
class DeckRepository(BaseRepository[Deck]):
    def __init__(self, session: Session):
        super().__init__(Deck, session)

    def get_cards_by_deck_id(self, deck_id: str) -> List[Card]:
        return self.session.query(Card).filter(Card.deck_id == deck_id).all()

    def sync_many(self, decks: List[Deck], autocommit: bool = True) -> List[Deck]:
        return self.save_many(decks, autocommit=autocommit)


class CardRepository(BaseRepository[Card]):
    def __init__(self, session: Session):
        super().__init__(Card, session)

    def get_cards_by_deck_id(self, deck_id: str) -> List[Card]:
        return self.session.query(Card).filter(Card.deck_id == deck_id).all()

    def sync_card(self, incoming_card: Card, autocommit: bool = False) -> Card:
        db_card = self.get_by_id(incoming_card.id)
        if not db_card:
            return self.create(incoming_card, autocommit=autocommit)
        
        # Last-write-wins: update only if incoming card has a newer review
        should_update = (not db_card.last_review) or (
            incoming_card.last_review and incoming_card.last_review > db_card.last_review
        )
        if should_update:
            return self.update(incoming_card, autocommit=autocommit)
        return db_card

    def sync_many(self, cards: List[Card], autocommit: bool = True) -> List[Card]:
        synced_cards = [self.sync_card(c, autocommit=False) for c in cards]
        if autocommit:
            self.session.commit()
        return synced_cards


class ReviewLogRepository(BaseRepository[ReviewLog]):
    def __init__(self, session: Session):
        super().__init__(ReviewLog, session)

    def sync_many(self, logs: List[ReviewLog], autocommit: bool = True) -> List[ReviewLog]:
        synced_logs = []
        for log in logs:
            if not self.get_by_id(log.id):
                self.session.add(log)
                synced_logs.append(log)
        if autocommit:
            self.session.commit()
        return synced_logs