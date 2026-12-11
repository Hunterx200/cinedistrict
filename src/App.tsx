import { useEffect, useMemo, useState } from 'react';
import { LANGUAGES, MOVIES } from './data/movies';
import { BookingRecord, City, Language, Movie, MovieFormat, Showtime, Theatre } from './types/cinema';
import {
  enrichTmdbMovie,
  fetchLiveCatalog,
  hasTmdbConfig,
  searchTmdbMovies,
} from './services/tmdb';
import { enrichOpenMovieTrailer, searchOpenMovies } from './services/openMovies';
import { fetchLiveTrendingOrder, sortMoviesByTrending } from './services/trending';
import { Navbar } from './components/Navbar';
import { HeroSpotlight } from './components/HeroSpotlight';
import { MovieCard } from './components/MovieCard';
import { NowShowingCarousel } from './components/NowShowingCarousel';
import { MoviePage } from './components/MoviePage';
import { CityModal } from './components/CityModal';
import { ShowtimeSelector } from './components/ShowtimeSelector';
import { SeatSelectionView } from './components/SeatSelectionView';
import { MyBookingsModal } from './components/MyBookingsModal';
import { OffersModal } from './components/OffersModal';
import { Film, Sparkles, SlidersHorizontal, Heart, ChevronRight } from 'lucide-react';

