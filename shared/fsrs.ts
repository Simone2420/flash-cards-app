import { fsrs, Card as TSCard, State as TSState, Grade } from 'ts-fsrs';
import { Card, ReviewLog, State, Rating } from './types';

// Setup default FSRS 4.5 scheduler
const FSRSScheduler = fsrs();

/**
 * Creates a brand new Card instance in the initial (New) state.
 */
export function createInitialCard(
  id: string,
  deckId: string,
  cardType: 'cloze' | 'standard',
  frontText: string,
  clozeText?: string,
  backText?: string,
  imageUrl?: string,
  emoji?: string
): Card {
  return {
    id,
    deck_id: deckId,
    card_type: cardType,
    front_text: frontText,
    cloze_text: clozeText,
    back_text: backText,
    image_url: imageUrl,
    emoji: emoji,
    
    // FSRS parameters initialized for a "New" card
    difficulty: 0,
    stability: 0,
    elapsed_days: 0,
    scheduled_days: 0,
    learning_steps: 0,
    reps: 0,
    lapses: 0,
    state: State.New,
    last_review: undefined,
  };
}

/**
 * Maps our custom Card to the structure expected by ts-fsrs.
 */
function toTSCard(card: Card): TSCard {
  const due = card.last_review
    ? new Date(new Date(card.last_review).getTime() + card.scheduled_days * 24 * 60 * 60 * 1000)
    : new Date();

  return {
    due,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps || 0,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state as unknown as TSState,
    last_review: card.last_review ? new Date(card.last_review) : undefined,
  };
}

/**
 * Schedules a card review based on FSRS 4.5.
 * Returns the updated Card and a ReviewLog entry.
 */
export function scheduleCard(
  card: Card,
  rating: Rating,
  reviewedAt: Date,
  logIdGenerator: () => string = () => Math.random().toString(36).substring(2, 15)
): { card: Card; log: ReviewLog } {
  const tsCard = toTSCard(card);
  const repeatResults = FSRSScheduler.repeat(tsCard, reviewedAt);
  
  // Cast Rating to Grade for ts-fsrs index lookup
  const tsGrade = rating as unknown as Grade;
  const result = repeatResults[tsGrade];

  if (!result) {
    throw new Error(`Invalid FSRS rating: ${rating}`);
  }

  const updatedCard: Card = {
    ...card,
    difficulty: result.card.difficulty,
    stability: result.card.stability,
    elapsed_days: result.card.elapsed_days,
    scheduled_days: result.card.scheduled_days,
    learning_steps: result.card.learning_steps,
    reps: result.card.reps,
    lapses: result.card.lapses,
    state: result.card.state as unknown as State,
    last_review: result.card.last_review ? result.card.last_review.toISOString() : reviewedAt.toISOString(),
  };

  const log: ReviewLog = {
    id: logIdGenerator(),
    card_id: card.id,
    rating,
    state: result.log.state as unknown as State,
    reviewed_at: reviewedAt.toISOString(),
    elapsed_days: result.log.elapsed_days,
    scheduled_days: result.log.scheduled_days,
  };

  return { card: updatedCard, log };
}

/**
 * Returns options/intervals for all four rating buttons (Again, Hard, Good, Easy) for a card review.
 * Useful for showing the user how long the next interval will be before they choose.
 */
export function getReviewIntervals(card: Card, reviewedAt: Date): Record<Rating, number> {
  const tsCard = toTSCard(card);
  const repeatResults = FSRSScheduler.repeat(tsCard, reviewedAt);
  
  return {
    [Rating.Again]: repeatResults[Rating.Again as unknown as Grade].card.scheduled_days,
    [Rating.Hard]: repeatResults[Rating.Hard as unknown as Grade].card.scheduled_days,
    [Rating.Good]: repeatResults[Rating.Good as unknown as Grade].card.scheduled_days,
    [Rating.Easy]: repeatResults[Rating.Easy as unknown as Grade].card.scheduled_days,
  };
}
