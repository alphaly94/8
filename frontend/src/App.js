import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence, Reorder } from 'framer-motion';
import axios from 'axios';
import { Toaster, toast } from 'sonner';
import { RefreshCw, Trophy, User, Monitor, HelpCircle, X, Settings, Volume2, VolumeX, Play, Users, Calendar, Award, Crown, UserCircle } from 'lucide-react';
import Card from './components/Card';
import GameTable from './components/GameTable';
import SuitSelector from './components/SuitSelector';
import '@/App.css';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const SPECIAL_CARDS_INFO = [
  { card: "8", effect: "Joker - Choisissez la couleur", emoji: "🃏", color: "text-violet-500", key: "eight_wild" },
  { card: "10", effect: "Rejouez immédiatement", emoji: "🔄", color: "text-cyan-500", key: "ten_replay" },
  { card: "As", effect: "L'adversaire pioche 2 cartes (sauf s'il a un As)", emoji: "⬆️", color: "text-rose-500", key: "ace_draw_two" },
  { card: "7", effect: "Saute le tour du suivant", emoji: "⏭️", color: "text-amber-500", key: "seven_skip" },
  { card: "Valet", effect: "Change le sens du jeu", emoji: "↩️", color: "text-emerald-500", key: "jack_reverse" },
  { card: "2", effect: "+2 cartes cumulables", emoji: "➕", color: "text-orange-500", key: "two_cumulative" }
];

const DIFFICULTY_OPTIONS = [
  { value: "easy", label: "Facile", emoji: "😊" },
  { value: "medium", label: "Moyen", emoji: "🤔" },
  { value: "hard", label: "Difficile", emoji: "🤖" }
];

const AI_SPEED_OPTIONS = [
  { value: 500, label: "Rapide" },
  { value: 1500, label: "Normal" },
  { value: 3000, label: "Lent" }
];

// Sound effects
const useSound = () => {
  const audioContextRef = useRef(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const initAudio = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)();
    }
    return audioContextRef.current;
  }, []);

  const playTone = useCallback((frequency, duration, type = 'sine') => {
    if (!soundEnabled) return;
    try {
      const ctx = initAudio();
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      oscillator.frequency.value = frequency;
      oscillator.type = type;
      gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + duration);
    } catch (e) {}
  }, [soundEnabled, initAudio]);

  return {
    soundEnabled, setSoundEnabled,
    playCardSound: useCallback(() => playTone(800, 0.1, 'square'), [playTone]),
    playDrawSound: useCallback(() => playTone(400, 0.15, 'triangle'), [playTone]),
    playWinSound: useCallback(() => { playTone(523, 0.15); setTimeout(() => playTone(659, 0.15), 150); setTimeout(() => playTone(784, 0.3), 300); }, [playTone]),
    playLoseSound: useCallback(() => { playTone(400, 0.2); setTimeout(() => playTone(300, 0.3), 200); }, [playTone]),
    playSpecialSound: useCallback(() => { playTone(600, 0.1); setTimeout(() => playTone(900, 0.2), 100); }, [playTone])
  };
};

