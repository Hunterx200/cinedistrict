import React from 'react';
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
  return (
    <div className="theme-surface group flex flex-col rounded-2xl bg-[#11141E] border border-white/[0.07] hover:border-white/20 overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-black/50">
      {/* Poster Container */}
      <div
        onClick={() => onSelectMovie(movie)}
        className="relative aspect-[2/3] overflow-hidden cursor-pointer"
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
            className={`absolute top-10 right-2.5 z-20 p-1.5 rounded-full border transition-colors cursor-pointer ${
              isWatchlisted
                ? 'bg-[#F84464] border-[#FF6B84] text-white'
                : 'bg-black/65 border-white/15 text-zinc-300 hover:text-white'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${isWatchlisted ? 'fill-white' : ''}`} />
          </button>
        )}

        {/* Rating strip at bottom of poster */}
        <div className="absolute bottom-0 inset-x-0 z-20 px-3 py-2 bg-black/85 border-t border-white/10 flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1 font-bold text-white">
            <Star className="w-3.5 h-3.5 fill-[#F84464] text-[#F84464]" />
            {movie.rating}/10
          </span>
          <span className="text-zinc-400 font-medium">{movie.votes} Votes</span>
        </div>

        {/* Hover Quick Play Overlay */}
        <div className="hidden sm:flex absolute inset-0 z-10 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity items-center justify-center pointer-events-none">
          <div className="w-11 h-11 rounded-full bg-black/60 border border-white/25 flex items-center justify-center text-white">
            <Play className="w-4 h-4 fill-white ml-0.5" />
          </div>
        </div>
      </div>

      {/* Card Body */}
      <div className="p-3.5 flex flex-col flex-1 justify-between gap-3">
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
