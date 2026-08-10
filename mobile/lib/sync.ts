import { db, MobileDeck, MobileCard, MobileReviewLog } from './db';

const BACKEND_URL = 'http://10.199.211.103:8000';

export async function syncWithBackend(): Promise<{ success: boolean; message: string }> {
  try {
    // 1. Gather all unsynced local data
    const unsyncedDecks = db.getAllSync<MobileDeck>('SELECT * FROM decks WHERE synced = 0');
    const unsyncedCards = db.getAllSync<MobileCard>('SELECT * FROM cards WHERE synced = 0');
    const unsyncedLogs = db.getAllSync<MobileReviewLog>('SELECT * FROM review_logs WHERE synced = 0');

    const hasLocalChanges = unsyncedDecks.length > 0 || unsyncedCards.length > 0 || unsyncedLogs.length > 0;

    if (hasLocalChanges) {
      const response = await fetch(`${BACKEND_URL}/api/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decks: unsyncedDecks.map(({ synced, ...rest }) => rest),
          cards: unsyncedCards.map(({ synced, ...rest }) => rest),
          review_logs: unsyncedLogs.map(({ synced, ...rest }) => rest),
        }),
      });

      if (!response.ok) {
        throw new Error(`Sync upload failed with status: ${response.status}`);
      }

      // Mark uploaded items as synced
      db.withTransactionSync(() => {
        for (const d of unsyncedDecks) {
          db.runSync('UPDATE decks SET synced = 1 WHERE id = ?', [d.id]);
        }
        for (const c of unsyncedCards) {
          db.runSync('UPDATE cards SET synced = 1 WHERE id = ?', [c.id]);
        }
        for (const l of unsyncedLogs) {
          db.runSync('UPDATE review_logs SET synced = 1 WHERE id = ?', [l.id]);
        }
      });
    }

    // 2. Fetch server updates (Pull phase)
    const decksRes = await fetch(`${BACKEND_URL}/api/decks`);
    if (!decksRes.ok) {
      throw new Error(`Failed to fetch server decks: ${decksRes.status}`);
    }
    const serverDecks = await decksRes.json();

    db.withTransactionSync(() => {
      for (const sDeck of serverDecks) {
        const localDeck = db.getFirstSync<MobileDeck>('SELECT * FROM decks WHERE id = ?', [sDeck.id]);
        if (!localDeck) {
          db.runSync('INSERT INTO decks (id, title, description, created_at, synced) VALUES (?, ?, ?, ?, 1)', [
            sDeck.id,
            sDeck.title,
            sDeck.description,
            sDeck.created_at,
          ]);
        } else if (localDeck.synced === 1 && (localDeck.title !== sDeck.title || localDeck.description !== sDeck.description)) {
          db.runSync('UPDATE decks SET title = ?, description = ? WHERE id = ?', [
            sDeck.title,
            sDeck.description,
            sDeck.id,
          ]);
        }
      }
    });

    // Pull cards for each deck
    for (const d of serverDecks) {
      const cardsRes = await fetch(`${BACKEND_URL}/api/decks/${d.id}/cards`);
      if (cardsRes.ok) {
        const serverCards = await cardsRes.json();
        db.withTransactionSync(() => {
          for (const sCard of serverCards) {
            const localCard = db.getFirstSync<MobileCard>('SELECT * FROM cards WHERE id = ?', [sCard.id]);
            if (!localCard) {
              db.runSync(
                `INSERT INTO cards (
                  id, deck_id, card_type, front_text, cloze_text, back_text, image_url, emoji,
                  difficulty, stability, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review, synced
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                [
                  sCard.id,
                  sCard.deck_id,
                  sCard.card_type,
                  sCard.front_text,
                  sCard.cloze_text,
                  sCard.back_text,
                  sCard.image_url,
                  sCard.emoji,
                  sCard.difficulty,
                  sCard.stability,
                  sCard.elapsed_days,
                  sCard.scheduled_days,
                  sCard.learning_steps,
                  sCard.reps,
                  sCard.lapses,
                  sCard.state,
                  sCard.last_review,
                ]
              );
            } else if (localCard.synced === 1) {
              const serverDate = sCard.last_review ? new Date(sCard.last_review).getTime() : 0;
              const localDate = localCard.last_review ? new Date(localCard.last_review).getTime() : 0;
              if (serverDate > localDate) {
                db.runSync(
                  `UPDATE cards SET 
                    deck_id = ?, card_type = ?, front_text = ?, cloze_text = ?, back_text = ?, image_url = ?, emoji = ?,
                    difficulty = ?, stability = ?, elapsed_days = ?, scheduled_days = ?, learning_steps = ?, reps = ?, lapses = ?, state = ?, last_review = ?
                  WHERE id = ?`,
                  [
                    sCard.deck_id,
                    sCard.card_type,
                    sCard.front_text,
                    sCard.cloze_text,
                    sCard.back_text,
                    sCard.image_url,
                    sCard.emoji,
                    sCard.difficulty,
                    sCard.stability,
                    sCard.elapsed_days,
                    sCard.scheduled_days,
                    sCard.learning_steps,
                    sCard.reps,
                    sCard.lapses,
                    sCard.state,
                    sCard.last_review,
                    sCard.id,
                  ]
                );
              }
            }
          }
        });
      }
    }

    return { success: true, message: 'Sync completed successfully' };
  } catch (error: any) {
    console.error('Mobile sync error:', error);
    return { success: false, message: error.message || 'Unknown network error' };
  }
}
