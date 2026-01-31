import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { Toaster, toast } from 'sonner';
import { RefreshCw, Trophy, User, Monitor, HelpCircle, X } from 'lucide-react';
import Card from './components/Card';
import GameTable from './components/GameTable';
import SuitSelector from './components/SuitSelector';
import '@/App.css';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const SPECIAL_CARDS_INFO = [
  { card: "8", effect: "Joker - Choisissez la couleur", emoji: "🃏", color: "text-violet-500" },
  { card: "10", effect: "Rejouez immédiatement", emoji: "🔄", color: "text-cyan-500" },
  { card: "As", effect: "L'adversaire pioche 2 cartes (sauf s'il a un As)", emoji: "⬆️", color: "text-rose-500" },
  { card: "7", effect: "Saute le tour du suivant", emoji: "⏭️", color: "text-amber-500" },
  { card: "Valet", effect: "Change le sens du jeu", emoji: "↩️", color: "text-emerald-500" }
];

function App() {
  const [gameState, setGameState] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showSuitSelector, setShowSuitSelector] = useState(false);
  const [pendingCard, setPendingCard] = useState(null);
  const [scores, setScores] = useState({ player_wins: 0, opponent_wins: 0, games_played: 0 });
  const [showRules, setShowRules] = useState(false);

  // Fetch global scores
  const fetchScores = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/scores`);
      setScores(response.data);
    } catch (error) {
      console.error('Error fetching scores:', error);
    }
  }, []);

  // Start a new game
  const startNewGame = useCallback(async () => {
    setLoading(true);
    try {
      const response = await axios.post(`${API}/game/new`);
      setGameState(response.data);
      toast.success('Nouvelle partie commencée !');
      fetchScores();
    } catch (error) {
      console.error('Error starting game:', error);
      toast.error('Erreur lors du démarrage de la partie');
    } finally {
      setLoading(false);
    }
  }, [fetchScores]);

  // Play a card
  const playCard = useCallback(async (card, chosenSuit = null) => {
    if (!gameState || gameState.game_over) return;
    
    // If it's an 8 and no suit chosen, show selector
    if (card.rank === '8' && !chosenSuit) {
      setPendingCard(card);
      setShowSuitSelector(true);
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(`${API}/game/play`, {
        game_id: gameState.id,
        card: card,
        chosen_suit: chosenSuit
      });
      setGameState(response.data);
      
      if (response.data.game_over) {
        if (response.data.winner === 'player') {
          toast.success('🎉 Félicitations ! Vous avez gagné !');
        } else {
          toast.error('L\'ordinateur a gagné. Retentez votre chance !');
        }
        fetchScores();
      }
    } catch (error) {
      const message = error.response?.data?.detail || 'Coup invalide';
      toast.error(message);
    } finally {
      setLoading(false);
      setPendingCard(null);
      setShowSuitSelector(false);
    }
  }, [gameState, fetchScores]);

  // Handle suit selection for 8s
  const handleSuitSelect = useCallback((suit) => {
    if (pendingCard) {
      playCard(pendingCard, suit);
    }
  }, [pendingCard, playCard]);

  // Draw a card (force_draw allows drawing even with playable cards)
  const drawCard = useCallback(async (forceDraw = false) => {
    if (!gameState || gameState.game_over || loading) return;

    setLoading(true);
    try {
      const response = await axios.post(`${API}/game/draw`, {
        game_id: gameState.id,
        force_draw: forceDraw
      });
      setGameState(response.data);
      
      if (response.data.game_over) {
        if (response.data.winner === 'player') {
          toast.success('🎉 Félicitations ! Vous avez gagné !');
        } else {
          toast.error('L\'ordinateur a gagné. Retentez votre chance !');
        }
        fetchScores();
      }
    } catch (error) {
      const message = error.response?.data?.detail || 'Impossible de piocher';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [gameState, loading, fetchScores]);

  // Check if a card can be played
  const canPlayCard = useCallback((card) => {
    if (!gameState || gameState.game_over || gameState.current_turn !== 'player') return false;
    
    const topCard = gameState.top_card;
    if (card.rank === '8') return true;
    if (card.suit === gameState.current_suit) return true;
    if (card.rank === topCard.rank) return true;
    return false;
  }, [gameState]);

  // Check if it's player's turn
  const isPlayerTurn = useCallback(() => {
    return gameState && !gameState.game_over && gameState.current_turn === 'player';
  }, [gameState]);

  // Initialize game on mount
  useEffect(() => {
    startNewGame();
  }, [startNewGame]);

  return (
    <div className="game-container">
      <Toaster 
        position="top-center" 
        richColors 
        toastOptions={{
          style: {
            fontFamily: 'Nunito, sans-serif',
            fontWeight: 700
          }
        }}
      />

      {/* Suit Selector Modal */}
      <SuitSelector 
        isOpen={showSuitSelector}
        onSelect={handleSuitSelect}
        onClose={() => {
          setShowSuitSelector(false);
          setPendingCard(null);
        }}
      />

      {/* Rules Modal */}
      <AnimatePresence>
        {showRules && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50"
              onClick={() => setShowRules(false)}
            />
            <motion.div
              data-testid="rules-modal"
              initial={{ opacity: 0, scale: 0.8, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.8, y: 20 }}
              className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 modal-glass max-w-md w-full mx-4"
            >
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-2xl font-black text-slate-800">Règles Spéciales</h2>
                <button 
                  onClick={() => setShowRules(false)}
                  className="p-2 hover:bg-slate-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
              <div className="space-y-3">
                {SPECIAL_CARDS_INFO.map((rule) => (
                  <div key={rule.card} className="flex items-center gap-3 p-3 bg-white rounded-xl border border-slate-100">
                    <span className="text-2xl">{rule.emoji}</span>
                    <div>
                      <span className={`font-black ${rule.color}`}>{rule.card}</span>
                      <p className="text-sm text-slate-600">{rule.effect}</p>
                    </div>
                  </div>
                ))}
                <div className="mt-4 p-3 bg-violet-50 rounded-xl border border-violet-200">
                  <p className="text-sm text-violet-700 font-medium">
                    💡 Astuce : Vous pouvez piocher même si vous avez une carte jouable !
                  </p>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* HUD Layer */}
      <div className="hud-layer">
        <div className="score-pill">
          <Trophy className="w-4 h-4 text-amber-500" />
          <span>Victoires: {scores.player_wins}</span>
        </div>
        <div className="score-pill">
          <Monitor className="w-4 h-4 text-slate-500" />
          <span>IA: {scores.opponent_wins}</span>
        </div>
        <motion.button
          data-testid="rules-btn"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => setShowRules(true)}
          className="score-pill cursor-pointer hover:bg-violet-50 transition-colors"
        >
          <HelpCircle className="w-4 h-4 text-violet-500" />
          <span>Règles</span>
        </motion.button>
        <motion.button
          data-testid="new-game-btn"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={startNewGame}
          disabled={loading}
          className="score-pill cursor-pointer hover:bg-violet-50 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 text-violet-500 ${loading ? 'animate-spin' : ''}`} />
          <span>Nouvelle partie</span>
        </motion.button>
      </div>

      {/* Title */}
      <div className="absolute top-4 left-4 z-50">
        <h1 className="game-title">8 Américain</h1>
      </div>

      {gameState && (
        <>
          {/* Opponent Zone */}
          <div className="opponent-zone">
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-center gap-2 bg-white/80 backdrop-blur-sm px-4 py-2 rounded-full shadow-sm">
                <Monitor className="w-5 h-5 text-slate-600" />
                <span className="font-bold text-slate-700">
                  Ordinateur ({gameState.opponent_hand_count} cartes)
                </span>
              </div>
              <div className="opponent-hand">
                {Array.from({ length: gameState.opponent_hand_count }).map((_, index) => (
                  <Card 
                    key={`opponent-${index}`}
                    isFaceDown={true}
                    delay={index}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Play Zone */}
          <div className="play-zone">
            <GameTable 
              topCard={gameState.top_card}
              currentSuit={gameState.current_suit}
              deckCount={gameState.deck_count}
              onDrawCard={() => drawCard(true)}
              canDraw={isPlayerTurn()}
            />
          </div>

          {/* Message Bar */}
          <AnimatePresence mode="wait">
            <motion.div
              key={gameState.message}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="message-bar"
            >
              <div 
                data-testid="game-message"
                className={`
                  px-6 py-3 rounded-full font-bold text-sm md:text-base
                  backdrop-blur-sm shadow-lg max-w-lg text-center
                  ${gameState.game_over 
                    ? (gameState.winner === 'player' 
                      ? 'bg-emerald-100 text-emerald-700 border-2 border-emerald-300' 
                      : 'bg-rose-100 text-rose-700 border-2 border-rose-300')
                    : 'bg-white/90 text-slate-700 border-2 border-slate-200'
                  }
                `}
              >
                {gameState.message}
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Player Zone */}
          <div className="player-zone">
            <div className="flex flex-col items-center gap-2">
              <div className="player-hand">
                {gameState.player_hand.map((card, index) => (
                  <Card 
                    key={`player-${card.suit}-${card.rank}-${index}`}
                    suit={card.suit}
                    rank={card.rank}
                    onClick={() => playCard(card)}
                    isPlayable={canPlayCard(card)}
                    isInHand={true}
                    delay={index}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2 bg-white/80 backdrop-blur-sm px-4 py-2 rounded-full shadow-sm">
                <User className="w-5 h-5 text-violet-500" />
                <span className="font-bold text-slate-700">
                  Vous ({gameState.player_hand.length} cartes)
                </span>
              </div>
            </div>
          </div>

          {/* Game Over Overlay */}
          <AnimatePresence>
            {gameState.game_over && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-40"
              >
                <motion.div
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.5, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 25 }}
                  className="modal-glass text-center"
                  data-testid="game-over-modal"
                >
                  <h2 className={`text-3xl font-black mb-4 ${
                    gameState.winner === 'player' ? 'text-emerald-600' : 'text-rose-600'
                  }`}>
                    {gameState.winner === 'player' ? '🎉 Victoire !' : '😔 Défaite'}
                  </h2>
                  <p className="text-slate-600 mb-6">
                    {gameState.winner === 'player' 
                      ? 'Félicitations, vous avez gagné cette manche !' 
                      : 'L\'ordinateur a gagné. Retentez votre chance !'}
                  </p>
                  <motion.button
                    data-testid="play-again-btn"
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={startNewGame}
                    className="btn-playful"
                  >
                    Rejouer
                  </motion.button>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}

      {/* Loading State */}
      {!gameState && (
        <div className="flex items-center justify-center h-full">
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
            className="w-16 h-16 border-4 border-violet-200 border-t-violet-500 rounded-full"
          />
        </div>
      )}
    </div>
  );
}

export default App;
