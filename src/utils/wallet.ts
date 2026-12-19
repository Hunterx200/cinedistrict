const WALLET_KEY = 'cinedistrict_wallet_balance';
const WALLET_TX_KEY = 'cinedistrict_wallet_transactions';
const USER_PREFS_KEY = 'cinedistrict_user_preferences';
const WALLET_EVENT = 'cinedistrict-wallet-updated';
const DEFAULT_BALANCE = 2500;

export interface WalletTransaction {
  id: string;
  type: 'credit' | 'debit' | 'refund';
  amount: number;
  title: string;
  subtitle?: string;
  timestamp: string;
}

export interface UserPreferences {
  savedUpiId: string;
  emailAlerts: boolean;
  whatsappTicket: boolean;
}

const DEFAULT_PREFS: UserPreferences = {
  savedUpiId: '',
  emailAlerts: true,
  whatsappTicket: true,
};

const emitWalletUpdate = (balance: number) => {
  try {
    window.dispatchEvent(new CustomEvent(WALLET_EVENT, { detail: balance }));
  } catch {
    // ignore event errors
  }
};

export function getWalletBalance(): number {
  try {
    const raw = localStorage.getItem(WALLET_KEY);
    if (raw === null) return DEFAULT_BALANCE;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_BALANCE;
  } catch {
    return DEFAULT_BALANCE;
  }
}

export function getWalletTransactions(): WalletTransaction[] {
  try {
    const raw = localStorage.getItem(WALLET_TX_KEY);
    if (!raw) {
      return [
        {
          id: 'tx-welcome',
          type: 'credit',
          amount: DEFAULT_BALANCE,
          title: 'CineDistrict Welcome Bonus',
          subtitle: 'Initial Wallet Balance',
          timestamp: 'Active',
        },
      ];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function recordWalletTransaction(tx: Omit<WalletTransaction, 'id' | 'timestamp'>) {
  try {
    const existing = getWalletTransactions();
    const now = new Date();
    const timestamp = now.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    const next: WalletTransaction[] = [
      {
        ...tx,
        id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp,
      },
      ...existing,
    ].slice(0, 30);
    localStorage.setItem(WALLET_TX_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function setWalletBalance(amount: number): number {
  const safe = Math.max(0, Math.round(amount));
  try {
    localStorage.setItem(WALLET_KEY, String(safe));
    emitWalletUpdate(safe);
  } catch {
    // ignore storage errors
  }
  return safe;
}

export function addWalletFunds(
  amount: number,
  title = 'Wallet Top-up',
  subtitle = 'Added via Quick Top-up'
): number {
  const clean = Math.max(0, Math.round(amount));
  if (clean <= 0) return getWalletBalance();
  const next = setWalletBalance(getWalletBalance() + clean);
  recordWalletTransaction({ type: 'credit', amount: clean, title, subtitle });
  emitWalletUpdate(next);
  return next;
}

export function deductWalletFunds(
  amount: number,
  title = 'Ticket Booking',
  subtitle = 'Paid via District Wallet'
): number {
  const clean = Math.max(0, Math.round(amount));
  if (clean <= 0) return getWalletBalance();
  const next = setWalletBalance(Math.max(0, getWalletBalance() - clean));
  recordWalletTransaction({ type: 'debit', amount: clean, title, subtitle });
  emitWalletUpdate(next);
  return next;
}

export function refundWalletFunds(
  amount: number,
  title = 'Ticket Cancellation Refund',
  subtitle = 'Credited to District Wallet'
): number {
  const clean = Math.max(0, Math.round(amount));
  if (clean <= 0) return getWalletBalance();
  const next = setWalletBalance(getWalletBalance() + clean);
  recordWalletTransaction({ type: 'refund', amount: clean, title, subtitle });
  emitWalletUpdate(next);
  return next;
}

export function getUserPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(USER_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveUserPreferences(prefs: UserPreferences): UserPreferences {
  const clean: UserPreferences = {
    savedUpiId: prefs.savedUpiId.trim(),
    emailAlerts: Boolean(prefs.emailAlerts),
    whatsappTicket: Boolean(prefs.whatsappTicket),
  };
  try {
    localStorage.setItem(USER_PREFS_KEY, JSON.stringify(clean));
    emitWalletUpdate(getWalletBalance());
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function subscribeWalletBalance(callback: (balance: number) => void): () => void {
  const handler = () => callback(getWalletBalance());
  window.addEventListener(WALLET_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(WALLET_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}
