export enum State {
  New = 0,
  Learning = 1,
  Review = 2,
  Relearning = 3
}

export enum Rating {
  Again = 1,
  Hard = 2,
  Good = 3,
  Easy = 4
}

export interface Card {
  id: string;
  deck_id: string;
  card_type: 'cloze' | 'standard';
  front_text: string;
  cloze_text?: string;
  back_text?: string;
  image_url?: string;
  emoji?: string;
  
  // FSRS 4.5 Parameters
  difficulty: number;
  stability: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: State;
  last_review?: string; // ISO date string
}

export interface ReviewLog {
  id: string;
  card_id: string;
  rating: Rating;
  state: State; // State before this review
  reviewed_at: string; // ISO date string
  elapsed_days: number;
  scheduled_days: number;
}

export interface Deck {
  id: string;
  title: string;
  description?: string;
  created_at: string; // ISO date string
}
