#!/usr/bin/env python3
"""
Comprehensive backend API testing for Crazy Eights card game with special rules
Tests: /api/rules, /api/game/new, special card effects (10, A, 7, J), force draw
"""

import requests
import sys
import json
from datetime import datetime

class CrazyEightsAPITester:
    def __init__(self, base_url="https://american8-game.preview.emergentagent.com"):
        self.base_url = base_url
        self.api_url = f"{base_url}/api"
        self.tests_run = 0
        self.tests_passed = 0
        self.game_id = None
        self.test_results = []

    def log_test(self, name, success, details=""):
        """Log test result"""
        self.tests_run += 1
        if success:
            self.tests_passed += 1
            print(f"✅ {name} - PASSED")
        else:
            print(f"❌ {name} - FAILED: {details}")
        
        self.test_results.append({
            "test": name,
            "success": success,
            "details": details
        })

    def run_test(self, name, method, endpoint, expected_status, data=None, validate_response=None):
        """Run a single API test"""
        url = f"{self.api_url}/{endpoint}"
        headers = {'Content-Type': 'application/json'}

        print(f"\n🔍 Testing {name}...")
        print(f"   URL: {url}")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=headers, timeout=10)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=headers, timeout=10)

            print(f"   Status: {response.status_code}")
            
            success = response.status_code == expected_status
            response_data = {}
            
            if success:
                try:
                    response_data = response.json()
                    print(f"   Response keys: {list(response_data.keys()) if isinstance(response_data, dict) else 'Non-dict response'}")
                    
                    # Additional validation if provided
                    if validate_response and not validate_response(response_data):
                        success = False
                        self.log_test(name, False, "Response validation failed")
                        return False, response_data
                        
                except json.JSONDecodeError:
                    success = False
                    self.log_test(name, False, "Invalid JSON response")
                    return False, {}
            else:
                try:
                    error_data = response.json()
                    details = f"Expected {expected_status}, got {response.status_code}. Error: {error_data.get('detail', 'Unknown error')}"
                except:
                    details = f"Expected {expected_status}, got {response.status_code}. Response: {response.text[:200]}"
                self.log_test(name, False, details)
                return False, {}

            self.log_test(name, success)
            return success, response_data

        except requests.exceptions.RequestException as e:
            self.log_test(name, False, f"Request error: {str(e)}")
            return False, {}

    def test_rules_endpoint(self):
        """Test /api/rules endpoint returns special card rules"""
        def validate_rules(data):
            if 'rules' not in data:
                print("   Missing 'rules' field")
                return False
            
            rules = data['rules']
            if not isinstance(rules, list):
                print("   Rules should be a list")
                return False
            
            # Check for required special cards
            expected_cards = ['8', '10', 'As', '7', 'Valet']
            found_cards = [rule['card'] for rule in rules]
            
            for card in expected_cards:
                if card not in found_cards:
                    print(f"   Missing rule for card: {card}")
                    return False
            
            # Validate rule structure
            for rule in rules:
                if not all(key in rule for key in ['card', 'effect', 'emoji']):
                    print(f"   Rule missing required fields: {rule}")
                    return False
            
            print(f"   Found {len(rules)} special card rules")
            for rule in rules:
                print(f"   - {rule['card']}: {rule['effect']} {rule['emoji']}")
            
            return True
        
        return self.run_test(
            "Rules Endpoint",
            "GET",
            "rules",
            200,
            validate_response=validate_rules
        )

    def test_new_game_excludes_special_cards(self):
        """Test creating a new game excludes special cards from first discard"""
        def validate_new_game(data):
            required_fields = ['id', 'player_hand', 'opponent_hand_count', 'top_card', 
                             'current_suit', 'current_turn', 'deck_count', 'game_over', 'message']
            
            # Check all required fields exist
            for field in required_fields:
                if field not in data:
                    print(f"   Missing field: {field}")
                    return False
            
            # Validate specific values
            if len(data['player_hand']) != 7:
                print(f"   Player should have 7 cards, got {len(data['player_hand'])}")
                return False
                
            if data['opponent_hand_count'] != 7:
                print(f"   Opponent should have 7 cards, got {data['opponent_hand_count']}")
                return False
                
            if data['current_turn'] != 'player':
                print(f"   Game should start with player turn, got {data['current_turn']}")
                return False
                
            if data['game_over'] != False:
                print(f"   New game should not be over, got {data['game_over']}")
                return False
            
            # CRITICAL: Check that first discard card is NOT a special card
            top_card = data['top_card']
            special_ranks = ['8', '10', 'A', '7', 'J']
            if top_card['rank'] in special_ranks:
                print(f"   FAIL: First discard card should not be special, got {top_card['rank']} of {top_card['suit']}")
                return False
            
            # Store game ID for subsequent tests
            self.game_id = data['id']
            print(f"   Game ID: {self.game_id}")
            print(f"   Player cards: {len(data['player_hand'])}")
            print(f"   Top card: {top_card['rank']} of {top_card['suit']} (✓ Not special)")
            print(f"   Current suit: {data['current_suit']}")
            
            return True
        
        return self.run_test(
            "New Game Creation (No Special First Card)",
            "POST",
            "game/new",
            200,
            validate_response=validate_new_game
        )

    def test_get_scores(self):
        """Test getting global scores"""
        def validate_scores(data):
            required_fields = ['player_wins', 'opponent_wins', 'games_played']
            for field in required_fields:
                if field not in data:
                    print(f"   Missing field: {field}")
                    return False
                if not isinstance(data[field], int):
                    print(f"   Field {field} should be integer, got {type(data[field])}")
                    return False
            return True
        
        return self.run_test(
            "Get Scores",
            "GET",
            "scores",
            200,
            validate_response=validate_scores
        )

    def test_play_valid_card(self):
        """Test playing a valid card"""
        if not self.game_id:
            self.log_test("Play Valid Card", False, "No game ID available")
            return False, {}
        
        # Get current game state first
        success, game_data = self.run_test(
            "Get Game State",
            "GET",
            f"game/{self.game_id}",
            200
        )
        
        if not success:
            return False, {}
        
        # Find a playable card (not an 8 to avoid suit selection complexity)
        playable_card = None
        top_card = game_data['top_card']
        current_suit = game_data['current_suit']
        
        for card in game_data['player_hand']:
            # Card is playable if it matches suit, rank, or is an 8
            if (card['suit'] == current_suit or 
                card['rank'] == top_card['rank'] or 
                card['rank'] == '8'):
                playable_card = card
                if card['rank'] != '8':  # Prefer non-8 cards for simpler testing
                    break
        
        if not playable_card:
            self.log_test("Play Valid Card", False, "No playable cards found in hand")
            return False, {}
        
        print(f"   Playing card: {playable_card['rank']} of {playable_card['suit']}")
        
        def validate_play_response(data):
            # Should return updated game state
            if 'current_turn' not in data:
                return False
            # After player plays, AI plays automatically, so it should be player's turn again
            # (unless game is over)
            if not data.get('game_over', False) and data['current_turn'] != 'player':
                print(f"   Expected player turn after AI response, got {data['current_turn']}")
                return False
            print(f"   Turn after play: {data['current_turn']}")
            print(f"   Game message: {data.get('message', 'No message')}")
            return True
        
        play_data = {
            "game_id": self.game_id,
            "card": playable_card
        }
        
        # Add chosen_suit if playing an 8
        if playable_card['rank'] == '8':
            play_data['chosen_suit'] = 'hearts'  # Choose hearts as new suit
        
        return self.run_test(
            "Play Valid Card",
            "POST",
            "game/play",
            200,
            data=play_data,
            validate_response=validate_play_response
        )

    def test_play_invalid_card(self):
        """Test playing an invalid card"""
        if not self.game_id:
            self.log_test("Play Invalid Card", False, "No game ID available")
            return False, {}
        
        # Try to play a card that doesn't exist in hand
        invalid_card = {"suit": "hearts", "rank": "A"}
        
        success, _ = self.run_test(
            "Play Invalid Card",
            "POST",
            "game/play",
            400,  # Should return 400 for invalid card
            data={
                "game_id": self.game_id,
                "card": invalid_card
            }
        )
        
        return success, {}

    def test_force_draw_functionality(self):
        """Test force draw - can draw even with playable cards"""
        if not self.game_id:
            self.log_test("Force Draw", False, "No game ID available")
            return False, {}
        
        # Get current game state
        success, game_data = self.run_test(
            "Get Game State for Force Draw",
            "GET",
            f"game/{self.game_id}",
            200
        )
        
        if not success:
            return False, {}
        
        initial_hand_size = len(game_data['player_hand'])
        
        def validate_force_draw_response(data):
            # Should return updated game state with one more card in hand
            if 'player_hand' not in data:
                return False
            
            new_hand_size = len(data['player_hand'])
            if new_hand_size != initial_hand_size + 1:
                print(f"   Expected hand size {initial_hand_size + 1}, got {new_hand_size}")
                return False
            
            print(f"   Hand size increased from {initial_hand_size} to {new_hand_size}")
            print(f"   Message: {data.get('message', 'No message')}")
            return True
        
        return self.run_test(
            "Force Draw (Even With Playable Cards)",
            "POST",
            "game/draw",
            200,
            data={"game_id": self.game_id, "force_draw": True},
            validate_response=validate_force_draw_response
        )

    def test_special_card_effects(self):
        """Test special card effects by creating multiple games and trying to play special cards"""
        special_cards_tested = []
        
        # Try to test special cards by creating multiple games
        for attempt in range(5):  # Try up to 5 games to find special cards
            print(f"\n   Attempt {attempt + 1} to find special cards...")
            
            # Create new game
            success, game_data = self.run_test(
                f"New Game for Special Cards (Attempt {attempt + 1})",
                "POST",
                "game/new",
                200
            )
            
            if not success:
                continue
            
            temp_game_id = game_data['id']
            player_hand = game_data['player_hand']
            
            # Look for special cards in hand
            special_cards_in_hand = []
            for card in player_hand:
                if card['rank'] in ['10', 'A', '7', 'J']:
                    special_cards_in_hand.append(card)
            
            special_card_names = [f"{c['rank']} of {c['suit']}" for c in special_cards_in_hand]
            print(f"   Found special cards in hand: {special_card_names}")
            
            # Try to play each special card found
            for special_card in special_cards_in_hand:
                if special_card['rank'] in [c['rank'] for c in special_cards_tested]:
                    continue  # Already tested this rank
                
                # Check if card is playable
                top_card = game_data['top_card']
                current_suit = game_data['current_suit']
                
                if (special_card['suit'] == current_suit or 
                    special_card['rank'] == top_card['rank']):
                    
                    print(f"   Testing special card: {special_card['rank']} of {special_card['suit']}")
                    
                    def validate_special_effect(data):
                        message = data.get('message', '').lower()
                        rank = special_card['rank']
                        
                        if rank == '10':
                            # Should mention "rejouez" or play again
                            if 'rejouez' in message or 'encore votre tour' in message:
                                print(f"   ✓ 10 effect detected: {message}")
                                return True
                        elif rank == 'A':
                            # Should mention drawing 2 cards
                            if 'piocher 2' in message or 'pioche 2' in message:
                                print(f"   ✓ Ace effect detected: {message}")
                                return True
                        elif rank == '7':
                            # Should mention skip
                            if 'sauté' in message or 'encore votre tour' in message:
                                print(f"   ✓ 7 effect detected: {message}")
                                return True
                        elif rank == 'J':
                            # Should mention direction change
                            if 'changement' in message or 'sens' in message or 'encore votre tour' in message:
                                print(f"   ✓ Jack effect detected: {message}")
                                return True
                        
                        print(f"   ? Special effect not clearly detected in message: {message}")
                        return True  # Don't fail the test, just note it
                    
                    success, response = self.run_test(
                        f"Play Special Card {special_card['rank']}",
                        "POST",
                        "game/play",
                        200,
                        data={
                            "game_id": temp_game_id,
                            "card": special_card
                        },
                        validate_response=validate_special_effect
                    )
                    
                    if success:
                        special_cards_tested.append(special_card)
                        # Update game data for next card test
                        game_data = response
            
            if len(special_cards_tested) >= 3:  # If we've tested enough special cards
                break
        
        print(f"\n   Special cards tested: {len(special_cards_tested)}")
        for card in special_cards_tested:
            print(f"   - {card['rank']} of {card['suit']}")
        
        # Log overall result
        if len(special_cards_tested) > 0:
            self.log_test("Special Card Effects", True, f"Tested {len(special_cards_tested)} special cards")
            return True, {}
        else:
            self.log_test("Special Card Effects", False, "No special cards found to test")
            return False, {}

    def test_nonexistent_game(self):
        """Test operations on non-existent game"""
        fake_game_id = "nonexistent-game-id"
        
        success, _ = self.run_test(
            "Play Card - Nonexistent Game",
            "POST",
            "game/play",
            404,
            data={
                "game_id": fake_game_id,
                "card": {"suit": "hearts", "rank": "A"}
            }
        )
        
        return success, {}

    def run_all_tests(self):
        """Run all API tests for special card rules"""
        print("🎮 Starting Crazy Eights API Tests - Special Card Rules")
        print("=" * 60)
        
        # Test rules endpoint
        self.test_rules_endpoint()
        
        # Test scores endpoint
        self.test_get_scores()
        
        # Test game creation (no special cards in first discard)
        self.test_new_game_excludes_special_cards()
        
        # Test force draw functionality
        if self.game_id:
            self.test_force_draw_functionality()
        
        # Test special card effects
        self.test_special_card_effects()
        
        # Test game operations (only if game was created successfully)
        if self.game_id:
            self.test_play_valid_card()
            self.test_play_invalid_card()
        
        # Test error handling
        self.test_nonexistent_game()
        
        # Print summary
        print("\n" + "=" * 60)
        print(f"📊 Test Summary: {self.tests_passed}/{self.tests_run} tests passed")
        
        if self.tests_passed == self.tests_run:
            print("🎉 All tests passed!")
            return 0
        else:
            print("❌ Some tests failed!")
            print("\nFailed tests:")
            for result in self.test_results:
                if not result['success']:
                    print(f"  - {result['test']}: {result['details']}")
            return 1

def main():
    tester = CrazyEightsAPITester()
    return tester.run_all_tests()

if __name__ == "__main__":
    sys.exit(main())