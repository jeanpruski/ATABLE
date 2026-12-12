import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { type Request, type Response } from 'express';
import { type User } from '@atable/shared';
import { type DB } from './db';
const scrypt = promisify(scryptCallback);
export const tokenHash = (v: string) => createHash('sha256').update(v).digest('hex');
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${key.toString('hex')}`;
}
export async function verifyPassword(password: string, encoded: string) {
  const [salt, hex] = encoded.split(':');
  if (!salt || !hex) return false;
  const key = (await scrypt(password, salt, 64)) as Buffer;
  const stored = Buffer.from(hex, 'hex');
  return key.length === stored.length && timingSafeEqual(key, stored);
}
export const cookieName = 'atable_session';
export function sessionToken(req: Request) {
  const value = req.headers.cookie
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null;
}
export async function getUser(db: DB, req: Request): Promise<User | null> {
  const token = sessionToken(req);
  if (!token) return null;
  return (
    (await db.get<User>(
      'SELECT u.id,u.name,u.email,m.household_id AS householdId FROM sessions s JOIN users u ON u.id=s.user_id JOIN household_members m ON m.user_id=u.id WHERE s.token_hash=? AND s.expires_at>?',
      [tokenHash(token), new Date().toISOString()],
    )) ?? null
  );
}
export async function createSession(db: DB, res: Response, userId: string) {
  const token = randomBytes(32).toString('hex');
  const maxAge = 30 * 24 * 60 * 60 * 1000;
  await db.run('DELETE FROM sessions WHERE expires_at < ?', [new Date().toISOString()]);
  await db.run('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)', [
    tokenHash(token),
    userId,
    new Date(Date.now() + maxAge).toISOString(),
  ]);
  res.cookie(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge,
    path: '/',
  });
}
