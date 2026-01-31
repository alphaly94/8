from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import random
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict
import uuid
from datetime import datetime, timezone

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

# Models
class Card(BaseModel):
    suit: str
    rank: str

class GameRules(BaseModel):
    eight_wild: bool = True  # 8 = choose suit
    ten_replay: bool = True  # 10 = play again
    ace_draw_two: bool = True  # A = opponent draws 2
    seven_skip: bool = True  # 7 = skip turn
    jack_reverse: bool = True  # J = reverse direction
    two_cumulative: bool = True  # 2 = +2 cumulative

class GameSettings(BaseModel):
    ai_difficulty: str = "medium"  # easy, medium, hard
    ai_delay_ms: int = 1500  # AI thinking delay in ms
    rules: GameRules = GameRules()
    tournament_mode: bool = False
    rounds_to_win: int = 3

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
    pending_draw_two: int = 0  # Cumulative +2 count
    direction: int = 1
    settings: GameSettings = GameSettings()
    # Tournament mode
    tournament_player_wins: int = 0
    tournament_opponent_wins: int = 0
    tournament_round: int = 1
    tournament_over: bool = False

class PlayCardRequest(BaseModel):
    game_id: str
    card: Card
    chosen_suit: Optional[str] = None

class DrawCardRequest(BaseModel):
    game_id: str
    force_draw: bool = False

class NewGameRequest(BaseModel):
    settings: Optional[GameSettings] = None

class ReorderCardsRequest(BaseModel):
    game_id: str
    new_order: List[Card]

# Game storage
games: dict = {}

def create_deck() -> List[Card]:
    deck = [Card(suit=suit, rank=rank) for suit in SUITS for rank in RANKS]
    random.shuffle(deck)
    return deck

def can_play_card(card: Card, top_card: Card, current_suit: str, pending_draw: int, rules: GameRules) -> bool:
    # If there's pending +2, only a 2 can be played (if cumulative rule is on)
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
    """AI logic with difficulty levels"""
    top_card = game.discard_pile[-1]
    rules = game.settings.rules
    playable = get_playable_cards(game.opponent_hand, top_card, game.current_suit, game.pending_draw_two, rules)
    
    if not playable:
        return None
    
    difficulty = game.settings.ai_difficulty
    
    if difficulty == "easy":
        # Easy: Random play, sometimes makes mistakes
        card = random.choice(playable)
    elif difficulty == "hard":
        # Hard: Strategic play
        # Priority: Counter +2 > Special cards > Match suit > 8s last
        if game.pending_draw_two > 0:
            twos = [c for c in playable if c.rank == '2']
            if twos:
                return twos[0], None
        
        # Play cards that hurt opponent most
        priority_order = ['A', '7', '10', 'J']
        for priority_rank in priority_order:
            priority_cards = [c for c in playable if c.rank == priority_rank]
            if priority_cards:
                card = priority_cards[0]
                break
        else:
            # Play card from suit with most cards
            suit_counts = {}
            for c in game.opponent_hand:
                suit_counts[c.suit] = suit_counts.get(c.suit, 0) + 1
            
            non_eights = [c for c in playable if c.rank != '8']
            if non_eights:
                # Prefer cards from dominant suit
                best_card = max(non_eights, key=lambda c: suit_counts.get(c.suit, 0))
                card = best_card
            else:
                card = playable[0]
    else:  # medium
        # Medium: Balanced play
        if game.pending_draw_two > 0:
            twos = [c for c in playable if c.rank == '2']
            if twos:
                return twos[0], None
        
        non_eights = [c for c in playable if c.rank != '8']
        if non_eights:
            # Mix of random and strategic
            if random.random() < 0.5:
                card = random.choice(non_eights)
            else:
                special = [c for c in non_eights if c.rank in ['A', '7', '10', 'J']]
                card = random.choice(special) if special else random.choice(non_eights)
        else:
            card = playable[0]
    
    # Choose suit for 8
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
        "tournament_over": game.tournament_over
    }

def check_round_winner(game: GameState, winner: str):
    """Handle round/tournament end"""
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

@api_router.get("/")
async def root():
    return {"message": "8 Américain Game API"}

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

@api_router.post("/game/new")
async def new_game(request: Optional[NewGameRequest] = None):
    settings = request.settings if request and request.settings else GameSettings()
    deck = create_deck()
    
    player_hand = [deck.pop() for _ in range(7)]
    opponent_hand = [deck.pop() for _ in range(7)]
    
    # First card should not be special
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
        settings=settings
    )
    
    games[game.id] = game
    return get_game_response(game)

