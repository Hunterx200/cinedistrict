import React, { useEffect, useRef, useState } from 'react';
import { Movie } from '../types/cinema';
import { Heart, Star } from 'lucide-react';
import { MovieLogo } from './MovieLogo';
import { resolveMoviePoster, resolveMoviePosterFallback } from '../services/posterResolver';

const CarouselPoster: React.FC<{ movie: Movie }> = ({ movie }) => {
  const [src, setSrc] = useState(movie.posterImage);
  const [failed, setFailed] = useState(false);
  const [triedFallback, setTriedFallback] = useState(false);

  useEffect(() => {
    setSrc(movie.posterImage);
    setFailed(false);
    setTriedFallback(false);
    if (!movie.posterImage) {
      let cancelled = false;
      setTriedFallback(true);
      resolveMoviePoster(movie.title, false, undefined, {
        year: movie.releaseDate,
        language: movie.language,
        director: movie.director,
      }).then((resolved) => {
        if (!cancelled && resolved) {
          setSrc(resolved);
          setFailed(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [movie.posterImage, movie.title, movie.releaseDate, movie.language, movie.director]);

  const handleError = () => {
    if (!triedFallback) {
      setTriedFallback(true);
      resolveMoviePosterFallback(movie.title).then((resolved) => {
        if (resolved && resolved !== src) {
          setSrc(resolved);
          setFailed(false);
        } else {
          resolveMoviePoster(movie.title, false, undefined, {
            year: movie.releaseDate,
            language: movie.language,
            director: movie.director,
          }).then((wikiOrAny) => {
            if (wikiOrAny && wikiOrAny !== src) {
              setSrc(wikiOrAny);
              setFailed(false);
            } else {
              setFailed(true);
            }
          });
        }
      });
    } else {
      setFailed(true);
    }
  };

  return (
    <div
      className="absolute inset-0 w-full h-full"
      style={{
        background: `linear-gradient(155deg, ${movie.posterTheme.from} 0%, ${movie.posterTheme.via} 48%, ${movie.posterTheme.to} 100%)`,
      }}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={movie.title}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={handleError}
          className="absolute inset-0 w-full h-full object-contain"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center p-4 pb-24">
          <MovieLogo movie={movie} size="md" />
        </div>
      )}
    </div>
  );
};

interface NowShowingCarouselProps {
  movies: Movie[];
  onSelectMovie: (movie: Movie) => void;
  onBookMovie: (movie: Movie) => void;
  watchlist: string[];
  onToggleWatchlist: (movieId: string) => void;
}

export const NowShowingCarousel: React.FC<NowShowingCarouselProps> = ({
  movies,
  onSelectMovie,
  onBookMovie,
  watchlist,
  onToggleWatchlist,
}) => {
  const [offset, setOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef({ startX: 0, startOffset: 0, moved: 0 });
  const containerRef = useRef<HTMLDivElement | null>(null);

  const count = movies.length;

  // Reset offset if movie list changes
  useEffect(() => {
    setOffset(0);
  }, [count]);

  // Gentle continuous auto-drift (pauses only while dragging)
  useEffect(() => {
    if (isDragging || count <= 1) return;
    let animId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(now - last, 50);
      last = now;
      setOffset((prev) => prev + dt * 0.00024);
      animId = requestAnimationFrame(tick);
    };
    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [isDragging, count]);

  const handlePointerDown = (e: React.PointerEvent) => {
    setIsDragging(true);
    dragRef.current = { startX: e.clientX, startOffset: offset, moved: 0 };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    const dx = e.clientX - dragRef.current.startX;
    dragRef.current.moved = Math.max(dragRef.current.moved, Math.abs(dx));
    setOffset(dragRef.current.startOffset - dx / 240);
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  if (count === 0) return null;

  // Render up to 7 visible slots around the active center (-3 .. +3)
  const visibleSlots = [-3, -2, -1, 0, 1, 2, 3];
  const baseIndex = Math.floor(offset);
  const frac = offset - baseIndex;

  return (
    <div
      ref={containerRef}
      onMouseLeave={() => {
        setIsDragging(false);
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="relative select-none overflow-hidden py-4 cursor-grab active:cursor-grabbing"
      style={{ touchAction: 'pan-y' }}
    >
      {/* Curved Arch Card Stage */}
      <div className="relative h-[440px] sm:h-[485px] flex items-center justify-center">
        {visibleSlots.map((slot) => {
          const rel = slot - frac; // continuous distance from center
          const movieIdx = (((baseIndex + slot) % count) + count) % count;
          const movie = movies[movieIdx];
          const absRel = Math.abs(rel);
          const isCenter = absRel < 0.45;
          const isSaved = watchlist.includes(movie.id);

          // Arch geometry matching reference: curved arc + subtle tilt
          const spacing = typeof window !== 'undefined' && window.innerWidth < 640 ? 205 : 245;
          const translateX = rel * spacing;
          const translateY = Math.pow(absRel, 1.75) * 14;
          const rotateDeg = rel * 3.8;
          const scale = isCenter ? 1.04 : Math.max(0.84, 1 - absRel * 0.055);
          const opacity = Math.max(0, 1 - Math.max(0, absRel - 2.3) * 0.9);
          const zIndex = Math.round(20 - absRel * 4);

          return (
            <div
              key={`${slot}-${movie.id}`}
              style={{
                transform: `translate3d(${translateX}px, ${translateY}px, 0) rotate(${rotateDeg}deg) scale(${scale})`,
                opacity,
                zIndex,
              }}
              onClick={() => {
                if (dragRef.current.moved > 8) return;
                onSelectMovie(movie);
              }}
              className={`absolute w-[195px] sm:w-[225px] flex flex-col rounded-2xl overflow-hidden bg-[#11141E] transition-shadow duration-200 cursor-pointer ${
                isCenter
                  ? 'border-2 border-white shadow-[0_20px_50px_rgba(0,0,0,0.85)]'
                  : 'border border-white/15 shadow-xl'
              }`}
            >
              {/* Full Uncovered Poster Image */}
              <div className="relative w-full aspect-[2/3] overflow-hidden shrink-0">
                <CarouselPoster movie={movie} />

                {/* Subtle top legibility gradient */}
                <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-transparent pointer-events-none" />

                {/* Top Number Badge & Rating Pill */}
                <div className="relative z-10 p-2.5 flex items-center justify-between">
                  <span className="w-7 h-7 rounded-full bg-black/80 border border-white/20 flex items-center justify-center text-[11px] font-extrabold text-white font-mono">
                    {String(movieIdx + 1).padStart(2, '0')}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatchlist(movie.id);
                      }}
                      aria-label="Toggle watchlist"
                      className={`p-1.5 rounded-full border transition-colors cursor-pointer ${
                        isSaved
                          ? 'bg-[#F84464] border-[#FF6B84] text-white'
                          : 'bg-black/75 border-white/15 text-zinc-300 hover:text-white'
                      }`}
                    >
                      <Heart className={`w-3 h-3 ${isSaved ? 'fill-white' : ''}`} />
                    </button>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/80 border border-white/15 text-[10px] font-bold text-white">
                      <Star className="w-2.5 h-2.5 fill-[#F84464] text-[#F84464]" />
                      {movie.rating} • {movie.votes}
                    </span>
                  </div>
                </div>
              </div>

              {/* Title & Book Tickets CTA cleanly below poster */}
              <div className="p-3 bg-[#11141E] border-t border-white/10 space-y-1.5">
                <div className="flex items-center justify-between gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-200">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-white/15 text-white shrink-0">
                      {movie.certification}
                    </span>
                    <span className="truncate text-zinc-300">
                      {movie.genres.slice(0, 2).join(' / ')}
                    </span>
                  </div>
                  <span className="text-[10px] text-amber-300 shrink-0">{movie.language}</span>
                </div>

                <h3 className="font-display font-black text-sm sm:text-base uppercase tracking-tight text-white leading-tight line-clamp-1">
                  {movie.title}
                </h3>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (dragRef.current.moved > 8) return;
                    onBookMovie(movie);
                  }}
                  className="w-full py-2 rounded-full bg-amber-400 hover:bg-amber-300 text-black font-extrabold text-xs transition-colors cursor-pointer shadow-md"
                >
                  Book tickets →
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Curved Marquee Ribbon Underneath (matching reference image) */}
      <div className="relative -mt-4 pointer-events-none">
        <svg viewBox="0 0 1200 95" className="w-full h-16 sm:h-20 overflow-visible">
          <defs>
            <path id="nowShowingCurve" d="M -80,82 Q 600,4 1280,82" />
          </defs>
          <text className="theme-curve-text fill-zinc-200 text-[16px] sm:text-[18px] font-extrabold tracking-wide">
            <textPath href="#nowShowingCurve" startOffset="50%" textAnchor="middle">
              Your seat is <tspan className="theme-curve-accent fill-amber-400">waiting.</tspan>{' '}
              <tspan className="fill-[#F84464]">✦</tspan> Lights down.{' '}
              <tspan className="theme-curve-accent fill-amber-400">Phones off.</tspan>{' '}
              <tspan className="fill-[#F84464]">✦</tspan> Every format.{' '}
              <tspan className="theme-curve-accent fill-amber-400">IMAX • 4DX • Atmos.</tspan>{' '}
              <tspan className="fill-[#F84464]">✦</tspan> Your seat is{' '}
              <tspan className="theme-curve-accent fill-amber-400">waiting.</tspan>
            </textPath>
          </text>
        </svg>
        <p className="text-center text-[10px] uppercase tracking-[0.28em] text-zinc-500 -mt-1">
          Drag to spin • Continuous showcase
        </p>
      </div>
    </div>
  );
};