function App() {
  const [gameState, setGameState] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showSuitSelector, setShowSuitSelector] = useState(false);
  const [pendingCard, setPendingCard] = useState(null);
  const [scores, setScores] = useState({ player_wins: 0, opponent_wins: 0, games_played: 0 });
  const [showRules, setShowRules] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showDailyChallenge, setShowDailyChallenge] = useState(false);
  const [showMultiplayer, setShowMultiplayer] = useState(false);
  const [aiProcessing, setAiProcessing] = useState(false);
  
  // Player profile
  const [profile, setProfile] = useState(null);
  const [avatars, setAvatars] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [dailyChallenge, setDailyChallenge] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [newUsername, setNewUsername] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState('wizard');
  
  const [settings, setSettings] = useState({
    ai_difficulty: "medium",
    ai_delay_ms: 1500,
    rules: { eight_wild: true, ten_replay: true, ace_draw_two: true, seven_skip: true, jack_reverse: true, two_cumulative: true },
    tournament_mode: false,
    rounds_to_win: 3
  });

  const { soundEnabled, setSoundEnabled, playCardSound, playDrawSound, playWinSound, playLoseSound, playSpecialSound } = useSound();

  // Load profile from localStorage
  useEffect(() => {
    const savedProfileId = localStorage.getItem('player_id');
    if (savedProfileId) {
      loadProfile(savedProfileId);
    }
    loadAvatars();
  }, []);

  const loadAvatars = async () => {
    try {
      const res = await axios.get(`${API}/avatars`);
      setAvatars(res.data.avatars);
    } catch (e) {}
  };

  const loadProfile = async (playerId) => {
    try {
      const res = await axios.get(`${API}/profile/${playerId}`);
      setProfile(res.data);
    } catch (e) {
      localStorage.removeItem('player_id');
    }
  };

  const createProfile = async () => {
    if (!newUsername.trim()) {
      toast.error('Entrez un pseudo !');
      return;
    }
    try {
      const res = await axios.post(`${API}/profile/create`, { username: newUsername, avatar_id: selectedAvatar });
      setProfile(res.data);
      localStorage.setItem('player_id', res.data.id);
      toast.success(`Bienvenue ${newUsername} !`);
      setShowProfile(false);
    } catch (e) {
      toast.error('Erreur création profil');
    }
  };

  const updateAvatar = async (avatarId) => {
    if (!profile) return;
    try {
      const res = await axios.put(`${API}/profile/${profile.id}`, { avatar_id: avatarId });
      setProfile(res.data);
      toast.success('Avatar mis à jour !');
    } catch (e) {}
  };

  const loadLeaderboard = async () => {
    try {
      const res = await axios.get(`${API}/leaderboard?limit=10`);
      setLeaderboard(res.data.leaderboard);
    } catch (e) {}
  };

  const loadDailyChallenge = async () => {
    try {
      const res = await axios.get(`${API}/daily-challenge${profile ? `?player_id=${profile.id}` : ''}`);
      setDailyChallenge(res.data);
    } catch (e) {}
  };

  const startDailyChallenge = async () => {
    if (!profile) {
      toast.error('Créez un profil pour participer !');
      setShowProfile(true);
      return;
    }
    try {
      const res = await axios.post(`${API}/daily-challenge/start?player_id=${profile.id}`);
      setGameState(res.data);
      setShowDailyChallenge(false);
      toast.success('Défi quotidien lancé ! 🎯');
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Erreur');
    }
  };

  const loadRooms = async () => {
    try {
      const res = await axios.get(`${API}/rooms`);
      setRooms(res.data.rooms);
    } catch (e) {}
  };

  // AI Turn processing
  const processAiTurn = useCallback(async () => {
    if (!gameState || gameState.game_over || gameState.current_turn !== 'opponent') return;
    
    setAiProcessing(true);
    await new Promise(resolve => setTimeout(resolve, settings.ai_delay_ms));
    
    try {
      const response = await axios.post(`${API}/game/ai-turn?game_id=${gameState.id}`);
      setGameState(response.data);
      
      if (response.data.current_turn === 'opponent' && !response.data.game_over) {
        playSpecialSound();
        setTimeout(() => processAiTurn(), 500);
      } else {
        playCardSound();
      }
      
      if (response.data.game_over) {
        response.data.winner === 'player' ? playWinSound() : playLoseSound();
        fetchScores();
        if (profile) loadProfile(profile.id);
      }
    } catch (error) {
      console.error('AI turn error:', error);
    } finally {
      setAiProcessing(false);
    }
  }, [gameState, settings.ai_delay_ms, playCardSound, playSpecialSound, playWinSound, playLoseSound, profile]);

  useEffect(() => {
    if (gameState?.current_turn === 'opponent' && !gameState.game_over && !aiProcessing) {
      processAiTurn();
    }
  }, [gameState?.current_turn, gameState?.game_over, aiProcessing, processAiTurn]);

  const fetchScores = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/scores`);
      setScores(response.data);
    } catch (error) {}
  }, []);

  const startNewGame = useCallback(async () => {
    setLoading(true);
    try {
      const response = await axios.post(`${API}/game/new`, { 
        settings,
        player_id: profile?.id 
      });
      setGameState(response.data);
      toast.success(settings.tournament_mode ? `Tournoi ! Best of ${settings.rounds_to_win}` : 'Nouvelle partie !');
      fetchScores();
    } catch (error) {
      toast.error('Erreur');
    } finally {
      setLoading(false);
    }
  }, [fetchScores, settings, profile]);

  const nextRound = useCallback(async () => {
    if (!gameState) return;
    setLoading(true);
    try {
      const response = await axios.post(`${API}/game/next-round?game_id=${gameState.id}`);
      setGameState(response.data);
      toast.success(`Manche ${response.data.tournament_round} !`);
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Erreur');
    } finally {
      setLoading(false);
    }
  }, [gameState]);

  const playCard = useCallback(async (card, chosenSuit = null) => {
    if (!gameState || gameState.game_over || aiProcessing) return;
    
    if (card.rank === '8' && !chosenSuit && settings.rules.eight_wild) {
      setPendingCard(card);
      setShowSuitSelector(true);
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(`${API}/game/play`, {
        game_id: gameState.id,
        card: card,
        chosen_suit: chosenSuit,
        player_id: profile?.id
      });
      setGameState(response.data);
      
      ['8', '10', 'A', '7', 'J', '2'].includes(card.rank) ? playSpecialSound() : playCardSound();
      
      if (response.data.game_over) {
        response.data.winner === 'player' ? playWinSound() : playLoseSound();
        fetchScores();
        if (profile) loadProfile(profile.id);
      }
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Coup invalide');
    } finally {
      setLoading(false);
      setPendingCard(null);
      setShowSuitSelector(false);
    }
  }, [gameState, aiProcessing, settings.rules.eight_wild, fetchScores, playCardSound, playSpecialSound, playWinSound, playLoseSound, profile]);

  const handleSuitSelect = useCallback((suit) => {
    if (pendingCard) playCard(pendingCard, suit);
  }, [pendingCard, playCard]);

  const drawCard = useCallback(async () => {
    if (!gameState || gameState.game_over || loading || aiProcessing) return;

    setLoading(true);
    try {
      const response = await axios.post(`${API}/game/draw`, {
        game_id: gameState.id,
        force_draw: true,
        player_id: profile?.id
      });
      setGameState(response.data);
      playDrawSound();
      
      if (response.data.game_over) {
        response.data.winner === 'player' ? playWinSound() : playLoseSound();
        fetchScores();
      }
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Impossible de piocher');
    } finally {
      setLoading(false);
    }
  }, [gameState, loading, aiProcessing, fetchScores, playDrawSound, playWinSound, playLoseSound, profile]);

  const reorderCards = useCallback(async (newOrder) => {
    if (!gameState) return;
    setGameState(prev => ({ ...prev, player_hand: newOrder }));
    try {
      await axios.post(`${API}/game/reorder`, { game_id: gameState.id, new_order: newOrder });
    } catch (error) {}
  }, [gameState]);

  const canPlayCard = useCallback((card) => {
    if (!gameState || gameState.game_over || gameState.current_turn !== 'player' || aiProcessing) return false;
    const topCard = gameState.top_card;
    const pendingDraw = gameState.pending_draw_two || 0;
    if (pendingDraw > 0 && settings.rules.two_cumulative) return card.rank === '2';
    if (card.rank === '8' && settings.rules.eight_wild) return true;
    if (card.suit === gameState.current_suit) return true;
    if (card.rank === topCard.rank) return true;
    return false;
  }, [gameState, aiProcessing, settings.rules]);

  const isPlayerTurn = useCallback(() => {
    return gameState && !gameState.game_over && gameState.current_turn === 'player' && !aiProcessing;
  }, [gameState, aiProcessing]);

  const toggleRule = (key) => setSettings(prev => ({ ...prev, rules: { ...prev.rules, [key]: !prev.rules[key] } }));

  useEffect(() => { startNewGame(); }, []);

  const getAvatarEmoji = (avatarId) => avatars.find(a => a.id === avatarId)?.emoji || '👤';

  return (
    <div className="game-container">
      <Toaster position="top-center" richColors toastOptions={{ style: { fontFamily: 'Nunito, sans-serif', fontWeight: 700 } }} />

      <SuitSelector isOpen={showSuitSelector} onSelect={handleSuitSelect} onClose={() => { setShowSuitSelector(false); setPendingCard(null); }} />

      {/* Profile Modal */}
      <AnimatePresence>
        {showProfile && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50" onClick={() => setShowProfile(false)} />
            <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 modal-glass max-w-md w-full mx-4">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-black text-slate-800">{profile ? 'Mon Profil' : 'Créer un Profil'}</h2>
                <button onClick={() => setShowProfile(false)} className="p-2 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
              </div>
              
              {profile ? (
                <div className="space-y-4">
                  <div className="text-center">
                    <div className="text-6xl mb-2">{getAvatarEmoji(profile.avatar_id)}</div>
                    <h3 className="text-xl font-black">{profile.username}</h3>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="bg-emerald-50 p-3 rounded-xl"><div className="text-2xl font-black text-emerald-600">{profile.wins}</div><div className="text-xs text-slate-500">Victoires</div></div>
                    <div className="bg-rose-50 p-3 rounded-xl"><div className="text-2xl font-black text-rose-600">{profile.losses}</div><div className="text-xs text-slate-500">Défaites</div></div>
                    <div className="bg-amber-50 p-3 rounded-xl"><div className="text-2xl font-black text-amber-600">{profile.best_streak}</div><div className="text-xs text-slate-500">Meilleure série</div></div>
                  </div>
                  <div className="bg-violet-50 p-3 rounded-xl text-center">
                    <div className="text-lg font-black text-violet-600">🏆 {profile.tournaments_won} tournois gagnés</div>
                    <div className="text-sm text-slate-500">🎯 {profile.daily_challenges_completed} défis complétés</div>
                  </div>
                  <div>
                    <h4 className="font-bold mb-2">Changer d'avatar</h4>
                    <div className="grid grid-cols-6 gap-2">
                      {avatars.map(a => (
                        <button key={a.id} onClick={() => updateAvatar(a.id)} className={`text-2xl p-2 rounded-lg transition-all ${profile.avatar_id === a.id ? 'bg-violet-100 ring-2 ring-violet-500' : 'hover:bg-slate-100'}`}>{a.emoji}</button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <input type="text" placeholder="Votre pseudo..." value={newUsername} onChange={(e) => setNewUsername(e.target.value)} className="w-full px-4 py-3 border-2 border-slate-200 rounded-xl focus:border-violet-500 outline-none font-bold" />
                  <div>
                    <h4 className="font-bold mb-2">Choisissez votre avatar</h4>
                    <div className="grid grid-cols-6 gap-2">
                      {avatars.map(a => (
                        <button key={a.id} onClick={() => setSelectedAvatar(a.id)} className={`text-2xl p-2 rounded-lg transition-all ${selectedAvatar === a.id ? 'bg-violet-100 ring-2 ring-violet-500' : 'hover:bg-slate-100'}`}>{a.emoji}</button>
                      ))}
                    </div>
                  </div>
                  <button onClick={createProfile} className="w-full btn-playful">Créer mon profil</button>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Leaderboard Modal */}
      <AnimatePresence>
        {showLeaderboard && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50" onClick={() => setShowLeaderboard(false)} />
            <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 modal-glass max-w-md w-full mx-4">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-black text-slate-800">🏆 Classement</h2>
                <button onClick={() => setShowLeaderboard(false)} className="p-2 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
              </div>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {leaderboard.length === 0 ? (
                  <p className="text-center text-slate-500">Aucun joueur pour le moment</p>
                ) : (
                  leaderboard.map((player, i) => (
                    <div key={player.id} className={`flex items-center gap-3 p-3 rounded-xl ${i === 0 ? 'bg-amber-100' : i === 1 ? 'bg-slate-100' : i === 2 ? 'bg-orange-100' : 'bg-white'}`}>
                      <span className="text-xl font-black w-8">{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`}</span>
                      <span className="text-2xl">{getAvatarEmoji(player.avatar_id)}</span>
                      <span className="flex-1 font-bold">{player.username}</span>
                      <span className="text-emerald-600 font-black">{player.wins} V</span>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Daily Challenge Modal */}
      <AnimatePresence>
        {showDailyChallenge && dailyChallenge && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50" onClick={() => setShowDailyChallenge(false)} />
            <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 modal-glass max-w-md w-full mx-4">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-black text-slate-800">📅 Défi du Jour</h2>
                <button onClick={() => setShowDailyChallenge(false)} className="p-2 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
              </div>
              <div className="text-center space-y-4">
                <div className="text-4xl">{dailyChallenge.name.split(' ')[0]}</div>
                <h3 className="text-xl font-black">{dailyChallenge.name}</h3>
                <p className="text-slate-600">{dailyChallenge.description}</p>
                <div className="bg-amber-50 p-4 rounded-xl">
                  <span className="text-amber-600 font-black">🎁 Récompense: {dailyChallenge.reward_points} points</span>
                </div>
                {dailyChallenge.completed ? (
                  <div className="bg-emerald-100 p-4 rounded-xl text-emerald-700 font-bold">✅ Défi complété aujourd'hui !</div>
                ) : (
                  <button onClick={startDailyChallenge} className="w-full btn-playful">Relever le défi !</button>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Settings Modal */}
      <AnimatePresence>
        {showSettings && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50" onClick={() => setShowSettings(false)} />
            <motion.div data-testid="settings-modal" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 modal-glass max-w-lg w-full mx-4 max-h-[80vh] overflow-y-auto">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-black text-slate-800">Paramètres</h2>
                <button onClick={() => setShowSettings(false)} className="p-2 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
              </div>

              <div className="mb-6">
                <h3 className="font-bold text-slate-700 mb-3">Niveau de l'IA</h3>
                <div className="flex gap-2">
                  {DIFFICULTY_OPTIONS.map(opt => (
                    <button key={opt.value} onClick={() => setSettings(p => ({ ...p, ai_difficulty: opt.value }))} className={`flex-1 py-3 px-4 rounded-xl font-bold transition-all ${settings.ai_difficulty === opt.value ? 'bg-violet-500 text-white shadow-lg' : 'bg-white border-2 border-slate-200 hover:border-violet-300'}`}>
                      <span className="text-xl">{opt.emoji}</span>
                      <span className="block text-sm mt-1">{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="mb-6">
                <h3 className="font-bold text-slate-700 mb-3">Vitesse de l'IA</h3>
                <div className="flex gap-2">
                  {AI_SPEED_OPTIONS.map(opt => (
                    <button key={opt.value} onClick={() => setSettings(p => ({ ...p, ai_delay_ms: opt.value }))} className={`flex-1 py-2 px-4 rounded-xl font-bold transition-all ${settings.ai_delay_ms === opt.value ? 'bg-cyan-500 text-white' : 'bg-white border-2 border-slate-200 hover:border-cyan-300'}`}>{opt.label}</button>
                  ))}
                </div>
              </div>

              <div className="mb-6">
                <h3 className="font-bold text-slate-700 mb-3">Mode Tournoi</h3>
                <div className="flex items-center gap-4">
                  <button onClick={() => setSettings(p => ({ ...p, tournament_mode: !p.tournament_mode }))} className={`px-6 py-3 rounded-xl font-bold transition-all ${settings.tournament_mode ? 'bg-amber-500 text-white' : 'bg-white border-2 border-slate-200'}`}>{settings.tournament_mode ? '🏆 Activé' : 'Désactivé'}</button>
                  {settings.tournament_mode && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-600">Manches:</span>
                      {[2, 3, 5].map(n => (
                        <button key={n} onClick={() => setSettings(p => ({ ...p, rounds_to_win: n }))} className={`w-10 h-10 rounded-lg font-bold ${settings.rounds_to_win === n ? 'bg-amber-500 text-white' : 'bg-white border-2 border-slate-200'}`}>{n}</button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="mb-6">
                <h3 className="font-bold text-slate-700 mb-3">Règles Spéciales</h3>
                <div className="space-y-2">
                  {SPECIAL_CARDS_INFO.map(rule => (
                    <button key={rule.key} onClick={() => toggleRule(rule.key)} className={`w-full flex items-center gap-3 p-3 rounded-xl transition-all ${settings.rules[rule.key] ? 'bg-white border-2 border-emerald-300' : 'bg-slate-100 border-2 border-transparent opacity-60'}`}>
                      <span className="text-xl">{rule.emoji}</span>
                      <span className={`font-bold ${rule.color}`}>{rule.card}</span>
                      <span className="text-sm text-slate-600 flex-1 text-left">{rule.effect}</span>
                      <span className={`text-sm font-bold ${settings.rules[rule.key] ? 'text-emerald-500' : 'text-slate-400'}`}>{settings.rules[rule.key] ? '✓' : '✗'}</span>
                    </button>
                  ))}
                </div>
              </div>

              <button onClick={() => { setShowSettings(false); startNewGame(); }} className="w-full btn-playful">Appliquer et Nouvelle Partie</button>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Rules Modal */}
      <AnimatePresence>
        {showRules && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50" onClick={() => setShowRules(false)} />
            <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 modal-glass max-w-md w-full mx-4">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-2xl font-black text-slate-800">Règles Actives</h2>
                <button onClick={() => setShowRules(false)} className="p-2 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
              </div>
              <div className="space-y-3">
                {SPECIAL_CARDS_INFO.filter(r => settings.rules[r.key]).map(rule => (
                  <div key={rule.card} className="flex items-center gap-3 p-3 bg-white rounded-xl border border-slate-100">
                    <span className="text-2xl">{rule.emoji}</span>
                    <div><span className={`font-black ${rule.color}`}>{rule.card}</span><p className="text-sm text-slate-600">{rule.effect}</p></div>
                  </div>
                ))}
                <div className="p-3 bg-violet-50 rounded-xl border border-violet-200"><p className="text-sm text-violet-700 font-medium">💡 Glissez vos cartes pour les réorganiser !</p></div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* HUD */}
      <div className="hud-layer">
        {profile && (
          <div className="score-pill bg-violet-50 border-violet-200 cursor-pointer" onClick={() => setShowProfile(true)}>
            <span className="text-xl">{getAvatarEmoji(profile.avatar_id)}</span>
            <span className="text-violet-700 font-bold">{profile.username}</span>
          </div>
        )}
        {!profile && (
          <button onClick={() => setShowProfile(true)} className="score-pill cursor-pointer hover:bg-violet-50">
            <UserCircle className="w-4 h-4 text-violet-500" />
            <span>Créer profil</span>
          </button>
        )}
        {gameState?.settings?.tournament_mode && (
          <div className="score-pill bg-amber-50 border-amber-200">
            <Trophy className="w-4 h-4 text-amber-500" />
            <span className="text-amber-700">{gameState.tournament_player_wins} - {gameState.tournament_opponent_wins}</span>
          </div>
        )}
        <div className="score-pill"><Trophy className="w-4 h-4 text-amber-500" /><span>V: {scores.player_wins}</span></div>
        <button onClick={() => { loadLeaderboard(); setShowLeaderboard(true); }} className="score-pill cursor-pointer hover:bg-violet-50"><Crown className="w-4 h-4 text-amber-500" /><span>Classement</span></button>
        <button onClick={() => { loadDailyChallenge(); setShowDailyChallenge(true); }} className="score-pill cursor-pointer hover:bg-violet-50"><Calendar className="w-4 h-4 text-rose-500" /><span>Défi</span></button>
        <button onClick={() => setSoundEnabled(!soundEnabled)} className="score-pill cursor-pointer hover:bg-violet-50">{soundEnabled ? <Volume2 className="w-4 h-4 text-violet-500" /> : <VolumeX className="w-4 h-4 text-slate-400" />}</button>
        <button onClick={() => setShowSettings(true)} className="score-pill cursor-pointer hover:bg-violet-50"><Settings className="w-4 h-4 text-violet-500" /><span>Paramètres</span></button>
        <button onClick={() => setShowRules(true)} className="score-pill cursor-pointer hover:bg-violet-50"><HelpCircle className="w-4 h-4 text-violet-500" /><span>Règles</span></button>
        <button onClick={startNewGame} disabled={loading} className="score-pill cursor-pointer hover:bg-violet-50"><RefreshCw className={`w-4 h-4 text-violet-500 ${loading ? 'animate-spin' : ''}`} /><span>Nouvelle partie</span></button>
      </div>

      {/* Title */}
      <div className="absolute top-4 left-4 z-40">
        <h1 className="game-title">8 Américain</h1>
        {gameState?.settings?.tournament_mode && <p className="text-sm font-bold text-amber-600">🏆 Tournoi - Manche {gameState.tournament_round}</p>}
        {gameState?.is_daily_challenge && <p className="text-sm font-bold text-rose-600">🎯 Défi du Jour</p>}
      </div>

      {gameState && (
        <>
          {/* Opponent Zone */}
          <div className="opponent-zone">
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-center gap-2 bg-white/80 backdrop-blur-sm px-4 py-2 rounded-full shadow-sm">
                <Monitor className="w-5 h-5 text-slate-600" />
                <span className="font-bold text-slate-700">Ordinateur ({gameState.opponent_hand_count} cartes)</span>
                {aiProcessing && <motion.span animate={{ opacity: [1, 0.5, 1] }} transition={{ repeat: Infinity, duration: 1 }} className="text-violet-500">🤔</motion.span>}
              </div>
              <div className="opponent-hand">{Array.from({ length: gameState.opponent_hand_count }).map((_, index) => (<Card key={`opponent-${index}`} isFaceDown={true} delay={index} />))}</div>
            </div>
          </div>

          {/* Play Zone */}
          <div className="play-zone">
            <GameTable topCard={gameState.top_card} currentSuit={gameState.current_suit} deckCount={gameState.deck_count} onDrawCard={drawCard} canDraw={isPlayerTurn()} pendingDrawTwo={gameState.pending_draw_two} />
          </div>

          {/* Message Bar */}
          <AnimatePresence mode="wait">
            <motion.div key={gameState.message} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="message-bar">
              <div data-testid="game-message" className={`px-6 py-3 rounded-full font-bold text-sm md:text-base backdrop-blur-sm shadow-lg max-w-lg text-center ${gameState.game_over ? (gameState.winner === 'player' ? 'bg-emerald-100 text-emerald-700 border-2 border-emerald-300' : 'bg-rose-100 text-rose-700 border-2 border-rose-300') : 'bg-white/90 text-slate-700 border-2 border-slate-200'}`}>{gameState.message}</div>
            </motion.div>
          </AnimatePresence>

          {/* Player Zone */}
          <div className="player-zone">
            <div className="flex flex-col items-center gap-2">
              <Reorder.Group axis="x" values={gameState.player_hand} onReorder={reorderCards} className="player-hand flex">
                {gameState.player_hand.map((card, index) => (
                  <Reorder.Item key={`${card.suit}-${card.rank}`} value={card} className="cursor-grab active:cursor-grabbing">
                    <Card suit={card.suit} rank={card.rank} onClick={() => playCard(card)} isPlayable={canPlayCard(card)} isInHand={true} delay={0} />
                  </Reorder.Item>
                ))}
              </Reorder.Group>
              <div className="flex items-center gap-2 bg-white/80 backdrop-blur-sm px-4 py-2 rounded-full shadow-sm">
                {profile && <span className="text-xl">{getAvatarEmoji(profile.avatar_id)}</span>}
                <User className="w-5 h-5 text-violet-500" />
                <span className="font-bold text-slate-700">{profile?.username || 'Vous'} ({gameState.player_hand.length} cartes)</span>
              </div>
            </div>
          </div>

          {/* Game Over */}
          <AnimatePresence>
            {gameState.game_over && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-40">
                <motion.div initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} className="modal-glass text-center" data-testid="game-over-modal">
                  {gameState.tournament_over ? (
                    <>
                      <h2 className={`text-3xl font-black mb-4 ${gameState.tournament_player_wins > gameState.tournament_opponent_wins ? 'text-amber-500' : 'text-slate-600'}`}>{gameState.tournament_player_wins > gameState.tournament_opponent_wins ? '🏆 Champion !' : '😔 Tournoi Perdu'}</h2>
                      <p className="text-2xl font-bold text-slate-700 mb-6">{gameState.tournament_player_wins} - {gameState.tournament_opponent_wins}</p>
                    </>
                  ) : (
                    <>
                      <h2 className={`text-3xl font-black mb-4 ${gameState.winner === 'player' ? 'text-emerald-600' : 'text-rose-600'}`}>{gameState.winner === 'player' ? '🎉 Victoire !' : '😔 Défaite'}</h2>
                      {gameState.settings?.tournament_mode && <p className="text-xl font-bold text-slate-600 mb-4">Score: {gameState.tournament_player_wins} - {gameState.tournament_opponent_wins}</p>}
                    </>
                  )}
                  <div className="flex gap-3 justify-center">
                    {gameState.settings?.tournament_mode && !gameState.tournament_over ? (
                      <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} onClick={nextRound} className="btn-playful"><Play className="w-5 h-5 inline mr-2" />Manche Suivante</motion.button>
                    ) : (
                      <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} onClick={startNewGame} className="btn-playful">{gameState.tournament_over ? 'Nouveau Tournoi' : 'Rejouer'}</motion.button>
                    )}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}

      {!gameState && (
        <div className="flex items-center justify-center h-full">
          <motion.div animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }} className="w-16 h-16 border-4 border-violet-200 border-t-violet-500 rounded-full" />
        </div>
      )}
    </div>
  );
}

export default App;
