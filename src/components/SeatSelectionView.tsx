import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { BookingRecord, Movie, Showtime, Theatre } from '../types/cinema';
import type { CameraPreset } from './CinemaHall3D';
import { PROMO_CODES, SEAT_TIERS, SNACKS } from '../data/theatres';
import { findBestSeats, SeatCategoryFilter } from '../utils/bestSeats';
import { TicketQrCode } from './TicketQrCode';
import { downloadTicketPng } from '../utils/downloadTicket';
import {
  addWalletFunds,
  deductWalletFunds,
  getUserPreferences,
  getWalletBalance,
  subscribeWalletBalance,
} from '../utils/wallet';
import {
  createBookingApi,
  createPaymentOrderApi,
  fetchShowSeatsApi,
  getHolderId,
  lockShowSeatsApi,
  makeShowKey,
  subscribeShowSeats,
  unlockShowSeatsApi,
  verifyPaymentApi,
} from '../services/api';
import {
  ArrowLeft,
  ArrowRight,
  Accessibility,
  Box,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Landmark,
  LayoutGrid,
  Popcorn,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
  Ticket,
  Trash2,
  Wallet,
  Plus,
  Minus,
} from 'lucide-react';

const CinemaHall3D = lazy(() =>
  import('./CinemaHall3D').then((m) => ({ default: m.CinemaHall3D }))
);

interface SeatSelectionViewProps {
  movie: Movie;
  theatre: Theatre;
  showtime: Showtime;
  dateLabel: string;
  onBack: () => void;
  onCompleteBooking: (record: BookingRecord) => void;
  onOpenMyTickets?: () => void;
}

const COLS = 12;

