import React, { useEffect, useState } from 'react';
import { Movie } from '../types/cinema';
import { MovieLogo } from './MovieLogo';
import { resolveMoviePoster, resolveMoviePosterFallback } from '../services/posterResolver';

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
  const { posterTheme, posterImage, title, language, genres, certification, releaseDate, director } = movie;
  const [activeSrc, setActiveSrc] = useState<string>(posterImage);
  const [imgFailed, setImgFailed] = useState(false);
  const [triedFallback, setTriedFallback] = useState(false);

  useEffect(() => {
    setActiveSrc(posterImage);
    setImgFailed(false);
    setTriedFallback(false);

    if (!posterImage) {
      let cancelled = false;
      setTriedFallback(true);
      resolveMoviePoster(title, false, undefined, { year: releaseDate, language, director }).then((resolved) => {
        if (!cancelled && resolved) {
          setActiveSrc(resolved);
          setImgFailed(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [posterImage, title, releaseDate, language, director]);

  const handleImageError = () => {
    if (!triedFallback) {
      setTriedFallback(true);
      resolveMoviePosterFallback(title).then((resolved) => {
        if (resolved && resolved !== activeSrc) {
          setActiveSrc(resolved);
          setImgFailed(false);
        } else {
          resolveMoviePoster(title, false, undefined, { year: releaseDate, language, director }).then((wikiOrAny) => {
            if (wikiOrAny && wikiOrAny !== activeSrc) {
              setActiveSrc(wikiOrAny);
              setImgFailed(false);
            } else {
              setImgFailed(true);
            }
          });
        }
      });
    } else {
      setImgFailed(true);
    }
  };

  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{
        background: `linear-gradient(155deg, ${posterTheme.from} 0%, ${posterTheme.via} 48%, ${posterTheme.to} 100%)`,
      }}
    >
      {/* Real Official Theatrical Movie Poster (includes exact movie logo) */}
      {activeSrc && !imgFailed && (
        <img
          src={activeSrc}
          alt={title}
          loading="lazy"
          decoding="async"
          onError={handleImageError}
          className="absolute inset-0 w-full h-full object-contain"
        />
      )}

      {/* Subtle top legibility gradient (keeps full poster bottom completely visible) */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-transparent pointer-events-none" />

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

      {/* Fallback MovieLogo if image is missing or fails to load */}
      {(!activeSrc || imgFailed) && (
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
