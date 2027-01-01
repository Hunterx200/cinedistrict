import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { City, Movie } from '../types/cinema';
import { Clapperboard, MapPin, Mic, MicOff, Search, Ticket, X, ChevronDown, BadgePercent, Star, Sun, Moon, User, ShieldCheck, Building2 } from 'lucide-react';
import type { AuthUser } from '../services/api';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface NavbarProps {
  selectedCity: City;
  onOpenCityModal: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  suggestions?: Movie[];
  isSearching?: boolean;
  onSelectSuggestion?: (movie: Movie) => void;
  bookingCount: number;
  onOpenBookings: () => void;
  onOpenOffers: () => void;
  onResetHome: () => void;
  isLightTheme: boolean;
  onToggleTheme: () => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onOpenProfile: () => void;
  onOpenAdmin: () => void;
  onOpenCinemas: () => void;
  isCinemasView?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  selectedCity,
  onOpenCityModal,
  searchQuery,
  onSearchChange,
  suggestions = [],
  isSearching = false,
  onSelectSuggestion,
  bookingCount,
  onOpenBookings,
  onOpenOffers,
  onResetHome,
  isLightTheme,
  onToggleTheme,
  user,
  onOpenAuth,
  onOpenProfile,
  onOpenAdmin,
  onOpenCinemas,
  isCinemasView = false,
}) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const getSpeechCtor = (): SpeechRecognitionCtor | undefined => {
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    return w.SpeechRecognition || w.webkitSpeechRecognition;
  };

  const supportsVoice = typeof window !== 'undefined' && Boolean(getSpeechCtor());

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const toggleVoiceSearch = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const Ctor = getSpeechCtor();
    if (!Ctor) return;

    try {
      const recognition = new Ctor();
      recognition.lang = 'en-IN';
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        let transcript = '';
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
          if (event.results[i].isFinal) hasFinal = true;
        }
        const cleaned = transcript.trim();
        setVoiceTranscript(cleaned);
        if (cleaned) {
          onSearchChange(cleaned);
          setIsDropdownOpen(true);
        }
        if (hasFinal && cleaned) {
          setTimeout(() => {
            setIsListening(false);
          }, 450);
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.onerror = () => {
        setVoiceError('Microphone permission denied or no speech detected.');
        setTimeout(() => {
          setIsListening(false);
          setVoiceError('');
        }, 1600);
      };

      recognitionRef.current = recognition;
      setVoiceTranscript('');
      setVoiceError('');
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const showSuggestions = isDropdownOpen && searchQuery.trim().length >= 2;

  const renderSuggestionsDropdown = () => {
    if (!showSuggestions) return null;
    return (
      <div className="absolute left-0 right-0 top-full mt-2 z-50 rounded-2xl bg-[#11141E] border border-white/15 shadow-2xl overflow-hidden max-h-80 overflow-y-auto">
        {isSearching && suggestions.length === 0 ? (
          <div className="px-4 py-3 text-xs text-zinc-400">Searching movies...</div>
        ) : suggestions.length === 0 ? (
          <div className="px-4 py-3 text-xs text-zinc-400">
            No suggestions for &ldquo;{searchQuery}&rdquo;
          </div>
        ) : (
          suggestions.slice(0, 7).map((m) => (
            <button
              key={m.id}
              onClick={() => {
                setIsDropdownOpen(false);
                onSelectSuggestion?.(m);
              }}
              className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-white/[0.07] border-b border-white/[0.05] last:border-b-0 text-left transition-colors cursor-pointer"
            >
              {m.posterImage ? (
                <img
                  src={m.posterImage}
                  alt={m.title}
                  className="w-9 h-12 rounded-lg object-cover shrink-0 bg-zinc-900"
                />
              ) : (
                <div className="w-9 h-12 rounded-lg bg-zinc-800 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white truncate">{m.title}</p>
                <p className="text-[11px] text-zinc-400 truncate">
                  {m.language} • {m.releaseDate}
                  {m.cast.length > 0 ? ` • ${m.cast.map((c) => c.name).slice(0, 2).join(', ')}` : ''}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 shrink-0">
                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                {m.rating}
              </span>
            </button>
          ))
        )}
      </div>
    );
  };
  return (
    <header className="theme-navbar sticky top-0 z-40 border-b border-white/12 bg-[#0F131D]/82 backdrop-blur-xl transition-colors overflow-x-clip">
      <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-1 sm:gap-3">
        {/* Brand */}
        <button
          onClick={onResetHome}
          className="flex items-center gap-1.5 sm:gap-2 group shrink-0 text-left cursor-pointer"
        >
          <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-[#F84464] to-[#E5A93C] flex items-center justify-center shadow-lg shadow-[#F84464]/20 group-hover:scale-105 transition-transform">
            <Clapperboard className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-white" />
          </div>
          <div className="leading-none">
            <span className="theme-heading font-display font-extrabold text-sm sm:text-lg tracking-tight text-white">
              Cine<span className="text-[#F84464]">District</span>
            </span>
            <span className="theme-subtext hidden sm:block text-[10px] uppercase tracking-[0.2em] text-zinc-400 font-medium">
              Cinema &amp; IMAX
            </span>
          </div>
        </button>

        {/* Search Bar with 2-letter Autocomplete */}
        <div ref={searchBoxRef} className="flex-1 min-w-0 max-w-xl hidden md:block relative">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setIsDropdownOpen(true)}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setIsDropdownOpen(true);
              }}
              placeholder={
                isListening
                  ? 'Listening... say a movie name'
                  : 'Type 2+ letters or use mic to search any movie...'
              }
              className={`theme-select w-full bg-white/[0.05] hover:bg-white/[0.07] focus:bg-white/[0.09] border border-white/10 focus:border-[#F84464]/60 rounded-xl pl-10 ${
                supportsVoice ? 'pr-16' : 'pr-9'
              } py-2 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition-all`}
            />
            {searchQuery && (
              <button
                onClick={() => onSearchChange('')}
                className={`absolute ${supportsVoice ? 'right-10' : 'right-3'} top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer`}
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            {supportsVoice && (
              <button
                type="button"
                onClick={toggleVoiceSearch}
                aria-label={isListening ? 'Stop voice search' : 'Voice search'}
                title={isListening ? 'Listening... click to stop' : 'Search by voice'}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isListening
                    ? 'bg-[#F84464] text-white'
                    : 'text-zinc-400 hover:text-white hover:bg-white/10'
                }`}
              >
                {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
          {renderSuggestionsDropdown()}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          {/* Mobile Search Icon Toggle */}
          <button
            onClick={() => setIsMobileSearchOpen((o) => !o)}
            className="md:hidden p-1 min-[380px]:p-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 cursor-pointer"
            aria-label="Toggle search"
          >
            <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>

          <button
            onClick={onOpenBookings}
            className="md:hidden relative p-1 min-[380px]:p-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 cursor-pointer"
            aria-label="My Tickets"
          >
            <Ticket className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            {bookingCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 text-[10px] leading-4 text-center rounded-full bg-[#F84464] text-white font-bold">
                {bookingCount}
              </span>
            )}
          </button>

          <button
            onClick={onOpenCinemas}
            className={`md:hidden p-1 min-[380px]:p-1.5 rounded-xl border cursor-pointer transition-colors ${
              isCinemasView
                ? 'bg-[#F84464]/20 border-[#F84464] text-[#FF6B84]'
                : 'theme-select bg-white/[0.06] hover:bg-white/[0.12] border-white/10 text-zinc-200'
            }`}
            aria-label="Browse cinemas"
            title="Cinemas"
          >
            <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#F84464]" />
          </button>

          <button
            onClick={onOpenCityModal}
            className="md:hidden p-1 min-[380px]:p-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 cursor-pointer"
            aria-label={`Select city (${selectedCity})`}
          >
            <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />
          </button>

          <button
            onClick={onToggleTheme}
            className="theme-select md:hidden p-1 min-[380px]:p-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 cursor-pointer transition-colors"
            aria-label={isLightTheme ? 'Switch to dark mode' : 'Switch to light mode'}
            title={isLightTheme ? 'Dark Mode' : 'Light Mode'}
          >
            {isLightTheme ? <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />}
          </button>

          <button
            onClick={onOpenOffers}
            className="md:hidden p-1 min-[380px]:p-1.5 rounded-xl bg-amber-400 text-black font-bold cursor-pointer"
            aria-label="Offers"
          >
            <BadgePercent className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>

          {/* Desktop Right Actions */}
          <button
            onClick={onToggleTheme}
            className="theme-select hidden md:inline-flex items-center justify-center p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-zinc-200 transition-colors cursor-pointer"
            aria-label={isLightTheme ? 'Switch to dark mode' : 'Switch to light mode'}
            title={isLightTheme ? 'Dark Mode' : 'Light Mode'}
          >
            {isLightTheme ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-400" />}
          </button>
          <button
            onClick={onOpenCinemas}
            className={`theme-select hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
              isCinemasView
                ? 'bg-[#F84464]/20 border-[#F84464] text-[#FF6B84]'
                : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-zinc-200'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 text-[#F84464]" />
            <span>Cinemas</span>
          </button>

          <button
            onClick={onOpenOffers}
            className="theme-amber-pill hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/25 text-xs font-semibold text-amber-300 transition-colors cursor-pointer"
          >
            <BadgePercent className="w-3.5 h-3.5" />
            <span>Offers</span>
          </button>

          <button
            onClick={onOpenCityModal}
            className="theme-select hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-sm font-medium text-zinc-200 transition-colors cursor-pointer"
          >
            <MapPin className="w-4 h-4 text-[#F84464]" />
            <span>{selectedCity}</span>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
          </button>

          <button
            onClick={onOpenBookings}
            className="hidden md:inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#F84464] to-[#E12D4E] hover:brightness-110 text-sm font-semibold text-white shadow-lg shadow-[#F84464]/20 transition-all cursor-pointer"
          >
            <Ticket className="w-4 h-4" />
            <span>My Tickets</span>
            {bookingCount > 0 && (
              <span className="px-1.5 py-0.5 text-[11px] leading-none rounded-full bg-black/30 text-white font-bold">
                {bookingCount}
              </span>
            )}
          </button>

          {user ? (
            <div className="flex items-center gap-0.5 sm:gap-1.5">
              {user.role === 'admin' && (
                <button
                  onClick={onOpenAdmin}
                  className="theme-amber-pill inline-flex items-center gap-1 p-1 min-[380px]:p-1.5 sm:px-2.5 sm:py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-xs font-bold text-amber-300 cursor-pointer"
                  title="Admin Dashboard"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Admin</span>
                </button>
              )}
              <button
                onClick={onOpenProfile}
                className="theme-select inline-flex items-center gap-1.5 p-1 min-[380px]:p-1.5 sm:px-2.5 sm:py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer"
                title={`Profile & Preferences (${user.name})`}
              >
                <User className="w-3.5 h-3.5 text-[#F84464]" />
                <span className="hidden sm:inline max-w-[85px] truncate">{user.name.split(' ')[0]}</span>
              </button>
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              className="theme-select inline-flex items-center gap-1.5 p-1.5 sm:px-3 sm:py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer"
              aria-label="Sign In"
            >
              <User className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#F84464]" />
              <span className="hidden sm:inline">Sign In</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Mobile Search with Autocomplete & Voice */}
      {isMobileSearchOpen && (
      <div className="md:hidden px-4 pb-3">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => setIsDropdownOpen(true)}
            onChange={(e) => {
              onSearchChange(e.target.value);
              setIsDropdownOpen(true);
            }}
            placeholder={
              isListening
                ? 'Listening... say a movie name'
                : 'Type 2+ letters or tap mic...'
            }
            className={`w-full bg-white/[0.05] border border-white/10 focus:border-[#F84464]/60 rounded-xl pl-10 ${
              supportsVoice ? 'pr-16' : 'pr-9'
            } py-2 text-base sm:text-sm text-zinc-100 placeholder:text-zinc-500 outline-none`}
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              className={`absolute ${supportsVoice ? 'right-10' : 'right-3'} top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white`}
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          {supportsVoice && (
            <button
              type="button"
              onClick={toggleVoiceSearch}
              aria-label={isListening ? 'Stop voice search' : 'Voice search'}
              className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg transition-colors ${
                isListening
                  ? 'bg-[#F84464] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}
          {renderSuggestionsDropdown()}
        </div>
      </div>
      )}

      {/* Google / YouTube Style Voice Search Modal */}
      {isListening &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
            onClick={toggleVoiceSearch}
          >
            <div
              className="relative w-full max-w-md rounded-3xl bg-[#11141E] border border-white/15 p-8 shadow-2xl flex flex-col items-center text-center space-y-6"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={toggleVoiceSearch}
                className="absolute top-4 right-4 p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white cursor-pointer"
                aria-label="Close voice search"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-widest text-[#FF6B84]">
                  Voice Search
                </p>
                <h3 className="font-display text-xl font-bold text-white">
                  {voiceError ? 'Could not hear you' : 'Listening...'}
                </h3>
              </div>

              {/* Animated Mic Pulse */}
              <button
                onClick={toggleVoiceSearch}
                className="relative w-24 h-24 rounded-full bg-[#F84464] flex items-center justify-center text-white shadow-2xl shadow-[#F84464]/40 cursor-pointer"
                aria-label="Stop listening"
              >
                <span className="absolute inset-0 rounded-full border-2 border-[#F84464] animate-ping opacity-45" />
                <Mic className="w-10 h-10 relative z-10" />
              </button>

              {/* Live Transcript Display */}
              <div className="min-h-[56px] flex items-center justify-center px-4">
                {voiceError ? (
                  <p className="text-sm text-rose-400">{voiceError}</p>
                ) : voiceTranscript ? (
                  <p className="font-display text-2xl font-extrabold text-white">
                    &ldquo;{voiceTranscript}&rdquo;
                  </p>
                ) : (
                  <p className="text-sm text-zinc-400">
                    Say a movie name like <span className="text-zinc-200 font-semibold">&ldquo;Ramayana&rdquo;</span>,{' '}
                    <span className="text-zinc-200 font-semibold">&ldquo;Pushpa 2&rdquo;</span>, or{' '}
                    <span className="text-zinc-200 font-semibold">&ldquo;Bohurupi&rdquo;</span>
                  </p>
                )}
              </div>

              <button
                onClick={toggleVoiceSearch}
                className="px-5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-xs font-semibold text-zinc-300 cursor-pointer"
              >
                Tap to stop
              </button>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
};
