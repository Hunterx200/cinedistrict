import React, { useRef } from 'react';
import { Movie } from '../types/cinema';
import { PosterArtwork } from './PosterArtwork';
import { Star, Play, Heart } from 'lucide-react';

interface MovieCardProps {
  movie: Movie;
  onSelectMovie: (movie: Movie) => void;
  onBookMovie: (movie: Movie) => void;
  isWatchlisted?: boolean;
  onToggleWatchlist?: (movieId: string) => void;
}

export const MovieCard: React.FC<MovieCardProps> = ({
  movie,
  onSelectMovie,
  onBookMovie,
  isWatchlisted = false,
  onToggleWatchlist,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const rotateY = (x - 0.5) * 9;
    const rotateX = (0.5 - y) * 9;
    cardRef.current.style.transform = `perspective(800px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateY(-6px)`;
  };

  const handlePointerLeave = () => {
    if (!cardRef.current) return;
    cardRef.current.style.transform = '';
  };

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="theme-surface ds-card-lift group flex flex-col rounded-2xl bg-[#171C2B]/95 border border-white/12 hover:border-[#F84464]/55 overflow-hidden hover:shadow-[0_22px_44px_-14px_rgba(248,68,100,0.28)]"
      style={{ willChange: 'transform' }}
    >
      {/* Poster Container */}
      <div
        onClick={() => onSelectMovie(movie)}
        className="ds-poster-sheen relative aspect-[2/3] overflow-hidden cursor-pointer"
      >
        <PosterArtwork
          movie={movie}
          className="w-full h-full group-hover:scale-105 transition-transform duration-500"
        />

        {/* Badge */}
        {movie.badge && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-2.5 py-0.5 rounded-full bg-[#F84464] text-white text-[10px] font-bold uppercase tracking-wider shadow-lg whitespace-nowrap">
            {movie.badge}
          </div>
        )}

        {/* Watchlist Heart Button */}
        {onToggleWatchlist && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleWatchlist(movie.id);
            }}
            aria-label={isWatchlisted ? 'Remove from watchlist' : 'Add to watchlist'}
            className={`ds-btn-press absolute top-10 right-2.5 z-20 p-1.5 rounded-full border cursor-pointer ${
              isWatchlisted
                ? 'bg-[#F84464] border-[#FF6B84] text-white'
                : 'bg-black/65 border-white/15 text-zinc-300 hover:text-white'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${isWatchlisted ? 'fill-white' : ''}`} />
          </button>
        )}

        {/* Hover Quick Play Overlay */}
        <div className="hidden sm:flex absolute inset-0 z-10 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity items-center justify-center pointer-events-none">
          <div className="w-11 h-11 rounded-full bg-black/60 border border-white/25 flex items-center justify-center text-white">
            <Play className="w-4 h-4 fill-white ml-0.5" />
          </div>
        </div>
      </div>

      {/* Card Body */}
      <div className="p-2.5 sm:p-3.5 flex flex-col flex-1 justify-between gap-2 sm:gap-2.5">
        <div className="flex items-center justify-between text-xs pb-1.5 border-b border-white/[0.06]">
          <span className="theme-heading inline-flex items-center gap-1 font-bold text-white">
            <Star className="w-3.5 h-3.5 fill-[#F84464] text-[#F84464]" />
            {movie.rating}/10
          </span>
          <span className="theme-subtext text-zinc-400 font-medium">{movie.votes} Votes</span>
        </div>

        <div onClick={() => onSelectMovie(movie)} className="cursor-pointer">
          <h3 className="theme-heading font-display font-bold text-sm sm:text-base text-white line-clamp-1 group-hover:text-[#FF6B84] transition-colors">
            {movie.title}
          </h3>
          <p className="theme-subtext text-xs text-zinc-400 mt-0.5 line-clamp-1">
            {movie.genres.join(' / ')}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
          <div className="flex items-center gap-1 overflow-hidden">
            {movie.formats.slice(0, 2).map((fmt) => (
              <span
                key={fmt}
                className="theme-pill-idle px-1.5 py-0.5 rounded text-[10px] font-semibold bg-white/[0.05] text-zinc-300 border border-white/10 whitespace-nowrap"
              >
                {fmt}
              </span>
            ))}
          </div>
          <button
            onClick={() => onBookMovie(movie)}
            className="px-3 py-1.5 rounded-lg bg-[#F84464]/15 hover:bg-[#F84464] text-[#FF6B84] hover:text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            Book
          </button>
        </div>
      </div>
    </div>
  );
};
