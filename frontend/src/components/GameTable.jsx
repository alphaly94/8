import React from 'react';
import { motion } from 'framer-motion';
import Card from './Card';

const SUIT_SYMBOLS = {
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
  spades: '♠'
};

const SUIT_COLORS = {
  hearts: 'text-rose-500',
  diamonds: 'text-rose-500',
  clubs: 'text-slate-800',
  spades: 'text-slate-800'
};

const SUIT_NAMES = {
  hearts: 'Cœur',
  diamonds: 'Carreau',
  clubs: 'Trèfle',
  spades: 'Pique'
};

export const GameTable = ({ 
  topCard, 
  currentSuit, 
  deckCount, 
  onDrawCard,
  canDraw,
  pendingDrawTwo = 0
}) => {
  const suitSymbol = SUIT_SYMBOLS[currentSuit] || '?';
  const suitColor = SUIT_COLORS[currentSuit] || 'text-slate-800';
  const suitName = SUIT_NAMES[currentSuit] || '';

  return (
    <div className="pile-area">
      {/* Draw pile */}
      <div className="pile-container">
        <span className="pile-label">Pioche ({deckCount})</span>
        <motion.div
          data-testid="draw-pile"
          whileHover={canDraw ? { scale: 1.05 } : {}}
          whileTap={canDraw ? { scale: 0.95 } : {}}
          onClick={canDraw ? onDrawCard : undefined}
          className={`
            relative w-20 h-32 md:w-24 md:h-36 rounded-xl 
            bg-gradient-to-br from-violet-500 to-fuchsia-500 
            border-2 border-violet-400 shadow-xl 
            flex items-center justify-center
            ${canDraw ? 'cursor-pointer pulse-glow' : 'cursor-default opacity-70'}
          `}
        >
          <div className="absolute inset-2 border-2 border-white/30 rounded-lg flex items-center justify-center">
            <span className="text-white text-3xl font-black">8</span>
          </div>
          
          {/* Stack effect */}
          <div className="absolute -bottom-1 -right-1 w-full h-full rounded-xl bg-violet-600 -z-10" />
          <div className="absolute -bottom-2 -right-2 w-full h-full rounded-xl bg-violet-700 -z-20" />
        </motion.div>
        
        {canDraw && (
          <motion.span 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className={`text-xs font-bold mt-1 ${pendingDrawTwo > 0 ? 'text-rose-500' : 'text-violet-500'}`}
          >
            {pendingDrawTwo > 0 ? `Piocher +${pendingDrawTwo} cartes !` : 'Cliquez pour piocher'}
          </motion.span>
        )}
      </div>

      {/* Discard pile */}
      <div className="pile-container">
        <span className="pile-label">Défausse</span>
        {topCard && (
          <motion.div
            key={`${topCard.suit}-${topCard.rank}`}
            initial={{ scale: 0.5, rotateZ: -180 }}
            animate={{ scale: 1, rotateZ: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
          >
            <Card 
              suit={topCard.suit} 
              rank={topCard.rank} 
              isPlayable={false}
            />
          </motion.div>
        )}
        
        {/* Current suit indicator */}
        <motion.div 
          data-testid="current-suit-indicator"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="current-suit-indicator mt-2"
        >
          <span className="text-xs font-bold text-slate-500 uppercase">Couleur:</span>
          <span className={`text-xl ${suitColor}`}>{suitSymbol}</span>
          <span className="text-sm font-bold text-slate-700">{suitName}</span>
        </motion.div>
      </div>
    </div>
  );
};

export default GameTable;
