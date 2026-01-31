import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence, Reorder } from 'framer-motion';
import axios from 'axios';
import { Toaster, toast } from 'sonner';
import { RefreshCw, Trophy, User, Monitor, HelpCircle, X, Settings, Volume2, VolumeX, Play, Users, Calendar, Crown, UserCircle, Menu, Plus, LogIn, Clock } from 'lucide-react';
import Card from './components/Card';
import GameTable from './components/GameTable';
import SuitSelector from './components/SuitSelector';
import '@/App.css';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;
const WS_URL = BACKEND_URL.replace('https://', 'wss://').replace('http://', 'ws://');

const TURN_TIME_LIMIT = 20; // seconds

const SPECIAL_CARDS_INFO = [
  { card: "8", effect: "Joker - Choisissez la couleur", emoji: "🃏", color: "text-violet-500", key: "eight_wild" },
  { card: "10", effect: "Rejouez immédiatement", emoji: "🔄", color: "text-cyan-500", key: "ten_replay" },
  { card: "As", effect: "L'adversaire pioche 2 cartes", emoji: "⬆️", color: "text-rose-500", key: "ace_draw_two" },
  { card: "7", effect: "Saute le tour", emoji: "⏭️", color: "text-amber-500", key: "seven_skip" },
  { card: "Valet", effect: "Change le sens", emoji: "↩️", color: "text-emerald-500", key: "jack_reverse" },
  { card: "2", effect: "+2 cumulables", emoji: "➕", color: "text-orange-500", key: "two_cumulative" }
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
    playSpecialSound: useCallback(() => { playTone(600, 0.1); setTimeout(() => playTone(900, 0.2), 100); }, [playTone]),
    playTickSound: useCallback(() => playTone(1000, 0.05, 'square'), [playTone])
  };
};

