from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import random
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
import uuid
from datetime import datetime, timezone

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Card definitions
SUITS = ['hearts', 'diamonds', 'clubs', 'spades']
RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']

# Special cards rules:
# 8 = Wild (choose suit)
# 10 = Play again
# A = Opponent draws 2 cards (unless they have an Ace)
# 7 = Skip next player's turn
# J = Change direction (in 2 player = skip turn)

# Models
class Card(BaseModel):
    suit: str
    rank: str

class GameState(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    player_hand: List[Card] = []
    opponent_hand: List[Card] = []
    deck: List[Card] = []
    discard_pile: List[Card] = []
    current_suit: str = ""
    current_turn: str = "player"  # "player" or "opponent"
    game_over: bool = False
    winner: Optional[str] = None
    message: str = ""
    player_score: int = 0
    opponent_score: int = 0
    play_again: bool = False  # For 10 card effect
    pending_draw_two: bool = False  # For Ace effect
    direction: int = 1  # 1 = normal, -1 = reversed (for Jack)

class PlayCardRequest(BaseModel):
    game_id: str
    card: Card
    chosen_suit: Optional[str] = None  # For when playing an 8

class DrawCardRequest(BaseModel):
    game_id: str
    force_draw: bool = False  # Allow drawing even with playable cards

class ScoreRecord(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    player_wins: int = 0
    opponent_wins: int = 0
    games_played: int = 0
    timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

# Game storage (in-memory for simplicity, with MongoDB for scores)
games: dict = {}

def create_deck() -> List[Card]:
    """Create a standard 52-card deck"""
    deck = [Card(suit=suit, rank=rank) for suit in SUITS for rank in RANKS]
    random.shuffle(deck)
    return deck

def can_play_card(card: Card, top_card: Card, current_suit: str) -> bool:
    """Check if a card can be played"""
    if card.rank == '8':
        return True  # 8s are wild
    if card.suit == current_suit:
        return True
    if card.rank == top_card.rank:
        return True
    return False

def get_playable_cards(hand: List[Card], top_card: Card, current_suit: str) -> List[Card]:
    """Get all playable cards from a hand"""
    return [card for card in hand if can_play_card(card, top_card, current_suit)]

def has_card_rank(hand: List[Card], rank: str) -> bool:
    """Check if hand contains a card of specific rank"""
    return any(c.rank == rank for c in hand)

def draw_cards_from_deck(game: GameState, count: int) -> List[Card]:
    """Draw multiple cards from deck, reshuffling if necessary"""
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
    """AI logic to play a card"""
    top_card = game.discard_pile[-1]
    playable = get_playable_cards(game.opponent_hand, top_card, game.current_suit)
    
    if not playable:
        return None
    
    # Strategy: Prioritize special cards, save 8s for when needed
    # Priority: 10 (play again) > 7 (skip) > A (draw 2) > J (direction) > normal > 8
    priority_order = ['10', '7', 'A', 'J']
    
    for priority_rank in priority_order:
        priority_cards = [c for c in playable if c.rank == priority_rank]
        if priority_cards:
            card = random.choice(priority_cards)
            chosen_suit = None
            if card.rank == '8':
                suit_counts = {}
                for c in game.opponent_hand:
                    if c != card:
                        suit_counts[c.suit] = suit_counts.get(c.suit, 0) + 1
                if suit_counts:
                    chosen_suit = max(suit_counts, key=suit_counts.get)
                else:
                    chosen_suit = random.choice(SUITS)
            return card, chosen_suit
    
    # Play non-special, non-8 cards
    normal_cards = [c for c in playable if c.rank not in ['8', '10', '7', 'A', 'J']]
    if normal_cards:
        return random.choice(normal_cards), None
    
    # Last resort: play 8
    eights = [c for c in playable if c.rank == '8']
    if eights:
        card = eights[0]
        suit_counts = {}
        for c in game.opponent_hand:
            if c != card:
                suit_counts[c.suit] = suit_counts.get(c.suit, 0) + 1
        if suit_counts:
            chosen_suit = max(suit_counts, key=suit_counts.get)
        else:
            chosen_suit = random.choice(SUITS)
        return card, chosen_suit
    
    return None

def calculate_hand_points(hand: List[Card]) -> int:
    """Calculate points remaining in hand"""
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
        else:
            points += int(card.rank) if card.rank.isdigit() else 10
    return points

def apply_special_card_effects(game: GameState, card: Card, is_player: bool) -> str:
    """Apply special card effects and return message"""
    message_parts = []
    player_name = "Vous avez" if is_player else "L'ordinateur a"
    
    if card.rank == '10':
        # Play again
        game.play_again = True
        message_parts.append(f"{player_name} joué un 10 - {'Rejouez' if is_player else 'Il rejoue'} !")
    
    elif card.rank == 'A':
        # Opponent draws 2 unless they have an Ace
        opponent_hand = game.opponent_hand if is_player else game.player_hand
        if has_card_rank(opponent_hand, 'A'):
            message_parts.append(f"{player_name} joué un As - mais l'adversaire en a un aussi !")
        else:
            game.pending_draw_two = True
            target = "L'ordinateur" if is_player else "Vous"
            message_parts.append(f"{player_name} joué un As - {target} {'doit' if not is_player else 'devez'} piocher 2 cartes !")
    
    elif card.rank == '7':
        # Skip turn
        message_parts.append(f"{player_name} joué un 7 - Tour sauté !")
    
    elif card.rank == 'J':
        # Change direction (in 2 player game, effectively skips)
        game.direction *= -1
        message_parts.append(f"{player_name} joué un Valet - Changement de sens !")
    
    else:
        message_parts.append(f"{player_name} joué {card.rank} de {card.suit}")
    
    return " ".join(message_parts)

def process_pending_effects(game: GameState, for_player: bool):
    """Process any pending effects (like draw 2)"""
    if game.pending_draw_two:
        game.pending_draw_two = False
        target_hand = game.player_hand if for_player else game.opponent_hand
        drawn = draw_cards_from_deck(game, 2)
        target_hand.extend(drawn)
        who = "Vous avez" if for_player else "L'ordinateur a"
        game.message += f" {who} pioché 2 cartes."

@api_router.get("/")
async def root():
    return {"message": "8 Américain Game API"}

@api_router.get("/rules")
async def get_rules():
    """Get game rules"""
    return {
        "rules": [
            {"card": "8", "effect": "Joker - Choisissez la couleur", "emoji": "🃏"},
            {"card": "10", "effect": "Rejouez immédiatement", "emoji": "🔄"},
            {"card": "As", "effect": "L'adversaire pioche 2 cartes (sauf s'il a un As)", "emoji": "⬆️"},
            {"card": "7", "effect": "Saute le tour du suivant", "emoji": "⏭️"},
            {"card": "Valet", "effect": "Change le sens du jeu", "emoji": "↩️"}
        ]
    }

@api_router.post("/game/new")
async def new_game():
    """Start a new game"""
    deck = create_deck()
    
    # Deal 7 cards to each player
    player_hand = [deck.pop() for _ in range(7)]
    opponent_hand = [deck.pop() for _ in range(7)]
    
    # Draw first card for discard pile (redraw if it's a special card)
    first_card = deck.pop()
    while first_card.rank in ['8', '10', 'A', '7', 'J']:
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
        pending_draw_two=False
    )
    
    games[game.id] = game
    
    return get_game_response(game)

@api_router.post("/game/play")
async def play_card(request: PlayCardRequest):
    """Play a card"""
    game = games.get(request.game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Partie non trouvée")
    
    if game.game_over:
        raise HTTPException(status_code=400, detail="La partie est terminée")
    
    if game.current_turn != "player":
        raise HTTPException(status_code=400, detail="Ce n'est pas votre tour")
    
    # Find and remove card from player's hand
    card_to_play = None
    for i, c in enumerate(game.player_hand):
        if c.suit == request.card.suit and c.rank == request.card.rank:
            card_to_play = game.player_hand.pop(i)
            break
    
    if not card_to_play:
        raise HTTPException(status_code=400, detail="Carte non trouvée dans votre main")
    
    top_card = game.discard_pile[-1]
    if not can_play_card(card_to_play, top_card, game.current_suit):
        game.player_hand.append(card_to_play)
        raise HTTPException(status_code=400, detail="Carte invalide. Elle doit correspondre à la couleur ou au rang.")
    
    # Play the card
    game.discard_pile.append(card_to_play)
    
    # Handle 8 (wild card)
    if card_to_play.rank == '8':
        if request.chosen_suit and request.chosen_suit in SUITS:
            game.current_suit = request.chosen_suit
        else:
            game.current_suit = card_to_play.suit
        game.message = f"Vous avez joué un 8 ! Nouvelle couleur : {game.current_suit}"
    else:
        game.current_suit = card_to_play.suit
        # Apply special card effects
        game.message = apply_special_card_effects(game, card_to_play, is_player=True)
    
    # Check if player won
    if len(game.player_hand) == 0:
        game.game_over = True
        game.winner = "player"
        game.opponent_score += calculate_hand_points(game.opponent_hand)
        game.message = "Félicitations ! Vous avez gagné ! 🎉"
        await update_scores("player")
        return get_game_response(game)
    
    # Handle play again (10)
    if game.play_again:
        game.play_again = False
        game.message += " C'est encore votre tour !"
        return get_game_response(game)
    
    # Handle skip (7) or direction change (J) - in 2 player, both skip opponent
    if card_to_play.rank in ['7', 'J']:
        # Opponent's turn is skipped, player plays again
        game.message += " C'est encore votre tour !"
        return get_game_response(game)
    
    # Process pending draw 2 for opponent
    if game.pending_draw_two:
        process_pending_effects(game, for_player=False)
    
    # AI turn
    game.current_turn = "opponent"
    process_ai_turn(game)
    
    return get_game_response(game)

@api_router.post("/game/draw")
async def draw_card(request: DrawCardRequest):
    """Draw a card from deck"""
    game = games.get(request.game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Partie non trouvée")
    
    if game.game_over:
        raise HTTPException(status_code=400, detail="La partie est terminée")
    
    if game.current_turn != "player":
        raise HTTPException(status_code=400, detail="Ce n'est pas votre tour")
    
    # Allow drawing even with playable cards if force_draw is True
    if not request.force_draw:
        top_card = game.discard_pile[-1]
        playable = get_playable_cards(game.player_hand, top_card, game.current_suit)
        if playable:
            # Now we allow this but inform the player
            pass  # Continue to draw
    
    # Draw a card
    if not game.deck:
        if len(game.discard_pile) > 1:
            reshuffle_deck(game)
        else:
            game.message = "Plus de cartes à piocher !"
            game.current_turn = "opponent"
            process_ai_turn(game)
            return get_game_response(game)
    
    drawn_card = game.deck.pop()
    game.player_hand.append(drawn_card)
    game.message = f"Vous avez pioché {drawn_card.rank} de {drawn_card.suit}"
    
    # Check if drawn card can be played
    top_card = game.discard_pile[-1]
    if can_play_card(drawn_card, top_card, game.current_suit):
        game.message += " - Vous pouvez la jouer !"
        return get_game_response(game)
    
    # Player turn ends, AI plays
    game.current_turn = "opponent"
    process_ai_turn(game)
    
    return get_game_response(game)

def process_ai_turn(game: GameState):
    """Process AI turn with special card effects"""
    # Process any pending effects first
    if game.pending_draw_two:
        process_pending_effects(game, for_player=False)
    
    ai_plays_again = True
    
    while ai_plays_again and not game.game_over:
        ai_plays_again = False
        ai_result = ai_play(game)
        
        if ai_result:
            ai_card, ai_chosen_suit = ai_result
            for i, c in enumerate(game.opponent_hand):
                if c.suit == ai_card.suit and c.rank == ai_card.rank:
                    game.opponent_hand.pop(i)
                    break
            
            game.discard_pile.append(ai_card)
            
            if ai_card.rank == '8' and ai_chosen_suit:
                game.current_suit = ai_chosen_suit
                game.message = f"L'ordinateur a joué un 8 et a choisi {ai_chosen_suit}"
            else:
                game.current_suit = ai_card.suit
                game.message = apply_special_card_effects(game, ai_card, is_player=False)
            
            # Check if AI won
            if len(game.opponent_hand) == 0:
                game.game_over = True
                game.winner = "opponent"
                game.player_score += calculate_hand_points(game.player_hand)
                game.message = "L'ordinateur a gagné ! Retentez votre chance !"
                return
            
            # Handle play again (10)
            if game.play_again:
                game.play_again = False
                ai_plays_again = True
                continue
            
            # Handle skip (7) or direction change (J) - AI skips player
            if ai_card.rank in ['7', 'J']:
                ai_plays_again = True
                continue
            
            # Process pending draw 2 for player
            if game.pending_draw_two:
                process_pending_effects(game, for_player=True)
        else:
            # AI draws
            if game.deck:
                drawn = game.deck.pop()
                game.opponent_hand.append(drawn)
                game.message = "L'ordinateur a pioché une carte."
                
                # Reshuffle if deck empty
                if not game.deck and len(game.discard_pile) > 1:
                    reshuffle_deck(game)
    
    game.current_turn = "player"

def reshuffle_deck(game: GameState):
    """Reshuffle discard pile into deck"""
    top_card = game.discard_pile.pop()
    game.deck = game.discard_pile
    random.shuffle(game.deck)
    game.discard_pile = [top_card]

def get_game_response(game: GameState):
    """Get standardized game response"""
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
        "direction": game.direction
    }

@api_router.get("/game/{game_id}")
async def get_game(game_id: str):
    """Get current game state"""
    game = games.get(game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Partie non trouvée")
    return get_game_response(game)

async def update_scores(winner: str):
    """Update scores in MongoDB"""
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
    """Get global scores"""
    score = await db.scores.find_one({}, {"_id": 0})
    if not score:
        return {"player_wins": 0, "opponent_wins": 0, "games_played": 0}
    return score

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
