import React from 'react';
import { Movie } from '../types/cinema';

interface MovieLogoProps {
  movie: Movie;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const MovieLogo: React.FC<MovieLogoProps> = ({
  movie,
  size = 'md',
  className = '',
}) => {
  const isEpic =
    movie.genres.includes('Epic') ||
    movie.genres.includes('Mythology') ||
    movie.genres.includes('Historical');
  const isSciFi = movie.genres.includes('Sci-Fi');
  const isRomance = movie.genres.includes('Romance') || movie.genres.includes('Musical');

  const titleClasses =
    size === 'lg'
      ? 'text-3xl sm:text-5xl md:text-6xl'
      : size === 'sm'
      ? 'text-xs'
      : 'text-lg sm:text-xl';

  const nativeClasses =
    size === 'lg'
      ? 'text-base sm:text-2xl'
      : size === 'sm'
      ? 'text-[9px]'
      : 'text-xs';

  const emblemSize = size === 'lg' ? 'w-12 h-12' : size === 'sm' ? 'w-5 h-5' : 'w-8 h-8';

  // Split title into main & subtitle if it has a colon
  const [mainPart, subPart] = movie.title.includes(':')
    ? movie.title.split(':').map((s) => s.trim())
    : [movie.title, ''];

  return (
    <div className={`flex flex-col items-center text-center select-none ${className}`}>
      {/* Theatrical Crest / Emblem */}
      {size !== 'sm' && (
        <div
          className={`${emblemSize} mb-1.5 flex items-center justify-center rounded-full border border-white/25 bg-black/55 shadow-lg`}
          style={{ boxShadow: `0 0 18px ${movie.posterTheme.accent}55` }}
        >
          {isEpic ? (
            <svg viewBox="0 0 32 32" className="w-3/5 h-3/5" fill="none">
              <circle cx="16" cy="16" r="10" stroke={movie.posterTheme.accent} strokeWidth="2" />
              <path
                d="M16 3L18.5 11.5L27 14L18.5 16.5L16 25L13.5 16.5L5 14L13.5 11.5L16 3Z"
                fill={movie.posterTheme.accent}
              />
            </svg>
          ) : isSciFi ? (
            <svg viewBox="0 0 32 32" className="w-3/5 h-3/5" fill="none">
              <polygon
                points="16,3 28,10 28,22 16,29 4,22 4,10"
                stroke={movie.posterTheme.accent}
                strokeWidth="2"
              />
              <circle cx="16" cy="16" r="4.5" fill={movie.posterTheme.accent} />
            </svg>
          ) : isRomance ? (
            <svg viewBox="0 0 32 32" className="w-3/5 h-3/5" fill="none">
              <path
                d="M16 27C16 27 5 19.5 5 11.5C5 7.9 7.9 5 11.5 5C13.6 5 15.5 6 16 7.5C16.5 6 18.4 5 20.5 5C24.1 5 27 7.9 27 11.5C27 19.5 16 27 16 27Z"
                fill={movie.posterTheme.accent}
              />
            </svg>
          ) : (
            <svg viewBox="0 0 32 32" className="w-3/5 h-3/5" fill="none">
              <path
                d="M7 24L16 5L25 24H19.5L16 16L12.5 24H7Z"
                fill={movie.posterTheme.accent}
              />
              <rect x="6" y="25.5" width="20" height="2" rx="1" fill="#FFFFFF" />
            </svg>
          )}
        </div>
      )}

      {/* Native Script Lockup */}
      {movie.nativeTitle && (
        <span
          className={`${nativeClasses} font-bold tracking-wider drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]`}
          style={{ color: movie.posterTheme.accent }}
        >
          {movie.nativeTitle}
        </span>
      )}

      {/* Stylized Main Wordmark */}
      <span
        className={`font-display font-black uppercase leading-[0.98] tracking-tight drop-shadow-[0_4px_14px_rgba(0,0,0,0.95)] ${titleClasses} ${
          isEpic ? 'tracking-[0.06em]' : isRomance ? 'italic tracking-normal' : 'tracking-tight'
        }`}
        style={{
          backgroundImage: `linear-gradient(180deg, #FFFFFF 20%, ${movie.posterTheme.accent} 100%)`,
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
        }}
      >
        {mainPart}
      </span>

      {/* Subtitle Divider Bar */}
      {subPart && size !== 'sm' && (
        <div className="mt-1 flex items-center gap-2">
          <span
            className="h-[1px] w-4 opacity-80"
            style={{ backgroundColor: movie.posterTheme.accent }}
          />
          <span
            className={`font-bold uppercase tracking-[0.22em] text-zinc-100 ${
              size === 'lg' ? 'text-xs sm:text-sm' : 'text-[9px]'
            }`}
          >
            {subPart}
          </span>
          <span
            className="h-[1px] w-4 opacity-80"
            style={{ backgroundColor: movie.posterTheme.accent }}
          />
        </div>
      )}
    </div>
  );
};