export const SeatSelectionView: React.FC<SeatSelectionViewProps> = ({
  movie,
  theatre,
  showtime,
  dateLabel,
  onBack,
  onCompleteBooking,
  onOpenMyTickets,
}) => {
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [bestQty, setBestQty] = useState<number>(2);
  const [bestCategory, setBestCategory] = useState<SeatCategoryFilter>('ANY');
  const [bestSeatMsg, setBestSeatMsg] = useState<string>('');
  const [externalCameraRequest, setExternalCameraRequest] = useState<{
    preset: CameraPreset;
    seatId?: string;
    nonce: number;
  } | null>(null);
  const [snackCounts, setSnackCounts] = useState<Record<string, number>>({});
  const [snackCategory, setSnackCategory] = useState<'All' | 'Popcorn' | 'Combos' | 'Snacks' | 'Beverages'>('All');
  const [step, setStep] = useState<'seats' | 'snacks' | 'checkout' | 'ticket'>('seats');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoError, setPromoError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<
    'UPI / GPay' | 'Credit / Debit Card' | 'District Wallet' | 'NetBanking'
  >('UPI / GPay');
  const [upiApp, setUpiApp] = useState<'GPay' | 'PhonePe' | 'Paytm' | 'BHIM'>('GPay');
  const [upiId, setUpiId] = useState(() => getUserPreferences().savedUpiId);
  const [selectedBank, setSelectedBank] = useState<'HDFC Bank' | 'ICICI Bank' | 'SBI' | 'Axis Bank' | 'Kotak'>('HDFC Bank');
  const [useSplitWallet, setUseSplitWallet] = useState(false);
  const [lastTxnId, setLastTxnId] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState<number>(() => getWalletBalance());
  const [confirmedTicket, setConfirmedTicket] = useState<BookingRecord | null>(null);

  useEffect(() => {
    const sync = () => {
      setWalletBalance(getWalletBalance());
      const saved = getUserPreferences().savedUpiId;
      if (saved) setUpiId((prev) => prev || saved);
    };
    sync();
    return subscribeWalletBalance(sync);
  }, []);
  const [holdSeconds, setHoldSeconds] = useState<number>(300);
  const [copiedTicket, setCopiedTicket] = useState(false);
  const [serverOccupied, setServerOccupied] = useState<Set<string>>(new Set());
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);

  const showKey = useMemo(
    () => makeShowKey(movie.id, theatre.id, showtime.id, dateLabel),
    [movie.id, theatre.id, showtime.id, dateLabel]
  );

  // Live WebSocket + initial API sync for booked & locked seats
  useEffect(() => {
    const myHolder = getHolderId();
    const applyServerState = (booked: string[], locks: { seatId: string; holderId: string }[]) => {
      const next = new Set<string>(booked);
      for (const l of locks) {
        if (l.holderId !== myHolder) next.add(l.seatId);
      }
      setServerOccupied(next);
    };

    fetchShowSeatsApi(showKey)
      .then((s) => applyServerState(s.bookedSeats, s.locks))
      .catch(() => {});

    const unsub = subscribeShowSeats(showKey, (s) => {
      applyServerState(s.bookedSeats, s.locks);
    });

    return () => {
      unsub();
      unlockShowSeatsApi(showKey).catch(() => {});
    };
  }, [showKey]);

  // Sync seat locks to backend whenever selection changes
  useEffect(() => {
    if (step === 'ticket') return;
    if (selectedSeats.length === 0) {
      unlockShowSeatsApi(showKey).catch(() => {});
      return;
    }
    lockShowSeatsApi(showKey, selectedSeats)
      .then(() => setHoldSeconds(300))
      .catch((err) => {
        if (err instanceof Error && err.message) {
          setBestSeatMsg(err.message);
        }
      });
  }, [selectedSeats, showKey, step]);

  // 5-minute seat hold countdown whenever seats are held
  useEffect(() => {
    if (step === 'ticket' || selectedSeats.length === 0) return;
    const timer = setInterval(() => {
      setHoldSeconds((prev) => {
        if (prev <= 1) {
          setStep('seats');
          setSelectedSeats([]);
          setBestSeatMsg('Seat hold timer expired. Please select your seats again.');
          return 300;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [step, selectedSeats.length]);

  const formatTimer = (secs: number) => {
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  // Deterministic occupied seats per showtime
  const occupiedSeats = useMemo(() => {
    const set = new Set<string>();
    const seed = showtime.occupiedSeed;
    SEAT_TIERS.forEach((tier, tIdx) => {
      tier.rows.forEach((row, rIdx) => {
        for (let c = 1; c <= COLS; c++) {
          const hash = (seed * 17 + (tIdx + 1) * 31 + (rIdx + 1) * 13 + c * 7) % 100;
          const threshold =
            showtime.availability === 'almost-full'
              ? 52
              : showtime.availability === 'filling-fast'
              ? 34
              : 18;
          if (hash < threshold) {
            set.add(`${row}${c}`);
          }
        }
      });
    });
    serverOccupied.forEach((s) => set.add(s));
    return set;
  }, [showtime, serverOccupied]);

  const getTierPrice = (basePrice: number) =>
    Math.round((basePrice * showtime.priceMultiplier) / 10) * 10;

  const getSeatPrice = (seatId: string) => {
    const row = seatId[0];
    const tier = SEAT_TIERS.find((t) => t.rows.includes(row));
    return tier ? getTierPrice(tier.basePrice) : 250;
  };

  const toggleSeat = (seatId: string) => {
    if (occupiedSeats.has(seatId)) return;
    setBestSeatMsg('');
    setSelectedSeats((prev) => {
      if (prev.includes(seatId)) {
        return prev.filter((s) => s !== seatId);
      }
      if (prev.length >= 8) return prev;
      return [...prev, seatId];
    });
  };

  const handleFindBestSeats = () => {
    const result = findBestSeats(bestQty, occupiedSeats, bestCategory);
    if (!result) {
      setBestSeatMsg(
        bestCategory === 'RECLINER' && bestQty % 2 === 1
          ? 'Recliners are sold in couples (try 2, 4, or 6 seats, or Any tier).'
          : 'No matching side-by-side seats available for that selection.'
      );
      return;
    }
    setSelectedSeats(result);
    setBestSeatMsg(`Picked best seats: ${result.join(', ')}`);
  };

  const updateSnack = (id: string, delta: number) => {
    setSnackCounts((prev) => {
      const next = Math.max(0, Math.min(5, (prev[id] || 0) + delta));
      return { ...prev, [id]: next };
    });
  };

  const ticketTotal = selectedSeats.reduce((sum, s) => sum + getSeatPrice(s), 0);
  const snacksList = SNACKS.filter((s) => (snackCounts[s.id] || 0) > 0).map((s) => ({
    id: s.id,
    name: s.name,
    qty: snackCounts[s.id],
    price: s.price,
    imageUrl: s.imageUrl,
  }));
  const snacksTotal = snacksList.reduce((sum, s) => sum + s.qty * s.price, 0);
  const convenienceFee = selectedSeats.length > 0 ? Math.round(selectedSeats.length * 32) : 0;

  const discount = useMemo(() => {
    if (!appliedPromo || !PROMO_CODES[appliedPromo]) return 0;
    const promo = PROMO_CODES[appliedPromo];
    const raw = Math.round(((ticketTotal + snacksTotal) * promo.discountPercent) / 100);
    return Math.min(raw, promo.maxDiscount);
  }, [appliedPromo, ticketTotal, snacksTotal]);

  const grandTotal = Math.max(0, ticketTotal + snacksTotal + convenienceFee - discount);

  const handleApplyPromo = () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    if (PROMO_CODES[code]) {
      setAppliedPromo(code);
      setPromoError('');
    } else {
      setPromoError('Invalid code. Try DISTRICT20 or FIRSTSHOW');
    }
  };

  const handleConfirmPayment = async () => {
    if (isSubmittingBooking) return;
    setIsSubmittingBooking(true);
    setBestSeatMsg('');

    const snacksPayload = Object.entries(snackCounts)
      .filter(([, qty]) => qty > 0)
      .map(([itemId, quantity]) => ({ itemId, quantity }));
    const txnId = `TXN-${Date.now().toString(36).toUpperCase().slice(-6)}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;
    const walletToDeduct =
      paymentMethod === 'District Wallet'
        ? grandTotal
        : useSplitWallet
        ? Math.min(walletBalance, grandTotal)
        : 0;
    const paymentLabel =
      walletToDeduct > 0 && paymentMethod !== 'District Wallet'
        ? `Wallet (₹${walletToDeduct}) + ${paymentMethod}`
        : paymentMethod === 'NetBanking'
        ? `NetBanking (${selectedBank})`
        : paymentMethod;

    try {
      const order = await createPaymentOrderApi({
        seats: [...selectedSeats].sort(),
        priceMultiplier: showtime.priceMultiplier,
        snacks: snacksPayload,
        promoCode: appliedPromo || undefined,
      });
      await verifyPaymentApi({
        mode: order.mode,
        razorpay_order_id: order.orderId,
      });

      const { booking } = await createBookingApi({
        movieId: movie.id,
        movieTitle: movie.title,
        movieLanguage: movie.language,
        movieCertification: movie.certification,
        theatreId: theatre.id,
        theatreName: theatre.name,
        theatreCity: theatre.city,
        showtimeId: showtime.id,
        showTime: showtime.time,
        showFormat: showtime.format,
        priceMultiplier: showtime.priceMultiplier,
        dateLabel,
        seats: [...selectedSeats].sort(),
        snacks: snacksPayload,
        promoCode: appliedPromo || undefined,
        paymentMethod,
      });

      const record: BookingRecord = {
        bookingId: booking.bookingId,
        movieId: movie.id,
        movieTitle: movie.title,
        language: movie.language,
        certification: movie.certification,
        posterTheme: movie.posterTheme,
        theatreName: theatre.name,
        theatreArea: theatre.area,
        city: theatre.city,
        dateLabel,
        showTime: showtime.time,
        format: showtime.format,
        screen: showtime.screen,
        seats: [...selectedSeats].sort(),
        snacks: snacksList,
        ticketTotal: booking.ticketTotal ?? ticketTotal,
        snacksTotal: booking.snacksTotal ?? snacksTotal,
        convenienceFee: booking.convenienceFee ?? convenienceFee,
        discount: (booking as unknown as { discountAmount?: number }).discountAmount ?? discount,
        grandTotal: (booking as unknown as { totalAmount?: number }).totalAmount ?? grandTotal,
        bookedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        paymentMethod: paymentLabel,
        cancellationAvailable: theatre.cancellationAvailable,
      };
      if (walletToDeduct > 0) {
        deductWalletFunds(
          walletToDeduct,
          movie.title,
          `${record.seats.join(', ')} • ${record.bookingId} (${txnId})`
        );
      }
      setLastTxnId(txnId);
      setConfirmedTicket(record);
      onCompleteBooking(record);
      setStep('ticket');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('seat') || msg.toLowerCase().includes('conflict')) {
        setBestSeatMsg(msg);
        setStep('seats');
      } else {
        await new Promise((r) => setTimeout(r, 650));
        const bookingId = `CD-${Math.random().toString(36).substring(2, 6).toUpperCase()}-${Math.floor(
          1000 + Math.random() * 9000
        )}`;
        const record: BookingRecord = {
          bookingId,
          movieId: movie.id,
          movieTitle: movie.title,
          language: movie.language,
          certification: movie.certification,
          posterTheme: movie.posterTheme,
          theatreName: theatre.name,
          theatreArea: theatre.area,
          city: theatre.city,
          dateLabel,
          showTime: showtime.time,
          format: showtime.format,
          screen: showtime.screen,
          seats: [...selectedSeats].sort(),
          snacks: snacksList,
          ticketTotal,
          snacksTotal,
          convenienceFee,
          discount,
          grandTotal,
          bookedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          paymentMethod: paymentLabel,
          cancellationAvailable: theatre.cancellationAvailable,
        };
        if (walletToDeduct > 0) {
          deductWalletFunds(
            walletToDeduct,
            movie.title,
            `${record.seats.join(', ')} • ${record.bookingId} (${txnId})`
          );
        }
        setLastTxnId(txnId);
        setConfirmedTicket(record);
        onCompleteBooking(record);
        setStep('ticket');
      }
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  // ==================== TICKET CONFIRMATION VIEW ====================
  if (step === 'ticket' && confirmedTicket) {
    const confettiColors = ['#F84464', '#FBBF24', '#10B981', '#60A5FA', '#F472B6'];
    return (
      <div className="relative max-w-xl mx-auto py-4">
        {/* Celebration Confetti Burst */}
        <div className="pointer-events-none fixed inset-x-0 top-16 z-40 flex justify-center overflow-hidden h-72" aria-hidden="true">
          {Array.from({ length: 18 }).map((_, idx) => {
            const left = 10 + ((idx * 19) % 80);
            const tx = ((idx % 2 === 0 ? 1 : -1) * (20 + (idx * 13) % 70));
            const delay = (idx % 6) * 0.08;
            return (
              <span
                key={idx}
                className="ds-confetti-piece absolute top-0 w-2.5 h-3.5 rounded-sm"
                style={
                  {
                    left: `${left}%`,
                    backgroundColor: confettiColors[idx % confettiColors.length],
                    animationDelay: `${delay}s`,
                    '--tx': `${tx}px`,
                  } as React.CSSProperties
                }
              />
            );
          })}
        </div>

        <div className="ds-modal-panel rounded-3xl bg-[#11141E] border border-white/15 overflow-hidden shadow-2xl">
          <div className="bg-gradient-to-r from-emerald-500/20 via-emerald-500/10 to-transparent p-6 border-b border-white/10 flex items-center gap-3">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                Booking Confirmed
              </p>
              <h2 className="font-display text-xl font-extrabold text-white">
                Your M-Ticket is Ready!
              </h2>
            </div>
          </div>

          <div className="p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-white/10 text-zinc-200">
                  {confirmedTicket.language} • {confirmedTicket.format}
                </span>
                <h3 className="font-display text-2xl font-extrabold text-white mt-2">
                  {confirmedTicket.movieTitle}
                </h3>
                <p className="text-sm text-zinc-400 mt-1">
                  {confirmedTicket.theatreName} ({confirmedTicket.theatreArea})
                </p>
              </div>
              <div className="p-2.5 rounded-2xl bg-white text-black shrink-0 shadow-lg">
                <TicketQrCode value={confirmedTicket.bookingId} size={76} />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 p-4 rounded-2xl bg-white/[0.03] border border-white/10 text-sm">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-zinc-400">Date &amp; Time</p>
                <p className="font-bold text-white mt-0.5">{confirmedTicket.dateLabel}</p>
                <p className="text-xs text-[#FF6B84] font-semibold">{confirmedTicket.showTime}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-zinc-400">Screen &amp; Seats</p>
                <p className="font-bold text-white mt-0.5">{confirmedTicket.screen}</p>
                <p className="text-xs text-amber-300 font-semibold">
                  {confirmedTicket.seats.join(', ')}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-zinc-400">Booking ID</p>
                <p className="font-mono font-bold text-white mt-0.5">{confirmedTicket.bookingId}</p>
                <p className="text-xs text-zinc-400">{confirmedTicket.paymentMethod}</p>
                {lastTxnId && (
                  <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                    Txn ID: {lastTxnId}
                  </p>
                )}
              </div>
            </div>

            {confirmedTicket.snacks.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-400/5 border border-amber-400/20 text-xs text-amber-200">
                <span className="font-bold">F&amp;B Included: </span>
                {confirmedTicket.snacks.map((s) => `${s.qty}x ${s.name}`).join(', ')}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-dashed border-white/15">
              <span className="text-sm text-zinc-400">Total Paid</span>
              <span className="font-display text-2xl font-extrabold text-white">
                ₹{confirmedTicket.grandTotal}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => downloadTicketPng(confirmedTicket)}
                className="w-full py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-white font-semibold text-xs sm:text-sm cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                Download Pass
              </button>
              <button
                onClick={() => {
                  const summary = `${confirmedTicket.movieTitle} | ${confirmedTicket.theatreName} | ${confirmedTicket.dateLabel} ${confirmedTicket.showTime} | Seats: ${confirmedTicket.seats.join(', ')} | ID: ${confirmedTicket.bookingId}`;
                  if (navigator.share) {
                    navigator.share({ title: `${confirmedTicket.movieTitle} M-Ticket`, text: summary }).catch(() => {});
                  } else {
                    navigator.clipboard?.writeText(summary).catch(() => {});
                    setCopiedTicket(true);
                    setTimeout(() => setCopiedTicket(false), 2000);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-white font-semibold text-xs sm:text-sm cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <Copy className="w-4 h-4 text-sky-400" />
                {copiedTicket ? 'Copied!' : 'Share Details'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {onOpenMyTickets && (
                <button
                  onClick={onOpenMyTickets}
                  className="w-full py-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-white font-semibold text-sm cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <Ticket className="w-4 h-4 text-[#F84464]" />
                  View in My Tickets
                </button>
              )}
              <button
                onClick={onBack}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#F84464] to-[#E12D4E] hover:brightness-110 text-white font-semibold text-sm cursor-pointer"
              >
                Back to Movies
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== SNACKS & LIVE CART VIEW ====================
  if (step === 'snacks') {
    const categories = ['All', 'Popcorn', 'Combos', 'Snacks', 'Beverages'] as const;
    const visibleSnacks =
      snackCategory === 'All'
        ? SNACKS
        : SNACKS.filter((s) => s.category === snackCategory);
    const totalSnackItems = snacksList.reduce((sum, s) => sum + s.qty, 0);

    return (
      <div className="space-y-6">
        {/* Header & Stepper */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setStep('seats')}
              className="p-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 cursor-pointer"
              aria-label="Back to seats"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                <span className="text-emerald-400">1. Seats</span>
                <span>→</span>
                <span className="text-[#FF6B84]">2. Snacks &amp; Beverages</span>
                <span>→</span>
                <span>3. Checkout</span>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white mt-0.5">
                Grab a Bite Before the Show
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                holdSeconds <= 60
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  : 'bg-amber-400/10 border-amber-400/30 text-amber-300'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Seats held: {formatTimer(holdSeconds)}
            </span>
            <button
              onClick={() => setStep('checkout')}
              className="text-xs font-semibold text-zinc-400 hover:text-white underline underline-offset-4 self-start sm:self-auto cursor-pointer"
            >
              Skip snacks →
            </button>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {categories.map((cat) => {
            const active = snackCategory === cat;
            return (
              <button
                key={cat}
                onClick={() => setSnackCategory(cat)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#F84464] border-[#F84464] text-white shadow-md shadow-[#F84464]/25'
                    : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.09]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Food Grid with Real Photos */}
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {visibleSnacks.map((item) => {
              const qty = snackCounts[item.id] || 0;
              return (
                <div
                  key={item.id}
                  className="group rounded-2xl bg-[#11141E] border border-white/10 hover:border-white/20 overflow-hidden flex flex-col justify-between transition-all"
                >
                  <div>
                    <div className="relative aspect-[16/10] bg-zinc-900 overflow-hidden">
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/75 text-[10px] font-bold text-emerald-400 border border-white/10">
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        VEG • {item.calories}
                      </div>
                      {item.tag && (
                        <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F84464] text-white shadow">
                          {item.tag}
                        </span>
                      )}
                      <span className="absolute bottom-2.5 left-3 text-xs font-semibold text-zinc-200">
                        {item.category}
                      </span>
                    </div>

                    <div className="p-4 pb-2">
                      <h3 className="font-display font-bold text-base text-white">{item.name}</h3>
                      <p className="text-xs text-zinc-400 mt-1 line-clamp-2">{item.description}</p>
                    </div>
                  </div>

                  <div className="p-4 pt-3 flex items-center justify-between border-t border-white/[0.06] mt-2">
                    <span className="font-display font-extrabold text-base text-white">
                      ₹{item.price}
                    </span>

                    {qty === 0 ? (
                      <button
                        onClick={() => updateSnack(item.id, 1)}
                        className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl bg-[#F84464]/15 hover:bg-[#F84464] text-[#FF6B84] hover:text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add
                      </button>
                    ) : (
                      <div className="flex items-center gap-2.5 bg-[#F84464] rounded-xl px-2.5 py-1.5 shadow-md shadow-[#F84464]/25">
                        <button
                          onClick={() => updateSnack(item.id, -1)}
                          className="text-white hover:scale-110 transition-transform cursor-pointer"
                          aria-label={`Remove one ${item.name}`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-xs font-extrabold text-white w-4 text-center">
                          {qty}
                        </span>
                        <button
                          onClick={() => updateSnack(item.id, 1)}
                          className="text-white hover:scale-110 transition-transform cursor-pointer"
                          aria-label={`Add one more ${item.name}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Live Cart */}
          <div className="lg:col-span-4">
            <div className="sticky top-24 rounded-2xl bg-[#11141E] border border-white/15 p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-[#F84464]" />
                  <h3 className="font-display font-bold text-base text-white">Live Cart</h3>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/10 text-zinc-200">
                  {selectedSeats.length} Seat{selectedSeats.length > 1 ? 's' : ''}
                  {totalSnackItems > 0 ? ` + ${totalSnackItems} Food` : ''}
                </span>
              </div>

              {/* Tickets Line */}
              <div className="flex items-start justify-between text-sm">
                <div>
                  <p className="font-semibold text-white">{movie.title}</p>
                  <p className="text-xs text-zinc-400">
                    Seats: <span className="text-amber-300 font-semibold">{selectedSeats.join(', ')}</span>
                  </p>
                </div>
                <span className="font-bold text-white">₹{ticketTotal}</span>
              </div>

              {/* Live Added Snacks */}
              <div className="border-t border-white/10 pt-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs uppercase tracking-wider font-bold text-zinc-400">
                  <span>Food &amp; Beverages</span>
                  {snacksTotal > 0 && <span className="text-white">₹{snacksTotal}</span>}
                </div>

                {snacksList.length === 0 ? (
                  <div className="py-4 text-center rounded-xl bg-white/[0.02] border border-dashed border-white/10">
                    <Popcorn className="w-5 h-5 text-zinc-500 mx-auto mb-1" />
                    <p className="text-xs text-zinc-500">No snacks added yet</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {snacksList.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/[0.03] border border-white/[0.07]"
                      >
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-white truncate">{item.name}</p>
                          <p className="text-[11px] text-zinc-400">₹{item.price * item.qty}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => updateSnack(item.id, -1)}
                            className="p-1 rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="text-xs font-bold text-white w-4 text-center">
                            {item.qty}
                          </span>
                          <button
                            onClick={() => updateSnack(item.id, 1)}
                            className="p-1 rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => updateSnack(item.id, -item.qty)}
                            className="p-1 rounded text-zinc-400 hover:text-rose-400 cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Subtotal */}
              <div className="border-t border-white/10 pt-3 space-y-1.5">
                <div className="flex justify-between text-xs text-zinc-400">
                  <span>Convenience Fee &amp; GST</span>
                  <span>₹{convenienceFee}</span>
                </div>
                <div className="flex justify-between items-center pt-1">
                  <span className="text-sm font-medium text-zinc-300">Live Total</span>
                  <span className="font-display text-2xl font-extrabold text-white">
                    ₹{ticketTotal + snacksTotal + convenienceFee}
                  </span>
                </div>
              </div>

              <button
                onClick={() => setStep('checkout')}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#F84464] to-[#E12D4E] hover:brightness-110 text-white font-bold text-sm shadow-lg shadow-[#F84464]/25 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <span>Continue to Checkout</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== CHECKOUT & PAYMENT VIEW ====================
  if (step === 'checkout') {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setStep('snacks')}
              className="p-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                <span className="text-emerald-400">1. Seats</span>
                <span>→</span>
                <span className="text-emerald-400">2. Snacks</span>
                <span>→</span>
                <span className="text-[#FF6B84]">3. Checkout</span>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white mt-0.5">
                Review &amp; Pay
              </h2>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
              holdSeconds <= 60
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                : 'bg-amber-400/10 border-amber-400/30 text-amber-300'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Hold expires in {formatTimer(holdSeconds)}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Payment Method & Selected Snacks Summary */}
          <div className="lg:col-span-7 space-y-6">
            {snacksList.length > 0 && (
              <div className="rounded-2xl bg-[#11141E] border border-white/10 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Popcorn className="w-5 h-5 text-amber-400" />
                    <h3 className="font-display font-bold text-base text-white">
                      Your Pre-Ordered Snacks
                    </h3>
                  </div>
                  <button
                    onClick={() => setStep('snacks')}
                    className="text-xs font-semibold text-[#FF6B84] hover:underline cursor-pointer"
                  >
                    Edit Snacks
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {snacksList.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.03] border border-white/10"
                    >
                      <img
                        src={s.imageUrl}
                        alt={s.name}
                        className="w-12 h-12 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {s.qty}x {s.name}
                        </p>
                        <p className="text-xs text-zinc-400">₹{s.price * s.qty}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Showtime & Cancellation Info */}
            <div className="rounded-2xl bg-[#11141E] border border-white/10 p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Show &amp; Venue Details
                  </p>
                  <h3 className="font-display font-bold text-base text-white mt-0.5">
                    {theatre.name}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {theatre.area}, {theatre.city} • {dateLabel} • {showtime.time} • {showtime.screen} ({showtime.format})
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-bold text-emerald-300">
                  <Smartphone className="w-3.5 h-3.5" />
                  M-Ticket Ready
                </span>
              </div>

              <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-sky-300 font-medium">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  {theatre.cancellationAvailable
                    ? 'Free cancellation available up to 2 hours before showtime'
                    : 'Standard booking • Non-refundable after confirmation'}
                </span>
                <span className="text-zinc-400">Instant QR on My Tickets</span>
              </div>
            </div>

            {/* Payment Method */}
            <div className="rounded-2xl bg-[#11141E] border border-white/10 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-white">Payment Method</h3>
                <span className="text-[11px] font-semibold text-zinc-400">Select any option</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {(
                  [
                    { label: 'UPI / GPay', icon: Smartphone },
                    { label: 'Credit / Debit Card', icon: CreditCard },
                    { label: 'NetBanking', icon: Landmark },
                    { label: 'District Wallet', icon: Wallet },
                  ] as const
                ).map(({ label, icon: Icon }) => {
                  const active = paymentMethod === label;
                  return (
                    <button
                      key={label}
                      onClick={() => setPaymentMethod(label)}
                      className={`p-3 rounded-xl border flex items-center gap-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-[#F84464]/15 border-[#F84464] text-white'
                          : 'bg-white/[0.03] border-white/10 text-zinc-300 hover:bg-white/[0.07]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#F84464]' : 'text-zinc-400'}`} />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Selected Method Details */}
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                {paymentMethod === 'UPI / GPay' && (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      {(['GPay', 'PhonePe', 'Paytm', 'BHIM'] as const).map((app) => (
                        <button
                          key={app}
                          type="button"
                          onClick={() => setUpiApp(app)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            upiApp === app
                              ? 'bg-[#F84464]/15 border-[#F84464] text-[#FF6B84]'
                              : 'bg-white/[0.04] border-white/10 text-zinc-300'
                          }`}
                        >
                          {app}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder={`Optional ${upiApp} UPI ID (e.g. name@okaxis)`}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#090B10] border border-white/15 text-sm sm:text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#F84464]"
                    />
                  </>
                )}

                {paymentMethod === 'Credit / Debit Card' && (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      placeholder="Card Number (Demo •••• 4242)"
                      className="sm:col-span-2 px-3.5 py-2.5 rounded-xl bg-[#090B10] border border-white/15 text-sm sm:text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#F84464]"
                    />
                    <input
                      type="text"
                      placeholder="MM / YY"
                      className="px-3.5 py-2.5 rounded-xl bg-[#090B10] border border-white/15 text-sm sm:text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#F84464]"
                    />
                    <input
                      type="password"
                      placeholder="CVV"
                      maxLength={4}
                      className="px-3.5 py-2.5 rounded-xl bg-[#090B10] border border-white/15 text-sm sm:text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#F84464]"
                    />
                  </div>
                )}

                {paymentMethod === 'NetBanking' && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Select Your Bank
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {(['HDFC Bank', 'ICICI Bank', 'SBI', 'Axis Bank', 'Kotak'] as const).map(
                        (bank) => (
                          <button
                            key={bank}
                            type="button"
                            onClick={() => setSelectedBank(bank)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                              selectedBank === bank
                                ? 'bg-[#F84464]/15 border-[#F84464] text-[#FF6B84]'
                                : 'bg-white/[0.04] border-white/10 text-zinc-300'
                            }`}
                          >
                            {bank}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}

                {paymentMethod === 'District Wallet' && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-white">
                        CineDistrict Wallet • Instant 1-Tap Pay
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-full border font-bold ${
                          walletBalance >= grandTotal
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                            : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                        }`}
                      >
                        Balance: ₹{walletBalance.toLocaleString('en-IN')} Available
                      </span>
                    </div>

                    {walletBalance < grandTotal && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
                        <span className="text-rose-300 font-medium">
                          Need ₹{(grandTotal - walletBalance).toLocaleString('en-IN')} more to pay with Wallet
                        </span>
                        <div className="flex items-center gap-2">
                          {walletBalance > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setUseSplitWallet(true);
                                setPaymentMethod('UPI / GPay');
                              }}
                              className="px-3 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-zinc-200 font-bold cursor-pointer"
                            >
                              Split with UPI
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              addWalletFunds(
                                Math.ceil((grandTotal - walletBalance) / 100) * 100,
                                'Wallet Top-up',
                                'Quick Checkout Top-up'
                              )
                            }
                            className="px-3 py-1 rounded-lg bg-[#F84464] hover:brightness-110 text-white font-bold cursor-pointer"
                          >
                            + Add ₹{(Math.ceil((grandTotal - walletBalance) / 100) * 100).toLocaleString('en-IN')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {paymentMethod !== 'District Wallet' && walletBalance > 0 && (
                  <label className="flex items-center justify-between gap-3 pt-2.5 border-t border-white/10 text-xs cursor-pointer">
                    <span className="font-medium text-zinc-200">
                      Split Pay: Use{' '}
                      <span className="font-bold text-emerald-400">
                        ₹{Math.min(walletBalance, grandTotal).toLocaleString('en-IN')}
                      </span>{' '}
                      from District Wallet (Avail: ₹{walletBalance.toLocaleString('en-IN')})
                    </span>
                    <input
                      type="checkbox"
                      checked={useSplitWallet}
                      onChange={(e) => setUseSplitWallet(e.target.checked)}
                      className="accent-[#F84464] w-4 h-4 cursor-pointer"
                    />
                  </label>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium pt-1">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>100% Safe Demo Checkout • Instant M-Ticket &amp; QR Confirmation</span>
              </div>
            </div>
          </div>

          {/* Right: Order Summary */}
          <div className="lg:col-span-5">
            <div className="sticky top-24 rounded-2xl bg-[#11141E] border border-white/15 p-6 space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#FF6B84]">
                  Booking Summary
                </p>
                <h3 className="font-display text-lg font-bold text-white mt-1">{movie.title}</h3>
                <p className="text-xs text-zinc-400">
                  {movie.language} • {showtime.format} • {dateLabel}, {showtime.time}
                </p>
              </div>

              <div className="space-y-2.5 text-sm border-y border-white/10 py-4">
                <div className="flex justify-between text-zinc-300">
                  <span>
                    Tickets ({selectedSeats.length}: {selectedSeats.join(', ')})
                  </span>
                  <span className="font-semibold text-white">₹{ticketTotal}</span>
                </div>
                {snacksTotal > 0 && (
                  <div className="flex justify-between text-zinc-300">
                    <span>Food &amp; Beverages</span>
                    <span className="font-semibold text-white">₹{snacksTotal}</span>
                  </div>
                )}
                <div className="flex justify-between text-zinc-400 text-xs">
                  <span>Convenience Fee &amp; GST</span>
                  <span>₹{convenienceFee}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-400 text-xs font-semibold">
                    <span>Promo ({appliedPromo})</span>
                    <span>-₹{discount}</span>
                  </div>
                )}
              </div>

              {/* Promo Code */}
              <div className="space-y-2">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value)}
                      placeholder="Promo code (try DISTRICT20)"
                      className="w-full bg-white/[0.04] border border-white/10 rounded-xl pl-8 pr-3 py-2 text-base sm:text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#F84464]"
                    />
                  </div>
                  <button
                    onClick={handleApplyPromo}
                    className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
                {promoError && <p className="text-[11px] text-rose-400">{promoError}</p>}
                {appliedPromo && (
                  <p className="text-[11px] text-emerald-400 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> {PROMO_CODES[appliedPromo].label} applied!
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {Object.keys(PROMO_CODES).map((code) => {
                    const isApplied = appliedPromo === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => {
                          if (isApplied) {
                            setAppliedPromo(null);
                            setPromoInput('');
                          } else {
                            setPromoInput(code);
                            setAppliedPromo(code);
                            setPromoError('');
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                          isApplied
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:border-[#F84464]/50'
                        }`}
                      >
                        {code}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(() => {
                const splitWalletAmt =
                  paymentMethod !== 'District Wallet' && useSplitWallet
                    ? Math.min(walletBalance, grandTotal)
                    : 0;
                const remainingPayable = Math.max(0, grandTotal - splitWalletAmt);
                return (
                  <>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-zinc-300">Amount Payable</span>
                        <span className="font-display text-2xl font-extrabold text-white">
                          ₹{remainingPayable}
                        </span>
                      </div>
                      {splitWalletAmt > 0 && (
                        <p className="text-[11px] text-emerald-400 text-right font-medium">
                          Includes ₹{splitWalletAmt} from District Wallet (Total ₹{grandTotal})
                        </p>
                      )}
                    </div>

                    <button
                      onClick={handleConfirmPayment}
                      disabled={
                        isSubmittingBooking ||
                        (paymentMethod === 'District Wallet' && walletBalance < grandTotal)
                      }
                      className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#F84464] to-[#E12D4E] hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold text-sm shadow-xl shadow-[#F84464]/25 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      {isSubmittingBooking ? (
                        <>
                          <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                          <span>Processing Payment...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          <span>
                            {paymentMethod === 'District Wallet' && walletBalance < grandTotal
                              ? 'Insufficient Wallet Balance'
                              : remainingPayable === 0 && splitWalletAmt > 0
                              ? `Pay ₹${splitWalletAmt} via Wallet & Confirm`
                              : `Pay ₹${remainingPayable} & Confirm Tickets`}
                          </span>
                        </>
                      )}
                    </button>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== FULL-SCREEN 3D SEAT SELECTION VIEW (Reference Split Layout) ====================
  if (viewMode === '3d') {
    const tierMeta: Record<
      'RECLINER' | 'PRIME' | 'CLASSIC',
      { title: string; desc: string; barColor: string }
    > = {
      RECLINER: {
        title: 'Royal Recliner',
        desc: 'Motorised recliners • F&B to seat',
        barColor: '#EAB308',
      },
      PRIME: {
        title: 'Prime Executive',
        desc: 'Sweet spot for sound & picture',
        barColor: '#10B981',
      },
      CLASSIC: {
        title: 'Classic',
        desc: 'Front rows • big screen energy',
        barColor: '#3B82F6',
      },
    };

    const getAvailableCount = (rows: string[]) => {
      let avail = 0;
      rows.forEach((r) => {
        for (let c = 1; c <= COLS; c++) {
          if (!occupiedSeats.has(`${r}${c}`)) avail++;
        }
      });
      return avail;
    };

    return (
      <div className="fixed inset-0 z-50 bg-[#07090E] flex flex-col">
        {/* Top Header Bar */}
        <header className="h-14 px-3 sm:px-5 border-b border-white/10 bg-[#0B0D14] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={onBack}
              className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-white cursor-pointer shrink-0"
              aria-label="Back to showtimes"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-sm sm:text-base uppercase tracking-wide text-white truncate">
                {movie.title}
              </h1>
              <p className="text-[11px] text-zinc-400 truncate">
                {theatre.name} • {dateLabel} • {showtime.time} • {showtime.format} • {movie.language}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setViewMode('2d')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/15 text-xs font-semibold text-zinc-200 cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">2D Map</span>
            </button>
            <span className="px-2.5 py-1 rounded-md border border-white/20 text-[11px] font-bold text-zinc-200">
              {movie.certification}
            </span>
          </div>
        </header>

        {/* Main Split: 3D Cinema Hall + Right Seat Classes Sidebar */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Left: 3D Cinema Hall */}
          <div className="flex-1 min-h-[300px] lg:min-h-0 relative">
            <Suspense
              fallback={
                <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-zinc-300">
                  <div className="w-8 h-8 rounded-full border-2 border-[#2DD4BF] border-t-transparent animate-spin" />
                  <p className="text-sm font-medium">Loading 3D Cinema Hall...</p>
                </div>
              }
            >
              <CinemaHall3D
                movie={movie}
                showtime={showtime}
                occupiedSeats={occupiedSeats}
                selectedSeats={selectedSeats}
                onToggleSeat={toggleSeat}
                getTierPrice={getTierPrice}
                externalCameraRequest={externalCameraRequest}
              />
            </Suspense>
          </div>

          {/* Right Sidebar: Seat Classes, Quick Pick, Your Seats, Continue */}
          <aside className="w-full lg:w-[360px] xl:w-[380px] bg-[#0B0D14] border-t lg:border-t-0 lg:border-l border-white/10 flex flex-col max-h-[46vh] lg:max-h-none">
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {/* SEAT CLASSES */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                  Seat Classes
                </p>
                <div className="space-y-2">
                  {SEAT_TIERS.map((tier) => {
                    const meta = tierMeta[tier.id];
                    const tierPrice = getTierPrice(tier.basePrice);
                    const leftCount = getAvailableCount(tier.rows);
                    const isFocused = bestCategory === tier.id;
                    return (
                      <button
                        key={tier.id}
                        onClick={() =>
                          setBestCategory((prev) => (prev === tier.id ? 'ANY' : tier.id))
                        }
                        className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                          isFocused
                            ? 'bg-white/[0.08] border-white/30'
                            : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="w-1 h-8 rounded-full shrink-0"
                            style={{ backgroundColor: meta.barColor }}
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">{meta.title}</p>
                            <p className="text-[11px] text-zinc-400 truncate">{meta.desc}</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-extrabold text-white">₹{tierPrice}</p>
                          <p className="text-[11px] font-semibold text-emerald-400">
                            {leftCount} left
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-zinc-600" /> Booked
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#2DD4BF]" /> Your pick
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-400" /> Couple recliners in pairs
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Accessibility className="w-3 h-3 text-sky-400" /> Wheelchair accessible
                  </span>
                </div>
              </div>

              {/* QUICK PICK */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                  Quick Pick
                </p>
                <div className="flex items-center gap-2.5">
                  <div className="inline-flex items-center gap-3 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                    <button
                      onClick={() => setBestQty((q) => Math.max(1, q - 1))}
                      className="text-zinc-300 hover:text-white cursor-pointer"
                      aria-label="Decrease seats"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-sm font-extrabold text-white w-4 text-center">
                      {bestQty}
                    </span>
                    <button
                      onClick={() => setBestQty((q) => Math.min(6, q + 1))}
                      className="text-zinc-300 hover:text-white cursor-pointer"
                      aria-label="Increase seats"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    onClick={handleFindBestSeats}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Best {bestQty} {bestQty === 1 ? 'seat' : 'seats'}</span>
                  </button>
                </div>
                {bestSeatMsg && (
                  <p className="text-[11px] font-medium text-[#2DD4BF]">{bestSeatMsg}</p>
                )}
              </div>

              {/* YOUR SEATS */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                  Your Seats
                </p>
                {selectedSeats.length === 0 ? (
                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/10 text-center text-xs text-zinc-400">
                    Click any seat in the hall, or let us pick the best ones.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {selectedSeats.map((s) => (
                      <div
                        key={s}
                        className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-[#2DD4BF]/15 border border-[#2DD4BF]/40 text-xs font-bold text-[#2DD4BF]"
                      >
                        <button
                          onClick={() =>
                            setExternalCameraRequest({
                              preset: 'seat',
                              seatId: s,
                              nonce: Date.now(),
                            })
                          }
                          className="hover:underline cursor-pointer"
                          title={`View screen from Seat ${s}`}
                        >
                          {s} (₹{getSeatPrice(s)})
                        </button>
                        <button
                          onClick={() => toggleSeat(s)}
                          className="p-0.5 rounded hover:bg-white/10 text-zinc-300 hover:text-white cursor-pointer"
                          aria-label={`Remove seat ${s}`}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Sidebar Bottom Footer */}
            <div className="p-4 sm:p-5 border-t border-white/10 bg-[#090B10] pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-3">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-xs font-semibold text-zinc-300 flex items-center gap-2">
                    <span>
                      {selectedSeats.length} {selectedSeats.length === 1 ? 'ticket' : 'tickets'}
                    </span>
                    {selectedSeats.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-400/15 border border-amber-400/30 text-[10px] font-mono text-amber-300">
                        <Clock className="w-2.5 h-2.5" />
                        {formatTimer(holdSeconds)}
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-zinc-500">+ fees ₹{convenienceFee}</p>
                </div>
                <span className="font-display text-2xl font-extrabold text-white">
                  ₹{ticketTotal}
                </span>
              </div>

              <button
                disabled={selectedSeats.length === 0 || occupiedSeats.size >= 108}
                onClick={() => {
                  setHoldSeconds(300);
                  setStep('snacks');
                }}
                className={`w-full py-3 rounded-xl font-bold text-xs uppercase tracking-wider transition-all ${
                  selectedSeats.length > 0 && occupiedSeats.size < 108
                    ? 'bg-gradient-to-r from-[#F84464] to-[#E12D4E] hover:brightness-110 text-white shadow-lg shadow-[#F84464]/25 cursor-pointer'
                    : 'bg-white/[0.06] text-zinc-500 cursor-not-allowed'
                }`}
              >
                {occupiedSeats.size >= 108 ? 'Housefull • Sold Out' : 'Continue • Add Snacks'}
              </button>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // ==================== 2D SEAT SELECTION VIEW ====================
  return (
    <div className="space-y-6 pb-24">
      {/* Header */}
      <div className="rounded-2xl bg-[#11141E] border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="font-display font-bold text-lg text-white">
              {movie.title}{' '}
              <span className="text-xs font-semibold text-zinc-400">({movie.certification})</span>
            </h2>
            <p className="text-xs text-zinc-400">
              {theatre.name} • {dateLabel}, {showtime.time} • {showtime.format}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex rounded-xl bg-white/[0.05] border border-white/10 p-1">
            <button
              onClick={() => setViewMode('3d')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer text-zinc-300 hover:text-white"
            >
              <Box className="w-3.5 h-3.5" />
              3D Hall
            </button>
            <button
              onClick={() => setViewMode('2d')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer bg-[#F84464] text-white shadow"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              2D Map
            </button>
          </div>
          <div className="text-xs text-zinc-400">
            <span className="text-white font-bold">{selectedSeats.length}</span>/8 seats
          </div>
        </div>
      </div>

      {/* Best Seats Auto-Picker Bar */}
      <div className="rounded-2xl bg-[#11141E] border border-white/10 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <Sparkles className="w-4 h-4" />
            Best Seats:
          </span>

          <select
            value={bestQty}
            onChange={(e) => setBestQty(Number(e.target.value))}
            aria-label="Number of seats"
            className="bg-[#090B10] border border-white/15 rounded-xl px-2.5 py-1.5 text-base sm:text-xs font-semibold text-white outline-none focus:border-[#F84464] cursor-pointer"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'Seat' : 'Seats'}
              </option>
            ))}
          </select>

          <select
            value={bestCategory}
            onChange={(e) => setBestCategory(e.target.value as SeatCategoryFilter)}
            aria-label="Seat tier"
            className="bg-[#090B10] border border-white/15 rounded-xl px-2.5 py-1.5 text-base sm:text-xs font-semibold text-white outline-none focus:border-[#F84464] cursor-pointer"
          >
            <option value="ANY">Any Tier</option>
            <option value="PRIME">Prime Executive</option>
            <option value="RECLINER">Royal Recliner (Couples)</option>
            <option value="CLASSIC">Classic</option>
          </select>

          <button
            onClick={handleFindBestSeats}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-300 text-xs font-bold transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Find Best Seats
          </button>
        </div>

        {bestSeatMsg && (
          <p className="text-xs font-medium text-emerald-400">{bestSeatMsg}</p>
        )}
      </div>

      {/* Classic 2D Seat Map Container */}
      <div className="rounded-3xl bg-[#11141E] border border-white/10 p-5 sm:p-8 overflow-x-auto">
        <div className="min-w-[600px] max-w-3xl mx-auto space-y-7">
          {/* Tiers & Rows */}
          {SEAT_TIERS.map((tier) => {
            const tierPrice = getTierPrice(tier.basePrice);
            return (
              <div key={tier.id} className="space-y-2.5">
                <div className="flex items-center justify-between border-b border-white/[0.07] pb-1.5">
                  <span className="text-[11px] font-bold tracking-widest uppercase text-zinc-400">
                    {tier.label}
                  </span>
                  <span className="text-xs font-bold text-zinc-200">₹{tierPrice}</span>
                </div>

                <div className="space-y-2">
                  {tier.rows.map((row) => (
                    <div key={row} className="flex items-center justify-center gap-2">
                      <span className="w-5 text-xs font-bold text-zinc-500 text-right mr-2">
                        {row}
                      </span>
                      {Array.from({ length: COLS }, (_, i) => {
                        const col = i + 1;
                        const seatId = `${row}${col}`;
                        const isOccupied = occupiedSeats.has(seatId);
                        const isSelected = selectedSeats.includes(seatId);
                        const isAccessible = seatId === 'J1' || seatId === 'J12';

                        return (
                          <React.Fragment key={seatId}>
                            {col === 7 && <div className="w-6" />}
                            <button
                              disabled={isOccupied}
                              onClick={() => toggleSeat(seatId)}
                              title={`${seatId}${isAccessible ? ' (Wheelchair Accessible)' : ''} • ₹${tierPrice}`}
                              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg text-[11px] font-bold transition-all flex items-center justify-center ${
                                isOccupied
                                  ? 'seat-sold bg-white/[0.04] text-zinc-600 cursor-not-allowed border border-white/[0.04]'
                                  : isSelected
                                  ? 'bg-[#2DD4BF] text-black shadow-md ring-2 ring-[#2DD4BF]/40'
                                  : isAccessible
                                  ? 'bg-sky-500/15 border border-sky-400/50 text-sky-300 hover:bg-sky-500/30 cursor-pointer'
                                  : 'seat-available bg-white/[0.08] border border-emerald-500/45 text-zinc-200 hover:border-[#2DD4BF] cursor-pointer'
                              }`}
                            >
                              {isAccessible && !isSelected && !isOccupied ? (
                                <Accessibility className="w-3.5 h-3.5" />
                              ) : (
                                col
                              )}
                            </button>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {/* Curved Screen */}
          <div className="pt-6 flex flex-col items-center">
            <div className="w-3/4 h-3 rounded-t-full border-t-4 border-sky-400/70 shadow-[0_-8px_24px_rgba(56,189,248,0.35)]" />
            <p className="text-[11px] uppercase tracking-[0.25em] text-zinc-400 mt-2">
              All eyes this way please • {showtime.screen}
            </p>
          </div>

          {/* Legend */}
          <div className="flex items-center justify-center gap-6 pt-2 text-xs text-zinc-400">
            <span className="inline-flex items-center gap-2">
              <span className="seat-available w-4 h-4 rounded border border-emerald-500/45 bg-white/[0.08]" />
              Available
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded bg-[#2DD4BF] ring-2 ring-[#2DD4BF]/35" />
              Selected
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="seat-sold w-4 h-4 rounded bg-white/[0.04] border border-white/[0.04]" />
              Sold
            </span>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Checkout Bar */}
      {selectedSeats.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 border-t border-white/15 bg-[#0D1017]/95 pb-[env(safe-area-inset-bottom)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-zinc-400 mr-1">
                  {selectedSeats.length} Seat{selectedSeats.length > 1 ? 's' : ''}:
                </span>
                {selectedSeats.map((s) => (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 rounded-lg bg-[#2DD4BF]/15 border border-[#2DD4BF]/40 text-xs font-bold text-[#2DD4BF]"
                  >
                    <span>
                      {s} (₹{getSeatPrice(s)})
                    </span>
                    <button
                      onClick={() => toggleSeat(s)}
                      className="px-1 rounded hover:bg-white/10 text-zinc-300 hover:text-white cursor-pointer"
                      aria-label={`Remove seat ${s}`}
                      title={`Remove seat ${s}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
                {selectedSeats.length > 1 && (
                  <button
                    onClick={() => setSelectedSeats([])}
                    className="text-[11px] font-semibold text-rose-400 hover:underline ml-1 cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>
              <p className="font-display text-xl font-extrabold text-white">₹{ticketTotal}</p>
            </div>
            <button
              onClick={() => setStep('snacks')}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#F84464] to-[#E12D4E] hover:brightness-110 text-white font-bold text-sm shadow-lg shadow-[#F84464]/30 cursor-pointer shrink-0"
            >
              <Popcorn className="w-4 h-4" />
              Next: Add Snacks
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