@api_router.post("/game/next-round")
async def next_round(game_id: str):
    """Start next round in tournament mode"""
    game = games.get(game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Partie non trouvée")
    
    if not game.settings.tournament_mode:
        raise HTTPException(status_code=400, detail="Mode tournoi non activé")
    
    if game.tournament_over:
        raise HTTPException(status_code=400, detail="Le tournoi est terminé")
    
    # Reset for new round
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
    
    # Find and remove card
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
    
    # Handle 8 (wild)
    if card_to_play.rank == '8' and rules.eight_wild:
        if request.chosen_suit and request.chosen_suit in SUITS:
            game.current_suit = request.chosen_suit
        else:
            game.current_suit = card_to_play.suit
        game.message = f"Vous avez joué un 8 ! Nouvelle couleur : {game.current_suit}"
    else:
        game.current_suit = card_to_play.suit
        game.message = apply_special_card_effects(game, card_to_play, is_player=True)
    
    # Check win
    if len(game.player_hand) == 0:
        check_round_winner(game, "player")
        await update_scores("player")
        return get_game_response(game)
    
    # Play again (10)
    if game.play_again:
        game.play_again = False
        game.message += " C'est encore votre tour !"
        return get_game_response(game)
    
    # Skip (7) or reverse (J)
    if card_to_play.rank in ['7', 'J'] and (rules.seven_skip or rules.jack_reverse):
        game.message += " C'est encore votre tour !"
        return get_game_response(game)
    
    # If pending +2 from player's 2 card, AI must handle it
    if game.pending_draw_two > 0:
        # Check if AI has a 2 to counter
        if has_card_rank(game.opponent_hand, '2') and rules.two_cumulative:
            # AI will counter - let AI turn process it
            game.current_turn = "opponent"
            return get_game_response(game)
        else:
            # AI must draw all pending cards
            drawn = draw_cards_from_deck(game, game.pending_draw_two)
            game.opponent_hand.extend(drawn)
            game.message += f" L'ordinateur pioche {game.pending_draw_two} cartes !"
            game.pending_draw_two = 0
            # After drawing, it's still player's turn (or AI plays normally)
            game.current_turn = "opponent"
            return get_game_response(game)

    # AI turn
    game.current_turn = "opponent"
    return get_game_response(game)

@api_router.post("/game/ai-turn")
async def ai_turn(game_id: str):
    """Process AI turn - called by frontend after delay"""
    game = games.get(game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Partie non trouvée")
    
    if game.game_over or game.current_turn != "opponent":
        return get_game_response(game)
    
    process_single_ai_turn(game)
    
    # Check if AI should play again
    if game.current_turn == "opponent" and not game.game_over:
        return get_game_response(game)
    
    return get_game_response(game)

def process_single_ai_turn(game: GameState):
    """Process a single AI action"""
    rules = game.settings.rules
    
    # Handle pending +2 - AI must counter with 2 or draw
    if game.pending_draw_two > 0:
        two_cards = [c for c in game.opponent_hand if c.rank == '2']
        if two_cards and rules.two_cumulative:
            # AI counters with a 2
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
                check_round_winner(game, "opponent")
                return
            
            game.current_turn = "player"
            return
        else:
            # AI must draw all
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
        
        # Check AI win
        if len(game.opponent_hand) == 0:
            check_round_winner(game, "opponent")
            return
        
        # Play again (10)
        if game.play_again:
            game.play_again = False
            # AI plays again - keep turn as opponent
            return
        
        # Skip (7) or reverse (J)
        if ai_card.rank in ['7', 'J']:
            # AI plays again
            return
        
        game.current_turn = "player"
    else:
        # AI draws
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
    
    # Handle pending +2
    if game.pending_draw_two > 0:
        drawn = draw_cards_from_deck(game, game.pending_draw_two)
        game.player_hand.extend(drawn)
        game.message = f"Vous piochez {game.pending_draw_two} cartes !"
        game.pending_draw_two = 0
        game.current_turn = "opponent"
        return get_game_response(game)
    
    # Normal draw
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
    """Reorder player's cards"""
    game = games.get(request.game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Partie non trouvée")
    
    # Validate cards match
    if len(request.new_order) != len(game.player_hand):
        raise HTTPException(status_code=400, detail="Nombre de cartes incorrect")
    
    # Check all cards exist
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

async def update_scores(winner: str):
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
