# PRD - Le Jeu du 8 Américain (Crazy Eights)

## Date de création: Janvier 2026

## Problème Original
Créer un jeu du 8 américain (Crazy Eights) en français.

## Choix Utilisateur
- Mode: Joueur vs Ordinateur (IA)
- Règles: Classiques avec cartes spéciales (8 = changement de couleur)
- Design: Moderne et ludique

## Personas Utilisateurs
- Joueurs occasionnels de jeux de cartes
- Utilisateurs francophones
- Amateurs de jeux classiques

## Architecture
- **Frontend**: React 19 avec Framer Motion pour animations
- **Backend**: FastAPI avec stockage en mémoire pour les parties
- **Base de données**: MongoDB pour les scores globaux

## Fonctionnalités Implémentées
- [x] Interface de jeu complète en français
- [x] Distribution de 7 cartes à chaque joueur
- [x] Logique de jeu (correspondance couleur/rang)
- [x] Cartes 8 jokers avec sélection de couleur
- [x] IA adversaire intelligente
- [x] Pioche de cartes
- [x] Détection de fin de partie
- [x] Système de scores persistant (MongoDB)
- [x] Animations des cartes (Framer Motion)
- [x] Interface responsive
- [x] Modal de sélection de couleur pour les 8
- [x] Messages de jeu en français
- [x] **NOUVELLES RÈGLES SPÉCIALES:**
  - 10 = Rejouez immédiatement
  - As = L'adversaire pioche 2 cartes (sauf s'il a un As)
  - 7 = Saute le tour du suivant
  - Valet = Change le sens du jeu
  - 2 = +2 cartes cumulables (contre-attaque possible avec un autre 2)
- [x] Possibilité de piocher même avec des cartes jouables
- [x] Modal des règles avec icônes
- [x] Badges visuels sur les cartes spéciales
- [x] **NOUVELLES FONCTIONNALITÉS (Janvier 2026):**
  - Niveau de difficulté IA (Facile/Moyen/Difficile)
  - Vitesse de l'IA ajustable (Rapide/Normal/Lent)
  - Mode Tournoi (best of 2/3/5 manches)
  - Règles personnalisables (activer/désactiver chaque règle spéciale)
  - Réorganisation des cartes par glisser-déposer
  - Effets sonores (avec bouton on/off)
  - Indicateur visuel "IA réfléchit..."
- [x] **SYSTÈME DE PROFIL ET CLASSEMENT:**
  - Création de profil avec pseudo
  - 12 avatars personnalisables (🧙🤖👽🥷🏴‍☠️👸🤺🐱🐶🐉🦄👻)
  - Statistiques: victoires, défaites, meilleure série, tournois gagnés
  - Classement global des joueurs
- [x] **DÉFIS QUOTIDIENS:**
  - Nouveau défi chaque jour avec règles aléatoires
  - Récompenses en points (100-250 pts)
  - Types de défis: Sans Joker, Mode Turbo, Minimaliste, Chaos Total, Classique
- [x] **INFRASTRUCTURE MULTIJOUEUR:**
  - API WebSocket pour temps réel
  - Système de salons (création/rejoindre)
  - Base pour le mode multijoueur en ligne

## Backlog P0/P1/P2

### P0 (Critique) - Complété
- ✅ Jeu fonctionnel complet avec règles spéciales

### P1 (Important)
- [ ] Mode multijoueur local
- [ ] Historique des parties
- [ ] Carte 2 = +2 cartes cumulables

### P2 (Nice to have)
- [ ] Sons et effets sonores
- [ ] Mode sombre
- [ ] Tutoriel interactif
- [ ] Classement des joueurs
- [ ] Avatars personnalisables
- [ ] Niveaux de difficulté IA

## Prochaines Actions
1. Mode multijoueur en ligne
2. Système de comptes utilisateurs
3. Effets sonores
