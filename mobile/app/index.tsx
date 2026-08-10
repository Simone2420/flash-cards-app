import React, { useState, useEffect, useRef, useCallback } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  Animated,
  PanResponder,
  Dimensions,
  ActivityIndicator,
  Alert
} from 'react-native';
import { initializeDatabase, db, MobileDeck, MobileCard, MobileReviewLog } from '../lib/db';
import { syncWithBackend } from '../lib/sync';
import {
  createInitialCard,
  scheduleCard,
  parseClozeForCard,
  getClozeKeys,
  Rating,
  State
} from '@shared';

const SCREEN_WIDTH = Dimensions.get('window').width;
const SWIPE_THRESHOLD = 120;

export default function App() {
  const [dbReady, setDbReady] = useState(false);
  const [view, setView] = useState<'dashboard' | 'study' | 'generate'>('dashboard');

  // Decks & Cards data
  const [decks, setDecks] = useState<any[]>([]);
  const [selectedDeck, setSelectedDeck] = useState<MobileDeck | null>(null);
  const [dueCards, setDueCards] = useState<MobileCard[]>([]);
  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [clozeFrontText, setClozeFrontText] = useState('');
  const [clozeAnswers, setClozeAnswers] = useState<string[]>([]);

  // Decks creation form
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');

  // AI Card generator
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState('5');
  const [isGenerating, setIsGenerating] = useState(false);

  // Syncing
  const [syncStatus, setSyncStatus] = useState('Listo');
  const [isSyncing, setIsSyncing] = useState(false);

  // Initialize DB on mount
  useEffect(() => {
    try {
      initializeDatabase();
      setDbReady(true);
    } catch (e) {
      console.error('Failed to initialize database:', e);
    }
  }, []);

  // Load decks
  const loadDecks = useCallback(() => {
    if (!dbReady) return;
    try {
      const localDecks = db.getAllSync<MobileDeck>('SELECT * FROM decks');
      const enriched = localDecks.map(d => {
        const cards = db.getAllSync<MobileCard>('SELECT * FROM cards WHERE deck_id = ?', [d.id]);
        const now = new Date().getTime();
        const due = cards.filter(c => {
          if (c.state === State.New || !c.last_review) return true;
          const nextDue = new Date(c.last_review).getTime() + c.scheduled_days * 24 * 60 * 60 * 1000;
          return now >= nextDue;
        });
        return {
          ...d,
          totalCards: cards.length,
          dueCount: due.length
        };
      });
      setDecks(enriched);
    } catch (err) {
      console.error('Error loading decks:', err);
    }
  }, [dbReady]);

  useEffect(() => {
    loadDecks();
  }, [loadDecks, view]);

  // Sync Handler
  const handleSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setSyncStatus('Sincronizando...');
    const res = await syncWithBackend();
    setIsSyncing(false);
    if (res.success) {
      setSyncStatus('Completado');
      loadDecks();
      setTimeout(() => setSyncStatus('Listo'), 3000);
    } else {
      setSyncStatus('Error');
      Alert.alert('Error de Sincronización', res.message);
    }
  };

  // Create Deck
  const handleCreateDeck = () => {
    if (!newTitle.trim()) return;
    const deckId = Math.random().toString(36).substring(2, 11);
    db.runSync(
      'INSERT INTO decks (id, title, description, created_at, synced) VALUES (?, ?, ?, ?, 0)',
      [deckId, newTitle, newDesc, new Date().toISOString()]
    );
    setNewTitle('');
    setNewDesc('');
    loadDecks();
  };

  // Start study session
  const startStudy = (deck: MobileDeck) => {
    setSelectedDeck(deck);
    const allCards = db.getAllSync<MobileCard>('SELECT * FROM cards WHERE deck_id = ?', [deck.id]);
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

  // Parse active card
  const prepareCard = (card: MobileCard) => {
    if (card.card_type === 'cloze' && card.cloze_text) {
      const keys = getClozeKeys(card.cloze_text);
      const activeKey = keys[0] || 'c1';
      const result = parseClozeForCard(card.cloze_text, activeKey);
      setClozeFrontText(result.front);
      setClozeAnswers(result.answers);
    } else {
      setClozeFrontText(card.front_text);
      setClozeAnswers([]);
    }
  };

  // Submit SR rating
  const handleRating = async (rating: Rating) => {
    if (dueCards.length === 0) return;
    const currentCard = dueCards[currentCardIndex];

    // Core FSRS schedule update
    const result = scheduleCard(currentCard, rating, new Date());
    const updatedCard = { ...result.card, synced: 0 };
    const log = { ...result.log, synced: 0 };

    // Update SQLite local tables
    db.withTransactionSync(() => {
      db.runSync(
        `UPDATE cards SET 
          deck_id = ?, card_type = ?, front_text = ?, cloze_text = ?, back_text = ?, image_url = ?, emoji = ?,
          difficulty = ?, stability = ?, elapsed_days = ?, scheduled_days = ?, learning_steps = ?, reps = ?, lapses = ?, state = ?, last_review = ?, synced = 0
        WHERE id = ?`,
        [
          updatedCard.deck_id,
          updatedCard.card_type,
          updatedCard.front_text,
          updatedCard.cloze_text ?? null,
          updatedCard.back_text ?? null,
          updatedCard.image_url ?? null,
          updatedCard.emoji ?? null,
          updatedCard.difficulty,
          updatedCard.stability,
          updatedCard.elapsed_days,
          updatedCard.scheduled_days,
          updatedCard.learning_steps,
          updatedCard.reps,
          updatedCard.lapses,
          updatedCard.state,
          updatedCard.last_review ?? null,
          updatedCard.id
        ]
      );

      db.runSync(
        'INSERT INTO review_logs (id, card_id, rating, state, reviewed_at, elapsed_days, scheduled_days, synced) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
        [
          log.id,
          log.card_id,
          log.rating,
          log.state,
          log.reviewed_at,
          log.elapsed_days,
          log.scheduled_days
        ]
      );
    });

    const nextIndex = currentCardIndex + 1;
    if (nextIndex < dueCards.length) {
      setCurrentCardIndex(nextIndex);
      setShowAnswer(false);
      prepareCard(dueCards[nextIndex]);
    } else {
      Alert.alert('¡Completado!', 'Has repasado todas tus tarjetas programadas de este mazo.');
      setView('dashboard');
    }
  };

  // Generate cards
  const handleGenerateCards = async () => {
    if (!topic.trim() || !selectedDeck) return;
    setIsGenerating(true);
    try {
      const res = await fetch('http://10.199.211.103:8000/api/cards/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic,
          count: parseInt(count) || 5
        })
      });

      if (!res.ok) throw new Error('Generation error');
      const data = await res.json();

      // Save generated cards directly into SQLite
      db.withTransactionSync(() => {
        for (const card of data.cards) {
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

          db.runSync(
            `INSERT INTO cards (
              id, deck_id, card_type, front_text, cloze_text, back_text, image_url, emoji,
              difficulty, stability, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review, synced
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
            [
              newCard.id,
              newCard.deck_id,
              newCard.card_type,
              newCard.front_text,
              newCard.cloze_text ?? null,
              newCard.back_text ?? null,
              newCard.image_url ?? null,
              newCard.emoji ?? null,
              newCard.difficulty,
              newCard.stability,
              newCard.elapsed_days,
              newCard.scheduled_days,
              newCard.learning_steps,
              newCard.reps,
              newCard.lapses,
              newCard.state,
              newCard.last_review ?? null
            ]
          );
        }
      });

      setTopic('');
      setView('dashboard');
      Alert.alert('¡Listo!', `${data.cards.length} tarjetas generadas y guardadas.`);
    } catch (e: any) {
      Alert.alert('Error', 'No se pudo conectar al backend de Ollama.');
      console.error(e);
    } finally {
      setIsGenerating(false);
    }
  };

  // --- SWIPE GESTURES ---
  const pan = useRef(new Animated.ValueXY()).current;
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: Animated.event(
        [null, { dx: pan.x, dy: pan.y }],
        { useNativeDriver: false }
      ),
      onPanResponderRelease: (e, gestureState) => {
        if (gestureState.dx > SWIPE_THRESHOLD) {
          // Swipe Right -> GOOD
          Animated.timing(pan, {
            toValue: { x: SCREEN_WIDTH + 100, y: gestureState.dy },
            duration: 200,
            useNativeDriver: false
          }).start(() => {
            handleRating(Rating.Good);
            pan.setValue({ x: 0, y: 0 });
          });
        } else if (gestureState.dx < -SWIPE_THRESHOLD) {
          // Swipe Left -> AGAIN
          Animated.timing(pan, {
            toValue: { x: -SCREEN_WIDTH - 100, y: gestureState.dy },
            duration: 200,
            useNativeDriver: false
          }).start(() => {
            handleRating(Rating.Again);
            pan.setValue({ x: 0, y: 0 });
          });
        } else {
          // Spring back
          Animated.spring(pan, {
            toValue: { x: 0, y: 0 },
            useNativeDriver: false
          }).start();

          // Tap to reveal
          if (Math.abs(gestureState.dx) < 6 && Math.abs(gestureState.dy) < 6) {
            setShowAnswer(!showAnswer);
          }
        }
      }
    })
  ).current;

  // Animated styles for swiping card
  const rotateCard = pan.x.interpolate({
    inputRange: [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2],
    outputRange: ['-10deg', '0deg', '10deg'],
    extrapolate: 'clamp'
  });

  const animatedCardStyle = {
    transform: [
      { translateX: pan.x },
      { translateY: pan.y },
      { rotate: rotateCard }
    ]
  };

  const againOpacity = pan.x.interpolate({
    inputRange: [-120, -20],
    outputRange: [1, 0],
    extrapolate: 'clamp'
  });

  const goodOpacity = pan.x.interpolate({
    inputRange: [20, 120],
    outputRange: [0, 1],
    extrapolate: 'clamp'
  });

  if (!dbReady) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#6366f1" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* Header bar */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Flashcards Mobile</Text>
          <Text style={styles.headerSub}>FSRS 4.5 Scheduler</Text>
        </View>
        <TouchableOpacity
          onPress={handleSync}
          disabled={isSyncing}
          style={styles.syncBtn}
        >
          <Text style={styles.syncBtnText}>
            {isSyncing ? 'Syncing...' : `Sync (${syncStatus})`}
          </Text>
        </TouchableOpacity>
      </View>

      {/* DASHBOARD VIEW */}
      {view === 'dashboard' && (
        <ScrollView style={styles.content}>
          <Text style={styles.sectionTitle}>Tus Mazos</Text>

          {decks.map(deck => (
            <View key={deck.id} style={styles.deckCard}>
              <View>
                <Text style={styles.deckTitle}>{deck.title}</Text>
                <Text style={styles.deckDesc}>{deck.description || 'Sin descripción'}</Text>
                <Text style={styles.deckCount}>
                  Pendientes: <Text style={{ color: deck.dueCount > 0 ? '#f97316' : '#fff', fontWeight: 'bold' }}>{deck.dueCount}</Text> / {deck.totalCards}
                </Text>
              </View>
              <View style={styles.deckActions}>
                <TouchableOpacity
                  onPress={() => {
                    setSelectedDeck(deck);
                    setView('generate');
                  }}
                  style={styles.actionBtnOutline}
                >
                  <Text style={styles.actionBtnOutlineText}>+ IA</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => startStudy(deck)}
                  disabled={deck.dueCount === 0}
                  style={[styles.actionBtn, deck.dueCount === 0 && { opacity: 0.4 }]}
                >
                  <Text style={styles.actionBtnText}>Repasar</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}

          {/* Create new deck card */}
          <View style={[styles.deckCard, { borderStyle: 'dashed', borderWidth: 2, borderColor: 'rgba(255,255,255,0.2)', backgroundColor: 'transparent' }]}>
            <Text style={[styles.deckTitle, { fontSize: 16 }]}>Crear Nuevo Mazo</Text>
            <TextInput
              placeholder="Título"
              placeholderTextColor="#9ca3af"
              value={newTitle}
              onChangeText={setNewTitle}
              style={styles.input}
            />
            <TextInput
              placeholder="Descripción (opcional)"
              placeholderTextColor="#9ca3af"
              value={newDesc}
              onChangeText={setNewDesc}
              style={styles.input}
            />
            <TouchableOpacity onPress={handleCreateDeck} style={styles.createBtn}>
              <Text style={styles.createBtnText}>Crear Mazo</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}

      {/* STUDY SESSION VIEW */}
      {view === 'study' && selectedDeck && (
        <View style={styles.studyContainer}>
          <View style={styles.studyHeader}>
            <Text style={styles.studyHeaderTitle}>Repasando: {selectedDeck.title}</Text>
            <TouchableOpacity onPress={() => setView('dashboard')} style={styles.backBtn}>
              <Text style={styles.backBtnText}>Volver</Text>
            </TouchableOpacity>
          </View>

          {dueCards.length > 0 ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', width: '100%' }}>
              <Text style={styles.tracker}>
                Tarjeta {currentCardIndex + 1} de {dueCards.length}
              </Text>

              {/* Swipeable Card Wrapper */}
              <View style={styles.cardWrapper}>
                <Animated.View
                  {...panResponder.panHandlers}
                  style={[styles.flashcard, animatedCardStyle]}
                >
                  {/* Swipe indicator badges */}
                  <Animated.View style={[styles.badge, styles.againBadge, { opacity: againOpacity }]}>
                    <Text style={styles.badgeText}>AGAIN</Text>
                  </Animated.View>
                  <Animated.View style={[styles.badge, styles.goodBadge, { opacity: goodOpacity }]}>
                    <Text style={styles.badgeText}>GOOD</Text>
                  </Animated.View>

                  {/* Card Content */}
                  <ScrollView contentContainerStyle={styles.cardContent}>
                    {dueCards[currentCardIndex].emoji && (
                      <Text style={styles.cardEmoji}>{dueCards[currentCardIndex].emoji}</Text>
                    )}

                    {dueCards[currentCardIndex].image_url && (
                      <Image
                        source={{ uri: dueCards[currentCardIndex].image_url }}
                        style={styles.cardImage}
                      />
                    )}

                    <Text style={styles.cardFront}>{clozeFrontText}</Text>

                    {showAnswer && (
                      <View style={styles.answerSection}>
                        {clozeAnswers.length > 0 && (
                          <Text style={styles.answerHeader}>
                            Respuesta: <Text style={{ color: '#3b82f6' }}>{clozeAnswers.join(', ')}</Text>
                          </Text>
                        )}
                        {dueCards[currentCardIndex].back_text && (
                          <Text style={styles.cardBack}>{dueCards[currentCardIndex].back_text}</Text>
                        )}
                      </View>
                    )}
                  </ScrollView>

                  <Text style={styles.cardHint}>
                    {!showAnswer ? 'Toca para revelar' : 'Desliza Izq. 🔴 / Der. 🔵'}
                  </Text>
                </Animated.View>
              </View>

              {/* Optional buttons below for easy/hard or tap fallback */}
              {showAnswer && (
                <View style={styles.manualActions}>
                  <TouchableOpacity
                    onPress={() => handleRating(Rating.Again)}
                    style={[styles.manualBtn, { backgroundColor: '#ef4444' }]}
                  >
                    <Text style={styles.manualBtnText}>Again</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleRating(Rating.Hard)}
                    style={[styles.manualBtn, { backgroundColor: '#f97316' }]}
                  >
                    <Text style={styles.manualBtnText}>Hard</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleRating(Rating.Good)}
                    style={[styles.manualBtn, { backgroundColor: '#3b82f6' }]}
                  >
                    <Text style={styles.manualBtnText}>Good</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleRating(Rating.Easy)}
                    style={[styles.manualBtn, { backgroundColor: '#10b981' }]}
                  >
                    <Text style={styles.manualBtnText}>Easy</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ) : (
            <View style={{ flex: 1, justifyContent: 'center' }}>
              <Text style={{ color: '#9ca3af', fontSize: 16 }}>No hay tarjetas pendientes.</Text>
            </View>
          )}
        </View>
      )}

      {/* AI GENERATION VIEW */}
      {view === 'generate' && selectedDeck && (
        <View style={styles.generateContainer}>
          <View style={styles.studyHeader}>
            <Text style={styles.studyHeaderTitle}>Generar con IA</Text>
            <TouchableOpacity onPress={() => setView('dashboard')} style={styles.backBtn}>
              <Text style={styles.backBtnText}>Cancelar</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.deckCard}>
            <Text style={styles.deckDesc}>Ingresa el tema que deseas que la IA local formule en tarjetas:</Text>
            <TextInput
              placeholder="Ej. Fotosíntesis, Programación funcional, SQL Joins"
              placeholderTextColor="#9ca3af"
              value={topic}
              onChangeText={setTopic}
              style={styles.input}
            />
            <Text style={[styles.deckDesc, { marginTop: 10 }]}>Cantidad:</Text>
            <TextInput
              keyboardType="number-pad"
              value={count}
              onChangeText={setCount}
              style={styles.input}
            />
            <TouchableOpacity
              onPress={handleGenerateCards}
              disabled={isGenerating}
              style={[styles.createBtn, isGenerating && { opacity: 0.5 }]}
            >
              {isGenerating ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.createBtnText}>Generar con IA Local</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0b0f19',
    paddingTop: 50,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#0b0f19',
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  headerTitle: {
    color: '#f3f4f6',
    fontSize: 22,
    fontWeight: 'bold',
  },
  headerSub: {
    color: '#6366f1',
    fontSize: 12,
    marginTop: 2,
  },
  syncBtn: {
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
    borderWidth: 1,
    borderColor: '#6366f1',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  syncBtnText: {
    color: '#f3f4f6',
    fontSize: 12,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  sectionTitle: {
    color: '#f3f4f6',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 15,
  },
  deckCard: {
    backgroundColor: 'rgba(17, 24, 39, 0.7)',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  deckTitle: {
    color: '#f3f4f6',
    fontSize: 18,
    fontWeight: 'bold',
  },
  deckDesc: {
    color: '#9ca3af',
    fontSize: 14,
    marginTop: 6,
    marginBottom: 12,
  },
  deckCount: {
    color: '#9ca3af',
    fontSize: 12,
  },
  deckActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 15,
    gap: 10,
  },
  actionBtn: {
    backgroundColor: '#6366f1',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  actionBtnText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: 'bold',
  },
  actionBtnOutline: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#6366f1',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  actionBtnOutlineText: {
    color: '#f3f4f6',
    fontSize: 13,
    fontWeight: 'bold',
  },
  input: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 8,
    padding: 10,
    color: '#fff',
    fontSize: 14,
    marginBottom: 10,
  },
  createBtn: {
    backgroundColor: '#6366f1',
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
    marginTop: 5,
  },
  createBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  studyContainer: {
    flex: 1,
    alignItems: 'center',
    padding: 20,
  },
  studyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    alignItems: 'center',
    marginBottom: 20,
  },
  studyHeaderTitle: {
    color: '#f3f4f6',
    fontSize: 16,
    fontWeight: '600',
  },
  backBtn: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  backBtnText: {
    color: '#fff',
    fontSize: 12,
  },
  tracker: {
    color: '#9ca3af',
    fontSize: 12,
    marginBottom: 15,
  },
  cardWrapper: {
    height: 380,
    width: '100%',
    maxWidth: 350,
    justifyContent: 'center',
    alignItems: 'center',
  },
  flashcard: {
    backgroundColor: 'rgba(17, 24, 39, 0.95)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 24,
    width: '100%',
    height: '100%',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 5,
  },
  cardContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardEmoji: {
    fontSize: 48,
    marginBottom: 12,
  },
  cardImage: {
    width: '100%',
    height: 140,
    borderRadius: 10,
    objectFit: 'cover',
    marginBottom: 15,
  },
  cardFront: {
    color: '#f3f4f6',
    fontSize: 18,
    textAlign: 'center',
    lineHeight: 26,
    fontWeight: '500',
  },
  answerSection: {
    marginTop: 20,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    width: '100%',
    alignItems: 'center',
  },
  answerHeader: {
    color: '#9ca3af',
    fontWeight: 'bold',
    fontSize: 14,
    marginBottom: 8,
  },
  cardBack: {
    color: '#9ca3af',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  cardHint: {
    color: '#6366f1',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 10,
    fontWeight: '500',
  },
  badge: {
    position: 'absolute',
    top: 20,
    borderWidth: 2,
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  againBadge: {
    right: 20,
    borderColor: '#ef4444',
  },
  goodBadge: {
    left: 20,
    borderColor: '#3b82f6',
  },
  badgeText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  manualActions: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 350,
    gap: 8,
    marginTop: 20,
  },
  manualBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  manualBtnText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  generateContainer: {
    flex: 1,
    padding: 20,
  },
});
