import React from 'react';
import { motion } from 'framer-motion';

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

export const Card = ({ 
  suit, 
  rank, 
  isFaceDown = false, 
  onClick, 
  isPlayable = true,
  delay = 0,
  isInHand = false 
}) => {
  const suitSymbol = SUIT_SYMBOLS[suit] || '?';
  const suitColor = SUIT_COLORS[suit] || 'text-slate-800';

  if (isFaceDown) {
    return (
      <motion.div
        data-testid={`card-facedown`}
        initial={{ y: -200, opacity: 0, rotateY: 180 }}
        animate={{ y: 0, opacity: 1, rotateY: 0 }}
        transition={{ 
          type: 'spring', 
          stiffness: 200, 
          damping: 20,
          delay: delay * 0.1 
        }}
        className="relative w-16 h-24 md:w-20 md:h-32 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 border-2 border-violet-400 shadow-lg select-none cursor-default flex items-center justify-center"
      >
        <div className="absolute inset-2 border-2 border-white/30 rounded-lg flex items-center justify-center">
          <span className="text-white/50 text-2xl font-bold">8</span>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      data-testid={`card-${suit}-${rank}`}
      initial={{ y: -200, opacity: 0, rotateY: 180 }}
      animate={{ y: 0, opacity: 1, rotateY: 0 }}
      whileHover={isInHand && isPlayable ? { 
        y: -20, 
        scale: 1.1, 
        zIndex: 100,
        transition: { type: 'spring', stiffness: 400, damping: 25 }
      } : {}}
      whileTap={isPlayable ? { scale: 0.95 } : {}}
      transition={{ 
        type: 'spring', 
        stiffness: 200, 
        damping: 20,
        delay: delay * 0.1 
      }}
      onClick={isPlayable ? onClick : undefined}
      style={{ zIndex: isInHand ? 1 : 'auto' }}
      className={`
        relative w-16 h-24 md:w-20 md:h-32 rounded-xl bg-white shadow-lg 
        border-2 border-slate-100 flex flex-col justify-between p-1.5 md:p-2 
        select-none transition-shadow
        ${isPlayable && isInHand ? 'cursor-pointer hover:shadow-[0_20px_50px_-12px_rgba(139,92,246,0.3)] hover:border-violet-300 hover:z-50' : 'cursor-default'}
        ${!isPlayable && isInHand ? 'opacity-60' : ''}
      `}
    >
      {/* Top left rank and suit */}
      <div className={`flex flex-col items-start leading-none ${suitColor}`}>
        <span className="text-lg md:text-xl font-black font-quicksand">{rank}</span>
        <span className="text-base md:text-lg">{suitSymbol}</span>
      </div>

      {/* Center suit (large, faded) */}
      <div className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-4xl md:text-5xl opacity-15 ${suitColor}`}>
        {suitSymbol}
      </div>

      {/* Bottom right rank and suit (rotated) */}
      <div className={`flex flex-col items-end leading-none rotate-180 ${suitColor}`}>
        <span className="text-lg md:text-xl font-black font-quicksand">{rank}</span>
        <span className="text-base md:text-lg">{suitSymbol}</span>
      </div>

      {/* Special card indicators */}
      {rank === '8' && (
        <div className="absolute -top-1 -right-1 w-5 h-5 md:w-6 md:h-6 bg-gradient-to-br from-violet-500 to-fuchsia-500 rounded-full flex items-center justify-center shadow-md">
          <span className="text-white text-xs font-bold">★</span>
        </div>
      )}
      {rank === '10' && (
        <div className="absolute -top-1 -right-1 w-5 h-5 md:w-6 md:h-6 bg-gradient-to-br from-cyan-400 to-cyan-600 rounded-full flex items-center justify-center shadow-md">
          <span className="text-white text-xs font-bold">↻</span>
        </div>
      )}
      {rank === 'A' && (
        <div className="absolute -top-1 -right-1 w-5 h-5 md:w-6 md:h-6 bg-gradient-to-br from-rose-400 to-rose-600 rounded-full flex items-center justify-center shadow-md">
          <span className="text-white text-xs font-bold">+2</span>
        </div>
      )}
      {rank === '7' && (
        <div className="absolute -top-1 -right-1 w-5 h-5 md:w-6 md:h-6 bg-gradient-to-br from-amber-400 to-amber-600 rounded-full flex items-center justify-center shadow-md">
          <span className="text-white text-xs font-bold">⏭</span>
        </div>
      )}
      {rank === 'J' && (
        <div className="absolute -top-1 -right-1 w-5 h-5 md:w-6 md:h-6 bg-gradient-to-br from-emerald-400 to-emerald-600 rounded-full flex items-center justify-center shadow-md">
          <span className="text-white text-xs font-bold">↩</span>
        </div>
      )}
      {rank === '2' && (
        <div className="absolute -top-1 -right-1 w-5 h-5 md:w-6 md:h-6 bg-gradient-to-br from-orange-400 to-orange-600 rounded-full flex items-center justify-center shadow-md">
          <span className="text-white text-xs font-bold">+2</span>
        </div>
      )}
    </motion.div>
  );
};

export default Card;