export function App() {
  const [selectedCity, setSelectedCity] = useState<City>('Kolkata');
  const [isCityModalOpen, setIsCityModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState<'All' | Language>('All');
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [selectedFormat, setSelectedFormat] = useState<'All' | MovieFormat>('All');
  const [sortBy, setSortBy] = useState<'recommended' | 'rating' | 'duration'>('recommended');
  const [onlyWatchlist, setOnlyWatchlist] = useState(false);
  const [showAllGrid, setShowAllGrid] = useState(false);
  const [isOffersOpen, setIsOffersOpen] = useState(false);
  const [isLightTheme, setIsLightTheme] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cinedistrict_theme') === 'light';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('light-theme', isLightTheme);
    try {
      localStorage.setItem('cinedistrict_theme', isLightTheme ? 'light' : 'dark');
    } catch {
      // ignore storage errors
    }
  }, [isLightTheme]);

  // Live TMDB / Trending Catalog + Global Search State (falls back cleanly to MOVIES)
  const [catalogMovies, setCatalogMovies] = useState<Movie[]>(() =>
    sortMoviesByTrending(MOVIES)
  );
  const [isLiveCatalog, setIsLiveCatalog] = useState(false);
  const [remoteSearchResults, setRemoteSearchResults] = useState<Movie[]>([]);
  const [isSearchingRemote, setIsSearchingRemote] = useState(false);

  const [watchlist, setWatchlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('cinedistrict_watchlist');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('cinedistrict_watchlist', JSON.stringify(watchlist));
    } catch {
      // ignore storage errors
    }
  }, [watchlist]);

  // Fetch live multi-language catalog & trending order (TMDB if configured, otherwise zero-key iTunes + Wikipedia)
  useEffect(() => {
    let cancelled = false;
    if (hasTmdbConfig()) {
      fetchLiveCatalog()
        .then((live) => {
          if (!cancelled && live.length > 0) {
            const tmdbRankMap = new Map<string, number>();
            live.forEach((m, idx) => {
              if (m.isTrending) {
                const key = m.title.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');
                if (key && !tmdbRankMap.has(key)) tmdbRankMap.set(key, idx);
              }
            });
            setCatalogMovies(sortMoviesByTrending(live, undefined, tmdbRankMap));
            setIsLiveCatalog(true);
          }
        })
        .catch(() => {
          // Keep trending-sorted built-in MOVIES fallback on error
        });
    } else {
      fetchLiveTrendingOrder(MOVIES).then(({ movies: ranked, isLive }) => {
        if (!cancelled) {
          setCatalogMovies(ranked);
          if (isLive) setIsLiveCatalog(true);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced global search (uses TMDB if configured, otherwise zero-key iTunes + Wikipedia)
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setRemoteSearchResults([]);
      setIsSearchingRemote(false);
      return;
    }

    let cancelled = false;
    setIsSearchingRemote(true);
    const timer = setTimeout(() => {
      const searchPromise = hasTmdbConfig()
        ? searchTmdbMovies(q)
        : searchOpenMovies(q);

      searchPromise
        .then((results) => {
          if (!cancelled) {
            setRemoteSearchResults(results);
            setIsSearchingRemote(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setRemoteSearchResults([]);
            setIsSearchingRemote(false);
          }
        });
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const toggleWatchlist = (movieId: string) => {
    setWatchlist((prev) =>
      prev.includes(movieId) ? prev.filter((id) => id !== movieId) : [...prev, movieId]
    );
  };

  // Navigation & Modals
  const [detailMovie, setDetailMovie] = useState<Movie | null>(null);
  const [bookingMovie, setBookingMovie] = useState<Movie | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<{
    theatre: Theatre;
    showtime: Showtime;
    dateLabel: string;
  } | null>(null);

  const [bookings, setBookings] = useState<BookingRecord[]>(() => {
    try {
      const saved = localStorage.getItem('cinedistrict_bookings');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isBookingsOpen, setIsBookingsOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('cinedistrict_bookings', JSON.stringify(bookings));
    } catch {
      // ignore storage errors
    }
  }, [bookings]);

  const featuredMovies = useMemo(() => {
    const featured = catalogMovies.filter((m) => m.isFeatured);
    return featured.length > 0 ? featured : catalogMovies.slice(0, 6);
  }, [catalogMovies]);

  const allGenres = useMemo(() => {
    const set = new Set<string>();
    catalogMovies.forEach((m) => m.genres.forEach((g) => set.add(g)));
    return ['All', ...Array.from(set).sort()];
  }, [catalogMovies]);

  const allFormats: ('All' | MovieFormat)[] = ['All', '2D', 'IMAX 2D', 'Dolby Atmos', '4DX', 'ICE'];

  const filteredMovies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sourcePool =
      q.length >= 2 && remoteSearchResults.length > 0
        ? [
            ...catalogMovies,
            ...remoteSearchResults.filter(
              (rm) => !catalogMovies.some((cm) => cm.title.toLowerCase() === rm.title.toLowerCase())
            ),
          ]
        : catalogMovies;

    const list = sourcePool.filter((m) => {
      const isRemoteResult = m.id.startsWith('imdb-') || m.id.startsWith('wiki-') || m.id.startsWith('tmdb-');
      if (onlyWatchlist && !watchlist.includes(m.id)) return false;
      if (selectedLanguage !== 'All' && !isRemoteResult && m.language !== selectedLanguage) return false;
      if (selectedGenre !== 'All' && !isRemoteResult && !m.genres.includes(selectedGenre)) return false;
      if (selectedFormat !== 'All' && !m.formats.includes(selectedFormat)) return false;
      if (q && !isRemoteResult) {
        const hay = [
          m.title,
          m.nativeTitle || '',
          m.language,
          m.director,
          ...m.genres,
          ...m.cast.map((c) => c.name),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (sortBy === 'rating') {
      return [...list].sort((a, b) => b.rating - a.rating);
    }
    if (sortBy === 'duration') {
      return [...list].sort((a, b) => a.durationMins - b.durationMins);
    }
    return list;
  }, [
    catalogMovies,
    remoteSearchResults,
    searchQuery,
    selectedLanguage,
    selectedGenre,
    selectedFormat,
    sortBy,
    onlyWatchlist,
    watchlist,
  ]);

  const handleOpenMovie = (movie: Movie) => {
    setDetailMovie(movie);
    if (movie.id.startsWith('tmdb-')) {
      enrichTmdbMovie(movie).then((enriched) => {
        if (enriched.youtubeTrailerId) {
          setDetailMovie((curr) => (curr?.id === enriched.id ? enriched : curr));
        } else {
          enrichOpenMovieTrailer(enriched).then((withTrailer) => {
            setDetailMovie((curr) => (curr?.id === withTrailer.id ? withTrailer : curr));
          });
        }
      });
    } else if (!movie.youtubeTrailerId) {
      enrichOpenMovieTrailer(movie).then((withTrailer) => {
        setDetailMovie((curr) => (curr?.id === withTrailer.id ? withTrailer : curr));
      });
    }
  };

  const handleBookMovie = (movie: Movie) => {
    setDetailMovie(null);
    setBookingMovie(movie);
    setSelectedSlot(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (movie.id.startsWith('tmdb-')) {
      enrichTmdbMovie(movie).then((enriched) => {
        if (enriched.youtubeTrailerId) {
          setBookingMovie((curr) => (curr?.id === enriched.id ? enriched : curr));
        } else {
          enrichOpenMovieTrailer(enriched).then((withTrailer) => {
            setBookingMovie((curr) => (curr?.id === withTrailer.id ? withTrailer : curr));
          });
        }
      });
    } else if (!movie.youtubeTrailerId) {
      enrichOpenMovieTrailer(movie).then((withTrailer) => {
        setBookingMovie((curr) => (curr?.id === withTrailer.id ? withTrailer : curr));
      });
    }
  };

  const handleResetHome = () => {
    setDetailMovie(null);
    setBookingMovie(null);
    setSelectedSlot(null);
  };

  const handleCompleteBooking = (record: BookingRecord) => {
    setBookings((prev) => [record, ...prev]);
  };

  const handleCancelBooking = (bookingId: string) => {
    setBookings((prev) => prev.filter((b) => b.bookingId !== bookingId));
  };

  return (
    <div className="theme-page min-h-screen flex flex-col bg-[#090B10] text-zinc-100 transition-colors">
      <Navbar
        selectedCity={selectedCity}
        onOpenCityModal={() => setIsCityModalOpen(true)}
        searchQuery={searchQuery}
        onSearchChange={(q) => {
          setSearchQuery(q);
          if (bookingMovie || detailMovie) {
            setDetailMovie(null);
            setBookingMovie(null);
            setSelectedSlot(null);
          }
        }}
        suggestions={filteredMovies}
        isSearching={isSearchingRemote}
        onSelectSuggestion={handleOpenMovie}
        bookingCount={bookings.length}
        onOpenBookings={() => setIsBookingsOpen(true)}
        onOpenOffers={() => setIsOffersOpen(true)}
        onResetHome={handleResetHome}
        isLightTheme={isLightTheme}
        onToggleTheme={() => setIsLightTheme((prev) => !prev)}
      />

      {detailMovie && !bookingMovie ? (
        <MoviePage
          movie={detailMovie}
          onBack={() => setDetailMovie(null)}
          onBookMovie={handleBookMovie}
          isWatchlisted={watchlist.includes(detailMovie.id)}
          onToggleWatchlist={toggleWatchlist}
        />
      ) : (
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {bookingMovie && selectedSlot ? (
          <SeatSelectionView
            movie={bookingMovie}
            theatre={selectedSlot.theatre}
            showtime={selectedSlot.showtime}
            dateLabel={selectedSlot.dateLabel}
            onBack={() => setSelectedSlot(null)}
            onCompleteBooking={handleCompleteBooking}
            onOpenMyTickets={() => setIsBookingsOpen(true)}
          />
        ) : bookingMovie ? (
          <ShowtimeSelector
            movie={bookingMovie}
            selectedCity={selectedCity}
            onBack={() => setBookingMovie(null)}
            onChangeCity={() => setIsCityModalOpen(true)}
            onSelectShowtime={(theatre, showtime, dateLabel) => {
              setSelectedSlot({ theatre, showtime, dateLabel });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : (
          <div className="space-y-10">
            {/* Hero Spotlight */}
            {!searchQuery && selectedLanguage === 'All' && (
              <HeroSpotlight
                featuredMovies={featuredMovies}
                onBookMovie={handleBookMovie}
                onOpenMovie={handleOpenMovie}
              />
            )}

            {/* Language Filter Bar */}
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="theme-heading font-display text-2xl sm:text-3xl font-extrabold text-white">
                    Now showing in {selectedCity}
                  </h2>
                  <p className="theme-subtext text-xs sm:text-sm text-zinc-400 mt-0.5">
                    Book tickets for movies running in theatres near you
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  {isLiveCatalog && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold">
                      Live Catalog
                    </span>
                  )}
                  {isSearchingRemote && <span className="text-amber-300">Searching...</span>}
                  <button
                    onClick={() => setShowAllGrid((g) => !g)}
                    className="inline-flex items-center gap-1 font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
                  >
                    <span>
                      {showAllGrid
                        ? 'Curved view'
                        : `See all (${filteredMovies.length})`}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Language Pills */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                <button
                  onClick={() => setSelectedLanguage('All')}
                  className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition-all whitespace-nowrap cursor-pointer ${
                    selectedLanguage === 'All'
                      ? 'bg-amber-400 border-amber-400 text-black font-bold shadow-lg shadow-amber-400/20'
                      : 'theme-pill-idle bg-white/[0.04] border-white/15 text-zinc-300 hover:bg-white/[0.09]'
                  }`}
                >
                  All
                </button>
                {LANGUAGES.map((lang) => {
                  const active = selectedLanguage === lang;
                  return (
                    <button
                      key={lang}
                      onClick={() => setSelectedLanguage(lang)}
                      className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition-all whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-amber-400 border-amber-400 text-black font-bold shadow-lg shadow-amber-400/20'
                          : 'theme-pill-idle bg-white/[0.04] border-white/15 text-zinc-300 hover:bg-white/[0.09]'
                      }`}
                    >
                      {lang}
                    </button>
                  );
                })}
              </div>

              {/* Secondary Filters: Format & Genre */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filters:</span>
                </div>

                <select
                  value={selectedGenre}
                  onChange={(e) => setSelectedGenre(e.target.value)}
                  className="theme-select bg-[#11141E] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-zinc-200 outline-none focus:border-[#F84464] cursor-pointer"
                >
                  {allGenres.map((g) => (
                    <option key={g} value={g}>
                      Genre: {g}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedFormat}
                  onChange={(e) => setSelectedFormat(e.target.value as 'All' | MovieFormat)}
                  className="theme-select bg-[#11141E] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-zinc-200 outline-none focus:border-[#F84464] cursor-pointer"
                >
                  {allFormats.map((f) => (
                    <option key={f} value={f}>
                      Format: {f}
                    </option>
                  ))}
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'recommended' | 'rating' | 'duration')}
                  className="theme-select bg-[#11141E] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-zinc-200 outline-none focus:border-[#F84464] cursor-pointer"
                >
                  <option value="recommended">Sort: Recommended</option>
                  <option value="rating">Sort: Top Rated ★</option>
                  <option value="duration">Sort: Shortest Runtime</option>
                </select>

                <button
                  onClick={() => setOnlyWatchlist((w) => !w)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    onlyWatchlist
                      ? 'bg-[#F84464]/20 border-[#F84464] text-[#FF6B84]'
                      : 'theme-select bg-[#11141E] border-white/10 text-zinc-300 hover:border-white/25'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${onlyWatchlist ? 'fill-[#F84464] text-[#F84464]' : ''}`} />
                  <span>Watchlist ({watchlist.length})</span>
                </button>

                {(selectedLanguage !== 'All' ||
                  selectedGenre !== 'All' ||
                  selectedFormat !== 'All' ||
                  onlyWatchlist ||
                  searchQuery) && (
                  <button
                    onClick={() => {
                      setSelectedLanguage('All');
                      setSelectedGenre('All');
                      setSelectedFormat('All');
                      setOnlyWatchlist(false);
                      setSearchQuery('');
                    }}
                    className="text-xs text-[#FF6B84] hover:underline font-medium cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>
            </section>

            {/* Movies Curved Showcase OR Full Grid */}
            {filteredMovies.length === 0 ? (
              <div className="rounded-3xl bg-[#11141E] border border-white/10 py-16 px-6 text-center space-y-3">
                <Film className="w-10 h-10 text-zinc-600 mx-auto" />
                <h3 className="font-display text-lg font-bold text-white">No movies match your filters</h3>
                <p className="text-sm text-zinc-400 max-w-md mx-auto">
                  Try clearing your search query or switching to another regional language.
                </p>
              </div>
            ) : !showAllGrid && !searchQuery && !onlyWatchlist ? (
              <NowShowingCarousel
                movies={filteredMovies}
                onSelectMovie={handleOpenMovie}
                onBookMovie={handleBookMovie}
                watchlist={watchlist}
                onToggleWatchlist={toggleWatchlist}
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 gap-4 sm:gap-6">
                {filteredMovies.map((movie) => (
                  <MovieCard
                    key={movie.id}
                    movie={movie}
                    onSelectMovie={handleOpenMovie}
                    onBookMovie={handleBookMovie}
                    isWatchlisted={watchlist.includes(movie.id)}
                    onToggleWatchlist={toggleWatchlist}
                  />
                ))}
              </div>
            )}

            {/* District Experience Banner */}
            <section className="theme-banner rounded-3xl bg-gradient-to-r from-[#1A1025] via-[#171321] to-[#11141E] border border-white/10 p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-500">
                  <Sparkles className="w-3.5 h-3.5" /> CineDistrict Pass
                </span>
                <h3 className="theme-heading font-display text-xl sm:text-2xl font-extrabold text-white">
                  Use code <span className="text-[#F84464]">DISTRICT20</span> for 20% off
                </h3>
                <p className="theme-subtext text-xs sm:text-sm text-zinc-400">
                  Valid across IMAX, 4DX, Dolby Atmos &amp; F&amp;B combos in all 7 languages.
                </p>
              </div>
              <button
                onClick={() => setIsOffersOpen(true)}
                className="px-5 py-2.5 rounded-xl bg-[#F84464] text-white font-bold text-xs sm:text-sm hover:brightness-110 transition-all cursor-pointer shrink-0 shadow-md shadow-[#F84464]/20"
              >
                View All Offers
              </button>
            </section>

            {/* Full Movie Grid below the showcase & banner */}
            {!showAllGrid && !searchQuery && !onlyWatchlist && filteredMovies.length > 0 && (
              <section className="space-y-5 pt-2">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                  <div>
                    <h2 className="theme-heading font-display text-xl sm:text-2xl font-extrabold text-white">
                      Explore All Movies in {selectedCity}
                    </h2>
                    <p className="theme-subtext text-xs sm:text-sm text-zinc-400 mt-0.5">
                      Browse all {filteredMovies.length} movies playing across formats and languages
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 gap-4 sm:gap-6">
                  {filteredMovies.map((movie) => (
                    <MovieCard
                      key={`grid-${movie.id}`}
                      movie={movie}
                      onSelectMovie={handleOpenMovie}
                      onBookMovie={handleBookMovie}
                      isWatchlisted={watchlist.includes(movie.id)}
                      onToggleWatchlist={toggleWatchlist}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
      )}

      <footer className="theme-footer border-t border-white/10 bg-[#07080C] py-8 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <p>
            <strong className="theme-heading text-zinc-300">CineDistrict</strong> • BookMyShow &amp; District inspired
            cinema experience
          </p>
          <p>English • Hindi • Bengali • Tamil • Telugu • Kannada • Malayalam</p>
        </div>
      </footer>

      {/* Modals */}
      <CityModal
        isOpen={isCityModalOpen}
        selectedCity={selectedCity}
        onSelectCity={setSelectedCity}
        onClose={() => setIsCityModalOpen(false)}
      />
      <MyBookingsModal
        isOpen={isBookingsOpen}
        bookings={bookings}
        onClose={() => setIsBookingsOpen(false)}
        onCancelBooking={handleCancelBooking}
      />
      <OffersModal
        isOpen={isOffersOpen}
        onClose={() => setIsOffersOpen(false)}
      />
    </div>
  );
}

export default App;
