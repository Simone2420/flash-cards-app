"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { db, LocalCard, LocalDeck, LocalReviewLog } from '@/lib/db';
import { syncWithBackend } from '@/lib/sync';
import {
  createInitialCard,
  scheduleCard,
  getReviewIntervals,
  parseClozeForCard,
  getClozeKeys,
  Rating,
  State,
  Card
} from '@shared';

export default function Home() {
  // Views: 'dashboard' | 'study' | 'generate'
  const [view, setView] = useState<'dashboard' | 'study' | 'generate'>('dashboard');

  // Data States
  const [decks, setDecks] = useState<LocalDeck[]>([]);
  const [selectedDeck, setSelectedDeck] = useState<LocalDeck | null>(null);
  const [deckCards, setDeckCards] = useState<LocalCard[]>([]);
  const [dueCards, setDueCards] = useState<LocalCard[]>([]);
  const [currentCardIndex, setCurrentCardIndex] = useState<number>(0);
  const [showAnswer, setShowAnswer] = useState<boolean>(false);
  const [clozeAnswers, setClozeAnswers] = useState<string[]>([]);
  const [clozeFrontText, setClozeFrontText] = useState<string>('');

  // Sync States
  const [syncStatus, setSyncStatus] = useState<string>('Listo');
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  // Deck Creation States
  const [newDeckTitle, setNewDeckTitle] = useState<string>('');
  const [newDeckDesc, setNewDeckDesc] = useState<string>('');

  // AI Generation States
  const [genTopic, setGenTopic] = useState<string>('');
  const [genCount, setGenCount] = useState<number>(5);
  const [genModel, setGenModel] = useState<string>('gemma4:latest');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generatedCards, setGeneratedCards] = useState<any[]>([]);

  // Load Decks on Start
  const loadDecks = useCallback(async () => {
    const localDecks = await db.decks.toArray();

    // Calculate counts for each deck
    const enrichedDecks = await Promise.all(localDecks.map(async (deck) => {
      const cards = await db.cards.where('deck_id').equals(deck.id).toArray();
      const now = new Date().getTime();
      const due = cards.filter(c => {
        if (c.state === State.New || !c.last_review) return true;
        const nextDue = new Date(c.last_review).getTime() + c.scheduled_days * 24 * 60 * 60 * 1000;
        return now >= nextDue;
      });
      return {
        ...deck,
        totalCards: cards.length,
        dueCount: due.length
      } as any;
    }));

    setDecks(enrichedDecks);
  }, []);

  useEffect(() => {
    loadDecks();
  }, [loadDecks, view]);

  // Handle Sync
  const handleSync = async () => {
    setIsSyncing(true);
    setSyncStatus('Sincronizando...');
    const result = await syncWithBackend();
    setIsSyncing(false);
    if (result.success) {
      setSyncStatus('Sincronización completada');
      setTimeout(() => setSyncStatus('Listo'), 3000);
      loadDecks();
    } else {
      setSyncStatus(`Error: ${result.message}`);
    }
  };

  // Create Deck
  const handleCreateDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeckTitle.trim()) return;

    const deckId = Math.random().toString(36).substring(2, 11);
    const newDeck: LocalDeck = {
      id: deckId,
      title: newDeckTitle,
      description: newDeckDesc,
      created_at: new Date().toISOString(),
      synced: 0
    };

    await db.decks.add(newDeck);
    setNewDeckTitle('');
    setNewDeckDesc('');
    loadDecks();
  };

  // Start Study Session
  const startStudy = async (deck: LocalDeck) => {
    setSelectedDeck(deck);
    const allCards = await db.cards.where('deck_id').equals(deck.id).toArray();

    // Filter due cards
    const now = new Date().getTime();
    const filteredDue = allCards.filter(c => {
      if (c.state === State.New || !c.last_review) return true;
      const nextDue = new Date(c.last_review).getTime() + c.scheduled_days * 24 * 60 * 60 * 1000;
      return now >= nextDue;
    });

    setDueCards(filteredDue);
    setCurrentCardIndex(0);
    setShowAnswer(false);
    setView('study');

    if (filteredDue.length > 0) {
      prepareCard(filteredDue[0]);
    }
  };

  // Prepare active card details (cloze parsing if cloze card)
  const prepareCard = (card: LocalCard) => {
    if (card.card_type === 'cloze' && card.cloze_text) {
      const keys = getClozeKeys(card.cloze_text);
      const activeKey = keys[0] || 'c1'; // Default to first cloze key
      const parseResult = parseClozeForCard(card.cloze_text, activeKey);
      setClozeFrontText(parseResult.front);
      setClozeAnswers(parseResult.answers);
    } else {
      setClozeFrontText(card.front_text);
      setClozeAnswers([]);
    }
  };

  // Submit Spaced Repetition rating
  const handleRating = async (rating: Rating) => {
    if (dueCards.length === 0) return;
    const currentCard = dueCards[currentCardIndex];

    // Use core module to compute FSRS 4.5 changes
    const scheduled = scheduleCard(currentCard, rating, new Date());

    const updatedCard: LocalCard = {
      ...scheduled.card,
      synced: 0 // set to unsynced
    };

    const newLog: LocalReviewLog = {
      ...scheduled.log,
      synced: 0 // set to unsynced
    };

    // Save to local db
    await db.cards.put(updatedCard);
    await db.reviewLogs.add(newLog);

    // Advance to next card
    const nextIndex = currentCardIndex + 1;
    if (nextIndex < dueCards.length) {
      setCurrentCardIndex(nextIndex);
      setShowAnswer(false);
      prepareCard(dueCards[nextIndex]);
    } else {
      // Finished study session!
      alert('¡Felicidades! Has completado las tarjetas pendientes para hoy.');
      setView('dashboard');
    }
  };

  // AI Generation call
  const handleGenerateCards = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genTopic.trim()) return;
    setIsGenerating(true);
    setGeneratedCards([]);

    try {
      const res = await fetch('http://10.199.211.103:8000/api/cards/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: genTopic,
          count: genCount,
          model: genModel
        })
      });

      if (!res.ok) {
        if (res.status === 504) {
          alert('El backend devolvió un error de timeout');
        }
        else {
          throw new Error('El backend devolvió un error de generación');
        }
      }

      const data = await res.json();
      setGeneratedCards(data.cards);
    } catch (err: any) {
      alert(`Error generando tarjetas: ${err.message}. Asegúrate de que FastAPI y Ollama estén corriendo en local.`);
    } finally {
      setIsGenerating(false);
    }
  };

  // Save generated cards to IndexedDB
  const handleSaveGenerated = async () => {
    if (!selectedDeck || generatedCards.length === 0) return;

    for (const card of generatedCards) {
      const cardId = Math.random().toString(36).substring(2, 11);
      const newCard = createInitialCard(
        cardId,
        selectedDeck.id,
        card.card_type,
        card.front_text,
        card.cloze_text,
        card.back_text,
        card.image_url,
        card.emoji
      );

      // Save as LocalCard
      await db.cards.add({
        ...newCard,
        synced: 0
      });
    }

    setGeneratedCards([]);
    setGenTopic('');
    setView('dashboard');
  };

  // Keyboard Shortcuts handling
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (view !== 'study' || dueCards.length === 0) return;

      if (!showAnswer) {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          setShowAnswer(true);
        }
      } else {
        if (e.key === '1') handleRating(Rating.Again);
        if (e.key === '2') handleRating(Rating.Hard);
        if (e.key === '3') handleRating(Rating.Good);
        if (e.key === '4') handleRating(Rating.Easy);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [view, showAnswer, dueCards, currentCardIndex]);

  // --- RENDERING ---

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '32px 16px' }}>

      {/* Header bar */}
      <header style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '40px',
        paddingBottom: '20px',
        borderBottom: '1px solid var(--card-border)'
      }}>
        <div>
          <h1 style={{ fontFamily: "'Outfit', sans-serif", fontSize: '2rem', fontWeight: 700, letterSpacing: '-0.5px' }}>
            Flashcards <span style={{ background: 'var(--primary-gradient)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Local-First</span>
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '4px' }}>
            Repetición Espaciada FSRS 4.5 & IA Local
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Estado: <strong>{syncStatus}</strong>
          </span>
          <button
            onClick={handleSync}
            disabled={isSyncing}
            className="btn-glow"
            style={{ padding: '8px 16px', borderRadius: '8px', fontSize: '0.9rem' }}
          >
            {isSyncing ? 'Sincronizando...' : 'Sincronizar'}
          </button>
        </div>
      </header>

      {/* DASHBOARD VIEW */}
      {view === 'dashboard' && (
        <div>
          {/* Main Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '24px', marginBottom: '48px' }}>
            {decks.map((deck: any) => (
              <div key={deck.id} className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '220px' }}>
                <div>
                  <h3 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '8px' }}>{deck.title}</h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '16px', height: '40px', overflow: 'hidden' }}>
                    {deck.description || 'Sin descripción'}
                  </p>
                </div>
                <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Pendientes: <strong style={{ color: deck.dueCount > 0 ? 'var(--hard-color)' : 'var(--text-primary)' }}>{deck.dueCount}</strong> / {deck.totalCards}
                  </span>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      onClick={() => {
                        setSelectedDeck(deck);
                        setView('generate');
                      }}
                      className="btn-glow"
                      style={{ padding: '6px 12px', fontSize: '0.8rem', background: 'transparent', border: '1px solid var(--primary-color)', color: 'var(--text-primary)', boxShadow: 'none' }}
                    >
                      + IA
                    </button>
                    <button
                      onClick={() => startStudy(deck)}
                      disabled={deck.dueCount === 0}
                      className="btn-glow"
                      style={{ padding: '6px 12px', fontSize: '0.8rem', opacity: deck.dueCount === 0 ? 0.5 : 1 }}
                    >
                      Estudiar
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {/* Create new deck panel */}
            <div className="glass-panel" style={{ padding: '24px', borderStyle: 'dashed', borderWidth: '2px' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '12px' }}>Crear Nuevo Mazo</h3>
              <form onSubmit={handleCreateDeck} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <input
                  type="text"
                  placeholder="Título del mazo"
                  value={newDeckTitle}
                  onChange={(e) => setNewDeckTitle(e.target.value)}
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--card-border)', borderRadius: '8px', padding: '8px', color: '#fff', fontSize: '0.9rem' }}
                />
                <input
                  type="text"
                  placeholder="Descripción (opcional)"
                  value={newDeckDesc}
                  onChange={(e) => setNewDeckDesc(e.target.value)}
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--card-border)', borderRadius: '8px', padding: '8px', color: '#fff', fontSize: '0.9rem' }}
                />
                <button type="submit" className="btn-glow" style={{ padding: '8px 12px', fontSize: '0.85rem' }}>
                  Crear Mazo
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* STUDY SESSION VIEW */}
      {view === 'study' && selectedDeck && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', maxWidth: '550px', marginBottom: '20px', alignItems: 'center' }}>
            <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              Estudiando: <strong>{selectedDeck.title}</strong>
            </span>
            <button
              onClick={() => setView('dashboard')}
              className="btn-glow"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid var(--card-border)', padding: '6px 12px', fontSize: '0.85rem', boxShadow: 'none' }}
            >
              Volver
            </button>
          </div>

          {dueCards.length > 0 ? (
            <div style={{ width: '100%', maxWidth: '550px' }}>
              {/* Progress Tracker */}
              <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '10px', textAlign: 'right' }}>
                Tarjeta {currentCardIndex + 1} de {dueCards.length}
              </div>

              {/* Flashcard Body */}
              <div className="glass-panel" style={{
                padding: '40px 24px',
                minHeight: '280px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                textAlign: 'center',
                position: 'relative',
                marginBottom: '32px',
                gap: '20px'
              }}>
                {/* Visual attachments (Emojis/Images) */}
                {dueCards[currentCardIndex].emoji && (
                  <span style={{ fontSize: '3rem', marginBottom: '8px' }}>{dueCards[currentCardIndex].emoji}</span>
                )}

                {dueCards[currentCardIndex].image_url && (
                  <img
                    src={dueCards[currentCardIndex].image_url}
                    alt="tarjeta"
                    style={{ maxWidth: '100%', maxHeight: '180px', borderRadius: '8px', objectFit: 'cover', border: '1px solid var(--card-border)' }}
                  />
                )}

                {/* Card front text / Cloze blanks */}
                <p style={{ fontSize: '1.4rem', fontWeight: 500, lineHeight: '1.5', fontFamily: "'Outfit', sans-serif" }}>
                  {clozeFrontText}
                </p>

                {/* Reveal section */}
                {showAnswer && (
                  <div style={{
                    marginTop: '20px',
                    paddingTop: '20px',
                    borderTop: '1px solid var(--card-border)',
                    width: '100%'
                  }}>
                    {clozeAnswers.length > 0 && (
                      <div style={{ marginBottom: '16px' }}>
                        <span style={{ color: 'var(--good-color)', fontWeight: 600, fontSize: '1.1rem' }}>
                          Respuesta: {clozeAnswers.join(', ')}
                        </span>
                      </div>
                    )}
                    {dueCards[currentCardIndex].back_text && (
                      <p style={{ color: 'var(--text-secondary)', fontSize: '1rem', lineHeight: '1.6' }}>
                        {dueCards[currentCardIndex].back_text}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Control Buttons */}
              <div style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
                {!showAnswer ? (
                  <button
                    onClick={() => setShowAnswer(true)}
                    className="btn-glow"
                    style={{ width: '100%', padding: '16px' }}
                  >
                    Mostrar Respuesta (Espacio)
                  </button>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', width: '100%' }}>
                    <button
                      onClick={() => handleRating(Rating.Again)}
                      className="btn-glow"
                      style={{ background: 'var(--again-color)', padding: '12px 6px', fontSize: '0.85rem', boxShadow: 'none' }}
                    >
                      Again (1)
                    </button>
                    <button
                      onClick={() => handleRating(Rating.Hard)}
                      className="btn-glow"
                      style={{ background: 'var(--hard-color)', padding: '12px 6px', fontSize: '0.85rem', boxShadow: 'none' }}
                    >
                      Hard (2)
                    </button>
                    <button
                      onClick={() => handleRating(Rating.Good)}
                      className="btn-glow"
                      style={{ background: 'var(--good-color)', padding: '12px 6px', fontSize: '0.85rem', boxShadow: 'none' }}
                    >
                      Good (3)
                    </button>
                    <button
                      onClick={() => handleRating(Rating.Easy)}
                      className="btn-glow"
                      style={{ background: 'var(--easy-color)', padding: '12px 6px', fontSize: '0.85rem', boxShadow: 'none' }}
                    >
                      Easy (4)
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p style={{ color: 'var(--text-secondary)', marginTop: '40px' }}>No hay tarjetas programadas para hoy.</p>
          )}
        </div>
      )}

      {/* AI CARDS GENERATION VIEW */}
      {view === 'generate' && selectedDeck && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', maxWidth: '650px', marginBottom: '24px', alignItems: 'center' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 600 }}>
              Generar Tarjetas para: <span style={{ color: 'var(--primary-color)' }}>{selectedDeck.title}</span>
            </h3>
            <button
              onClick={() => {
                setGeneratedCards([]);
                setView('dashboard');
              }}
              className="btn-glow"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid var(--card-border)', padding: '6px 12px', fontSize: '0.85rem', boxShadow: 'none' }}
            >
              Cancelar
            </button>
          </div>

          <div className="glass-panel" style={{ width: '100%', maxWidth: '650px', padding: '24px', marginBottom: '32px' }}>
            <form onSubmit={handleGenerateCards} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Tema, Concepto o Texto a estudiar</label>
                <input
                  type="text"
                  placeholder="Ej. Revolución Francesa, Mitocondria, Declaración de Variables en Python"
                  value={genTopic}
                  onChange={(e) => setGenTopic(e.target.value)}
                  required
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--card-border)', borderRadius: '8px', padding: '12px', color: '#fff', fontSize: '0.95rem' }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Cantidad de Tarjetas</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={genCount}
                    onChange={(e) => setGenCount(parseInt(e.target.value) || 5)}
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--card-border)', borderRadius: '8px', padding: '10px', color: '#fff', fontSize: '0.95rem' }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Modelo Ollama Local</label>
                  <input
                    type="text"
                    value={genModel}
                    onChange={(e) => setGenModel(e.target.value)}
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--card-border)', borderRadius: '8px', padding: '10px', color: '#fff', fontSize: '0.95rem' }}
                  />
                </div>
              </div>
              <button type="submit" disabled={isGenerating} className="btn-glow" style={{ width: '100%', padding: '14px', fontSize: '1rem', marginTop: '10px' }}>
                {isGenerating ? 'Generando con IA Local (espera un momento)...' : 'Generar Tarjetas con IA'}
              </button>
            </form>
          </div>

          {/* AI Previews */}
          {generatedCards.length > 0 && (
            <div style={{ width: '100%', maxWidth: '650px' }}>
              <h4 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '16px' }}>Vista previa de tarjetas generadas:</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '24px' }}>
                {generatedCards.map((card, idx) => (
                  <div key={idx} className="glass-panel" style={{ padding: '20px', display: 'flex', gap: '16px' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                        {card.emoji && <span style={{ fontSize: '1.5rem' }}>{card.emoji}</span>}
                        <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', background: 'rgba(255,255,255,0.1)', padding: '2px 6px', borderRadius: '4px', color: 'var(--text-secondary)' }}>
                          {card.card_type}
                        </span>
                      </div>
                      <p style={{ fontWeight: 500, fontSize: '1.05rem', marginBottom: '6px' }}>
                        {card.card_type === 'cloze' ? card.cloze_text : card.front_text}
                      </p>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{card.back_text}</p>
                    </div>
                    {card.image_url && (
                      <img src={card.image_url} alt="AI visual helper" style={{ width: '90px', height: '90px', borderRadius: '8px', objectFit: 'cover', border: '1px solid var(--card-border)' }} />
                    )}
                  </div>
                ))}
              </div>
              <button onClick={handleSaveGenerated} className="btn-glow" style={{ width: '100%', padding: '16px', marginBottom: '40px' }}>
                Aceptar y Guardar en Mazo
              </button>
            </div>
          )}
        </div>
      )}

    </div>
  );
}
