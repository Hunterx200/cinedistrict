import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'cinedistrict_dev_secret_change_in_prod';
const QR_SECRET = process.env.QR_SECRET || 'cinedistrict_qr_hmac_secret_change_in_prod';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export function signToken(user: AuthUser): string {
  return jwt.sign(user, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyToken(token: string): AuthUser | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthUser;
  } catch {
    return null;
  }
}

export function signTicketQr(bookingId: string, showKey: string, seats: string[]): string {
  const payload = `${bookingId}|${showKey}|${seats.slice().sort().join(',')}`;
  return crypto.createHmac('sha256', QR_SECRET).update(payload).digest('hex').slice(0, 16);
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const user = verifyToken(header.slice(7));
    if (user) req.user = user;
  }
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const user = verifyToken(header.slice(7));
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }
  req.user = user;
  next();
}

export function isConfiguredAdminEmail(email: string): boolean {
  const raw = (process.env.ADMIN_EMAIL || '').trim();
  if (!raw) return false;
  const normalized = email.trim().toLowerCase();
  return raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .includes(normalized);
}

export function resolveUserRole(email: string, dbRole: 'user' | 'admin'): 'user' | 'admin' {
  const raw = (process.env.ADMIN_EMAIL || '').trim();
  if (raw) {
    return isConfiguredAdminEmail(email) ? 'admin' : 'user';
  }
  return dbRole;
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    const effectiveRole = req.user ? resolveUserRole(req.user.email, req.user.role) : 'user';
    if (effectiveRole !== 'admin') {
      res.status(403).json({ error: 'Admin access required' });
      return;
    }

    const adminPin = (process.env.ADMIN_PIN || '').trim();
    if (adminPin) {
      const providedPin = String(req.headers['x-admin-pin'] || '').trim();
      if (!providedPin || providedPin !== adminPin) {
        res.status(403).json({ error: 'Admin PIN required.', code: 'ADMIN_PIN_REQUIRED' });
        return;
      }
    }

    next();
  });
}
