import React, { useState } from 'react';
import { BookingRecord } from '../types/cinema';
import { TicketQrCode } from './TicketQrCode';
import { downloadTicketPng } from '../utils/downloadTicket';
import { verifyTicketApi } from '../services/api';
import { Ticket, X, MapPin, Calendar, Download, Copy, Ban, Share2, ShieldCheck } from 'lucide-react';

interface MyBookingsModalProps {
  isOpen: boolean;
  bookings: BookingRecord[];
  onClose: () => void;
  onCancelBooking?: (bookingId: string) => void;
}

export const MyBookingsModal: React.FC<MyBookingsModalProps> = ({
  isOpen,
  bookings,
  onClose,
  onCancelBooking,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [tab, setTab] = useState<'CONFIRMED' | 'CANCELLED'>('CONFIRMED');
  const [verifyState, setVerifyState] = useState<Record<string, { status: 'loading' | 'valid' | 'invalid'; label: string }>>({});
  if (!isOpen) return null;

  const handleVerifyTicket = async (b: BookingRecord) => {
    setVerifyState((prev) => ({
      ...prev,
      [b.bookingId]: { status: 'loading', label: 'Checking...' },
    }));
    try {
      const res = await verifyTicketApi(b.bookingId);
      setVerifyState((prev) => ({
        ...prev,
        [b.bookingId]: {
          status: res.valid ? 'valid' : 'invalid',
          label: res.valid
            ? `Authentic (${res.status || 'CONFIRMED'})`
            : 'Invalid / Cancelled',
        },
      }));
    } catch {
      const isLocalValid = b.status !== 'CANCELLED';
      setVerifyState((prev) => ({
        ...prev,
        [b.bookingId]: {
          status: isLocalValid ? 'valid' : 'invalid',
          label: isLocalValid ? 'Valid Local Pass' : 'Cancelled Pass',
        },
      }));
    }
  };

  const activeBookings = bookings.filter((b) => b.status !== 'CANCELLED');
  const cancelledBookings = bookings.filter((b) => b.status === 'CANCELLED');
  const visibleBookings = tab === 'CONFIRMED' ? activeBookings : cancelledBookings;

  return (
    <div
      className="ds-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="ds-modal-panel theme-surface w-full max-w-2xl max-h-[85vh] flex flex-col rounded-3xl bg-[#11141E] border border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Ticket className="w-5 h-5 text-[#F84464]" />
            <h2 className="font-display text-lg font-bold text-white">My M-Tickets</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Active / Cancelled Tabs */}
        <div className="px-6 pt-2 flex items-center gap-2 border-b border-white/10 bg-[#0B0D14]">
          <button
            onClick={() => setTab('CONFIRMED')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              tab === 'CONFIRMED'
                ? 'border-[#F84464] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Active ({activeBookings.length})
          </button>
          <button
            onClick={() => setTab('CANCELLED')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              tab === 'CANCELLED'
                ? 'border-[#F84464] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Cancelled ({cancelledBookings.length})
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {visibleBookings.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Ticket className="w-10 h-10 text-zinc-600 mx-auto" />
              <p className="text-sm font-semibold text-zinc-300">
                {tab === 'CONFIRMED' ? 'No active tickets' : 'No cancelled tickets'}
              </p>
              <p className="text-xs text-zinc-500">
                {tab === 'CONFIRMED'
                  ? 'Pick a movie in Hindi, Bengali, Tamil, Telugu, Kannada, English, or Malayalam to book your seats!'
                  : 'Cancelled bookings will appear here.'}
              </p>
            </div>
          ) : (
            visibleBookings.map((b) => (
              <div
                key={b.bookingId}
                className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#F84464]/20 text-[#FF6B84]">
                      {b.language} • {b.format}
                    </span>
                    <span className="font-mono text-xs text-zinc-400">{b.bookingId}</span>
                  </div>
                  <h3 className="font-display font-bold text-lg text-white">{b.movieTitle}</h3>
                  <p className="text-xs text-zinc-400 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-zinc-500" />
                    {b.theatreName}, {b.city}
                  </p>
                  <p className="text-xs text-zinc-300 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-zinc-500" />
                    {b.dateLabel} • {b.showTime} • Seats:{' '}
                    <span className="text-amber-300 font-bold">{b.seats.join(', ')}</span>
                  </p>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/10">
                  <div className="p-1.5 rounded-xl bg-white text-black">
                    <TicketQrCode value={b.bookingId} size={52} />
                  </div>
                  <span className="font-display font-extrabold text-base text-white">
                    ₹{b.grandTotal}
                  </span>
                  {b.status === 'CANCELLED' && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-bold text-emerald-300 whitespace-nowrap">
                      Refunded ₹{b.grandTotal} to Wallet
                    </span>
                  )}
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => downloadTicketPng(b)}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-emerald-400 cursor-pointer"
                      title="Download Pass (PNG)"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        const summary = `${b.movieTitle} | ${b.theatreName} | ${b.dateLabel} ${b.showTime} | Seats: ${b.seats.join(', ')} | ID: ${b.bookingId}`;
                        navigator.clipboard?.writeText(summary).catch(() => {});
                        setCopiedId(b.bookingId);
                        setTimeout(() => setCopiedId(null), 1800);
                      }}
                      className="inline-flex items-center gap-1 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-sky-400 cursor-pointer text-[11px]"
                      title={copiedId === b.bookingId ? 'Copied!' : 'Copy Details'}
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedId === b.bookingId && <span className="text-emerald-300 font-semibold">Copied!</span>}
                    </button>
                    <button
                      onClick={() => {
                        const text = `Join me for ${b.movieTitle} at ${b.theatreName} (${b.dateLabel}, ${b.showTime})! Seats: ${b.seats.join(', ')} • Booking ID: ${b.bookingId}`;
                        if (navigator.share) {
                          navigator.share({ title: `${b.movieTitle} M-Ticket`, text }).catch(() => {});
                        } else {
                          navigator.clipboard?.writeText(text).catch(() => {});
                          setCopiedId(b.bookingId);
                          setTimeout(() => setCopiedId(null), 1800);
                        }
                      }}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-amber-300 cursor-pointer"
                      title="Share Ticket"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleVerifyTicket(b)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-[11px] font-semibold cursor-pointer"
                      title="Verify QR Signature"
                    >
                      <ShieldCheck className="w-3 h-3" />
                      <span>
                        {verifyState[b.bookingId] ? verifyState[b.bookingId].label : 'Verify QR'}
                      </span>
                    </button>
                    {tab === 'CONFIRMED' && onCancelBooking && b.cancellationAvailable !== false && (
                      confirmCancelId === b.bookingId ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => {
                              setConfirmCancelId(null);
                              onCancelBooking(b.bookingId);
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setConfirmCancelId(null)}
                            className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 text-[11px] font-semibold cursor-pointer"
                          >
                            Keep
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmCancelId(b.bookingId)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-[11px] font-semibold cursor-pointer"
                          title="Cancel Ticket"
                        >
                          <Ban className="w-3 h-3" />
                          Cancel
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
