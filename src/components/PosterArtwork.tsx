import React, { useState } from 'react';
import { Movie } from '../types/cinema';
import { MovieLogo } from './MovieLogo';

interface PosterArtworkProps {
  movie: Movie;
  className?: string;
  compact?: boolean;
}

export const PosterArtwork: React.FC<PosterArtworkProps> = ({
  movie,
  className = '',
  compact = false,
}) => {
  const { posterTheme, posterImage, title, language, genres, certification } = movie;
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{
        background: `linear-gradient(155deg, ${posterTheme.from} 0%, ${posterTheme.via} 48%, ${posterTheme.to} 100%)`,
      }}
    >
      {/* Real Official Theatrical Movie Poster (includes exact movie logo) */}
      {posterImage && !imgFailed && (
        <img
          src={posterImage}
          alt={title}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}

      {/* Subtle top/bottom legibility gradient */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/75 pointer-events-none" />

      {/* Top Language & Certification Badges */}
      <div className="relative z-10 flex items-center justify-between p-2.5">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold tracking-wider uppercase bg-black/75 border border-white/15 text-zinc-200">
          {language}
        </span>
        {!compact && (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-black/75 border border-white/15 text-zinc-200">
            {certification}
          </span>
        )}
      </div>

      {/* Fallback MovieLogo if image fails to load */}
      {(!posterImage || imgFailed) && (
        <div
          className={`relative z-10 mt-auto ${
            compact ? 'p-2.5' : 'p-4 pb-11'
          } flex flex-col items-center justify-end h-full`}
        >
          <div className="mt-auto w-full flex flex-col items-center">
            <MovieLogo movie={movie} size={compact ? 'sm' : 'md'} />
            {!compact && (
              <p className="text-[10px] text-zinc-300/90 mt-1.5 line-clamp-1 font-medium tracking-wide uppercase">
                {genres.slice(0, 2).join(' • ')}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
