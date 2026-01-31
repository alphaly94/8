from fastapi import FastAPI, APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import random
import asyncio
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict
import uuid
from datetime import datetime, timezone, timedelta
import json

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

app = FastAPI()
api_router = APIRouter(prefix="/api")

# Card definitions
SUITS = ['hearts', 'diamonds', 'clubs', 'spades']
RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']

# Avatars disponibles
AVATARS = [
    {"id": "wizard", "name": "Magicien", "emoji": "🧙"},
    {"id": "robot", "name": "Robot", "emoji": "🤖"},
    {"id": "alien", "name": "Alien", "emoji": "👽"},
    {"id": "ninja", "name": "Ninja", "emoji": "🥷"},
    {"id": "pirate", "name": "Pirate", "emoji": "🏴‍☠️"},
    {"id": "princess", "name": "Princesse", "emoji": "👸"},
    {"id": "knight", "name": "Chevalier", "emoji": "🤺"},
    {"id": "cat", "name": "Chat", "emoji": "🐱"},
    {"id": "dog", "name": "Chien", "emoji": "🐶"},
    {"id": "dragon", "name": "Dragon", "emoji": "🐉"},
    {"id": "unicorn", "name": "Licorne", "emoji": "🦄"},
    {"id": "ghost", "name": "Fantôme", "emoji": "👻"}
]

# Models
class Card(BaseModel):
    suit: str
    rank: str

class GameRules(BaseModel):
    eight_wild: bool = True
    ten_replay: bool = True
    ace_draw_two: bool = True
    seven_skip: bool = True
    jack_reverse: bool = True
    two_cumulative: bool = True

class GameSettings(BaseModel):
    ai_difficulty: str = "medium"
    ai_delay_ms: int = 1500
    rules: GameRules = GameRules()
    tournament_mode: bool = False
    rounds_to_win: int = 3

