import React, { useEffect, useState } from 'react';
import {
  X,
  User,
  MapPin,
  Film,
  LogOut,
  CheckCircle2,
  Wallet,
  Settings,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  RotateCcw,
  Bell,
  Smartphone,
  CreditCard,
  Landmark,
  ShieldCheck,
} from 'lucide-react';
import { City, Language } from '../types/cinema';
import { CITIES } from '../data/theatres';
import { LANGUAGES } from '../data/movies';
import { AuthUser, setAuthToken, updateProfileApi } from '../services/api';
import {
  addWalletFunds,
  getUserPreferences,
  getWalletBalance,
  getWalletTransactions,
  saveUserPreferences,
  subscribeWalletBalance,
  WalletTransaction,
} from '../utils/wallet';

interface ProfileModalProps {
  isOpen: boolean;
  user: AuthUser | null;
  selectedCity: City;
  onClose: () => void;
  onProfileUpdated: (user: AuthUser) => void;
  onLogout: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  user,
  selectedCity,
  onClose,
  onProfileUpdated,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<'wallet' | 'settings'>('wallet');
  const [name, setName] = useState(user?.name || '');
  const [preferredCity, setPreferredCity] = useState<string>(user?.preferredCity || selectedCity);
  const [preferredLanguage, setPreferredLanguage] = useState<string>(user?.preferredLanguage || 'All');
  const [savedUpiId, setSavedUpiId] = useState<string>(() => getUserPreferences().savedUpiId);
  const [emailAlerts, setEmailAlerts] = useState<boolean>(() => getUserPreferences().emailAlerts);
  const [whatsappTicket, setWhatsappTicket] = useState<boolean>(
    () => getUserPreferences().whatsappTicket
  );
  const [customAmount, setCustomAmount] = useState('');
  const [pendingTopupAmount, setPendingTopupAmount] = useState<number | null>(null);
  const [topupMethod, setTopupMethod] = useState<'UPI' | 'Card' | 'NetBanking'>('UPI');
  const [topupUpiId, setTopupUpiId] = useState(() => getUserPreferences().savedUpiId);
  const [topupSuccessMsg, setTopupSuccessMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');
  const [walletBalance, setWalletBalance] = useState<number>(() => getWalletBalance());
  const [transactions, setTransactions] = useState<WalletTransaction[]>(() =>
    getWalletTransactions()
  );

  useEffect(() => {
    const sync = () => {
      setWalletBalance(getWalletBalance());
      setTransactions(getWalletTransactions());
    };
    sync();
    return subscribeWalletBalance(sync);
  }, []);

  useEffect(() => {
    if (isOpen && user) {
      setName(user.name);
      setPreferredCity(user.preferredCity || selectedCity);
      setPreferredLanguage(user.preferredLanguage || 'All');
      const prefs = getUserPreferences();
      setSavedUpiId(prefs.savedUpiId);
      setEmailAlerts(prefs.emailAlerts);
      setWhatsappTicket(prefs.whatsappTicket);
      setWalletBalance(getWalletBalance());
      setTransactions(getWalletTransactions());
      setCustomAmount('');
      setPendingTopupAmount(null);
      setTopupUpiId(prefs.savedUpiId);
      setTopupSuccessMsg('');
      setSavedMsg('');
      setError('');
    }
  }, [isOpen, user, selectedCity]);

  if (!isOpen || !user) return null;

  const handleStartTopup = (amt: number) => {
    const clean = Math.round(amt);
    if (!Number.isFinite(clean) || clean < 10 || clean > 50000) return;
    setTopupSuccessMsg('');
    setPendingTopupAmount(clean);
  };

  const handleAddCustomFunds = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(customAmount));
    if (!Number.isFinite(amt) || amt < 10 || amt > 50000) return;
    handleStartTopup(amt);
  };

  const handleConfirmTopup = () => {
    if (!pendingTopupAmount) return;
    const methodLabel =
      topupMethod === 'UPI'
        ? `Added via UPI${topupUpiId.trim() ? ` (${topupUpiId.trim()})` : ''}`
        : topupMethod === 'Card'
        ? 'Added via Debit/Credit Card'
        : 'Added via NetBanking';
    addWalletFunds(pendingTopupAmount, 'Wallet Top-up', methodLabel);
    setTopupSuccessMsg(`₹${pendingTopupAmount.toLocaleString('en-IN')} added via ${topupMethod}!`);
    setPendingTopupAmount(null);
    setCustomAmount('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedMsg('');
    saveUserPreferences({ savedUpiId, emailAlerts, whatsappTicket });
    try {
      const res = await updateProfileApi({
        name: name.trim(),
        preferredCity,
        preferredLanguage,
      });
      setAuthToken(res.token);
      onProfileUpdated(res.user);
      setSavedMsg('Profile & settings saved!');
    } catch {
      setSavedMsg('Preferences & UPI settings saved locally!');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="theme-surface w-full max-w-lg max-h-[88vh] flex flex-col rounded-3xl bg-[#11141E] border border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-6 pb-4 border-b border-white/10 flex items-start justify-between shrink-0">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF6B84] flex items-center gap-1.5">
              <Settings className="w-3.5 h-3.5" />
              Account, Wallet &amp; Settings
            </p>
            <h2 className="font-display text-2xl font-extrabold text-white mt-0.5">
              {user.name}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {user.phone || user.email}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white cursor-pointer"
            aria-label="Close profile modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 pb-2 flex items-center gap-2 border-b border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('wallet')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              activeTab === 'wallet'
                ? 'bg-[#F84464] border-[#F84464] text-white'
                : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Wallet &amp; Passbook</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-[#F84464] border-[#F84464] text-white'
                : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Profile &amp; Settings</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {activeTab === 'wallet' ? (
            <>
              {/* Digital Wallet Balance Card */}
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                      <Wallet className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        District Digital Wallet
                      </p>
                      <p className="font-display text-2xl font-extrabold text-white">
                        ₹{walletBalance.toLocaleString('en-IN')}
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300">
                    Active
                  </span>
                </div>

                {/* Quick Top-up */}
                <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10">
                  <span className="text-[11px] font-medium text-zinc-400 mr-auto">Quick Add:</span>
                  {[500, 1000, 2000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => handleStartTopup(amt)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                        pendingTopupAmount === amt
                          ? 'bg-[#F84464]/15 border-[#F84464] text-[#FF6B84]'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/10 text-zinc-200'
                      }`}
                    >
                      <Plus className="w-3 h-3 text-emerald-400" />₹{amt}
                    </button>
                  ))}
                </div>

                {/* Custom Amount */}
                <form onSubmit={handleAddCustomFunds} className="flex items-center gap-2">
                  <input
                    type="number"
                    min={10}
                    max={50000}
                    value={customAmount}
                    onChange={(e) => setCustomAmount(e.target.value)}
                    placeholder="Enter custom amount (₹10 – ₹50,000)"
                    className="flex-1 px-3 py-2 rounded-xl bg-[#090B10] border border-white/15 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#F84464]"
                  />
                  <button
                    type="submit"
                    disabled={!customAmount || Number(customAmount) < 10}
                    className="px-4 py-2 rounded-xl bg-[#F84464] hover:brightness-110 disabled:opacity-45 text-white text-xs font-bold cursor-pointer"
                  >
                    Add Money
                  </button>
                </form>

                {/* Top-up Payment Method Step */}
                {pendingTopupAmount !== null && (
                  <div className="p-3.5 rounded-xl bg-[#090B10] border border-[#F84464]/40 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-white">
                        Choose Payment Option for ₹{pendingTopupAmount.toLocaleString('en-IN')}
                      </p>
                      <button
                        type="button"
                        onClick={() => setPendingTopupAmount(null)}
                        className="text-[11px] font-semibold text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'UPI', label: 'UPI', icon: Smartphone },
                          { id: 'Card', label: 'Card', icon: CreditCard },
                          { id: 'NetBanking', label: 'NetBanking', icon: Landmark },
                        ] as const
                      ).map(({ id, label, icon: Icon }) => {
                        const active = topupMethod === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setTopupMethod(id)}
                            className={`py-2 px-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#F84464]/15 border-[#F84464] text-[#FF6B84]'
                                : 'bg-white/[0.04] border-white/10 text-zinc-300'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {topupMethod === 'UPI' && (
                      <input
                        type="text"
                        value={topupUpiId}
                        onChange={(e) => setTopupUpiId(e.target.value)}
                        placeholder="Optional UPI ID (e.g. name@okaxis)"
                        className="w-full px-3 py-2 rounded-lg bg-white/[0.05] border border-white/15 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#F84464]"
                      />
                    )}

                    {topupMethod === 'Card' && (
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          placeholder="Card •••• 4242"
                          className="col-span-2 px-3 py-2 rounded-lg bg-white/[0.05] border border-white/15 text-xs text-white placeholder:text-zinc-500 outline-none"
                        />
                        <input
                          type="password"
                          placeholder="CVV"
                          maxLength={4}
                          className="px-3 py-2 rounded-lg bg-white/[0.05] border border-white/15 text-xs text-white placeholder:text-zinc-500 outline-none"
                        />
                      </div>
                    )}

                    {topupMethod === 'NetBanking' && (
                      <p className="text-[11px] text-zinc-400">
                        Instant demo transfer via HDFC / ICICI / SBI / Axis NetBanking
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={handleConfirmTopup}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#F84464] to-[#E12D4E] hover:brightness-110 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Pay ₹{pendingTopupAmount.toLocaleString('en-IN')} &amp; Add to Wallet</span>
                    </button>
                  </div>
                )}

                {topupSuccessMsg && (
                  <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{topupSuccessMsg}</span>
                  </p>
                )}
              </div>

              {/* Passbook / Transaction History */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Passbook &amp; Transactions
                  </p>
                  <span className="text-[11px] text-zinc-500">
                    {transactions.length} {transactions.length === 1 ? 'entry' : 'entries'}
                  </span>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {transactions.map((tx) => {
                    const isDebit = tx.type === 'debit';
                    const isRefund = tx.type === 'refund';
                    return (
                      <div
                        key={tx.id}
                        className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`p-2 rounded-lg shrink-0 ${
                              isDebit
                                ? 'bg-rose-500/15 text-rose-400'
                                : isRefund
                                ? 'bg-sky-500/15 text-sky-400'
                                : 'bg-emerald-500/15 text-emerald-400'
                            }`}
                          >
                            {isDebit ? (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            ) : isRefund ? (
                              <RotateCcw className="w-3.5 h-3.5" />
                            ) : (
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{tx.title}</p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {tx.subtitle ? `${tx.subtitle} • ` : ''}
                              {tx.timestamp}
                            </p>
                          </div>
                        </div>

                        <span
                          className={`text-xs font-extrabold shrink-0 ${
                            isDebit ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {isDebit ? '-' : '+'}₹{tx.amount.toLocaleString('en-IN')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-white/[0.05] border border-white/10 focus:border-[#F84464] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#F84464]" /> Default City
                  </label>
                  <select
                    value={preferredCity}
                    onChange={(e) => setPreferredCity(e.target.value)}
                    className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-[#F84464]"
                  >
                    {CITIES.map((c) => (
                      <option key={c.name} value={c.name} className="bg-[#11141E]">
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                    <Film className="w-3 h-3 text-amber-400" /> Language
                  </label>
                  <select
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value)}
                    className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-[#F84464]"
                  >
                    <option value="All" className="bg-[#11141E]">
                      All Languages
                    </option>
                    {LANGUAGES.map((l: Language) => (
                      <option key={l} value={l} className="bg-[#11141E]">
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Saved UPI ID */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                  <Smartphone className="w-3 h-3 text-emerald-400" /> Saved UPI ID (Auto-fills at Checkout)
                </label>
                <input
                  type="text"
                  value={savedUpiId}
                  onChange={(e) => setSavedUpiId(e.target.value)}
                  placeholder="e.g. aarav@okaxis"
                  className="w-full bg-white/[0.05] border border-white/10 focus:border-[#F84464] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none"
                />
              </div>

              {/* Notification Toggles */}
              <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-amber-400" /> Notification Preferences
                </p>

                <label className="flex items-center justify-between gap-3 text-xs font-medium text-zinc-200 cursor-pointer">
                  <span>Email Booking &amp; Refund Alerts</span>
                  <input
                    type="checkbox"
                    checked={emailAlerts}
                    onChange={(e) => setEmailAlerts(e.target.checked)}
                    className="accent-[#F84464] w-4 h-4 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 text-xs font-medium text-zinc-200 cursor-pointer">
                  <span>WhatsApp M-Ticket Delivery</span>
                  <input
                    type="checkbox"
                    checked={whatsappTicket}
                    onChange={(e) => setWhatsappTicket(e.target.checked)}
                    className="accent-[#F84464] w-4 h-4 cursor-pointer"
                  />
                </label>
              </div>

              {savedMsg && (
                <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{savedMsg}</span>
                </p>
              )}
              {error && <p className="text-xs text-red-400">{error}</p>}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#F84464] to-[#E12D4E] hover:brightness-110 text-white text-sm font-bold cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Preferences'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onLogout();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 border border-white/10 text-xs font-bold text-rose-300 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