function App() {
  const [gameState, setGameState] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showSuitSelector, setShowSuitSelector] = useState(false);
  const [pendingCard, setPendingCard] = useState(null);
  const [scores, setScores] = useState({ player_wins: 0, opponent_wins: 0 });
  
  // Timer
  const [turnTimer, setTurnTimer] = useState(TURN_TIME_LIMIT);
  const timerIntervalRef = useRef(null);
  
  // Modals
  const [showMenu, setShowMenu] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showDailyChallenge, setShowDailyChallenge] = useState(false);
  const [showMultiplayer, setShowMultiplayer] = useState(false);
  const [aiProcessing, setAiProcessing] = useState(false);
  
  // Multiplayer WebSocket
  const wsRef = useRef(null);
  const [wsConnected, setWsConnected] = useState(false);
  
  // Player & data
  const [profile, setProfile] = useState(null);
  const [avatars, setAvatars] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [dailyChallenge, setDailyChallenge] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [newUsername, setNewUsername] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState('wizard');
  const [newRoomName, setNewRoomName] = useState('');
  const [currentRoom, setCurrentRoom] = useState(null);
  
  const [settings, setSettings] = useState({
    ai_difficulty: "medium",
    ai_delay_ms: 1500,
    rules: { eight_wild: true, ten_replay: true, ace_draw_two: true, seven_skip: true, jack_reverse: true, two_cumulative: true },
    tournament_mode: false,
    rounds_to_win: 3
  });

  const { soundEnabled, setSoundEnabled, playCardSound, playDrawSound, playWinSound, playLoseSound, playSpecialSound, playTickSound } = useSound();

  // Turn Timer - Auto draw when time runs out
  useEffect(() => {
    if (gameState && !gameState.game_over && gameState.current_turn === 'player' && !aiProcessing) {
      // Reset timer when it's player's turn
      setTurnTimer(TURN_TIME_LIMIT);
      
      // Clear any existing interval
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
      
      // Start countdown
      timerIntervalRef.current = setInterval(() => {
        setTurnTimer(prev => {
          if (prev <= 1) {
            // Time's up - auto draw
            clearInterval(timerIntervalRef.current);
            handleAutoDrawCard();
            return 0;
          }
          // Play tick sound in last 5 seconds
          if (prev <= 6 && prev > 1) {
            playTickSound();
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      // Clear timer when not player's turn
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
      setTurnTimer(TURN_TIME_LIMIT);
    }
    
    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
    };
  }, [gameState?.current_turn, gameState?.game_over, aiProcessing]);

  const handleAutoDrawCard = async () => {
    if (!gameState || gameState.game_over) return;
    toast.warning('⏰ Temps écoulé ! Pioche automatique.');
    await drawCard();
  };

  // WebSocket connection for multiplayer
  const connectWebSocket = useCallback((roomId) => {
    if (!profile) return;
    
    const ws = new WebSocket(`${WS_URL}/ws/${roomId}/${profile.id}`);
    
    ws.onopen = () => {
      setWsConnected(true);
      console.log('WebSocket connected');
    };
    
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'game_update') {
        setGameState(data.game);
      } else if (data.type === 'player_joined') {
        toast.success(`${data.username} a rejoint la partie !`);
      } else if (data.type === 'card_played') {
        playCardSound();
        setGameState(data.game);
      } else if (data.type === 'card_drawn') {
        playDrawSound();
        setGameState(data.game);
      }
    };
    
    ws.onclose = () => {
      setWsConnected(false);
      console.log('WebSocket disconnected');
    };
    
    wsRef.current = ws;
  }, [profile, playCardSound, playDrawSound]);

  const disconnectWebSocket = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setWsConnected(false);
    setCurrentRoom(null);
  };

  // Load profile
  useEffect(() => {
    const savedProfileId = localStorage.getItem('player_id');
    if (savedProfileId) loadProfile(savedProfileId);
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
    if (!newUsername.trim()) { toast.error('Entrez un pseudo !'); return; }
    try {
      const res = await axios.post(`${API}/profile/create`, { username: newUsername, avatar_id: selectedAvatar });
      setProfile(res.data);
      localStorage.setItem('player_id', res.data.id);
      toast.success(`Bienvenue ${newUsername} !`);
      setShowProfile(false);
    } catch (e) { toast.error('Erreur création profil'); }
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
    if (!profile) { toast.error('Créez un profil !'); setShowDailyChallenge(false); setShowProfile(true); return; }
    try {
      const res = await axios.post(`${API}/daily-challenge/start?player_id=${profile.id}`);
      setGameState(res.data);
      setShowDailyChallenge(false);
      setShowMenu(false);
      toast.success('Défi lancé ! 🎯');
    } catch (e) { toast.error(e.response?.data?.detail || 'Erreur'); }
  };

  const loadRooms = async () => {
    try {
      const res = await axios.get(`${API}/rooms`);
      setRooms(res.data.rooms);
    } catch (e) {}
  };

  const createRoom = async () => {
    if (!profile) { toast.error('Créez un profil !'); setShowMultiplayer(false); setShowProfile(true); return; }
    if (!newRoomName.trim()) { toast.error('Entrez un nom !'); return; }
    try {
      const res = await axios.post(`${API}/rooms/create`, { name: newRoomName, host_id: profile.id, settings });
      setCurrentRoom(res.data);
      connectWebSocket(res.data.id);
      toast.success(`Salon créé ! En attente...`);
      setNewRoomName('');
      loadRooms();
    } catch (e) { toast.error('Erreur'); }
  };

  const joinRoom = async (roomId) => {
    if (!profile) { toast.error('Créez un profil !'); setShowMultiplayer(false); setShowProfile(true); return; }
    try {
      const res = await axios.post(`${API}/rooms/join`, { room_id: roomId, player_id: profile.id });
      setGameState(res.data.game);
      setCurrentRoom(res.data.room);
      connectWebSocket(roomId);
      setShowMultiplayer(false);
      setShowMenu(false);
      toast.success('Partie lancée !');
    } catch (e) { toast.error(e.response?.data?.detail || 'Erreur'); }
  };

  // AI Turn
  const processAiTurn = useCallback(async () => {
    if (!gameState || gameState.game_over || gameState.current_turn !== 'opponent' || gameState.is_multiplayer) return;
    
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
    } catch (error) {}
    finally { setAiProcessing(false); }
  }, [gameState, settings.ai_delay_ms, playCardSound, playSpecialSound, playWinSound, playLoseSound, profile]);

  useEffect(() => {
    if (gameState?.current_turn === 'opponent' && !gameState.game_over && !aiProcessing && !gameState.is_multiplayer) {
      processAiTurn();
    }
  }, [gameState?.current_turn, gameState?.game_over, aiProcessing, processAiTurn, gameState?.is_multiplayer]);

  const fetchScores = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/scores`);
      setScores(response.data);
    } catch (error) {}
  }, []);

  const startNewGame = useCallback(async () => {
    setLoading(true);
    disconnectWebSocket();
    try {
      const response = await axios.post(`${API}/game/new`, { settings, player_id: profile?.id });
      setGameState(response.data);
      setShowMenu(false);
      toast.success(settings.tournament_mode ? `Tournoi ! Best of ${settings.rounds_to_win}` : 'Nouvelle partie !');
      fetchScores();
    } catch (error) { toast.error('Erreur'); }
    finally { setLoading(false); }
  }, [fetchScores, settings, profile]);

  const nextRound = useCallback(async () => {
    if (!gameState) return;
    setLoading(true);
    try {
      const response = await axios.post(`${API}/game/next-round?game_id=${gameState.id}`);
      setGameState(response.data);
      toast.success(`Manche ${response.data.tournament_round} !`);
    } catch (error) { toast.error(error.response?.data?.detail || 'Erreur'); }
    finally { setLoading(false); }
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
      const response = await axios.post(`${API}/game/play`, { game_id: gameState.id, card, chosen_suit: chosenSuit, player_id: profile?.id });
      setGameState(response.data);
      
      // Send to WebSocket if multiplayer
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'card_played', card, game: response.data }));
      }
      
      ['8', '10', 'A', '7', 'J', '2'].includes(card.rank) ? playSpecialSound() : playCardSound();
      
      if (response.data.game_over) {
        response.data.winner === 'player' ? playWinSound() : playLoseSound();
        fetchScores();
        if (profile) loadProfile(profile.id);
      }
    } catch (error) { toast.error(error.response?.data?.detail || 'Coup invalide'); }
    finally { setLoading(false); setPendingCard(null); setShowSuitSelector(false); }
  }, [gameState, aiProcessing, settings.rules.eight_wild, fetchScores, playCardSound, playSpecialSound, playWinSound, playLoseSound, profile]);

  const handleSuitSelect = useCallback((suit) => { if (pendingCard) playCard(pendingCard, suit); }, [pendingCard, playCard]);

  const drawCard = useCallback(async () => {
    if (!gameState || gameState.game_over || loading || aiProcessing) return;
    setLoading(true);
    try {
      const response = await axios.post(`${API}/game/draw`, { game_id: gameState.id, force_draw: true, player_id: profile?.id });
      setGameState(response.data);
      
      // Send to WebSocket if multiplayer
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'card_drawn', game: response.data }));
      }
      
      playDrawSound();
      if (response.data.game_over) {
        response.data.winner === 'player' ? playWinSound() : playLoseSound();
        fetchScores();
      }
    } catch (error) { toast.error(error.response?.data?.detail || 'Impossible de piocher'); }
    finally { setLoading(false); }
  }, [gameState, loading, aiProcessing, fetchScores, playDrawSound, playWinSound, playLoseSound, profile]);

  const reorderCards = useCallback(async (newOrder) => {
    if (!gameState) return;
    setGameState(prev => ({ ...prev, player_hand: newOrder }));
    try { await axios.post(`${API}/game/reorder`, { game_id: gameState.id, new_order: newOrder }); } catch (error) {}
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

  const isPlayerTurn = useCallback(() => gameState && !gameState.game_over && gameState.current_turn === 'player' && !aiProcessing, [gameState, aiProcessing]);
  const toggleRule = (key) => setSettings(prev => ({ ...prev, rules: { ...prev.rules, [key]: !prev.rules[key] } }));
  const getAvatarEmoji = (avatarId) => avatars.find(a => a.id === avatarId)?.emoji || '👤';

  useEffect(() => { startNewGame(); }, []);

  const closeAllModals = () => {
    setShowMenu(false);
    setShowRules(false);
    setShowSettings(false);
    setShowProfile(false);
    setShowLeaderboard(false);
    setShowDailyChallenge(false);
    setShowMultiplayer(false);
  };

  // Timer color based on remaining time
  const getTimerColor = () => {
    if (turnTimer <= 5) return 'text-rose-500';
    if (turnTimer <= 10) return 'text-amber-500';
    return 'text-emerald-500';
  };

  return (
    <div className="game-container">
      <Toaster position="top-center" richColors toastOptions={{ style: { fontFamily: 'Nunito, sans-serif', fontWeight: 700 } }} />
      <SuitSelector isOpen={showSuitSelector} onSelect={handleSuitSelect} onClose={() => { setShowSuitSelector(false); setPendingCard(null); }} />

      {/* Main Menu Modal - CENTERED */}
      <AnimatePresence>
        {showMenu && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              className="absolute inset-0 bg-black/50 backdrop-blur-sm" 
              onClick={() => setShowMenu(false)} 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.9, y: 20 }} 
              className="relative modal-glass w-80 z-10"
            >
              <h2 className="text-2xl font-black text-center mb-6 text-slate-800">Menu</h2>
              
              <div className="space-y-3">
                <button onClick={() => { closeAllModals(); startNewGame(); }} className="w-full flex items-center gap-3 p-4 bg-violet-500 text-white rounded-xl font-bold hover:bg-violet-600 transition-all">
                  <RefreshCw className="w-5 h-5" /> Nouvelle Partie
                </button>
                
                <button onClick={() => { closeAllModals(); setShowMultiplayer(true); loadRooms(); }} className="w-full flex items-center gap-3 p-4 bg-cyan-500 text-white rounded-xl font-bold hover:bg-cyan-600 transition-all">
                  <Users className="w-5 h-5" /> Multijoueur
                </button>
                
                <button onClick={() => { closeAllModals(); setShowDailyChallenge(true); loadDailyChallenge(); }} className="w-full flex items-center gap-3 p-4 bg-rose-500 text-white rounded-xl font-bold hover:bg-rose-600 transition-all">
                  <Calendar className="w-5 h-5" /> Défi du Jour
                </button>
                
                <button onClick={() => { closeAllModals(); setShowLeaderboard(true); loadLeaderboard(); }} className="w-full flex items-center gap-3 p-4 bg-amber-500 text-white rounded-xl font-bold hover:bg-amber-600 transition-all">
                  <Crown className="w-5 h-5" /> Classement
                </button>
                
                <button onClick={() => { closeAllModals(); setShowProfile(true); }} className="w-full flex items-center gap-3 p-4 bg-white border-2 border-slate-200 rounded-xl font-bold hover:border-violet-300 transition-all">
                  <UserCircle className="w-5 h-5 text-violet-500" /> {profile ? 'Mon Profil' : 'Créer Profil'}
                </button>
                
                <button onClick={() => { closeAllModals(); setShowSettings(true); }} className="w-full flex items-center gap-3 p-4 bg-white border-2 border-slate-200 rounded-xl font-bold hover:border-violet-300 transition-all">
                  <Settings className="w-5 h-5 text-slate-500" /> Paramètres
                </button>
                
                <button onClick={() => { closeAllModals(); setShowRules(true); }} className="w-full flex items-center gap-3 p-4 bg-white border-2 border-slate-200 rounded-xl font-bold hover:border-violet-300 transition-all">
                  <HelpCircle className="w-5 h-5 text-slate-500" /> Règles
                </button>
                
                <button onClick={() => setSoundEnabled(!soundEnabled)} className="w-full flex items-center gap-3 p-4 bg-white border-2 border-slate-200 rounded-xl font-bold hover:border-violet-300 transition-all">
                  {soundEnabled ? <Volume2 className="w-5 h-5 text-violet-500" /> : <VolumeX className="w-5 h-5 text-slate-400" />}
                  Son: {soundEnabled ? 'Activé' : 'Désactivé'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Multiplayer Modal - CENTERED */}
      <AnimatePresence>
        {showMultiplayer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowMultiplayer(false)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="relative modal-glass w-96 max-h-[80vh] overflow-y-auto z-10">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-black text-slate-800">👥 Multijoueur</h2>
                <button onClick={() => setShowMultiplayer(false)} className="p-2 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
              </div>
              
              {currentRoom ? (
                <div className="text-center space-y-4">
                  <div className="text-4xl">⏳</div>
                  <h3 className="font-bold text-lg">Salon: {currentRoom.name}</h3>
                  <p className="text-slate-500">En attente d'un adversaire...</p>
                  <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm ${wsConnected ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    <span className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-500' : 'bg-slate-400'}`}></span>
                    {wsConnected ? 'Connecté' : 'Connexion...'}
                  </div>
                  <button onClick={() => { disconnectWebSocket(); setCurrentRoom(null); }} className="w-full p-3 bg-slate-100 rounded-xl font-bold hover:bg-slate-200">Annuler</button>
                </div>
              ) : (
                <>
                  <div className="mb-6 p-4 bg-cyan-50 rounded-xl">
                    <h3 className="font-bold text-cyan-700 mb-3">Créer un salon</h3>
                    <div className="flex gap-2">
                      <input type="text" placeholder="Nom du salon..." value={newRoomName} onChange={(e) => setNewRoomName(e.target.value)} className="flex-1 px-3 py-2 border-2 border-cyan-200 rounded-lg focus:border-cyan-400 outline-none font-medium" />
                      <button onClick={createRoom} className="px-4 py-2 bg-cyan-500 text-white rounded-lg font-bold hover:bg-cyan-600"><Plus className="w-5 h-5" /></button>
                    </div>
                  </div>
                  
                  <div>
                    <div className="flex justify-between items-center mb-3">
                      <h3 className="font-bold text-slate-700">Salons disponibles</h3>
                      <button onClick={loadRooms} className="text-sm text-violet-500 font-bold hover:underline">Actualiser</button>
                    </div>
                    
                    {rooms.length === 0 ? (
                      <div className="text-center py-8 text-slate-400">
                        <Users className="w-12 h-12 mx-auto mb-2 opacity-50" />
                        <p>Aucun salon</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {rooms.map(room => (
                          <div key={room.id} className="flex items-center justify-between p-3 bg-white rounded-xl border-2 border-slate-100 hover:border-cyan-300 transition-all">
                            <div>
                              <p className="font-bold text-slate-700">{room.name}</p>
                              <p className="text-xs text-slate-400">En attente...</p>
                            </div>
                            <button onClick={() => joinRoom(room.id)} className="px-4 py-2 bg-cyan-500 text-white rounded-lg font-bold text-sm hover:bg-cyan-600 flex items-center gap-1">
                              <LogIn className="w-4 h-4" /> Rejoindre
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Profile Modal - CENTERED */}
      <AnimatePresence>
        {showProfile && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowProfile(false)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="relative modal-glass w-96 z-10">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-black text-slate-800">{profile ? 'Mon Profil' : 'Créer Profil'}</h2>
                <button onClick={() => setShowProfile(false)} className="p-2 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
              </div>
              
              {profile ? (
                <div className="space-y-4">
                  <div className="text-center">
                    <div className="text-6xl mb-2">{getAvatarEmoji(profile.avatar_id)}</div>
                    <h3 className="text-xl font-black">{profile.username}</h3>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-emerald-50 p-3 rounded-xl"><div className="text-xl font-black text-emerald-600">{profile.wins}</div><div className="text-xs text-slate-500">Victoires</div></div>
                    <div className="bg-rose-50 p-3 rounded-xl"><div className="text-xl font-black text-rose-600">{profile.losses}</div><div className="text-xs text-slate-500">Défaites</div></div>
                    <div className="bg-amber-50 p-3 rounded-xl"><div className="text-xl font-black text-amber-600">{profile.best_streak}</div><div className="text-xs text-slate-500">Série</div></div>
                  </div>
                  <div className="bg-violet-50 p-3 rounded-xl text-center text-sm">
                    <span className="text-violet-600 font-bold">🏆 {profile.tournaments_won} tournois • 🎯 {profile.daily_challenges_completed} défis</span>
                  </div>
                  <div>
                    <h4 className="font-bold mb-2 text-sm">Changer d'avatar</h4>
                    <div className="grid grid-cols-6 gap-1">
                      {avatars.map(a => (
                        <button key={a.id} onClick={() => updateAvatar(a.id)} className={`text-xl p-1.5 rounded-lg transition-all ${profile.avatar_id === a.id ? 'bg-violet-100 ring-2 ring-violet-500' : 'hover:bg-slate-100'}`}>{a.emoji}</button>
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
          </div>
        )}
      </AnimatePresence>

      {/* Leaderboard Modal - CENTERED */}
      <AnimatePresence>
        {showLeaderboard && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowLeaderboard(false)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="relative modal-glass w-96 max-h-[70vh] z-10">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-2xl font-black text-slate-800">🏆 Classement</h2>
                <button onClick={() => setShowLeaderboard(false)} className="p-2 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
              </div>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {leaderboard.length === 0 ? (
                  <p className="text-center text-slate-500 py-8">Aucun joueur</p>
                ) : leaderboard.map((player, i) => (
                  <div key={player.id} className={`flex items-center gap-3 p-3 rounded-xl ${i === 0 ? 'bg-amber-100' : i === 1 ? 'bg-slate-100' : i === 2 ? 'bg-orange-100' : 'bg-white border border-slate-100'}`}>
                    <span className="text-lg font-black w-6">{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}`}</span>
                    <span className="text-xl">{getAvatarEmoji(player.avatar_id)}</span>
                    <span className="flex-1 font-bold truncate">{player.username}</span>
                    <span className="text-emerald-600 font-black">{player.wins}V</span>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Daily Challenge Modal - CENTERED */}
      <AnimatePresence>
        {showDailyChallenge && dailyChallenge && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowDailyChallenge(false)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="relative modal-glass w-80 z-10">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-black text-slate-800">📅 Défi du Jour</h2>
                <button onClick={() => setShowDailyChallenge(false)} className="p-2 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
              </div>
              <div className="text-center space-y-4">
                <div className="text-4xl">{dailyChallenge.name.split(' ')[0]}</div>
                <h3 className="text-lg font-black">{dailyChallenge.name}</h3>
                <p className="text-slate-600 text-sm">{dailyChallenge.description}</p>
                <div className="bg-amber-50 p-3 rounded-xl">
                  <span className="text-amber-600 font-bold">🎁 {dailyChallenge.reward_points} points</span>
                </div>
                {dailyChallenge.completed ? (
                  <div className="bg-emerald-100 p-3 rounded-xl text-emerald-700 font-bold text-sm">✅ Complété !</div>
                ) : (
                  <button onClick={startDailyChallenge} className="w-full btn-playful text-sm">Relever le défi !</button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Settings Modal - CENTERED */}
      <AnimatePresence>
        {showSettings && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowSettings(false)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="relative modal-glass w-96 max-h-[80vh] overflow-y-auto z-10">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-black text-slate-800">⚙️ Paramètres</h2>
                <button onClick={() => setShowSettings(false)} className="p-2 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
              </div>

              <div className="space-y-4">
                <div>
                  <h3 className="font-bold text-slate-700 mb-2 text-sm">Niveau IA</h3>
                  <div className="flex gap-2">
                    {DIFFICULTY_OPTIONS.map(opt => (
                      <button key={opt.value} onClick={() => setSettings(p => ({ ...p, ai_difficulty: opt.value }))} className={`flex-1 py-2 rounded-xl font-bold text-sm transition-all ${settings.ai_difficulty === opt.value ? 'bg-violet-500 text-white' : 'bg-white border-2 border-slate-200'}`}>
                        {opt.emoji} {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="font-bold text-slate-700 mb-2 text-sm">Vitesse IA</h3>
                  <div className="flex gap-2">
                    {AI_SPEED_OPTIONS.map(opt => (
                      <button key={opt.value} onClick={() => setSettings(p => ({ ...p, ai_delay_ms: opt.value }))} className={`flex-1 py-2 rounded-xl font-bold text-sm transition-all ${settings.ai_delay_ms === opt.value ? 'bg-cyan-500 text-white' : 'bg-white border-2 border-slate-200'}`}>{opt.label}</button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="font-bold text-slate-700 mb-2 text-sm">Mode Tournoi</h3>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setSettings(p => ({ ...p, tournament_mode: !p.tournament_mode }))} className={`px-4 py-2 rounded-xl font-bold text-sm ${settings.tournament_mode ? 'bg-amber-500 text-white' : 'bg-white border-2 border-slate-200'}`}>{settings.tournament_mode ? '🏆 ON' : 'OFF'}</button>
                    {settings.tournament_mode && [2, 3, 5].map(n => (
                      <button key={n} onClick={() => setSettings(p => ({ ...p, rounds_to_win: n }))} className={`w-8 h-8 rounded-lg font-bold text-sm ${settings.rounds_to_win === n ? 'bg-amber-500 text-white' : 'bg-white border-2 border-slate-200'}`}>{n}</button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="font-bold text-slate-700 mb-2 text-sm">Règles</h3>
                  <div className="grid grid-cols-2 gap-2">
                    {SPECIAL_CARDS_INFO.map(rule => (
                      <button key={rule.key} onClick={() => toggleRule(rule.key)} className={`flex items-center gap-2 p-2 rounded-lg text-xs font-bold transition-all ${settings.rules[rule.key] ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}`}>
                        <span>{rule.emoji}</span>
                        <span>{rule.card}</span>
                        <span className="ml-auto">{settings.rules[rule.key] ? '✓' : '✗'}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <button onClick={() => { setShowSettings(false); startNewGame(); }} className="w-full btn-playful text-sm">Appliquer</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Rules Modal - CENTERED */}
      <AnimatePresence>
        {showRules && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowRules(false)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="relative modal-glass w-80 z-10">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-black text-slate-800">📖 Règles</h2>
                <button onClick={() => setShowRules(false)} className="p-2 hover:bg-slate-100 rounded-full"><X className="w-5 h-5" /></button>
              </div>
              <div className="space-y-2">
                {SPECIAL_CARDS_INFO.filter(r => settings.rules[r.key]).map(rule => (
                  <div key={rule.card} className="flex items-center gap-2 p-2 bg-white rounded-lg border border-slate-100">
                    <span className="text-lg">{rule.emoji}</span>
                    <span className={`font-bold text-sm ${rule.color}`}>{rule.card}</span>
                    <span className="text-xs text-slate-500 flex-1">{rule.effect}</span>
                  </div>
                ))}
                <div className="p-3 bg-amber-50 rounded-lg text-center">
                  <Clock className="w-5 h-5 inline text-amber-500 mr-1" />
                  <span className="text-sm text-amber-700 font-bold">20 secondes par tour !</span>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Top Bar */}
      <div className="fixed top-4 left-4 right-4 z-40 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setShowMenu(true)}
            className="w-12 h-12 bg-white rounded-xl shadow-lg flex items-center justify-center hover:bg-violet-50 transition-all border-2 border-slate-100"
          >
            <Menu className="w-6 h-6 text-violet-500" />
          </motion.button>
          <h1 className="game-title text-xl md:text-2xl">8 Américain</h1>
        </div>
        
        <div className="flex items-center gap-2">
          {/* Timer */}
          {gameState && !gameState.game_over && gameState.current_turn === 'player' && !aiProcessing && (
            <motion.div 
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className={`flex items-center gap-1 bg-white px-3 py-1.5 rounded-full shadow-sm font-black ${getTimerColor()}`}
            >
              <Clock className="w-4 h-4" />
              <span className="text-lg tabular-nums">{turnTimer}</span>
            </motion.div>
          )}
          
          {profile && (
            <div className="hidden md:flex items-center gap-2 bg-white/90 px-3 py-1.5 rounded-full shadow-sm text-sm">
              <span>{getAvatarEmoji(profile.avatar_id)}</span>
              <span className="font-bold text-slate-700">{profile.username}</span>
            </div>
          )}
          {gameState?.settings?.tournament_mode && (
            <div className="bg-amber-100 px-3 py-1.5 rounded-full text-amber-700 font-bold text-sm">
              🏆 {gameState.tournament_player_wins}-{gameState.tournament_opponent_wins}
            </div>
          )}
        </div>
      </div>

      {gameState && (
        <>
          {/* Opponent Zone */}
          <div className="opponent-zone pt-16">
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-center gap-2 bg-white/90 px-3 py-1.5 rounded-full shadow-sm text-sm">
                <Monitor className="w-4 h-4 text-slate-600" />
                <span className="font-bold text-slate-700">IA ({gameState.opponent_hand_count})</span>
                {aiProcessing && <motion.span animate={{ opacity: [1, 0.5, 1] }} transition={{ repeat: Infinity, duration: 1 }}>🤔</motion.span>}
              </div>
              <div className="opponent-hand">{Array.from({ length: Math.min(gameState.opponent_hand_count, 10) }).map((_, i) => (<Card key={`opp-${i}`} isFaceDown={true} delay={i} />))}</div>
            </div>
          </div>

          {/* Play Zone */}
          <div className="play-zone">
            <GameTable topCard={gameState.top_card} currentSuit={gameState.current_suit} deckCount={gameState.deck_count} onDrawCard={drawCard} canDraw={isPlayerTurn()} pendingDrawTwo={gameState.pending_draw_two} />
          </div>

          {/* Message */}
          <AnimatePresence mode="wait">
            <motion.div key={gameState.message} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="message-bar">
              <div className={`px-4 py-2 rounded-full font-bold text-xs md:text-sm backdrop-blur-sm shadow-lg max-w-sm text-center ${gameState.game_over ? (gameState.winner === 'player' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700') : 'bg-white/90 text-slate-700'}`}>{gameState.message}</div>
            </motion.div>
          </AnimatePresence>

          {/* Player Zone */}
          <div className="player-zone pb-4">
            <div className="flex flex-col items-center gap-2 w-full px-2">
              <Reorder.Group axis="x" values={gameState.player_hand} onReorder={reorderCards} className="player-hand-responsive">
                {gameState.player_hand.map((card) => (
                  <Reorder.Item key={`${card.suit}-${card.rank}`} value={card} className="card-item">
                    <Card suit={card.suit} rank={card.rank} onClick={() => playCard(card)} isPlayable={canPlayCard(card)} isInHand={true} delay={0} />
                  </Reorder.Item>
                ))}
              </Reorder.Group>
              <div className="flex items-center gap-2 bg-white/90 px-3 py-1.5 rounded-full shadow-sm text-sm">
                {profile && <span>{getAvatarEmoji(profile.avatar_id)}</span>}
                <User className="w-4 h-4 text-violet-500" />
                <span className="font-bold text-slate-700">{profile?.username || 'Vous'} ({gameState.player_hand.length})</span>
              </div>
            </div>
          </div>

          {/* Game Over */}
          <AnimatePresence>
            {gameState.game_over && (
              <div className="fixed inset-0 z-40 flex items-center justify-center">
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
                <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="relative modal-glass text-center w-72 z-10">
                  {gameState.tournament_over ? (
                    <>
                      <h2 className={`text-2xl font-black mb-2 ${gameState.tournament_player_wins > gameState.tournament_opponent_wins ? 'text-amber-500' : 'text-slate-600'}`}>{gameState.tournament_player_wins > gameState.tournament_opponent_wins ? '🏆 Champion !' : '😔 Perdu'}</h2>
                      <p className="text-xl font-bold text-slate-700 mb-4">{gameState.tournament_player_wins} - {gameState.tournament_opponent_wins}</p>
                    </>
                  ) : (
                    <>
                      <h2 className={`text-2xl font-black mb-2 ${gameState.winner === 'player' ? 'text-emerald-600' : 'text-rose-600'}`}>{gameState.winner === 'player' ? '🎉 Victoire !' : '😔 Défaite'}</h2>
                      {gameState.settings?.tournament_mode && <p className="font-bold text-slate-600 mb-2">{gameState.tournament_player_wins} - {gameState.tournament_opponent_wins}</p>}
                    </>
                  )}
                  <div className="flex gap-2 justify-center">
                    {gameState.settings?.tournament_mode && !gameState.tournament_over ? (
                      <button onClick={nextRound} className="btn-playful text-sm"><Play className="w-4 h-4 inline mr-1" />Suivante</button>
                    ) : (
                      <button onClick={startNewGame} className="btn-playful text-sm">{gameState.tournament_over ? 'Nouveau' : 'Rejouer'}</button>
                    )}
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </>
      )}

      {!gameState && (
        <div className="flex items-center justify-center h-full">
          <motion.div animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }} className="w-12 h-12 border-4 border-violet-200 border-t-violet-500 rounded-full" />
        </div>
      )}
    </div>
  );
}

export default App;