class PlayerProfile(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    username: str
    avatar_id: str = "wizard"
    wins: int = 0
    losses: int = 0
    tournaments_won: int = 0
    total_games: int = 0
    streak: int = 0
    best_streak: int = 0
    daily_challenges_completed: int = 0
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    last_played: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class DailyChallenge(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    date: str
    name: str
    description: str
    rules: GameRules
    ai_difficulty: str
    reward_points: int = 100
    completed_by: List[str] = []

class GameState(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    player_hand: List[Card] = []
    opponent_hand: List[Card] = []
    deck: List[Card] = []
    discard_pile: List[Card] = []
    current_suit: str = ""
    current_turn: str = "player"
    game_over: bool = False
    winner: Optional[str] = None
    message: str = ""
    player_score: int = 0
    opponent_score: int = 0
    play_again: bool = False
    pending_draw_two: int = 0
    direction: int = 1
    settings: GameSettings = GameSettings()
    tournament_player_wins: int = 0
    tournament_opponent_wins: int = 0
    tournament_round: int = 1
    tournament_over: bool = False
    player_id: Optional[str] = None
    is_daily_challenge: bool = False
    daily_challenge_id: Optional[str] = None
    # Multiplayer
    is_multiplayer: bool = False
    room_id: Optional[str] = None
    player2_hand: List[Card] = []
    player1_id: Optional[str] = None
    player2_id: Optional[str] = None

class MultiplayerRoom(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    host_id: str
    guest_id: Optional[str] = None
    game_id: Optional[str] = None
    status: str = "waiting"  # waiting, playing, finished
    settings: GameSettings = GameSettings()
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class PlayCardRequest(BaseModel):
    game_id: str
    card: Card
    chosen_suit: Optional[str] = None
    player_id: Optional[str] = None

class DrawCardRequest(BaseModel):
    game_id: str
    force_draw: bool = False
    player_id: Optional[str] = None

class NewGameRequest(BaseModel):
    settings: Optional[GameSettings] = None
    player_id: Optional[str] = None
    daily_challenge_id: Optional[str] = None

class CreateProfileRequest(BaseModel):
    username: str
    avatar_id: str = "wizard"

class UpdateProfileRequest(BaseModel):
    username: Optional[str] = None
    avatar_id: Optional[str] = None

class CreateRoomRequest(BaseModel):
    name: str
    host_id: str
    settings: Optional[GameSettings] = None

class JoinRoomRequest(BaseModel):
    room_id: str
    player_id: str

class ReorderCardsRequest(BaseModel):
    game_id: str
    new_order: List[Card]

# Storage
games: dict = {}
rooms: dict = {}
websocket_connections: Dict[str, List[WebSocket]] = {}

def create_deck() -> List[Card]:
    deck = [Card(suit=suit, rank=rank) for suit in SUITS for rank in RANKS]
    random.shuffle(deck)
    return deck

def can_play_card(card: Card, top_card: Card, current_suit: str, pending_draw: int, rules: GameRules) -> bool:
    if pending_draw > 0 and rules.two_cumulative:
        return card.rank == '2'
    if card.rank == '8' and rules.eight_wild:
        return True
    if card.suit == current_suit:
        return True
    if card.rank == top_card.rank:
        return True
    return False

def get_playable_cards(hand: List[Card], top_card: Card, current_suit: str, pending_draw: int, rules: GameRules) -> List[Card]:
    return [card for card in hand if can_play_card(card, top_card, current_suit, pending_draw, rules)]

def has_card_rank(hand: List[Card], rank: str) -> bool:
    return any(c.rank == rank for c in hand)

def draw_cards_from_deck(game: GameState, count: int) -> List[Card]:
    drawn = []
    for _ in range(count):
        if not game.deck:
            if len(game.discard_pile) > 1:
                reshuffle_deck(game)
            else:
                break
        if game.deck:
            drawn.append(game.deck.pop())
    return drawn

def ai_play(game: GameState) -> Optional[tuple]:
    top_card = game.discard_pile[-1]
    rules = game.settings.rules
    playable = get_playable_cards(game.opponent_hand, top_card, game.current_suit, game.pending_draw_two, rules)
    
    if not playable:
        return None
    
    difficulty = game.settings.ai_difficulty
    
    if difficulty == "easy":
        card = random.choice(playable)
    elif difficulty == "hard":
        if game.pending_draw_two > 0:
            twos = [c for c in playable if c.rank == '2']
            if twos:
                return twos[0], None
        
        priority_order = ['2', 'A', '7', '10', 'J']
        for priority_rank in priority_order:
            priority_cards = [c for c in playable if c.rank == priority_rank]
            if priority_cards:
                card = priority_cards[0]
                break
        else:
            suit_counts = {}
            for c in game.opponent_hand:
                suit_counts[c.suit] = suit_counts.get(c.suit, 0) + 1
            
            non_eights = [c for c in playable if c.rank != '8']
            if non_eights:
                best_card = max(non_eights, key=lambda c: suit_counts.get(c.suit, 0))
                card = best_card
            else:
                card = playable[0]
    else:
        if game.pending_draw_two > 0:
            twos = [c for c in playable if c.rank == '2']
            if twos:
                return twos[0], None
        
        non_eights = [c for c in playable if c.rank != '8']
        if non_eights:
            if random.random() < 0.5:
                card = random.choice(non_eights)
            else:
                special = [c for c in non_eights if c.rank in ['2', 'A', '7', '10', 'J']]
                card = random.choice(special) if special else random.choice(non_eights)
        else:
            card = playable[0]
    
    chosen_suit = None
    if card.rank == '8':
        suit_counts = {}
        for c in game.opponent_hand:
            if c != card:
                suit_counts[c.suit] = suit_counts.get(c.suit, 0) + 1
        if suit_counts:
            if difficulty == "easy":
                chosen_suit = random.choice(SUITS)
            else:
                chosen_suit = max(suit_counts, key=suit_counts.get)
        else:
            chosen_suit = random.choice(SUITS)
    
    return card, chosen_suit

def calculate_hand_points(hand: List[Card]) -> int:
    points = 0
    for card in hand:
        if card.rank == '8':
            points += 50
        elif card.rank in ['J', 'Q', 'K']:
            points += 10
        elif card.rank == 'A':
            points += 1
        elif card.rank == '10':
            points += 10
        elif card.rank == '2':
            points += 20
        else:
            points += int(card.rank) if card.rank.isdigit() else 10
    return points

def apply_special_card_effects(game: GameState, card: Card, is_player: bool) -> str:
    message_parts = []
    player_name = "Vous avez" if is_player else "L'ordinateur a"
    rules = game.settings.rules
    
    if card.rank == '2' and rules.two_cumulative:
        game.pending_draw_two += 2
        target = "L'ordinateur doit" if is_player else "Vous devez"
        message_parts.append(f"{player_name} joué un 2 ! {target} piocher {game.pending_draw_two} cartes ou jouer un 2 !")
    elif card.rank == '10' and rules.ten_replay:
        game.play_again = True
        message_parts.append(f"{player_name} joué un 10 - {'Rejouez' if is_player else 'Il rejoue'} !")
    elif card.rank == 'A' and rules.ace_draw_two:
        opponent_hand = game.opponent_hand if is_player else game.player_hand
        if has_card_rank(opponent_hand, 'A'):
            message_parts.append(f"{player_name} joué un As - mais l'adversaire en a un aussi !")
        else:
            target = "L'ordinateur" if is_player else "Vous"
            drawn = draw_cards_from_deck(game, 2)
            if is_player:
                game.opponent_hand.extend(drawn)
            else:
                game.player_hand.extend(drawn)
            message_parts.append(f"{player_name} joué un As - {target} {'pioche' if is_player else 'piochez'} 2 cartes !")
    elif card.rank == '7' and rules.seven_skip:
        message_parts.append(f"{player_name} joué un 7 - Tour sauté !")
    elif card.rank == 'J' and rules.jack_reverse:
        game.direction *= -1
        message_parts.append(f"{player_name} joué un Valet - Changement de sens !")
    else:
        message_parts.append(f"{player_name} joué {card.rank} de {card.suit}")
    
    return " ".join(message_parts)

def reshuffle_deck(game: GameState):
    top_card = game.discard_pile.pop()
    game.deck = game.discard_pile
    random.shuffle(game.deck)
    game.discard_pile = [top_card]

def get_game_response(game: GameState):
    return {
        "id": game.id,
        "player_hand": [c.model_dump() for c in game.player_hand],
        "opponent_hand_count": len(game.opponent_hand),
        "top_card": game.discard_pile[-1].model_dump(),
        "current_suit": game.current_suit,
        "current_turn": game.current_turn,
        "deck_count": len(game.deck),
        "game_over": game.game_over,
        "winner": game.winner,
        "message": game.message,
        "player_score": game.player_score,
        "opponent_score": game.opponent_score,
        "direction": game.direction,
        "pending_draw_two": game.pending_draw_two,
        "settings": game.settings.model_dump(),
        "tournament_player_wins": game.tournament_player_wins,
        "tournament_opponent_wins": game.tournament_opponent_wins,
        "tournament_round": game.tournament_round,
        "tournament_over": game.tournament_over,
        "is_daily_challenge": game.is_daily_challenge,
        "is_multiplayer": game.is_multiplayer,
        "room_id": game.room_id
    }

async def check_round_winner(game: GameState, winner: str):
    if winner == "player":
        game.opponent_score += calculate_hand_points(game.opponent_hand)
        if game.settings.tournament_mode:
            game.tournament_player_wins += 1
    else:
        game.player_score += calculate_hand_points(game.player_hand)
        if game.settings.tournament_mode:
            game.tournament_opponent_wins += 1
    
    game.game_over = True
    game.winner = winner
    
    # Update player profile
    if game.player_id:
        await update_player_stats(game.player_id, winner == "player", game.settings.tournament_mode and game.tournament_over and winner == "player")
    
    # Complete daily challenge
    if game.is_daily_challenge and winner == "player" and game.daily_challenge_id:
        await complete_daily_challenge(game.daily_challenge_id, game.player_id)
    
    if game.settings.tournament_mode:
        rounds_to_win = game.settings.rounds_to_win
        if game.tournament_player_wins >= rounds_to_win:
            game.tournament_over = True
            game.message = f"🏆 VICTOIRE DU TOURNOI ! Vous avez gagné {game.tournament_player_wins}-{game.tournament_opponent_wins} !"
        elif game.tournament_opponent_wins >= rounds_to_win:
            game.tournament_over = True
            game.message = f"😔 Tournoi perdu... L'IA gagne {game.tournament_opponent_wins}-{game.tournament_player_wins}"
        else:
            if winner == "player":
                game.message = f"🎉 Manche {game.tournament_round} gagnée ! Score: {game.tournament_player_wins}-{game.tournament_opponent_wins}"
            else:
                game.message = f"Manche {game.tournament_round} perdue. Score: {game.tournament_player_wins}-{game.tournament_opponent_wins}"
    else:
        if winner == "player":
            game.message = "Félicitations ! Vous avez gagné ! 🎉"
        else:
            game.message = "L'ordinateur a gagné ! Retentez votre chance !"

async def update_player_stats(player_id: str, won: bool, tournament_won: bool = False):
    player = await db.players.find_one({"id": player_id}, {"_id": 0})
    if player:
        update = {
            "total_games": player.get("total_games", 0) + 1,
            "last_played": datetime.now(timezone.utc).isoformat()
        }
        if won:
            update["wins"] = player.get("wins", 0) + 1
            update["streak"] = player.get("streak", 0) + 1
            if update["streak"] > player.get("best_streak", 0):
                update["best_streak"] = update["streak"]
        else:
            update["losses"] = player.get("losses", 0) + 1
            update["streak"] = 0
        
        if tournament_won:
            update["tournaments_won"] = player.get("tournaments_won", 0) + 1
        
        await db.players.update_one({"id": player_id}, {"$set": update})

async def complete_daily_challenge(challenge_id: str, player_id: str):
    if player_id:
        await db.daily_challenges.update_one(
            {"id": challenge_id},
            {"$addToSet": {"completed_by": player_id}}
        )
        await db.players.update_one(
            {"id": player_id},
            {"$inc": {"daily_challenges_completed": 1}}
        )

# ============== API ROUTES ==============

@api_router.get("/")
async def root():
    return {"message": "8 Américain Game API"}

@api_router.get("/avatars")
async def get_avatars():
    return {"avatars": AVATARS}

@api_router.get("/rules")
async def get_rules():
    return {
        "rules": [
            {"card": "8", "effect": "Joker - Choisissez la couleur", "emoji": "🃏", "key": "eight_wild"},
            {"card": "10", "effect": "Rejouez immédiatement", "emoji": "🔄", "key": "ten_replay"},
            {"card": "As", "effect": "L'adversaire pioche 2 cartes (sauf s'il a un As)", "emoji": "⬆️", "key": "ace_draw_two"},
            {"card": "7", "effect": "Saute le tour du suivant", "emoji": "⏭️", "key": "seven_skip"},
            {"card": "Valet", "effect": "Change le sens du jeu", "emoji": "↩️", "key": "jack_reverse"},
            {"card": "2", "effect": "+2 cartes cumulables", "emoji": "➕", "key": "two_cumulative"}
        ]
    }

# ============== PLAYER PROFILE ==============

@api_router.post("/profile/create")
async def create_profile(request: CreateProfileRequest):
    profile = PlayerProfile(username=request.username, avatar_id=request.avatar_id)
    await db.players.insert_one(profile.model_dump())
    return profile.model_dump()

@api_router.get("/profile/{player_id}")
async def get_profile(player_id: str):
    profile = await db.players.find_one({"id": player_id}, {"_id": 0})
    if not profile:
        raise HTTPException(status_code=404, detail="Profil non trouvé")
    return profile

@api_router.put("/profile/{player_id}")
async def update_profile(player_id: str, request: UpdateProfileRequest):
    update = {}
    if request.username:
        update["username"] = request.username
    if request.avatar_id:
        update["avatar_id"] = request.avatar_id
    
    if update:
        await db.players.update_one({"id": player_id}, {"$set": update})
    
    return await get_profile(player_id)

@api_router.get("/leaderboard")
async def get_leaderboard(limit: int = 10):
    players = await db.players.find({}, {"_id": 0}).sort("wins", -1).limit(limit).to_list(limit)
    return {"leaderboard": players}

@api_router.get("/leaderboard/tournaments")
async def get_tournament_leaderboard(limit: int = 10):
    players = await db.players.find({}, {"_id": 0}).sort("tournaments_won", -1).limit(limit).to_list(limit)
    return {"leaderboard": players}

# ============== DAILY CHALLENGES ==============

def generate_daily_challenge() -> DailyChallenge:
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    
    # Different challenge types
    challenges = [
        {
            "name": "🔥 Sans Joker",
            "description": "Gagnez sans utiliser le pouvoir du 8 !",
            "rules": GameRules(eight_wild=False),
            "ai_difficulty": "medium",
            "reward_points": 150
        },
        {
            "name": "⚡ Mode Turbo",
            "description": "Battez l'IA en mode difficile !",
            "rules": GameRules(),
            "ai_difficulty": "hard",
            "reward_points": 200
        },
        {
            "name": "🎯 Minimaliste",
            "description": "Gagnez avec seulement le 2 et le 8 comme cartes spéciales",
            "rules": GameRules(ten_replay=False, ace_draw_two=False, seven_skip=False, jack_reverse=False),
            "ai_difficulty": "medium",
            "reward_points": 120
        },
        {
            "name": "💣 Chaos Total",
            "description": "Toutes les règles spéciales activées contre l'IA difficile !",
            "rules": GameRules(),
            "ai_difficulty": "hard",
            "reward_points": 250
        },
        {
            "name": "🃏 Classique",
            "description": "Mode classique - seul le 8 est spécial",
            "rules": GameRules(ten_replay=False, ace_draw_two=False, seven_skip=False, jack_reverse=False, two_cumulative=False),
            "ai_difficulty": "easy",
            "reward_points": 100
        }
    ]
    
    # Use date as seed for consistent daily challenge
    random.seed(today)
    challenge_config = random.choice(challenges)
    random.seed()
    
    return DailyChallenge(
        date=today,
        name=challenge_config["name"],
        description=challenge_config["description"],
        rules=challenge_config["rules"],
        ai_difficulty=challenge_config["ai_difficulty"],
        reward_points=challenge_config["reward_points"]
    )

@api_router.get("/daily-challenge")
async def get_daily_challenge(player_id: Optional[str] = None):
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    
    challenge = await db.daily_challenges.find_one({"date": today}, {"_id": 0})
    
    if not challenge:
        new_challenge = generate_daily_challenge()
        await db.daily_challenges.insert_one(new_challenge.model_dump())
        challenge = new_challenge.model_dump()
    
    completed = False
    if player_id and player_id in challenge.get("completed_by", []):
        completed = True
    
    return {
        **challenge,
        "completed": completed
    }

@api_router.post("/daily-challenge/start")
async def start_daily_challenge(player_id: str):
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    challenge = await db.daily_challenges.find_one({"date": today}, {"_id": 0})
    
    if not challenge:
        new_challenge = generate_daily_challenge()
        await db.daily_challenges.insert_one(new_challenge.model_dump())
        challenge = new_challenge.model_dump()
    
    if player_id in challenge.get("completed_by", []):
        raise HTTPException(status_code=400, detail="Vous avez déjà complété le défi du jour !")
    
    settings = GameSettings(
        ai_difficulty=challenge["ai_difficulty"],
        rules=GameRules(**challenge["rules"])
    )
    
    request = NewGameRequest(settings=settings, player_id=player_id, daily_challenge_id=challenge["id"])
    return await new_game(request)

# ============== MULTIPLAYER ROOMS ==============

@api_router.post("/rooms/create")
async def create_room(request: CreateRoomRequest):
    room = MultiplayerRoom(
        name=request.name,
        host_id=request.host_id,
        settings=request.settings or GameSettings()
    )
    rooms[room.id] = room
    await db.rooms.insert_one(room.model_dump())
    return room.model_dump()

@api_router.get("/rooms")
async def list_rooms():
    available_rooms = [r.model_dump() for r in rooms.values() if r.status == "waiting"]
    return {"rooms": available_rooms}

@api_router.post("/rooms/join")
async def join_room(request: JoinRoomRequest):
    room = rooms.get(request.room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Salon non trouvé")
    
    if room.status != "waiting":
        raise HTTPException(status_code=400, detail="Partie déjà en cours")
    
    if room.host_id == request.player_id:
        raise HTTPException(status_code=400, detail="Vous êtes déjà l'hôte")
    
    room.guest_id = request.player_id
    room.status = "playing"
    
    # Create multiplayer game
    game = await create_multiplayer_game(room)
    room.game_id = game.id
    
    await db.rooms.update_one({"id": room.id}, {"$set": room.model_dump()})
    
    # Notify via WebSocket
    await broadcast_to_room(room.id, {"type": "game_start", "game": get_game_response(game)})
    
    return {"room": room.model_dump(), "game": get_game_response(game)}

@api_router.get("/rooms/{room_id}")
async def get_room(room_id: str):
    room = rooms.get(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Salon non trouvé")
    return room.model_dump()

async def create_multiplayer_game(room: MultiplayerRoom) -> GameState:
    deck = create_deck()
    player1_hand = [deck.pop() for _ in range(7)]
    player2_hand = [deck.pop() for _ in range(7)]
    
    special_cards = ['8', '10', 'A', '7', 'J', '2']
    first_card = deck.pop()
    while first_card.rank in special_cards:
        deck.insert(random.randint(0, len(deck)), first_card)
        first_card = deck.pop()
    
    game = GameState(
        player_hand=player1_hand,
        player2_hand=player2_hand,
        opponent_hand=[],
        deck=deck,
        discard_pile=[first_card],
        current_suit=first_card.suit,
        current_turn="player1",
        message="C'est au tour du joueur 1 !",
        settings=room.settings,
        is_multiplayer=True,
        room_id=room.id,
        player1_id=room.host_id,
        player2_id=room.guest_id
    )
    
    games[game.id] = game
    return game

async def broadcast_to_room(room_id: str, message: dict):
    if room_id in websocket_connections:
        for ws in websocket_connections[room_id]:
            try:
                await ws.send_json(message)
            except:
                pass

# ============== GAME ROUTES ==============

@api_router.post("/game/new")
async def new_game(request: Optional[NewGameRequest] = None):
    settings = request.settings if request and request.settings else GameSettings()
    deck = create_deck()
    
    player_hand = [deck.pop() for _ in range(7)]
    opponent_hand = [deck.pop() for _ in range(7)]
    
    special_cards = ['8', '10', 'A', '7', 'J', '2']
    first_card = deck.pop()
    while first_card.rank in special_cards:
        deck.insert(random.randint(0, len(deck)), first_card)
        first_card = deck.pop()
    
    game = GameState(
        player_hand=player_hand,
        opponent_hand=opponent_hand,
        deck=deck,
        discard_pile=[first_card],
        current_suit=first_card.suit,
        current_turn="player",
        message="C'est votre tour ! Jouez une carte ou piochez.",
        direction=1,
        play_again=False,
        pending_draw_two=0,
        settings=settings,
        player_id=request.player_id if request else None,
        is_daily_challenge=request.daily_challenge_id is not None if request else False,
        daily_challenge_id=request.daily_challenge_id if request else None
    )
    
    games[game.id] = game
    return get_game_response(game)

@api_router.post("/game/next-round")
async def next_round(game_id: str):
    game = games.get(game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Partie non trouvée")
    
    if not game.settings.tournament_mode:
        raise HTTPException(status_code=400, detail="Mode tournoi non activé")
    
    if game.tournament_over:
        raise HTTPException(status_code=400, detail="Le tournoi est terminé")
    
    deck = create_deck()
    game.player_hand = [deck.pop() for _ in range(7)]
    game.opponent_hand = [deck.pop() for _ in range(7)]
    
    special_cards = ['8', '10', 'A', '7', 'J', '2']
    first_card = deck.pop()
    while first_card.rank in special_cards:
        deck.insert(random.randint(0, len(deck)), first_card)
        first_card = deck.pop()
    
    game.deck = deck
    game.discard_pile = [first_card]
    game.current_suit = first_card.suit
    game.current_turn = "player"
    game.game_over = False
    game.winner = None
    game.play_again = False
    game.pending_draw_two = 0
    game.direction = 1
    game.tournament_round += 1
    game.message = f"Manche {game.tournament_round} - C'est votre tour !"
    
    return get_game_response(game)

@api_router.post("/game/play")
async def play_card(request: PlayCardRequest):
    game = games.get(request.game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Partie non trouvée")
    
    if game.game_over:
        raise HTTPException(status_code=400, detail="La partie est terminée")
    
    if game.current_turn != "player":
        raise HTTPException(status_code=400, detail="Ce n'est pas votre tour")
    
    rules = game.settings.rules
    
    card_to_play = None
    for i, c in enumerate(game.player_hand):
        if c.suit == request.card.suit and c.rank == request.card.rank:
            card_to_play = game.player_hand.pop(i)
            break
    
    if not card_to_play:
        raise HTTPException(status_code=400, detail="Carte non trouvée dans votre main")
    
    top_card = game.discard_pile[-1]
    if not can_play_card(card_to_play, top_card, game.current_suit, game.pending_draw_two, rules):
        game.player_hand.append(card_to_play)
        if game.pending_draw_two > 0:
            raise HTTPException(status_code=400, detail=f"Vous devez jouer un 2 ou piocher {game.pending_draw_two} cartes !")
        raise HTTPException(status_code=400, detail="Carte invalide.")
    
    game.discard_pile.append(card_to_play)
    
    if card_to_play.rank == '8' and rules.eight_wild:
        if request.chosen_suit and request.chosen_suit in SUITS:
            game.current_suit = request.chosen_suit
        else:
            game.current_suit = card_to_play.suit
        game.message = f"Vous avez joué un 8 ! Nouvelle couleur : {game.current_suit}"
    else:
        game.current_suit = card_to_play.suit
        game.message = apply_special_card_effects(game, card_to_play, is_player=True)
    
    if len(game.player_hand) == 0:
        await check_round_winner(game, "player")
        await update_scores_db("player")
        return get_game_response(game)
    
    if game.play_again:
        game.play_again = False
        game.message += " C'est encore votre tour !"
        return get_game_response(game)
    
    if card_to_play.rank in ['7', 'J'] and (rules.seven_skip or rules.jack_reverse):
        game.message += " C'est encore votre tour !"
        return get_game_response(game)
    
    # Handle +2 for AI
    if game.pending_draw_two > 0 and card_to_play.rank != '2':
        pass  # Will be handled in AI turn
    
    if game.pending_draw_two > 0:
        if has_card_rank(game.opponent_hand, '2') and rules.two_cumulative:
            game.current_turn = "opponent"
            return get_game_response(game)
        else:
            drawn = draw_cards_from_deck(game, game.pending_draw_two)
            game.opponent_hand.extend(drawn)
            game.message += f" L'ordinateur pioche {game.pending_draw_two} cartes !"
            game.pending_draw_two = 0
            game.current_turn = "opponent"
            return get_game_response(game)

    game.current_turn = "opponent"
    return get_game_response(game)

@api_router.post("/game/ai-turn")
async def ai_turn(game_id: str):
    game = games.get(game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Partie non trouvée")
    
    if game.game_over or game.current_turn != "opponent":
        return get_game_response(game)
    
    await process_single_ai_turn(game)
    
    return get_game_response(game)

async def process_single_ai_turn(game: GameState):
    rules = game.settings.rules
    
    if game.pending_draw_two > 0:
        two_cards = [c for c in game.opponent_hand if c.rank == '2']
        if two_cards and rules.two_cumulative:
            ai_card = two_cards[0]
            for i, c in enumerate(game.opponent_hand):
                if c.suit == ai_card.suit and c.rank == ai_card.rank:
                    game.opponent_hand.pop(i)
                    break
            game.discard_pile.append(ai_card)
            game.current_suit = ai_card.suit
            game.pending_draw_two += 2
            game.message = f"L'ordinateur contre avec un 2 ! Vous devez piocher {game.pending_draw_two} cartes ou jouer un 2 !"
            
            if len(game.opponent_hand) == 0:
                await check_round_winner(game, "opponent")
                return
            
            game.current_turn = "player"
            return
        else:
            drawn = draw_cards_from_deck(game, game.pending_draw_two)
            game.opponent_hand.extend(drawn)
            game.message = f"L'ordinateur pioche {game.pending_draw_two} cartes !"
            game.pending_draw_two = 0
            game.current_turn = "player"
            return
    
    ai_result = ai_play(game)
    
    if ai_result:
        ai_card, ai_chosen_suit = ai_result
        for i, c in enumerate(game.opponent_hand):
            if c.suit == ai_card.suit and c.rank == ai_card.rank:
                game.opponent_hand.pop(i)
                break
        
        game.discard_pile.append(ai_card)
        
        if ai_card.rank == '8' and ai_chosen_suit and rules.eight_wild:
            game.current_suit = ai_chosen_suit
            game.message = f"L'ordinateur a joué un 8 et a choisi {ai_chosen_suit}"
        else:
            game.current_suit = ai_card.suit
            game.message = apply_special_card_effects(game, ai_card, is_player=False)
        
        if len(game.opponent_hand) == 0:
            await check_round_winner(game, "opponent")
            return
        
        if game.play_again:
            game.play_again = False
            return
        
        if ai_card.rank in ['7', 'J']:
            return
        
        game.current_turn = "player"
    else:
        if game.deck:
            drawn = game.deck.pop()
            game.opponent_hand.append(drawn)
            game.message = "L'ordinateur a pioché une carte."
            if not game.deck and len(game.discard_pile) > 1:
                reshuffle_deck(game)
        game.current_turn = "player"

@api_router.post("/game/draw")
async def draw_card(request: DrawCardRequest):
    game = games.get(request.game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Partie non trouvée")
    
    if game.game_over:
        raise HTTPException(status_code=400, detail="La partie est terminée")
    
    if game.current_turn != "player":
        raise HTTPException(status_code=400, detail="Ce n'est pas votre tour")
    
    if game.pending_draw_two > 0:
        drawn = draw_cards_from_deck(game, game.pending_draw_two)
        game.player_hand.extend(drawn)
        game.message = f"Vous piochez {game.pending_draw_two} cartes !"
        game.pending_draw_two = 0
        game.current_turn = "opponent"
        return get_game_response(game)
    
    if not game.deck:
        if len(game.discard_pile) > 1:
            reshuffle_deck(game)
        else:
            game.message = "Plus de cartes !"
            game.current_turn = "opponent"
            return get_game_response(game)
    
    drawn_card = game.deck.pop()
    game.player_hand.append(drawn_card)
    game.message = f"Vous avez pioché {drawn_card.rank} de {drawn_card.suit}"
    
    top_card = game.discard_pile[-1]
    rules = game.settings.rules
    if can_play_card(drawn_card, top_card, game.current_suit, game.pending_draw_two, rules):
        game.message += " - Vous pouvez la jouer !"
        return get_game_response(game)
    
    game.current_turn = "opponent"
    return get_game_response(game)

@api_router.post("/game/reorder")
async def reorder_cards(request: ReorderCardsRequest):
    game = games.get(request.game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Partie non trouvée")
    
    if len(request.new_order) != len(game.player_hand):
        raise HTTPException(status_code=400, detail="Nombre de cartes incorrect")
    
    current_cards = {(c.suit, c.rank) for c in game.player_hand}
    new_cards = {(c.suit, c.rank) for c in request.new_order}
    
    if current_cards != new_cards:
        raise HTTPException(status_code=400, detail="Cartes invalides")
    
    game.player_hand = request.new_order
    return {"success": True, "player_hand": [c.model_dump() for c in game.player_hand]}

@api_router.get("/game/{game_id}")
async def get_game(game_id: str):
    game = games.get(game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Partie non trouvée")
    return get_game_response(game)

async def update_scores_db(winner: str):
    score = await db.scores.find_one({}, {"_id": 0})
    if not score:
        score = {"player_wins": 0, "opponent_wins": 0, "games_played": 0}
    
    score["games_played"] += 1
    if winner == "player":
        score["player_wins"] += 1
    else:
        score["opponent_wins"] += 1
    
    await db.scores.update_one({}, {"$set": score}, upsert=True)

@api_router.get("/scores")
async def get_scores():
    score = await db.scores.find_one({}, {"_id": 0})
    if not score:
        return {"player_wins": 0, "opponent_wins": 0, "games_played": 0}
    return score

# ============== WEBSOCKET ==============

@app.websocket("/ws/{room_id}/{player_id}")
async def websocket_endpoint(websocket: WebSocket, room_id: str, player_id: str):
    await websocket.accept()
    
    if room_id not in websocket_connections:
        websocket_connections[room_id] = []
    websocket_connections[room_id].append(websocket)
    
    try:
        while True:
            data = await websocket.receive_json()
            
            if data.get("type") == "play_card":
                # Handle multiplayer card play
                pass
            elif data.get("type") == "draw_card":
                # Handle multiplayer draw
                pass
            
            await broadcast_to_room(room_id, data)
    except WebSocketDisconnect:
        websocket_connections[room_id].remove(websocket)
        if not websocket_connections[room_id]:
            del websocket_connections[room_id]

# Include router
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
