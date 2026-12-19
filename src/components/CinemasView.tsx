import React, { useEffect, useMemo, useState } from 'react';
import { City, Movie, Showtime, Theatre } from '../types/cinema';
import { THEATRES } from '../data/theatres';
import { fetchTheatresApi } from '../services/api';
import { getShows } from '../utils/getShows';
import { ArrowLeft, Building2, Calendar, MapPin, ShieldCheck, Smartphone, Utensils } from 'lucide-react';

interface CinemasViewProps {
  selectedCity: City;
  movies: Movie[];
  onBack: () => void;
  onChangeCity: () => void;
  onSelectShowtime: (movie: Movie, theatre: Theatre, showtime: Showtime, dateLabel: string) => void;
}

const getUpcomingDates = () => {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const base = new Date();
  return Array.from({ length: 4 }, (_, idx) => {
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

function parseShowMinutes(timeStr: string): number {
  const [hm, ampm] = timeStr.split(' ');
  const [hRaw, mRaw] = hm.split(':');
  let h = parseInt(hRaw, 10);
  const m = parseInt(mRaw || '0', 10);
  if (ampm === 'PM' && h !== 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return h * 60 + m;
}

export const CinemasView: React.FC<CinemasViewProps> = ({
  selectedCity,
  movies,
  onBack,
  onChangeCity,
  onSelectShowtime,
}) => {
  const dates = useMemo(() => getUpcomingDates(), []);
  const [selectedDateIdx, setSelectedDateIdx] = useState(0);
  const [theatres, setTheatres] = useState<Theatre[]>(() => {
    const local = THEATRES.filter((t) => t.city === selectedCity);
    return local.length > 0 ? local : THEATRES.slice(0, 3);
  });
  const [activeTheatreId, setActiveTheatreId] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    fetchTheatresApi(selectedCity)
      .then(({ theatres: list }) => {
        if (!cancelled && list.length > 0) {
          setTheatres(list);
          setActiveTheatreId(list[0].id);
        }
      })
      .catch(() => {
        const local = THEATRES.filter((t) => t.city === selectedCity);
        const fallback = local.length > 0 ? local : THEATRES.slice(0, 3);
        setTheatres(fallback);
        if (fallback[0]) setActiveTheatreId(fallback[0].id);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCity]);

  const activeTheatre = theatres.find((t) => t.id === activeTheatreId) || theatres[0];

  const movieSchedules = useMemo(() => {
    if (!activeTheatre) return [];
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();

    return movies.slice(0, 12).map((movie) => {
      const showsForTheatre = getShows(movie, selectedCity, dates[selectedDateIdx].key, [activeTheatre]);
      const matched = showsForTheatre[0];
      const upcoming = (matched?.showtimes || []).filter((s) => {
        if (selectedDateIdx !== 0) return true;
        return parseShowMinutes(s.time) - nowMins > 30;
      });
      return { movie, showtimes: upcoming };
    }).filter((entry) => entry.showtimes.length > 0);
  }, [activeTheatre, movies, selectedCity, dates, selectedDateIdx]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="theme-surface rounded-3xl bg-[#171C2B] border border-white/12 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            onClick={onBack}
            className="p-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 cursor-pointer"
            aria-label="Back to movies"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
              Cinemas in {selectedCity}
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white">
              Browse by Theatre &amp; Multiplex
            </h1>
          </div>
        </div>
        <button
          onClick={onChangeCity}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer self-start sm:self-auto"
        >
          <MapPin className="w-3.5 h-3.5 text-[#F84464]" />
          <span>Change City ({selectedCity})</span>
        </button>
      </div>

      {/* Theatre Selector Pills */}
      <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
        {theatres.map((t) => {
          const active = activeTheatre?.id === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTheatreId(t.id)}
              className={`px-4 py-2.5 rounded-2xl border text-left transition-all shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#F84464]/15 border-[#F84464] text-white'
                  : 'theme-surface bg-[#171C2B] border-white/12 text-zinc-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <Building2 className={`w-3.5 h-3.5 ${active ? 'text-[#F84464]' : 'text-zinc-400'}`} />
                <span>{t.name}</span>
              </div>
              <div className="text-[10px] text-zinc-400 mt-0.5">
                {t.area} • {t.distanceKm.toFixed(1)} km
              </div>
            </button>
          );
        })}
      </div>

      {/* Date Picker */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        <Calendar className="w-4 h-4 text-zinc-400 shrink-0 mr-1" />
        {dates.map((d, idx) => (
          <button
            key={d.key}
            onClick={() => setSelectedDateIdx(idx)}
            className={`px-3.5 py-2 rounded-xl border text-center min-w-[68px] cursor-pointer transition-colors ${
              selectedDateIdx === idx
                ? 'bg-[#F84464] border-[#F84464] text-white font-bold'
                : 'bg-[#11141E] border-white/10 text-zinc-300 hover:border-white/25'
            }`}
          >
            <div className="text-[10px] uppercase">{d.day}</div>
            <div className="text-sm font-extrabold">{d.dateNum} {d.month}</div>
          </button>
        ))}
      </div>

      {/* Selected Theatre Amenities */}
      {activeTheatre && (
        <div className="theme-surface rounded-2xl bg-[#171C2B] border border-white/12 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-300">
          <div className="flex flex-wrap items-center gap-2">
            {activeTheatre.amenities.map((a) => (
              <span key={a} className="px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/10 text-[11px]">
                {a}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1 text-emerald-400">
              <Smartphone className="w-3.5 h-3.5" /> M-Ticket
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Utensils className="w-3.5 h-3.5" /> F&amp;B
            </span>
            {activeTheatre.cancellationAvailable && (
              <span className="inline-flex items-center gap-1 text-sky-300">
                <ShieldCheck className="w-3.5 h-3.5" /> Cancellation
              </span>
            )}
          </div>
        </div>
      )}

      {/* Movies Playing at this Theatre */}
      <div className="space-y-3">
        {movieSchedules.length === 0 ? (
          <div className="theme-surface rounded-2xl bg-[#171C2B] border border-white/12 p-8 text-center space-y-2">
            <p className="font-display font-bold text-white">No upcoming shows remaining today</p>
            <p className="text-xs text-zinc-400">Booking closes 30 minutes before showtime. Try selecting Tomorrow.</p>
          </div>
        ) : (
          movieSchedules.map(({ movie, showtimes }) => (
            <div
              key={movie.id}
              className="theme-surface rounded-2xl bg-[#171C2B] border border-white/12 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-display font-bold text-base text-white">{movie.title}</h3>
                  <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-bold text-zinc-200">
                    {movie.certification}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  {movie.language} • {movie.genres.slice(0, 2).join(', ')} • ★ {movie.rating}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {showtimes.map((show) => (
                  <button
                    key={show.id}
                    onClick={() =>
                      activeTheatre && onSelectShowtime(movie, activeTheatre, show, dates[selectedDateIdx].label)
                    }
                    className="px-3.5 py-2 rounded-xl border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/15 text-left cursor-pointer transition-colors"
                  >
                    <div className="text-xs font-bold">{show.time}</div>
                    <div className="text-[10px] opacity-80">{show.format}</div>
                  </button>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
