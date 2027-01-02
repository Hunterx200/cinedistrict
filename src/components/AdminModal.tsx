import React, { useEffect, useState } from 'react';
import { X, ShieldCheck, IndianRupee, Ticket, Users, Lock, Plus, Trash2, Building2, QrCode, CheckCircle2, XCircle } from 'lucide-react';
import { City, Language, Movie, Theatre } from '../types/cinema';
import { LANGUAGES } from '../data/movies';
import { CITIES } from '../data/theatres';
import {
  createAdminMovieApi,
  createAdminTheatreApi,
  deleteAdminMovieApi,
  deleteAdminTheatreApi,
  fetchAdminStatsApi,
  fetchTheatresApi,
  setAdminPin,
  verifyTicketApi,
} from '../services/api';

interface AdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  customMovies: Movie[];
  onCustomMoviesChanged: (movies: Movie[]) => void;
}

export const AdminModal: React.FC<AdminModalProps> = ({
  isOpen,
  onClose,
  customMovies,
  onCustomMoviesChanged,
}) => {
  const [stats, setStats] = useState<{
    totalBookings: number;
    totalRevenue: number;
    totalUsers: number;
    activeLocks: number;
    recentBookings: {
      booking_id: string;
      movie_title: string;
      theatre_name: string;
      total_amount: number;
      status: string;
      created_at: string;
    }[];
  } | null>(null);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<Language>('Hindi');
  const [posterImage, setPosterImage] = useState('');
  const [director, setDirector] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [theatres, setTheatres] = useState<Theatre[]>([]);
  const [thName, setThName] = useState('');
  const [thChain, setThChain] = useState('PVR ICON');
  const [thCity, setThCity] = useState<City>('Kolkata');
  const [thArea, setThArea] = useState('');
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    status: string;
    bookingId: string;
    movieTitle: string;
    theatreName: string;
    showTime: string;
    dateLabel: string;
    seats: string[];
  } | null>(null);
  const [verifyError, setVerifyError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pinRequired, setPinRequired] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const loadAdminData = () => {
    setError('');
    fetchAdminStatsApi()
      .then((data) => {
        setPinRequired(false);
        setPinError('');
        setStats(data);
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Failed to load stats';
        if (msg.toLowerCase().includes('admin pin required')) {
          setPinRequired(true);
          setStats(null);
        } else {
          setError(msg);
        }
      });
    fetchTheatresApi()
      .then(({ theatres: list }) => setTheatres(list))
      .catch(() => {});
  };

  useEffect(() => {
    if (!isOpen) return;
    loadAdminData();
  }, [isOpen]);

  const handleUnlockPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pinInput.trim();
    if (!trimmed) return;
    setPinError('');
    setAdminPin(trimmed);
    try {
      const data = await fetchAdminStatsApi();
      setPinRequired(false);
      setStats(data);
    } catch (err) {
      setAdminPin(null);
      setPinError(err instanceof Error ? err.message : 'Incorrect Admin PIN.');
    }
  };

  if (!isOpen) return null;

  const handleAddMovie = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError('');
    try {
      const { movie } = await createAdminMovieApi({
        title: title.trim(),
        language,
        genres: ['Drama', 'Feature'],
        certification: 'UA',
        durationMins: 145,
        releaseDate: 'Now Showing',
        rating: 8.8,
        votes: '12.4K',
        formats: ['IMAX 2D', 'Dolby Atmos', '2D'],
        tagline: 'Added via CineDistrict Admin',
        posterImage: posterImage.trim(),
        trailerCaptions: [title.trim(), 'Now showing in theatres near you.'],
        synopsis: synopsis.trim() || `${title.trim()} is now playing in cinemas.`,
        director: director.trim() || 'Theatrical Release',
        cast: [],
        posterTheme: {
          from: '#2A0815',
          via: '#581227',
          to: '#0B0D14',
          accent: '#F84464',
          pattern: 'spotlight',
        },
        isFeatured: true,
        isTrending: true,
        badge: 'Admin Pick',
      });
      onCustomMoviesChanged([movie, ...customMovies]);
      setTitle('');
      setPosterImage('');
      setDirector('');
      setSynopsis('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add movie');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteAdminMovieApi(id);
      onCustomMoviesChanged(customMovies.filter((m) => m.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete movie');
    }
  };

  const handleAddTheatre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thName.trim() || !thArea.trim()) return;
    setError('');
    try {
      const { theatre } = await createAdminTheatreApi({
        name: thName.trim(),
        chain: thChain.trim() || 'CineDistrict',
        city: thCity,
        area: thArea.trim(),
        distanceKm: 3.2,
      });
      setTheatres((prev) => [theatre, ...prev]);
      setThName('');
      setThArea('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add theatre');
    }
  };

  const handleDeleteTheatre = async (id: string) => {
    try {
      await deleteAdminTheatreApi(id);
      setTheatres((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete theatre');
    }
  };

  const handleVerifyTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = verifyInput.trim();
    if (!raw) return;
    setVerifyError('');
    setVerifyResult(null);
    const [bId, sig] = raw.split('|');
    try {
      const res = await verifyTicketApi(bId, sig);
      setVerifyResult(res);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Ticket not found');
    }
  };

  return (
    <div
      className="ds-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="ds-modal-panel theme-surface w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#11141E] border border-white/15 p-6 sm:p-7 shadow-2xl space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-amber-400">
              <ShieldCheck className="w-3.5 h-3.5" /> Admin Dashboard
            </p>
            <h2 className="font-display text-2xl font-extrabold text-white mt-0.5">
              CineDistrict Operations
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Admin Secret PIN Gate */}
        {pinRequired ? (
          <form
            onSubmit={handleUnlockPin}
            className="p-6 rounded-2xl bg-white/[0.04] border border-amber-400/25 space-y-4 max-w-md mx-auto my-6"
          >
            <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
              <Lock className="w-4 h-4" /> Admin Secret PIN Required
            </div>
            <p className="text-xs text-zinc-400">
              Enter your configured <code className="text-zinc-200">ADMIN_PIN</code> to unlock the CineDistrict Admin Dashboard.
            </p>
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter Admin PIN"
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/15 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
            />
            {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-bold text-sm cursor-pointer"
            >
              Unlock Admin Portal
            </button>
          </form>
        ) : (
        <>
        {/* Live DB Stats */}
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10">
              <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                <IndianRupee className="w-3.5 h-3.5 text-emerald-400" /> Revenue
              </div>
              <div className="font-display text-xl font-black text-white mt-1">
                ₹{stats.totalRevenue.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10">
              <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                <Ticket className="w-3.5 h-3.5 text-[#F84464]" /> Bookings
              </div>
              <div className="font-display text-xl font-black text-white mt-1">
                {stats.totalBookings}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10">
              <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-sky-400" /> Users
              </div>
              <div className="font-display text-xl font-black text-white mt-1">
                {stats.totalUsers}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10">
              <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5 text-amber-400" /> Live Seat Locks
              </div>
              <div className="font-display text-xl font-black text-white mt-1">
                {stats.activeLocks}
              </div>
            </div>
          </div>
        )}

        {/* Add Custom Movie Form */}
        <form onSubmit={handleAddMovie} className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
          <h3 className="font-display text-sm font-bold text-white flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-[#F84464]" /> Publish New Movie to Database
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Movie Title"
              className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-[#F84464]"
            />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-[#F84464]"
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={director}
              onChange={(e) => setDirector(e.target.value)}
              placeholder="Director (optional)"
              className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-[#F84464]"
            />
            <input
              type="url"
              value={posterImage}
              onChange={(e) => setPosterImage(e.target.value)}
              placeholder="Poster Image URL (optional)"
              className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-[#F84464]"
            />
          </div>
          <input
            type="text"
            value={synopsis}
            onChange={(e) => setSynopsis(e.target.value)}
            placeholder="Short synopsis (optional)"
            className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-[#F84464]"
          />
          {error && <p className="text-xs text-red-400">{error}</p>}
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-[#F84464] hover:brightness-110 text-white text-xs font-bold cursor-pointer"
          >
            {saving ? 'Saving...' : 'Add Movie'}
          </button>
        </form>

        {/* Custom Movies List */}
        {customMovies.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Admin-Added Movies ({customMovies.length})
            </h3>
            <div className="space-y-2">
              {customMovies.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-sm"
                >
                  <div>
                    <span className="font-bold text-white">{m.title}</span>
                    <span className="text-xs text-zinc-400 ml-2">({m.language})</span>
                  </div>
                  <button
                    onClick={() => handleDelete(m.id)}
                    className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 cursor-pointer"
                    aria-label="Delete movie"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Database Theatres Management */}
        <form onSubmit={handleAddTheatre} className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
          <h3 className="font-display text-sm font-bold text-white flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-amber-400" /> Add Theatre to Database ({theatres.length} active)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={thName}
              onChange={(e) => setThName(e.target.value)}
              placeholder="Theatre Name (e.g. INOX Quest Mall)"
              className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-[#F84464]"
            />
            <input
              type="text"
              value={thChain}
              onChange={(e) => setThChain(e.target.value)}
              placeholder="Chain (e.g. INOX, PVR)"
              className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-[#F84464]"
            />
            <select
              value={thCity}
              onChange={(e) => setThCity(e.target.value as City)}
              className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-[#F84464]"
            >
              {CITIES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={thArea}
              onChange={(e) => setThArea(e.target.value)}
              placeholder="Area / Locality (e.g. Ballygunge)"
              className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-[#F84464]"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold cursor-pointer"
            >
              Add Theatre
            </button>
            <span className="text-[11px] text-zinc-400">Stored in SQLite &amp; live across bookings</span>
          </div>
          {theatres.length > 0 && (
            <div className="max-h-32 overflow-y-auto space-y-1.5 pt-2 border-t border-white/10">
              {theatres.slice(0, 8).map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-black/30 text-xs"
                >
                  <span className="text-zinc-200 truncate">
                    <strong className="text-white">{t.name}</strong> • {t.area}, {t.city}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteTheatre(t.id)}
                    className="p-1 text-red-400 hover:bg-red-500/15 rounded cursor-pointer shrink-0"
                    aria-label="Delete theatre"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </form>

        {/* Gate M-Ticket QR Verifier */}
        <form onSubmit={handleVerifyTicket} className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
          <h3 className="font-display text-sm font-bold text-white flex items-center gap-1.5">
            <QrCode className="w-4 h-4 text-emerald-400" /> Gate M-Ticket Verifier
          </h3>
          <div className="flex gap-2">
            <input
              type="text"
              value={verifyInput}
              onChange={(e) => setVerifyInput(e.target.value)}
              placeholder="Enter Booking ID (e.g. BMS-123456)"
              className="flex-1 bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-emerald-400 font-mono"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold cursor-pointer shrink-0"
            >
              Verify
            </button>
          </div>
          {verifyError && <p className="text-xs text-red-400">{verifyError}</p>}
          {verifyResult && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                verifyResult.valid
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-red-500/10 border-red-500/30 text-red-200'
              }`}
            >
              {verifyResult.valid ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold">
                  {verifyResult.valid ? 'VALID M-TICKET' : `INVALID (${verifyResult.status})`} • {verifyResult.bookingId}
                </div>
                <div className="mt-0.5 opacity-90">
                  {verifyResult.movieTitle} • {verifyResult.theatreName} • {verifyResult.dateLabel} {verifyResult.showTime} • Seats: {verifyResult.seats.join(', ')}
                </div>
              </div>
            </div>
          )}
        </form>

        {/* Recent Bookings Table */}
        {stats && stats.recentBookings.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Recent Server Bookings
            </h3>
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {stats.recentBookings.map((b) => (
                <div
                  key={b.booking_id}
                  className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-white/[0.02] border border-white/[0.07] text-xs"
                >
                  <div className="truncate">
                    <span className="font-mono text-amber-300 mr-2">{b.booking_id}</span>
                    <span className="font-semibold text-white">{b.movie_title}</span>
                    <span className="text-zinc-400 ml-2">• {b.theatre_name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-white">₹{b.total_amount}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        b.status === 'CONFIRMED'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-zinc-700 text-zinc-300'
                      }`}
                    >
                      {b.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        </>
        )}
      </div>
    </div>
  );
};
