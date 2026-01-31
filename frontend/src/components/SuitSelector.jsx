import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const SUITS = [
  { id: 'hearts', symbol: '♥', color: 'text-rose-500', name: 'Cœur' },
  { id: 'diamonds', symbol: '♦', color: 'text-rose-500', name: 'Carreau' },
  { id: 'clubs', symbol: '♣', color: 'text-slate-800', name: 'Trèfle' },
  { id: 'spades', symbol: '♠', color: 'text-slate-800', name: 'Pique' }
];

export const SuitSelector = ({ isOpen, onSelect, onClose }) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50"
            onClick={onClose}
          />
          
          {/* Modal */}
          <motion.div
            data-testid="suit-selector-modal"
            initial={{ opacity: 0, scale: 0.8, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 20 }}
            transition={{ type: 'spring', stiffness: 300, damping: 25 }}
            className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 modal-glass"
          >
            <h2 className="text-2xl font-black text-center mb-6 text-slate-800">
              Choisissez une couleur
            </h2>
            
            <div className="grid grid-cols-2 gap-4">
              {SUITS.map((suit) => (
                <motion.button
                  key={suit.id}
                  data-testid={`suit-btn-${suit.id}`}
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => onSelect(suit.id)}
                  className={`
                    suit-btn ${suit.id}
                    flex flex-col items-center justify-center gap-1
                    w-24 h-24 rounded-xl
                    bg-white border-2 border-slate-200
                    hover:border-violet-400 hover:shadow-lg
                    transition-all
                  `}
                >
                  <span className={`text-4xl ${suit.color}`}>{suit.symbol}</span>
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wide">
                    {suit.name}
                  </span>
                </motion.button>
              ))}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

export default SuitSelector;
