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
    <div className="pile-area gap-6 md:gap-12">
      {/* Draw pile */}
      <div className="pile-container">
        <span className="pile-label text-[10px]">Pioche ({deckCount})</span>
        <motion.div
          data-testid="draw-pile"
          whileHover={canDraw ? { scale: 1.05 } : {}}
          whileTap={canDraw ? { scale: 0.95 } : {}}
          onClick={canDraw ? onDrawCard : undefined}
          className={`
            relative w-14 h-20 md:w-16 md:h-24 rounded-lg 
            bg-gradient-to-br from-violet-500 to-fuchsia-500 
            border border-violet-400 shadow-lg 
            flex items-center justify-center
            ${canDraw ? 'cursor-pointer pulse-glow' : 'cursor-default opacity-70'}
          `}
        >
          <span className="text-white text-xl md:text-2xl font-black">8</span>
          <div className="absolute -bottom-0.5 -right-0.5 w-full h-full rounded-lg bg-violet-600 -z-10" />
        </motion.div>
        
        {canDraw && pendingDrawTwo > 0 && (
          <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-[10px] font-bold text-rose-500 mt-1">
            Piocher +{pendingDrawTwo} !
          </motion.span>
        )}
      </div>

      {/* Discard pile */}
      <div className="pile-container">
        <span className="pile-label text-[10px]">Défausse</span>
        {topCard && (
          <motion.div key={`${topCard.suit}-${topCard.rank}`} initial={{ scale: 0.8 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 300 }}>
            <Card suit={topCard.suit} rank={topCard.rank} isPlayable={false} />
          </motion.div>
        )}
        
        <motion.div data-testid="current-suit-indicator" className="flex items-center gap-1 mt-1 px-2 py-1 bg-white rounded-lg shadow-sm border border-slate-100">
          <span className={`text-base ${suitColor}`}>{suitSymbol}</span>
          <span className="text-[10px] font-bold text-slate-600">{suitName}</span>
        </motion.div>
      </div>
    </div>
  );
};

export default GameTable;
