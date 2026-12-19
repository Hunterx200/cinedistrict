import React from 'react';
import { City } from '../types/cinema';
import { CITIES } from '../data/theatres';
import { MapPin, X, Check } from 'lucide-react';

interface CityModalProps {
  isOpen: boolean;
  selectedCity: City;
  onSelectCity: (city: City) => void;
  onClose: () => void;
}

export const CityModal: React.FC<CityModalProps> = ({
  isOpen,
  selectedCity,
  onSelectCity,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="theme-surface w-full max-w-lg rounded-3xl bg-[#11141E] border border-white/15 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-display text-xl font-bold text-white">Select Your City</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Discover cinemas &amp; showtimes near you
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {CITIES.map((c) => {
            const active = c.name === selectedCity;
            return (
              <button
                key={c.name}
                onClick={() => {
                  onSelectCity(c.name);
                  onClose();
                }}
                className={`relative flex flex-col items-start p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-[#F84464]/15 border-[#F84464] text-white'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07] text-zinc-200'
                }`}
              >
                <div className="flex items-center justify-between w-full mb-1.5">
                  <MapPin className={`w-4 h-4 ${active ? 'text-[#F84464]' : 'text-zinc-400'}`} />
                  {active && <Check className="w-4 h-4 text-[#F84464]" />}
                </div>
                <span className="font-semibold text-sm">{c.name}</span>
                <span className="text-[11px] text-zinc-400">{c.tag}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
