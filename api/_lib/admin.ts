// Showroom staff check: one PIN for the lead inbox and the admin pages (ADMIN_PIN, or INBOX_PIN).
// Locks out guessing: 5 wrong tries per visitor per 15 minutes, 50 across all visitors per hour.
import { timingSafeEqual } from 'node:crypto'
import { HttpError } from './http.ts'
import { count, hit, visitor } from './limit.ts'

export async function requireAdmin(req: Request) {
  const pin = process.env.ADMIN_PIN || process.env.INBOX_PIN || (process.env.VERCEL ? '' : '0000') // local dev default PIN 0000
  if (!pin) throw new HttpError(503, 'Set ADMIN_PIN in the Vercel project to open the admin pages')
  if (process.env.VERCEL && pin.length < 6) throw new HttpError(503, 'Set an admin PIN of at least 6 digits in the Vercel project')
  const ip = visitor(req)
  if ((await count(`pin-fail:${ip}`)) >= 5) throw new HttpError(429, 'Too many wrong PINs. Please try again in 15 minutes.')
  if ((await count('pin-fail:site')) >= 50) throw new HttpError(429, 'Admin is locked for an hour after too many wrong PINs.')
  const given = Buffer.from(req.headers.get('x-admin-pin') ?? req.headers.get('x-inbox-pin') ?? '')
  const want = Buffer.from(pin)
  if (given.length !== want.length || !timingSafeEqual(given, want)) {
    await hit(`pin-fail:${ip}`, 900); await hit('pin-fail:site', 3600)
    throw new HttpError(401, 'Wrong PIN')
  }
}
