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
        initial={{ y: -100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 200, damping: 20, delay: delay * 0.05 }}
        className="relative w-10 h-14 md:w-12 md:h-18 lg:w-14 lg:h-20 rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 border border-violet-400 shadow-md select-none flex items-center justify-center"
      >
        <span className="text-white/50 text-sm font-bold">8</span>
      </motion.div>
    );
  }

  return (
    <motion.div
      data-testid={`card-${suit}-${rank}`}
      initial={{ y: -50, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      whileHover={isInHand && isPlayable ? { y: -12, scale: 1.08, zIndex: 100 } : {}}
      whileTap={isPlayable ? { scale: 0.95 } : {}}
      transition={{ type: 'spring', stiffness: 300, damping: 25, delay: delay * 0.03 }}
      onClick={isPlayable ? onClick : undefined}
      style={{ zIndex: isInHand ? 1 : 'auto' }}
      className={`
        relative w-12 h-16 md:w-14 md:h-20 lg:w-16 lg:h-24 rounded-lg bg-white shadow-md 
        border border-slate-200 flex flex-col justify-between p-1 md:p-1.5
        select-none transition-all
        ${isPlayable && isInHand ? 'cursor-pointer hover:shadow-lg hover:border-violet-300 hover:z-50' : 'cursor-default'}
        ${!isPlayable && isInHand ? 'opacity-50 grayscale-[30%]' : ''}
      `}
    >
      {/* Top left rank and suit */}
      <div className={`flex flex-col items-start leading-none ${suitColor}`}>
        <span className="text-sm md:text-base lg:text-lg font-black font-quicksand">{rank}</span>
        <span className="text-xs md:text-sm">{suitSymbol}</span>
      </div>

      {/* Center suit */}
      <div className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-xl md:text-2xl lg:text-3xl opacity-15 ${suitColor}`}>
        {suitSymbol}
      </div>

      {/* Bottom right rank and suit (rotated) */}
      <div className={`flex flex-col items-end leading-none rotate-180 ${suitColor}`}>
        <span className="text-sm md:text-base lg:text-lg font-black font-quicksand">{rank}</span>
        <span className="text-xs md:text-sm">{suitSymbol}</span>
      </div>

      {/* Special card badges - smaller */}
      {rank === '8' && (
        <div className="absolute -top-0.5 -right-0.5 w-4 h-4 md:w-5 md:h-5 bg-gradient-to-br from-violet-500 to-fuchsia-500 rounded-full flex items-center justify-center shadow">
          <span className="text-white text-[8px] md:text-[10px] font-bold">★</span>
        </div>
      )}
      {rank === '10' && (
        <div className="absolute -top-0.5 -right-0.5 w-4 h-4 md:w-5 md:h-5 bg-gradient-to-br from-cyan-400 to-cyan-600 rounded-full flex items-center justify-center shadow">
          <span className="text-white text-[8px] md:text-[10px] font-bold">↻</span>
        </div>
      )}
      {rank === 'A' && (
        <div className="absolute -top-0.5 -right-0.5 w-4 h-4 md:w-5 md:h-5 bg-gradient-to-br from-rose-400 to-rose-600 rounded-full flex items-center justify-center shadow">
          <span className="text-white text-[6px] md:text-[8px] font-bold">+2</span>
        </div>
      )}
      {rank === '7' && (
        <div className="absolute -top-0.5 -right-0.5 w-4 h-4 md:w-5 md:h-5 bg-gradient-to-br from-amber-400 to-amber-600 rounded-full flex items-center justify-center shadow">
          <span className="text-white text-[8px] md:text-[10px] font-bold">⏭</span>
        </div>
      )}
      {rank === 'J' && (
        <div className="absolute -top-0.5 -right-0.5 w-4 h-4 md:w-5 md:h-5 bg-gradient-to-br from-emerald-400 to-emerald-600 rounded-full flex items-center justify-center shadow">
          <span className="text-white text-[8px] md:text-[10px] font-bold">↩</span>
        </div>
      )}
      {rank === '2' && (
        <div className="absolute -top-0.5 -right-0.5 w-4 h-4 md:w-5 md:h-5 bg-gradient-to-br from-orange-400 to-orange-600 rounded-full flex items-center justify-center shadow">
          <span className="text-white text-[6px] md:text-[8px] font-bold">+2</span>
        </div>
      )}
    </motion.div>
  );
};

export default Card;
