import React, { useEffect, useMemo, useState } from 'react';
import { City, Movie, MovieFormat, Showtime, Theatre } from '../types/cinema';
import { getShows } from '../utils/getShows';
import { fetchTheatresApi } from '../services/api';
import { PosterArtwork } from './PosterArtwork';
import {
  ArrowLeft,
  Calendar,
  MapPin,
  ShieldCheck,
  Sparkles,
  Utensils,
  Smartphone,
} from 'lucide-react';

interface ShowtimeSelectorProps {
  movie: Movie;
  selectedCity: City;
  onBack: () => void;
  onChangeCity: () => void;
  onSelectShowtime: (theatre: Theatre, showtime: Showtime, dateLabel: string) => void;
}

const getUpcomingDates = () => {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const base = new Date();
  return Array.from({ length: 6 }, (_, idx) => {
    const d = new Date(base);
    d.setDate(base.getDate() + idx);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return {
      key: `${yyyy}-${mm}-${dd}`,
      day: idx === 0 ? 'TODAY' : idx === 1 ? 'TOM' : days[d.getDay()].toUpperCase(),
      dateNum: dd,
      month: months[d.getMonth()].toUpperCase(),
      label: `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]}`,
    };
  });
};

export const ShowtimeSelector: React.FC<ShowtimeSelectorProps> = ({
  movie,
  selectedCity,
  onBack,
  onChangeCity,
  onSelectShowtime,
}) => {
  const dates = useMemo(() => getUpcomingDates(), []);
  const [selectedDateIdx, setSelectedDateIdx] = useState(0);
  const [selectedFormat, setSelectedFormat] = useState<'ALL' | MovieFormat>('ALL');
  const [timeSlotFilter, setTimeSlotFilter] = useState<'ALL' | 'MORNING' | 'AFTERNOON' | 'EVENING' | 'NIGHT'>('ALL');
  const [maxPriceFilter, setMaxPriceFilter] = useState<'ALL' | 'BUDGET' | 'STANDARD' | 'PREMIUM'>('ALL');
  const [dbTheatres, setDbTheatres] = useState<Theatre[] | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    fetchTheatresApi(selectedCity)
      .then(({ theatres }) => {
        if (!cancelled && theatres.length > 0) {
          setDbTheatres(theatres);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedCity]);

  const parseShowMinutes = (timeStr: string) => {
    const [hm, ampm] = timeStr.split(' ');
    const [hRaw, mRaw] = hm.split(':');
    let h = parseInt(hRaw, 10);
    const m = parseInt(mRaw || '0', 10);
    if (ampm === 'PM' && h !== 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return h * 60 + m;
  };

  const getShowHour = (timeStr: string) => Math.floor(parseShowMinutes(timeStr) / 60);

  const isShowUpcoming = (timeStr: string) => {
    if (selectedDateIdx !== 0) return true;
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    // Booking closes 30 minutes before the movie starts
    return parseShowMinutes(timeStr) - nowMins > 30;
  };

  const matchesTimeFilter = (timeStr: string) => {
    if (timeSlotFilter === 'ALL') return true;
    const h = getShowHour(timeStr);
    if (timeSlotFilter === 'MORNING') return h < 12;
    if (timeSlotFilter === 'AFTERNOON') return h >= 12 && h < 16;
    if (timeSlotFilter === 'EVENING') return h >= 16 && h < 20;
    return h >= 20;
  };

  const matchesPriceFilter = (multiplier: number) => {
    if (maxPriceFilter === 'ALL') return true;
    const startingPrice = Math.round((210 * multiplier) / 10) * 10;
    if (maxPriceFilter === 'BUDGET') return startingPrice <= 220;
    if (maxPriceFilter === 'STANDARD') return startingPrice <= 280;
    return startingPrice >= 290;
  };

  const cityTheatres = useMemo(
    () => getShows(movie, selectedCity, dates[selectedDateIdx].key, dbTheatres),
    [movie, selectedCity, dates, selectedDateIdx, dbTheatres]
  );

  const availabilityBadge = (status: Showtime['availability']) => {
    switch (status) {
      case 'available':
        return 'border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/15';
      case 'filling-fast':
        return 'border-amber-500/50 text-amber-300 hover:bg-amber-500/15';
      case 'almost-full':
        return 'border-rose-500/50 text-rose-300 hover:bg-rose-500/15';
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Movie Bar */}
      <div className="theme-surface rounded-3xl bg-[#171C2B] border border-white/12 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="p-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 transition-colors cursor-pointer shrink-0"
            aria-label="Back to movies"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="w-12 h-16 rounded-xl overflow-hidden border border-white/15 shrink-0 hidden sm:block">
            <PosterArtwork movie={movie} compact className="w-full h-full" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                {movie.title}
              </h1>
              <span className="px-2 py-0.5 rounded text-xs font-semibold bg-white/10 text-zinc-200">
                {movie.language}
              </span>
              <span className="px-2 py-0.5 rounded text-xs font-bold border border-white/15 text-zinc-300">
                {movie.certification}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1">
              {movie.genres.join(' • ')} • {Math.floor(movie.durationMins / 60)}h{' '}
              {movie.durationMins % 60}m
            </p>
          </div>
        </div>

        <button
          onClick={onChangeCity}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-sm text-zinc-200 self-start sm:self-auto cursor-pointer"
        >
          <MapPin className="w-4 h-4 text-[#F84464]" />
          <span>{selectedCity}</span>
        </button>
      </div>

      {/* Date & Format Strip */}
      <div className="theme-surface rounded-2xl bg-[#171C2B] border border-white/12 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 md:pb-0">
          <Calendar className="w-4 h-4 text-zinc-400 shrink-0 mr-1" />
          {dates.map((d, idx) => {
            const active = idx === selectedDateIdx;
            return (
              <button
                key={d.key}
                onClick={() => setSelectedDateIdx(idx)}
                className={`flex flex-col items-center min-w-[60px] px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                  active
                    ? 'bg-[#F84464] border-[#F84464] text-white shadow-lg shadow-[#F84464]/25'
                    : 'bg-white/[0.03] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                }`}
              >
                <span className="text-[10px] font-bold tracking-wider opacity-85">{d.day}</span>
                <span className="text-base font-extrabold leading-tight">{d.dateNum}</span>
                <span className="text-[10px] font-semibold opacity-80">{d.month}</span>
              </button>
            );
          })}
        </div>

        {/* Format filter */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setSelectedFormat('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              selectedFormat === 'ALL'
                ? 'bg-white text-black border-white'
                : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:bg-white/[0.09]'
            }`}
          >
            All Formats
          </button>
          {movie.formats.map((fmt) => (
            <button
              key={fmt}
              onClick={() => setSelectedFormat(fmt)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                selectedFormat === fmt
                  ? 'bg-white text-black border-white'
                  : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:bg-white/[0.09]'
              }`}
            >
              {fmt}
            </button>
          ))}
        </div>
      </div>

      {/* Time-of-Day & Price Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'ALL', label: 'All Times' },
              { id: 'MORNING', label: 'Morning' },
              { id: 'AFTERNOON', label: 'Afternoon' },
              { id: 'EVENING', label: 'Evening' },
              { id: 'NIGHT', label: 'Night' },
            ] as const
          ).map((slot) => (
            <button
              key={slot.id}
              onClick={() => setTimeSlotFilter(slot.id)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                timeSlotFilter === slot.id
                  ? 'bg-[#F84464]/20 border-[#F84464] text-[#FF6B84]'
                  : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {slot.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'ALL', label: 'All Prices' },
              { id: 'BUDGET', label: 'Budget ≤ ₹220' },
              { id: 'STANDARD', label: 'Standard ≤ ₹280' },
              { id: 'PREMIUM', label: 'Premium ₹290+' },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              onClick={() => setMaxPriceFilter(p.id)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                maxPriceFilter === p.id
                  ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                  : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Availability Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-2 text-xs text-zinc-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" /> Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Filling Fast
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-400" /> Almost Full
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 text-zinc-400">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          Booking closes 30 mins before showtime
        </span>
      </div>

      {/* Theatres List */}
      <div className="space-y-4">
        {cityTheatres.every(
          (t) =>
            t.showtimes.filter(
              (s) =>
                isShowUpcoming(s.time) &&
                (selectedFormat === 'ALL' || s.format === selectedFormat) &&
                matchesTimeFilter(s.time) &&
                matchesPriceFilter(s.priceMultiplier)
            ).length === 0
        ) && (
          <div className="theme-surface rounded-2xl bg-[#171C2B] border border-white/12 p-8 text-center space-y-3">
            <p className="font-display text-base font-bold text-white">
              {selectedDateIdx === 0
                ? 'No upcoming shows remaining for today with the current filters'
                : 'No shows match your selected filters'}
            </p>
            <p className="text-xs text-zinc-400">
              {selectedDateIdx === 0
                ? 'Booking closes 30 minutes before showtime. Check tomorrow’s schedule or clear filters.'
                : 'Try changing the time slot, format, or price filter.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {(selectedFormat !== 'ALL' || timeSlotFilter !== 'ALL' || maxPriceFilter !== 'ALL') && (
                <button
                  onClick={() => {
                    setSelectedFormat('ALL');
                    setTimeSlotFilter('ALL');
                    setMaxPriceFilter('ALL');
                  }}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
              {selectedDateIdx === 0 && dates.length > 1 && (
                <button
                  onClick={() => setSelectedDateIdx(1)}
                  className="px-4 py-2 rounded-xl bg-[#F84464] hover:brightness-110 text-white text-xs font-bold cursor-pointer"
                >
                  View Tomorrow&apos;s Shows ({dates[1].label})
                </button>
              )}
            </div>
          </div>
        )}
        {cityTheatres.map((theatre) => {
          const filteredShows = theatre.showtimes.filter((s) => {
            if (!isShowUpcoming(s.time)) return false;
            if (selectedFormat !== 'ALL' && s.format !== selectedFormat) return false;
            if (!matchesTimeFilter(s.time)) return false;
            if (!matchesPriceFilter(s.priceMultiplier)) return false;
            return true;
          });

          if (filteredShows.length === 0) return null;
          const showsToRender = filteredShows;

          return (
            <div
              key={theatre.id}
              className="theme-surface rounded-2xl bg-[#171C2B] border border-white/12 p-5 sm:p-6 space-y-4 hover:border-white/25 transition-colors"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="font-display font-bold text-base sm:text-lg text-white">
                      {theatre.name}
                    </h3>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-white/10 text-zinc-300">
                      {theatre.chain}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {theatre.area}, {theatre.city} • <span className="text-zinc-300 font-medium">{theatre.distanceKm.toFixed(1)} km away</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <Smartphone className="w-3.5 h-3.5" /> M-Ticket
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Utensils className="w-3.5 h-3.5" /> F&amp;B
                  </span>
                  {theatre.cancellationAvailable && (
                    <span className="inline-flex items-center gap-1 text-sky-300">
                      <ShieldCheck className="w-3.5 h-3.5" /> Cancellation Available
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                {showsToRender.map((show) => {
                  const classicPrice = Math.round((210 * show.priceMultiplier) / 10) * 10;
                  const primePrice = Math.round((340 * show.priceMultiplier) / 10) * 10;
                  return (
                    <button
                      key={show.id}
                      onClick={() => onSelectShowtime(theatre, show, dates[selectedDateIdx].label)}
                      className={`group px-4 py-2.5 rounded-xl border bg-white/[0.02] transition-all text-left cursor-pointer ${availabilityBadge(
                        show.availability
                      )}`}
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <span className="text-sm font-bold tracking-tight">{show.time}</span>
                        <span className="text-[11px] font-semibold text-zinc-300">
                          ₹{classicPrice}–₹{primePrice}
                        </span>
                      </div>
                      <div className="text-[10px] uppercase tracking-wider opacity-80 mt-0.5">
                        {show.format} • {show.screen}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
