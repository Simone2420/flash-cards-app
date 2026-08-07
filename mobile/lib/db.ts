import * as SQLite from 'expo-sqlite';
import { Deck, Card, ReviewLog } from '@shared';

// Open or create sqlite database for local-first mobile store
export const db = SQLite.openDatabaseSync('flashcards.db');

export interface MobileDeck extends Deck {
  synced: number; // 0 = not synced, 1 = synced
}

export interface MobileCard extends Card {
  synced: number; // 0 = not synced, 1 = synced
}

export interface MobileReviewLog extends ReviewLog {
  synced: number; // 0 = not synced, 1 = synced
}

/**
 * Initializes the database schemas synchronously.
 */
export function initializeDatabase() {
  db.execSync(`
    PRAGMA foreign_keys = ON;
    
    CREATE TABLE IF NOT EXISTS decks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL,
      synced INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS cards (
      id TEXT PRIMARY KEY,
      deck_id TEXT NOT NULL,
      card_type TEXT DEFAULT 'cloze',
      front_text TEXT NOT NULL,
      cloze_text TEXT,
      back_text TEXT,
      image_url TEXT,
      emoji TEXT,
      difficulty REAL DEFAULT 0,
      stability REAL DEFAULT 0,
      elapsed_days INTEGER DEFAULT 0,
      scheduled_days INTEGER DEFAULT 0,
      learning_steps INTEGER DEFAULT 0,
      reps INTEGER DEFAULT 0,
      lapses INTEGER DEFAULT 0,
      state INTEGER DEFAULT 0,
      last_review TEXT,
      synced INTEGER DEFAULT 0,
      FOREIGN KEY(deck_id) REFERENCES decks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS review_logs (
      id TEXT PRIMARY KEY,
      card_id TEXT NOT NULL,
      rating INTEGER NOT NULL,
      state INTEGER NOT NULL,
      reviewed_at TEXT NOT NULL,
      elapsed_days INTEGER DEFAULT 0,
      scheduled_days INTEGER DEFAULT 0,
      synced INTEGER DEFAULT 0,
      FOREIGN KEY(card_id) REFERENCES cards(id) ON DELETE CASCADE
    );
  `);
  console.log('Mobile SQLite Database initialized successfully');
}
