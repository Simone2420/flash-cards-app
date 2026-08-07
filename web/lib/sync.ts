import { db } from './db';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000';

export async function syncWithBackend(): Promise<{ success: boolean; message: string }> {
  try {
    // 1. Gather all unsynced local data
    const unsyncedDecks = await db.decks.where('synced').equals(0).toArray();
    const unsyncedCards = await db.cards.where('synced').equals(0).toArray();
    const unsyncedLogs = await db.reviewLogs.where('synced').equals(0).toArray();

    const hasLocalChanges = unsyncedDecks.length > 0 || unsyncedCards.length > 0 || unsyncedLogs.length > 0;

    if (hasLocalChanges) {
      // Send changes to server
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
      await db.transaction('rw', [db.decks, db.cards, db.reviewLogs], async () => {
        const deckIds = unsyncedDecks.map(d => d.id);
        const cardIds = unsyncedCards.map(c => c.id);
        const logIds = unsyncedLogs.map(l => l.id);

        if (deckIds.length > 0) {
          await db.decks.where('id').anyOf(deckIds).modify({ synced: 1 });
        }
        if (cardIds.length > 0) {
          await db.cards.where('id').anyOf(cardIds).modify({ synced: 1 });
        }
        if (logIds.length > 0) {
          await db.reviewLogs.where('id').anyOf(logIds).modify({ synced: 1 });
        }
      });
    }

    // 2. Fetch server updates (Pull phase)
    const decksRes = await fetch(`${BACKEND_URL}/api/decks`);
    if (!decksRes.ok) {
      throw new Error(`Failed to fetch server decks: ${decksRes.status}`);
    }
    const serverDecks = await decksRes.json();

    for (const sDeck of serverDecks) {
      const localDeck = await db.decks.get(sDeck.id);
      if (!localDeck) {
        await db.decks.put({ ...sDeck, synced: 1 });
      } else if (localDeck.synced === 1 && (localDeck.title !== sDeck.title || localDeck.description !== sDeck.description)) {
        await db.decks.put({ ...sDeck, synced: 1 });
      }

      // Pull cards for this deck
      const cardsRes = await fetch(`${BACKEND_URL}/api/decks/${sDeck.id}/cards`);
      if (cardsRes.ok) {
        const serverCards = await cardsRes.json();
        for (const sCard of serverCards) {
          const localCard = await db.cards.get(sCard.id);
          if (!localCard) {
            await db.cards.put({ ...sCard, synced: 1 });
          } else if (localCard.synced === 1) {
            // Local card is marked synced, let's update if server is newer
            const serverDate = sCard.last_review ? new Date(sCard.last_review).getTime() : 0;
            const localDate = localCard.last_review ? new Date(localCard.last_review).getTime() : 0;
            if (serverDate > localDate) {
              await db.cards.put({ ...sCard, synced: 1 });
            }
          }
        }
      }
    }

    return { success: true, message: 'Sync completed successfully' };
  } catch (error: any) {
    console.error('Synchronization error:', error);
    return { success: false, message: error.message || 'Unknown network error' };
  }
}
