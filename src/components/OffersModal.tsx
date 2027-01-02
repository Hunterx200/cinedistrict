import React, { useState } from 'react';
import { PROMO_CODES } from '../data/theatres';
import { BadgePercent, Check, Copy, Tag, X } from 'lucide-react';

interface OffersModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const OffersModal: React.FC<OffersModalProps> = ({ isOpen, onClose }) => {
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCopy = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1800);
  };

  return (
    <div
      className="ds-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="ds-modal-panel theme-surface w-full max-w-lg rounded-3xl bg-[#11141E] border border-white/15 p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BadgePercent className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-xl font-bold text-white">Offers &amp; Promo Codes</h2>
              <p className="text-xs text-zinc-400">Apply any code at Checkout to save on tickets &amp; snacks</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          {Object.entries(PROMO_CODES).map(([code, info]) => {
            const copied = copiedCode === code;
            return (
              <div
                key={code}
                className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#F84464]/15 border border-[#F84464]/30 text-[#FF6B84] font-mono text-xs font-bold">
                    <Tag className="w-3 h-3" />
                    {code}
                  </div>
                  <p className="text-sm font-semibold text-white">{info.label}</p>
                  <p className="text-xs text-zinc-400">
                    Valid on IMAX 2D, 4DX, Dolby Atmos, 2D &amp; F&amp;B orders
                  </p>
                </div>

                <button
                  onClick={() => handleCopy(code)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer shrink-0 ${
                    copied
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-white/[0.07] hover:bg-white/[0.14] border-white/15 text-white'
                  }`}
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
