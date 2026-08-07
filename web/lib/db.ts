import Dexie, { type Table } from 'dexie';
import { Card, Deck, ReviewLog } from '@shared';

export interface LocalDeck extends Deck {
  synced: number; // 0 = not synced, 1 = synced
}

export interface LocalCard extends Card {
  synced: number; // 0 = not synced, 1 = synced
}

export interface LocalReviewLog extends ReviewLog {
  synced: number; // 0 = not synced, 1 = synced
}

export class FlashcardDatabase extends Dexie {
  decks!: Table<LocalDeck, string>;
  cards!: Table<LocalCard, string>;
  reviewLogs!: Table<LocalReviewLog, string>;

  constructor() {
    super('FlashcardDatabase');
    this.version(1).stores({
      decks: 'id, synced',
      cards: 'id, deck_id, synced',
      reviewLogs: 'id, card_id, synced',
    });
  }
}

export const db = new FlashcardDatabase();
