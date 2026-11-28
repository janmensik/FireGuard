import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { ensureAppSeeded, getOrCreateUser, type DbUserWithStation } from '../db/repository.ts';

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUserWithStation;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Neautorizovaný přístup: chybí ověřovací token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Neautorizovaný přístup: neplatný token.' });
    return;
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decodedToken;

    await ensureAppSeeded();
    const dbUser = await getOrCreateUser({
      uid: decodedToken.uid,
      email: decodedToken.email || `${decodedToken.uid}@fireguard.local`,
      displayName: decodedToken.name,
    });
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    const message =
      error instanceof Error && error.message.includes('Database')
        ? 'Databáze je dočasně nedostupná. Zkuste to prosím za chvíli.'
        : 'Neplatné nebo vypršelé přihlášení. Přihlaste se prosím znovu.';
    const status = message.includes('Databáze') ? 503 : 401;
    res.status(status).json({ error: message });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.dbUser || req.dbUser.role !== 'admin') {
    res.status(403).json({
      error: 'Tato operace vyžaduje oprávnění správce stanice.',
    });
    return;
  }
  next();
};
