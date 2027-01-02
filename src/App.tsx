import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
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
import { refundWalletFunds } from './utils/wallet';
import { Navbar } from './components/Navbar';
import { HeroSpotlight } from './components/HeroSpotlight';
import { MovieCard } from './components/MovieCard';
import { NowShowingCarousel } from './components/NowShowingCarousel';

const MoviePage = lazy(() => import('./components/MoviePage').then((m) => ({ default: m.MoviePage })));
const CityModal = lazy(() => import('./components/CityModal').then((m) => ({ default: m.CityModal })));
const ShowtimeSelector = lazy(() =>
  import('./components/ShowtimeSelector').then((m) => ({ default: m.ShowtimeSelector }))
);
const SeatSelectionView = lazy(() =>
  import('./components/SeatSelectionView').then((m) => ({ default: m.SeatSelectionView }))
);
const MyBookingsModal = lazy(() =>
  import('./components/MyBookingsModal').then((m) => ({ default: m.MyBookingsModal }))
);
const OffersModal = lazy(() => import('./components/OffersModal').then((m) => ({ default: m.OffersModal })));
const AuthModal = lazy(() => import('./components/AuthModal').then((m) => ({ default: m.AuthModal })));

gsap.registerPlugin(ScrollTrigger);
const AdminModal = lazy(() => import('./components/AdminModal').then((m) => ({ default: m.AdminModal })));
const CinemasView = lazy(() => import('./components/CinemasView').then((m) => ({ default: m.CinemasView })));
const ProfileModal = lazy(() => import('./components/ProfileModal').then((m) => ({ default: m.ProfileModal })));
import {
  AuthUser,
  cancelBookingApi,
  fetchBookingsApi,
  fetchCurrentUserApi,
  fetchCustomMoviesApi,
  fetchLiveCatalogFromServerApi,
  fetchMovieInterestsApi,
  fetchWatchlistApi,
  getAuthToken,
  setAuthToken,
  toggleMovieInterestApi,
  toggleWatchlistApi,
} from './services/api';
import { Film, Sparkles, SlidersHorizontal, Heart, ChevronRight, ArrowUp, ShieldAlert } from 'lucide-react';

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
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [pendingBookMovie, setPendingBookMovie] = useState<Movie | null>(null);
  const [ageConfirmMovie, setAgeConfirmMovie] = useState<Movie | null>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'info' } | null>(null);

  const showToast = (text: string, tone: 'success' | 'info' = 'success') => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 2600);
  };
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isCinemasView, setIsCinemasView] = useState(false);
  const [catalogTab, setCatalogTab] = useState<'now' | 'coming'>('now');
  const [interestCounts, setInterestCounts] = useState<Record<string, number>>({});
  const [myInterests, setMyInterests] = useState<string[]>([]);
  const [customMovies, setCustomMovies] = useState<Movie[]>([]);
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

  const CATALOG_CACHE_KEY = 'cinedistrict_catalog_cache_v5';
  const CATALOG_CACHE_TTL_MS = 30 * 60 * 1000;

  const readCachedCatalog = (): { movies: Movie[]; isLive: boolean } | null => {
    try {
      const raw = localStorage.getItem(CATALOG_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { ts?: number; movies?: Movie[]; isLive?: boolean };
      if (
        parsed.ts &&
        Date.now() - parsed.ts < CATALOG_CACHE_TTL_MS &&
        Array.isArray(parsed.movies) &&
        parsed.movies.length > 0
      ) {
        return { movies: parsed.movies, isLive: Boolean(parsed.isLive) };
      }
    } catch {
      // ignore storage errors
    }
    return null;
  };

  const cachedCatalog = useMemo(() => readCachedCatalog(), []);

  const ensureMustShowMovies = (list: Movie[]): Movie[] => {
    const doomsday = MOVIES.find((m) => m.id === 'eng-0');
    if (!doomsday) return list;
    const hasDoomsday = list.some(
      (m) => m.id === 'eng-0' || m.title.toLowerCase().includes('avengers: doomsday')
    );
    if (hasDoomsday) return list;
    // Place Avengers: Doomsday prominently in the catalog so it shows in Hero & Main Grid
    const next = [...list];
    next.splice(Math.min(3, next.length), 0, { ...doomsday, isFeatured: true, isTrending: true });
    return next;
  };

  // Live TMDB / Trending Catalog + Global Search State (falls back cleanly to MOVIES)
  const [catalogMovies, setCatalogMovies] = useState<Movie[]>(() =>
    ensureMustShowMovies(cachedCatalog ? cachedCatalog.movies : sortMoviesByTrending(MOVIES))
  );
  const [isLiveCatalog, setIsLiveCatalog] = useState<boolean>(() =>
    cachedCatalog ? cachedCatalog.isLive : false
  );
  const [isCatalogReady, setIsCatalogReady] = useState<boolean>(() => Boolean(cachedCatalog));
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

  // Fetch live multi-language catalog & custom admin movies in ONE combined pass (no double-flash on refresh)
  useEffect(() => {
    let cancelled = false;

    const loadBaseCatalog = async (): Promise<{ movies: Movie[]; isLive: boolean }> => {
      // 1. Prefer server-cached auto-refreshing catalog (zero-flash, updates every 6h automatically)
      try {
        const serverCatalog = await fetchLiveCatalogFromServerApi();
        if (serverCatalog.movies && serverCatalog.movies.length > 0) {
          return { movies: serverCatalog.movies, isLive: serverCatalog.isLive };
        }
      } catch {
        // Fallback to direct client fetch if running without backend
      }

      if (hasTmdbConfig()) {
        try {
          const live = await fetchLiveCatalog();
          if (live.length > 0) {
            const tmdbRankMap = new Map<string, number>();
            live.forEach((m, idx) => {
              if (m.isTrending) {
                const key = m.title.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');
                if (key && !tmdbRankMap.has(key)) tmdbRankMap.set(key, idx);
              }
            });
            return { movies: sortMoviesByTrending(live, undefined, tmdbRankMap), isLive: true };
          }
        } catch {
          // fallback below
        }
      }
      return fetchLiveTrendingOrder(MOVIES);
    };

    const timeoutFallback = new Promise<void>((resolve) => setTimeout(resolve, 2500));

    Promise.race([
      Promise.all([
        loadBaseCatalog(),
        fetchCustomMoviesApi().catch(() => ({ movies: [] as Movie[] })),
      ]).then(([base, customRes]) => {
        if (cancelled) return;
        const custom = customRes.movies || [];
        setCustomMovies(custom);

        const existingIds = new Set(base.movies.map((m) => m.id));
        const uniqueCustom = custom.filter((m) => !existingIds.has(m.id));
        const finalMovies = ensureMustShowMovies([...uniqueCustom, ...base.movies]);

        setCatalogMovies((prev) => {
          const prevSig = prev.map((m) => m.id).join(',');
          const nextSig = finalMovies.map((m) => m.id).join(',');
          return prevSig === nextSig ? prev : finalMovies;
        });
        setIsLiveCatalog(base.isLive);
        setIsCatalogReady(true);

        try {
          localStorage.setItem(
            CATALOG_CACHE_KEY,
            JSON.stringify({ ts: Date.now(), movies: finalMovies, isLive: base.isLive })
          );
        } catch {
          // ignore storage errors
        }
      }),
      timeoutFallback.then(() => {
        if (!cancelled) setIsCatalogReady(true);
      }),
    ]);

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
    const exists = watchlist.includes(movieId);
    setWatchlist((prev) =>
      exists ? prev.filter((id) => id !== movieId) : [...prev, movieId]
    );
    showToast(exists ? 'Removed from Watchlist' : 'Saved to Watchlist', 'info');
    if (user) {
      toggleWatchlistApi(movieId)
        .then(({ movieIds }) => setWatchlist(movieIds))
        .catch(() => {});
    }
  };

  // Restore auth session & movie interests on boot
  useEffect(() => {
    if (getAuthToken()) {
      fetchCurrentUserApi()
        .then(({ user: me }) => {
          setUser(me);
          if (me.preferredCity) setSelectedCity(me.preferredCity as City);
          if (me.preferredLanguage) setSelectedLanguage(me.preferredLanguage as 'All' | Language);
        })
        .catch(() => setAuthToken(null));
    }
    fetchMovieInterestsApi()
      .then(({ counts, myInterests: mine }) => {
        setInterestCounts(counts);
        setMyInterests(mine);
      })
      .catch(() => {});
  }, []);

  // Sync user watchlist, bookings & interests when logged in
  useEffect(() => {
    if (!user) return;
    fetchWatchlistApi()
      .then(({ movieIds }) => setWatchlist(movieIds))
      .catch(() => {});
    fetchBookingsApi()
      .then(({ bookings: serverBookings }) => {
        if (serverBookings.length > 0) setBookings(serverBookings);
      })
      .catch(() => {});
    fetchMovieInterestsApi()
      .then(({ counts, myInterests: mine }) => {
        setInterestCounts(counts);
        setMyInterests(mine);
      })
      .catch(() => {});
  }, [user]);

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

    const remoteIds = new Set(remoteSearchResults.map((rm) => rm.id));
    const list = sourcePool.filter((m) => {
      const isRemoteSearchItem = q.length >= 2 && remoteIds.has(m.id);
      if (catalogTab === 'coming' && !q) {
        const isComing = /(18\s*dec|24\s*dec|2027|diwali|upcoming|christmas|jan\s*2027)/i.test(
          `${m.releaseDate} ${m.badge || ''}`
        );
        if (!isComing) return false;
      }
      if (onlyWatchlist && !watchlist.includes(m.id)) return false;
      if (selectedLanguage !== 'All' && !isRemoteSearchItem && m.language !== selectedLanguage) return false;
      if (selectedGenre !== 'All' && !isRemoteSearchItem && !m.genres.includes(selectedGenre)) return false;
      if (selectedFormat !== 'All' && !m.formats.includes(selectedFormat)) return false;
      if (q && !isRemoteSearchItem) {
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
    catalogTab,
  ]);

  // Back-to-top scroll listener & browser history Back button support
  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 450);
    const onPopState = () => {
      if (selectedSlot) {
        setSelectedSlot(null);
      } else if (bookingMovie) {
        setBookingMovie(null);
      } else if (detailMovie) {
        setDetailMovie(null);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('popstate', onPopState);
    };
  }, [selectedSlot, bookingMovie, detailMovie]);

  const hasActiveFilter = Boolean(
    searchQuery.trim() ||
      selectedLanguage !== 'All' ||
      selectedGenre !== 'All' ||
      selectedFormat !== 'All' ||
      sortBy !== 'recommended' ||
      onlyWatchlist ||
      catalogTab === 'coming'
  );

  const handleOpenMovie = (movie: Movie) => {
    window.history.pushState({ view: 'movie', id: movie.id }, '');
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

  const startBookingFlow = (movie: Movie, skipAgeCheck = false) => {
    if (movie.certification === 'A' && !skipAgeCheck) {
      setAgeConfirmMovie(movie);
      return;
    }
    window.history.pushState({ view: 'showtimes', id: movie.id }, '');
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

  const handleBookMovie = (movie: Movie) => {
    if (!user) {
      setPendingBookMovie(movie);
      setIsAuthOpen(true);
      return;
    }
    startBookingFlow(movie);
  };

  const handleResetHome = () => {
    setDetailMovie(null);
    setBookingMovie(null);
    setSelectedSlot(null);
    setIsCinemasView(false);
  };

  const handleToggleInterest = async (movieId: string) => {
    const currently = myInterests.includes(movieId);
    setMyInterests((prev) =>
      currently ? prev.filter((id) => id !== movieId) : [...prev, movieId]
    );
    setInterestCounts((prev) => ({
      ...prev,
      [movieId]: Math.max(0, (prev[movieId] || 0) + (currently ? -1 : 1)),
    }));
    showToast(currently ? 'Removed interest' : 'Marked as Interested!', 'info');
    try {
      const res = await toggleMovieInterestApi(movieId);
      setInterestCounts((prev) => ({ ...prev, [movieId]: res.count }));
    } catch {
      // keep optimistic update
    }
  };

  const handleCompleteBooking = (record: BookingRecord) => {
    setBookings((prev) => [record, ...prev]);
  };

  const handleCancelBooking = (bookingId: string) => {
    const target = bookings.find((b) => b.bookingId === bookingId);
    setBookings((prev) =>
      prev.map((b) => (b.bookingId === bookingId ? { ...b, status: 'CANCELLED' } : b))
    );
    cancelBookingApi(bookingId).catch(() => {});
    if (target && target.status !== 'CANCELLED' && target.grandTotal > 0) {
      refundWalletFunds(
        target.grandTotal,
        `Refund: ${target.movieTitle}`,
        `${target.seats.join(', ')} • ${target.bookingId}`
      );
      showToast(
        `Ticket ${bookingId} cancelled • ₹${target.grandTotal} refunded to District Wallet`,
        'success'
      );
    } else {
      showToast(`Ticket ${bookingId} cancelled`, 'info');
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setIsAdminOpen(false);
    setBookingMovie(null);
    setSelectedSlot(null);
    setBookings([]);
    try {
      localStorage.removeItem('cinedistrict_bookings');
    } catch {
      // ignore
    }
    showToast('Signed out successfully', 'info');
  };

  const handleCustomMoviesChanged = (updatedCustom: Movie[]) => {
    setCustomMovies(updatedCustom);
    setCatalogMovies((prev) => {
      const nonCustom = prev.filter((m) => !m.id.startsWith('custom-'));
      return [...updatedCustom, ...nonCustom];
    });
  };

  const homeRootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (bookingMovie || detailMovie || selectedSlot || isCinemasView || !isCatalogReady || !homeRootRef.current) {
      return;
    }

    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>('.ds-scroll-section').forEach((section) => {
        gsap.fromTo(
          section,
          { opacity: 0, y: 24 },
          {
            opacity: 1,
            y: 0,
            duration: 0.55,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: section,
              start: 'top 88%',
              once: true,
            },
          }
        );
      });

      gsap.utils.toArray<HTMLElement>('.ds-scroll-grid').forEach((grid) => {
        if (!grid.children.length) return;
        gsap.fromTo(
          grid.children,
          { opacity: 0, y: 20 },
          {
            opacity: 1,
            y: 0,
            duration: 0.45,
            stagger: 0.04,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: grid,
              start: 'top 88%',
              once: true,
            },
          }
        );
      });
    }, homeRootRef);

    return () => ctx.revert();
  }, [bookingMovie, detailMovie, selectedSlot, isCinemasView, isCatalogReady, showAllGrid, catalogTab]);

  return (
    <div className="theme-page min-h-screen flex flex-col bg-[#0F131D] text-zinc-100 transition-colors">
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
        onOpenBookings={() => {
          if (!user) {
            setIsAuthOpen(true);
            return;
          }
          setIsBookingsOpen(true);
        }}
        onOpenOffers={() => setIsOffersOpen(true)}
        onResetHome={handleResetHome}
        isLightTheme={isLightTheme}
        onToggleTheme={() => setIsLightTheme((prev) => !prev)}
        user={user}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenProfile={() => setIsProfileOpen(true)}
        onOpenAdmin={() => setIsAdminOpen(true)}
        onOpenCinemas={() => {
          setDetailMovie(null);
          setBookingMovie(null);
          setSelectedSlot(null);
          setIsCinemasView((prev) => !prev);
        }}
        isCinemasView={isCinemasView}
      />

      {detailMovie && !bookingMovie ? (
        <Suspense fallback={<div className="min-h-[60vh] flex items-center justify-center text-zinc-400 text-sm">Loading movie...</div>}>
          <MoviePage
            movie={detailMovie}
            onBack={() => setDetailMovie(null)}
            onBookMovie={handleBookMovie}
            onSelectMovieById={(movieId) => {
              const found = [...catalogMovies, ...customMovies].find((m) => m.id === movieId);
              if (found) setDetailMovie(found);
            }}
            isWatchlisted={watchlist.includes(detailMovie.id)}
            onToggleWatchlist={toggleWatchlist}
            currentUser={user}
            interestCount={interestCounts[detailMovie.id] || 0}
            isInterested={myInterests.includes(detailMovie.id)}
            onToggleInterest={handleToggleInterest}
          />
        </Suspense>
      ) : (
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {bookingMovie && selectedSlot ? (
          <Suspense fallback={<div className="min-h-[60vh] flex items-center justify-center text-zinc-400 text-sm">Loading 3D Cinema Hall...</div>}>
            <SeatSelectionView
              movie={bookingMovie}
              theatre={selectedSlot.theatre}
              showtime={selectedSlot.showtime}
              dateLabel={selectedSlot.dateLabel}
              onBack={() => setSelectedSlot(null)}
              onCompleteBooking={handleCompleteBooking}
              onOpenMyTickets={() => setIsBookingsOpen(true)}
            />
          </Suspense>
        ) : bookingMovie ? (
          <Suspense fallback={<div className="min-h-[50vh] flex items-center justify-center text-zinc-400 text-sm">Loading showtimes...</div>}>
            <ShowtimeSelector
              movie={bookingMovie}
              selectedCity={selectedCity}
              onBack={() => setBookingMovie(null)}
              onChangeCity={() => setIsCityModalOpen(true)}
              onSelectShowtime={(theatre, showtime, dateLabel) => {
                window.history.pushState({ view: 'seats', id: showtime.id }, '');
                setSelectedSlot({ theatre, showtime, dateLabel });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </Suspense>
        ) : isCinemasView ? (
          <Suspense fallback={<div className="min-h-[50vh] flex items-center justify-center text-zinc-400 text-sm">Loading cinemas...</div>}>
            <CinemasView
              selectedCity={selectedCity}
              movies={catalogMovies}
              onBack={() => setIsCinemasView(false)}
              onChangeCity={() => setIsCityModalOpen(true)}
              onSelectShowtime={(movie, theatre, showtime, dateLabel) => {
                if (!user) {
                  setPendingBookMovie(movie);
                  setIsAuthOpen(true);
                  return;
                }
                setIsCinemasView(false);
                setBookingMovie(movie);
                setSelectedSlot({ theatre, showtime, dateLabel });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </Suspense>
        ) : (
          <div ref={homeRootRef} className="space-y-10">
            {/* Hero Spotlight */}
            {!hasActiveFilter && (
              isCatalogReady ? (
                <HeroSpotlight
                  featuredMovies={featuredMovies}
                  onBookMovie={handleBookMovie}
                  onOpenMovie={handleOpenMovie}
                />
              ) : (
                <div className="rounded-3xl border border-white/10 bg-[#06080E] h-[calc(100svh-6rem)] min-h-[480px] sm:h-[560px] flex flex-col items-center justify-center gap-3 text-zinc-400">
                  <div className="w-9 h-9 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
                  <p className="text-xs uppercase tracking-[0.2em]">Loading Spotlight...</p>
                </div>
              )
            )}

            {/* Language Filter Bar */}
            <section className="ds-scroll-section space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="theme-heading font-display text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
                    <span className="w-1.5 h-7 rounded-full bg-gradient-to-b from-[#F84464] to-amber-400 shrink-0" />
                    <span>
                      {catalogTab === 'coming'
                        ? `Coming Soon in ${selectedCity}`
                        : `Now showing in ${selectedCity}`}
                    </span>
                  </h2>
                  <p className="theme-subtext text-xs sm:text-sm text-zinc-400 mt-1 pl-4">
                    {catalogTab === 'coming'
                      ? 'Upcoming releases & pre-booking events'
                      : 'Book tickets for movies running in theatres near you'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <div className="inline-flex p-0.5 rounded-full bg-white/[0.05] border border-white/10">
                    <button
                      onClick={() => setCatalogTab('now')}
                      className={`px-3 py-1 rounded-full font-bold transition-colors cursor-pointer ${
                        catalogTab === 'now' ? 'bg-[#F84464] text-white' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Now Showing
                    </button>
                    <button
                      onClick={() => setCatalogTab('coming')}
                      className={`px-3 py-1 rounded-full font-bold transition-colors cursor-pointer ${
                        catalogTab === 'coming' ? 'bg-[#F84464] text-white' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Coming Soon
                    </button>
                  </div>
                  {isLiveCatalog && (
                    <span className="theme-emerald-pill px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold">
                      Live Catalog
                    </span>
                  )}
                  {isSearchingRemote && <span className="text-amber-500 font-medium">Searching...</span>}
                  <button
                    onClick={() => setShowAllGrid((g) => !g)}
                    className="theme-amber-link inline-flex items-center gap-1 font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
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
            ) : !showAllGrid && !hasActiveFilter ? (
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
            <section className="theme-banner relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#261436] via-[#1C182D] to-[#171C2B] border border-white/15 p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl">
              <div className="pointer-events-none absolute -right-16 -top-16 w-56 h-56 rounded-full bg-[#F84464]/15 blur-3xl" />
              <div className="pointer-events-none absolute left-1/3 -bottom-20 w-56 h-56 rounded-full bg-amber-400/10 blur-3xl" />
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
            {!showAllGrid && !hasActiveFilter && filteredMovies.length > 0 && (
              <section className="ds-scroll-section space-y-5 pt-2">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                  <div>
                    <h2 className="theme-heading font-display text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2.5">
                      <span className="w-1.5 h-6 rounded-full bg-gradient-to-b from-[#F84464] to-amber-400 shrink-0" />
                      <span>Explore All Movies in {selectedCity}</span>
                    </h2>
                    <p className="theme-subtext text-xs sm:text-sm text-zinc-400 mt-1 pl-4">
                      Browse all {filteredMovies.length} movies playing across formats and languages
                    </p>
                  </div>
                </div>
                <div className="ds-scroll-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 gap-4 sm:gap-6">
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

      <footer className="theme-footer border-t border-white/10 bg-[#0B0E16] py-8 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <p>
            <strong className="theme-heading text-zinc-300">CineDistrict</strong> • BookMyShow &amp; District inspired
            cinema experience
          </p>
          <p>English • Hindi • Bengali • Tamil • Telugu • Kannada • Malayalam</p>
        </div>
      </footer>

      {/* Lazy-Loaded Modals */}
      <Suspense fallback={null}>
        <CityModal
          isOpen={isCityModalOpen}
          selectedCity={selectedCity}
          onSelectCity={(c) => {
            setSelectedCity(c);
            showToast(`City switched to ${c}`, 'info');
          }}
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
        <AuthModal
          isOpen={isAuthOpen}
          onClose={() => {
            setIsAuthOpen(false);
            setPendingBookMovie(null);
          }}
          onAuthSuccess={(u) => {
            setUser(u);
            showToast(`Welcome, ${u.name.split(' ')[0]}!`);
            if (pendingBookMovie) {
              const nextMovie = pendingBookMovie;
              setPendingBookMovie(null);
              startBookingFlow(nextMovie);
            }
          }}
        />
        <AdminModal
          isOpen={isAdminOpen}
          onClose={() => setIsAdminOpen(false)}
          customMovies={customMovies}
          onCustomMoviesChanged={handleCustomMoviesChanged}
        />
        <ProfileModal
          isOpen={isProfileOpen}
          user={user}
          selectedCity={selectedCity}
          onClose={() => setIsProfileOpen(false)}
          onProfileUpdated={(updated) => {
            setUser(updated);
            if (updated.preferredCity) setSelectedCity(updated.preferredCity as City);
            if (updated.preferredLanguage) setSelectedLanguage(updated.preferredLanguage as 'All' | Language);
            showToast('Profile updated!');
          }}
          onLogout={handleLogout}
        />
      </Suspense>

      {/* Global Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[#11141E]/95 backdrop-blur-xl border border-white/15 shadow-2xl text-xs font-semibold text-white flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              toast.tone === 'success' ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          <span>{toast.text}</span>
        </div>
      )}

      {/* 18+ Adult Movie Age Confirmation Modal */}
      {ageConfirmMovie && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setAgeConfirmMovie(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#11141E] border border-white/15 p-6 shadow-2xl space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-400">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <span className="inline-block px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[11px] font-bold">
                18+ • A Rated Film
              </span>
              <h3 className="font-display text-lg font-extrabold text-white">
                Age Verification Required
              </h3>
              <p className="text-xs text-zinc-400">
                <strong className="text-zinc-200">{ageConfirmMovie.title}</strong> is certified{' '}
                <strong>A (Adults Only)</strong>. Valid government photo ID may be checked at the theatre entrance.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                onClick={() => setAgeConfirmMovie(null)}
                className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-bold text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const target = ageConfirmMovie;
                  setAgeConfirmMovie(null);
                  startBookingFlow(target, true);
                }}
                className="py-2.5 rounded-xl bg-[#F84464] hover:brightness-110 text-xs font-bold text-white cursor-pointer"
              >
                I am 18+, Continue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Back to Top Button */}
      {showBackToTop && !bookingMovie && !detailMovie && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Back to top"
          className="fixed bottom-6 right-6 z-40 p-3 rounded-full bg-[#F84464] hover:brightness-110 text-white shadow-xl shadow-[#F84464]/30 transition-all cursor-pointer"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export default App;
