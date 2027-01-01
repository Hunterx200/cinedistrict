import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { db } from './db';

export type OtpChannel = 'email' | 'phone';

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ATTEMPTS = 5;

function hashOtp(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+')) return digits;
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

export function normalizeIdentifier(channel: OtpChannel, raw: string): string {
  if (channel === 'email') return raw.trim().toLowerCase();
  return normalizePhone(raw);
}

interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  fromName: string;
}

/**
 * Sends an email via an HTTPS webhook (e.g. Google Apps Script) when configured,
 * or falls back to Gmail SMTP with short timeouts so blocked ports never hang.
 */
async function sendEmail({ to, subject, html, fromName }: EmailPayload): Promise<boolean> {
  const webhookUrl = (process.env.EMAIL_WEBHOOK_URL || '').trim();
  if (webhookUrl) {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to, subject, html, fromName }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      throw new Error(`Email webhook error (${res.status})`);
    }
    return true;
  }

  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (!user || !pass) return false;

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });

  await transporter.sendMail({
    from: `"${fromName}" <${user}>`,
    to,
    subject,
    html,
  });
  return true;
}

async function sendEmailOtp(to: string, code: string): Promise<boolean> {
  return sendEmail({
    to,
    fromName: 'CineDistrict',
    subject: `${code} is your CineDistrict login OTP`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#090B10;color:#F4F4F5;padding:28px;border-radius:16px;max-width:460px;">
        <h2 style="margin:0 0 8px;color:#FFFFFF;">Cine<span style="color:#F84464;">District</span></h2>
        <p style="margin:0 0 18px;color:#A1A1AA;font-size:14px;">Use this one-time verification code to sign in to your account:</p>
        <div style="font-size:30px;font-weight:800;letter-spacing:8px;color:#FBBF24;background:#11141E;padding:16px 20px;border-radius:12px;text-align:center;border:1px solid rgba(255,255,255,0.12);">
          ${code}
        </div>
        <p style="margin:18px 0 0;color:#71717A;font-size:12px;">Valid for 10 minutes. Do not share this code with anyone.</p>
      </div>
    `,
  });
}

async function sendPhoneOtp(to: string, code: string): Promise<boolean> {
  const sid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const from = (process.env.TWILIO_FROM || '').trim();
  if (!sid || !token || !from) return false;

  const body = new URLSearchParams({
    To: to,
    From: from,
    Body: `Your CineDistrict verification OTP is ${code}. Valid for 10 minutes.`,
  });

  const auth = Buffer.from(`${sid}:${token}`).toString('base64');
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  if (!res.ok) {
    throw new Error(`SMS gateway error (${res.status})`);
  }
  return true;
}

export async function issueOtp(
  channel: OtpChannel,
  rawIdentifier: string
): Promise<{ identifier: string; delivery: 'email' | 'sms' | 'dev-preview'; devOtp?: string }> {
  const identifier = normalizeIdentifier(channel, rawIdentifier);
  if (channel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier)) {
    throw new Error('Please enter a valid Gmail or email address.');
  }
  if (channel === 'phone' && identifier.replace(/\D/g, '').length < 10) {
    throw new Error('Please enter a valid 10+ digit phone number.');
  }

  const code = String(crypto.randomInt(100000, 999999));
  const expiresAt = Date.now() + OTP_TTL_MS;

  db.prepare(
    'INSERT OR REPLACE INTO otp_codes (identifier, channel, code_hash, expires_at, attempts) VALUES (?, ?, ?, ?, 0)'
  ).run(identifier, channel, hashOtp(code), expiresAt);

  if (channel === 'email') {
    const sent = await sendEmailOtp(identifier, code);
    if (sent) return { identifier, delivery: 'email' };
  } else {
    const sent = await sendPhoneOtp(identifier, code);
    if (sent) return { identifier, delivery: 'sms' };
  }

  console.log(`🔐 [CineDistrict OTP] ${channel.toUpperCase()} -> ${identifier} : ${code}`);
  return { identifier, delivery: 'dev-preview', devOtp: code };
}

export function verifyOtpCode(channel: OtpChannel, rawIdentifier: string, code: string): string {
  const identifier = normalizeIdentifier(channel, rawIdentifier);
  const row = db
    .prepare('SELECT code_hash, expires_at, attempts FROM otp_codes WHERE identifier = ? AND channel = ?')
    .get(identifier, channel) as
    | { code_hash: string; expires_at: number; attempts: number }
    | undefined;

  if (!row) {
    throw new Error('No active OTP found. Please request a new code.');
  }
  if (Date.now() > row.expires_at) {
    db.prepare('DELETE FROM otp_codes WHERE identifier = ? AND channel = ?').run(identifier, channel);
    throw new Error('OTP expired. Please request a new code.');
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    throw new Error('Too many failed attempts. Please request a new OTP.');
  }

  if (hashOtp(code.trim()) !== row.code_hash) {
    db.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE identifier = ? AND channel = ?').run(
      identifier,
      channel
    );
    throw new Error('Incorrect OTP code. Please try again.');
  }

  db.prepare('DELETE FROM otp_codes WHERE identifier = ? AND channel = ?').run(identifier, channel);
  return identifier;
}

export async function sendBookingConfirmationEmail(
  toEmail: string,
  booking: {
    bookingId: string;
    movieTitle: string;
    theatreName: string;
    theatreCity: string;
    dateLabel: string;
    showTime: string;
    showFormat: string;
    seats: string[];
    totalAmount: number;
    ticketUrl?: string;
  }
): Promise<boolean> {
  if (!toEmail || toEmail.endsWith('.local')) return false;

  const downloadButton = booking.ticketUrl
    ? `
        <div style="margin-top:20px;text-align:center;">
          <a href="${booking.ticketUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#F84464;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:10px;">
            Download / View M-Ticket
          </a>
        </div>
      `
    : '';

  const sent = await sendEmail({
    to: toEmail,
    fromName: 'CineDistrict Tickets',
    subject: `Your M-Ticket for ${booking.movieTitle} (${booking.bookingId})`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#090B10;color:#F4F4F5;padding:28px;border-radius:16px;max-width:500px;">
        <h2 style="margin:0 0 6px;color:#FFFFFF;">Cine<span style="color:#F84464;">District</span> M-Ticket</h2>
        <p style="margin:0 0 18px;color:#10B981;font-size:13px;font-weight:700;">BOOKING CONFIRMED • ${booking.bookingId}</p>
        <div style="background:#11141E;padding:18px;border-radius:12px;border:1px solid rgba(255,255,255,0.12);">
          <h3 style="margin:0 0 6px;color:#FFFFFF;font-size:18px;">${booking.movieTitle}</h3>
          <p style="margin:0 0 12px;color:#A1A1AA;font-size:13px;">${booking.theatreName}, ${booking.theatreCity} • ${booking.showFormat}</p>
          <p style="margin:0 0 6px;color:#E4E4E7;font-size:13px;"><strong>Date &amp; Time:</strong> ${booking.dateLabel} at ${booking.showTime}</p>
          <p style="margin:0 0 6px;color:#FBBF24;font-size:13px;"><strong>Seats:</strong> ${booking.seats.join(', ')}</p>
          <p style="margin:0;color:#FFFFFF;font-size:14px;"><strong>Total Paid:</strong> ₹${booking.totalAmount}</p>
        </div>
        ${downloadButton}
      </div>
    `,
  });

  if (!sent) {
    console.log(`🎟️ [CineDistrict M-Ticket] Email preview for ${toEmail}: ${booking.bookingId} (${booking.movieTitle})`);
  }
  return sent;
}
