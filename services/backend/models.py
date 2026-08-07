import datetime
from sqlalchemy import Column, String, Integer, Float, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from database import Base

class Deck(Base):
    __tablename__ = "decks"

    id = Column(String, primary_key=True, index=True)
    title = Column(String, nullable=False)
    description = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    cards = relationship("Card", back_populates="deck", cascade="all, delete-orphan")

class Card(Base):
    __tablename__ = "cards"

    id = Column(String, primary_key=True, index=True)
    deck_id = Column(String, ForeignKey("decks.id", ondelete="CASCADE"), nullable=False)
    card_type = Column(String, default="cloze")
    front_text = Column(String, nullable=False)
    cloze_text = Column(String, nullable=True)
    back_text = Column(String, nullable=True)
    image_url = Column(String, nullable=True)
    emoji = Column(String, nullable=True)

    # FSRS parameters
    difficulty = Column(Float, default=0.0)
    stability = Column(Float, default=0.0)
    elapsed_days = Column(Integer, default=0)
    scheduled_days = Column(Integer, default=0)
    learning_steps = Column(Integer, default=0)
    reps = Column(Integer, default=0)
    lapses = Column(Integer, default=0)
    state = Column(Integer, default=0) # 0: New, 1: Learning, 2: Review, 3: Relearning
    last_review = Column(String, nullable=True) # ISO string format to align with frontend

    deck = relationship("Deck", back_populates="cards")
    review_logs = relationship("ReviewLog", back_populates="card", cascade="all, delete-orphan")

class ReviewLog(Base):
    __tablename__ = "review_logs"

    id = Column(String, primary_key=True, index=True)
    card_id = Column(String, ForeignKey("cards.id", ondelete="CASCADE"), nullable=False)
    rating = Column(Integer, nullable=False)
    state = Column(Integer, nullable=False)
    reviewed_at = Column(String, nullable=False) # ISO string format
    elapsed_days = Column(Integer, default=0)
    scheduled_days = Column(Integer, default=0)

    card = relationship("Card", back_populates="review_logs")
