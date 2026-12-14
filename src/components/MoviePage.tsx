import React, { useEffect, useRef, useState } from 'react';
import { CastMember, Movie, MovieReview } from '../types/cinema';
import { PosterArtwork } from './PosterArtwork';
import { resolveCastPhoto } from '../services/posterResolver';
import { fetchReviewsApi, postReviewApi } from '../services/api';
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  Clock,
  Film,
  Heart,
  MessageSquarePlus,
  Pause,
  Play,
  Star,
  Ticket,
  Volume2,
  VolumeX,
} from 'lucide-react';

const CastAvatar: React.FC<{ actor: CastMember }> = ({ actor }) => {
  const [src, setSrc] = useState<string | null>(actor.photoUrl || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSrc(actor.photoUrl || null);
    setFailed(false);
    if (!actor.photoUrl) {
      let cancelled = false;
      resolveCastPhoto(actor.name).then((url) => {
        if (!cancelled && url) {
          setSrc(url);
          setFailed(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [actor.name, actor.photoUrl]);

  return (
    <div
      className="w-11 h-11 rounded-full overflow-hidden flex items-center justify-center font-bold text-xs text-white shrink-0"
      style={{
        backgroundColor: `${actor.accentColor}33`,
        border: `1px solid ${actor.accentColor}66`,
      }}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={actor.name}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover object-top"
        />
      ) : (
        actor.initials
      )}
    </div>
  );
};

interface MoviePageProps {
  movie: Movie;
  onBack: () => void;
  onBookMovie: (movie: Movie) => void;
  isWatchlisted?: boolean;
  onToggleWatchlist?: (movieId: string) => void;
}

const DEFAULT_REVIEWS: MovieReview[] = [
  {
    id: 'rev-1',
    author: 'Aritra S.',
    rating: 9,
    comment: 'Incredible theatrical sound design and gripping pacing from start to finish. Worth watching in IMAX!',
    createdAt: '2 days ago',
  },
  {
    id: 'rev-2',
    author: 'Priyanka M.',
    rating: 10,
    comment: 'Pure goosebumps in the second half. The visuals and background score elevate every scene.',
    createdAt: '5 days ago',
  },
];

export const MoviePage: React.FC<MoviePageProps> = ({
  movie,
  onBack,
  onBookMovie,
  isWatchlisted = false,
  onToggleWatchlist,
}) => {
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [reviews, setReviews] = useState<MovieReview[]>(() => {
    try {
      const saved = localStorage.getItem(`cinedistrict_reviews_${movie.id}`);
      return saved ? JSON.parse(saved) : DEFAULT_REVIEWS;
    } catch {
      return DEFAULT_REVIEWS;
    }
  });

  useEffect(() => {
    let cancelled = false;
    fetchReviewsApi(movie.id)
      .then(({ reviews: serverReviews }) => {
        if (!cancelled && serverReviews.length > 0) {
          setReviews(serverReviews);
        }
      })
      .catch(() => {
        // Keep local/default fallback reviews
      });
    return () => {
      cancelled = true;
    };
  }, [movie.id]);
  const [authorInput, setAuthorInput] = useState('');
  const [ratingInput, setRatingInput] = useState(9);
  const [commentInput, setCommentInput] = useState('');
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const detailsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    setIsPlaying(true);
    setIsMuted(true);
    try {
      const saved = localStorage.getItem(`cinedistrict_reviews_${movie.id}`);
      setReviews(saved ? JSON.parse(saved) : DEFAULT_REVIEWS);
    } catch {
      setReviews(DEFAULT_REVIEWS);
    }
  }, [movie.id]);

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    if (videoRef.current) {
      videoRef.current.muted = next;
    }
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({
          event: 'command',
          func: next ? 'mute' : 'unMute',
          args: [],
        }),
        '*'
      );
    }
  };

  const handleAddReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentInput.trim()) return;
    const authorName = authorInput.trim() || 'Movie Buff';
    const commentText = commentInput.trim();
    const ratingVal = ratingInput;
    setCommentInput('');

    try {
      const { review } = await postReviewApi(movie.id, {
        author: authorName,
        rating: ratingVal,
        comment: commentText,
      });
      setReviews((prev) => [review, ...prev]);
    } catch {
      const nextReview: MovieReview = {
        id: `rev-${Date.now()}`,
        author: authorName,
        rating: ratingVal,
        comment: commentText,
        createdAt: 'Just now',
      };
      const updated = [nextReview, ...reviews];
      setReviews(updated);
      try {
        localStorage.setItem(`cinedistrict_reviews_${movie.id}`, JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }
    }
  };

  const scrollToDetails = () => {
    detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const h = Math.floor(movie.durationMins / 60);
  const m = movie.durationMins % 60;

  return (
    <div className="min-h-screen bg-[#090B10] text-zinc-100">
      {/* Full-Screen Unobstructed Trailer Hero (matching reference layout) */}
      <section className="relative w-full h-[calc(100svh-4rem)] min-h-[520px] flex flex-col justify-between overflow-hidden border-b border-white/10 bg-black">
        {/* Full-screen Official YouTube Trailer OR Direct Video Preview OR Poster Scene Reel */}
        {movie.youtubeTrailerId ? (
          <iframe
            ref={iframeRef}
            className="absolute inset-0 w-full h-full scale-[1.03]"
            src={`https://www.youtube.com/embed/${movie.youtubeTrailerId}?autoplay=1&mute=1&playsinline=1&loop=1&playlist=${movie.youtubeTrailerId}&rel=0&modestbranding=1&controls=0&enablejsapi=1`}
            title={`${movie.title} Official Trailer`}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        ) : movie.trailerVideoUrl && movie.id.startsWith('itunes-') ? (
          <video
            ref={videoRef}
            src={movie.trailerVideoUrl}
            poster={movie.posterImage}
            autoPlay
            muted={isMuted}
            loop
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          movie.posterImage && (
            <img
              src={movie.posterImage}
              alt={movie.title}
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover opacity-75"
            />
          )
        )}

        {/* Bottom gradient scrim so video stays clear while bottom HUD is crisp */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#090B10] via-black/20 to-black/35 pointer-events-none" />

        {/* Top Back Button */}
        <div className="relative z-20 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5 flex items-center justify-between gap-4">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-black/65 hover:bg-black/85 border border-white/15 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          {!movie.youtubeTrailerId && (
            <button
              onClick={() => {
                const v = videoRef.current;
                if (v) {
                  if (v.paused) {
                    v.play().catch(() => {});
                    setIsPlaying(true);
                  } else {
                    v.pause();
                    setIsPlaying(false);
                  }
                } else {
                  setIsPlaying((p) => !p);
                }
              }}
              className="p-2.5 rounded-full bg-black/65 hover:bg-black/85 border border-white/15 text-white cursor-pointer"
              aria-label={isPlaying ? 'Pause trailer' : 'Play trailer'}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-white" />}
            </button>
          )}
        </div>

        {/* Bottom Reference HUD: Poster + Title/Meta on Left, Sound + Book Tickets on Right */}
        <div className="relative z-20 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-7 sm:pb-9 flex flex-col md:flex-row md:items-end justify-between gap-5">
          {/* Left: Poster Thumbnail + Title & Credits */}
          <div className="flex items-end gap-4 sm:gap-5 min-w-0">
            <div className="w-20 sm:w-28 aspect-[2/3] rounded-xl overflow-hidden border border-white/25 shadow-2xl shrink-0 bg-zinc-900">
              <PosterArtwork movie={movie} compact className="w-full h-full" />
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold uppercase tracking-[0.16em] text-[#FF6B84]">
                  Official Trailer
                </span>
                <span className="px-2 py-0.5 rounded bg-white/15 text-white font-bold text-[10px]">
                  {movie.certification}
                </span>
                <span className="text-zinc-300 font-medium">
                  {movie.language} • {h}h {m}m
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl md:text-6xl font-black uppercase tracking-tight text-white leading-none truncate">
                {movie.title}
              </h1>

              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-300 pt-0.5">
                <span className="inline-flex items-center gap-1 font-bold text-[#F84464]">
                  <Star className="w-3.5 h-3.5 fill-[#F84464] text-[#F84464]" />
                  {movie.rating}
                </span>
                <span className="text-zinc-500">|</span>
                <span>{movie.genres.slice(0, 2).join(' • ')}</span>
                {movie.cast.length > 0 && (
                  <>
                    <span className="text-zinc-500 hidden sm:inline">|</span>
                    <span className="hidden sm:inline text-zinc-300 truncate max-w-md">
                      {movie.cast.map((c) => c.name).slice(0, 2).join(', ')} • Dir. {movie.director}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right: Sound Toggle + Book Tickets CTA */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={toggleMute}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-black/75 hover:bg-black border border-white/20 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
              <span>{isMuted ? 'Sound off' : 'Sound on'}</span>
            </button>

            <button
              onClick={() => onBookMovie(movie)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#F84464] hover:brightness-110 text-white font-bold text-xs sm:text-sm shadow-xl shadow-[#F84464]/30 transition-all cursor-pointer"
            >
              <span>Book tickets</span>
              <ChevronDown className="w-4 h-4" />
            </button>

            <button
              onClick={scrollToDetails}
              className="hidden sm:inline-flex items-center justify-center p-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white cursor-pointer"
              title="Scroll to details"
              aria-label="Scroll to details"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Scrollable Movie Details Section */}
      <section
        ref={detailsRef}
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-10"
      >
        <div className="rounded-3xl bg-[#11141E] border border-white/10 p-6 sm:p-10 grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          {/* Poster */}
          <div className="md:col-span-4 lg:col-span-3 flex justify-center">
            <div className="w-56 md:w-full aspect-[2/3] rounded-2xl overflow-hidden border border-white/15 shadow-2xl">
              <PosterArtwork movie={movie} className="w-full h-full" />
            </div>
          </div>

          {/* Info, Synopsis & Cast */}
          <div className="md:col-span-8 lg:col-span-9 space-y-6">
            <div>
              <h2 className="font-display text-2xl sm:text-4xl font-extrabold text-white">
                {movie.title}
              </h2>
              <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-zinc-300 mt-3">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#F84464]" />
                  {h}h {m}m
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#F84464]" />
                  {movie.releaseDate}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Film className="w-4 h-4 text-[#F84464]" />
                  Directed by {movie.director}
                </span>
              </div>
            </div>

            {/* Formats & Genres */}
            <div className="flex flex-wrap gap-2">
              {movie.formats.map((fmt) => (
                <span
                  key={fmt}
                  className="px-3 py-1 rounded-lg text-xs font-semibold bg-white/[0.06] border border-white/10 text-zinc-200"
                >
                  {fmt}
                </span>
              ))}
              {movie.genres.map((g) => (
                <span
                  key={g}
                  className="px-3 py-1 rounded-lg text-xs font-medium bg-[#F84464]/10 border border-[#F84464]/25 text-[#FF6B84]"
                >
                  {g}
                </span>
              ))}
            </div>

            {/* Synopsis */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                About the Movie
              </h3>
              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
                {movie.synopsis}
              </p>
            </div>

            {/* Top Cast */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-3">
                Starring
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {movie.cast.map((actor) => (
                  <div
                    key={actor.name}
                    className="flex items-center gap-3 p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08]"
                  >
                    <CastAvatar actor={actor} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{actor.name}</p>
                      <p className="text-xs text-zinc-400 truncate">as {actor.role}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                onClick={() => onBookMovie(movie)}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-gradient-to-r from-[#F84464] to-[#E12D4E] hover:brightness-110 text-white font-bold text-sm sm:text-base shadow-xl shadow-[#F84464]/25 transition-all cursor-pointer"
              >
                <Ticket className="w-4 h-4" />
                Select Theatre &amp; Book Tickets
              </button>
              {onToggleWatchlist && (
                <button
                  onClick={() => onToggleWatchlist(movie.id)}
                  className={`inline-flex items-center gap-2 px-5 py-3.5 rounded-xl border font-semibold text-sm transition-colors cursor-pointer ${
                    isWatchlisted
                      ? 'bg-[#F84464]/20 border-[#F84464] text-[#FF6B84]'
                      : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/15 text-zinc-200'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isWatchlisted ? 'fill-[#F84464] text-[#F84464]' : ''}`} />
                  <span>{isWatchlisted ? 'Saved to Watchlist' : 'Add to Watchlist'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Audience Reviews & Rating Section */}
        <div className="rounded-3xl bg-[#11141E] border border-white/10 p-6 sm:p-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                Audience Reviews
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                {reviews.length} verified community reviews • {movie.rating}/10 average
              </p>
            </div>
          </div>

          <form
            onSubmit={handleAddReview}
            className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={authorInput}
                onChange={(e) => setAuthorInput(e.target.value)}
                placeholder="Your name (optional)"
                className="flex-1 min-w-[160px] bg-[#090B10] border border-white/10 rounded-xl px-3 py-2 text-base sm:text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#F84464]"
              />
              <div className="flex items-center gap-2 text-xs text-zinc-300">
                <span>Rating:</span>
                <select
                  value={ratingInput}
                  onChange={(e) => setRatingInput(Number(e.target.value))}
                  className="bg-[#090B10] border border-white/10 rounded-xl px-2.5 py-1.5 text-base sm:text-xs font-bold text-amber-300 outline-none cursor-pointer"
                >
                  {[10, 9, 8, 7, 6, 5].map((r) => (
                    <option key={r} value={r}>
                      {r}/10 ★
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder={`Write a quick review for ${movie.title}...`}
                className="flex-1 bg-[#090B10] border border-white/10 rounded-xl px-3.5 py-2 text-base sm:text-sm text-white placeholder:text-zinc-500 outline-none focus:border-[#F84464]"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl bg-[#F84464] hover:brightness-110 text-white text-xs sm:text-sm font-bold cursor-pointer shrink-0"
              >
                <MessageSquarePlus className="w-4 h-4" />
                Post Review
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-white">{rev.author}</span>
                    <span className="text-[11px] text-zinc-500">• {rev.createdAt}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-amber-400/15 text-amber-300">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    {rev.rating}/10
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">{rev.comment}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
