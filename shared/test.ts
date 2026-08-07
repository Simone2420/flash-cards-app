import assert from 'assert';
import { parseCloze, parseClozeForCard, getClozeKeys } from './cloze';
import { createInitialCard, scheduleCard, getReviewIntervals } from './fsrs';
import { Rating, State } from './types';

console.log("Starting tests for shared...");

// 1. Test Cloze Parser
console.log("Testing Cloze Parser...");
const simpleCloze = "El concepto {{c1::definición}} es fundamental.";
const resultSimple = parseCloze(simpleCloze);
assert.strictEqual(resultSimple.front, "El concepto ______ es fundamental.");
assert.deepStrictEqual(resultSimple.answers, ["definición"]);

const multiCloze = "En {{c1::1912}} ocurrió el hundimiento del {{c2::Titanic}}.";
assert.deepStrictEqual(getClozeKeys(multiCloze), ["c1", "c2"]);

const card1 = parseClozeForCard(multiCloze, "c1");
assert.strictEqual(card1.front, "En ______ ocurrió el hundimiento del Titanic.");
assert.deepStrictEqual(card1.answers, ["1912"]);

const card2 = parseClozeForCard(multiCloze, "c2");
assert.strictEqual(card2.front, "En 1912 ocurrió el hundimiento del ______.");
assert.deepStrictEqual(card2.answers, ["Titanic"]);

console.log("Cloze Parser tests passed!");

// 2. Test FSRS Scheduler
console.log("Testing FSRS Scheduler...");
const card = createInitialCard("card-1", "deck-1", "standard", "Front", undefined, "Back");
assert.strictEqual(card.state, State.New);
assert.strictEqual(card.reps, 0);

// Schedule "Good"
const now = new Date();
const review1 = scheduleCard(card, Rating.Good, now);
assert.strictEqual(review1.card.reps, 1);
assert.strictEqual(review1.card.state, State.Learning);
assert.ok(review1.card.difficulty > 0);
assert.ok(review1.card.stability > 0);

// Verify log details
assert.strictEqual(review1.log.card_id, "card-1");
assert.strictEqual(review1.log.rating, Rating.Good);

// Schedule next review with "Good" on the scheduled card
const review2 = scheduleCard(review1.card, Rating.Good, new Date(now.getTime() + 10 * 60 * 1000)); // 10 mins later
assert.strictEqual(review2.card.reps, 2);

// Check intervals helper
const intervals = getReviewIntervals(card, now);
assert.ok(intervals[Rating.Again] >= 0);
assert.ok(intervals[Rating.Easy] > intervals[Rating.Again]);

console.log("FSRS Scheduler tests passed!");
console.log("All tests passed successfully!");
