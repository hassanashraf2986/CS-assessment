import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import type { Role, SignInStep } from '@lrp/shared';
import type { EntityManager } from 'typeorm';
import { API_SETTINGS, type ApiSettings } from '../common/settings.js';
import { SessionEntity } from '../database/entities.js';

/** A valid session and the person it belongs to. */
export interface ActiveSession {
  id: string;
  userId: string;
  displayName: string;
  role: Role;
  nextStep: SignInStep;
}

interface SessionRow extends Omit<ActiveSession, 'nextStep'> {
  codeVerified: boolean;
  codeEnabled: boolean;
}

const TOKEN_BYTES = 32;

/** Only this hash is stored, so a copy of the database cannot be used to sign in. */
const hashToken = (token: string): Buffer => createHash('sha256').update(token).digest();

/** Creates, checks and ends sessions. Sessions live on the server, so they can end at once. */
@Injectable()
export class SessionService {
  constructor(
    @InjectEntityManager() private readonly database: EntityManager,
    @Inject(API_SETTINGS) private readonly settings: ApiSettings,
  ) {}

  /**
   * Starts a new session with a new random token.
   *
   * @param userId - Who is signing in.
   * @param codeVerified - True if a one-time code has also been checked.
   * @returns The token for the cookie. It cannot be read again later.
   */
  async start(userId: string, codeVerified: boolean): Promise<string> {
    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    const now = Date.now();
    await this.database.insert(SessionEntity, {
      userId,
      tokenHash: hashToken(token),
      mfaVerifiedAt: codeVerified ? new Date(now) : null,
      expiresAt: new Date(now + this.settings.SESSION_MAX_HOURS * 3_600_000),
    });
    return token;
  }

  /**
   * Finds the session for a cookie token and notes that it is still in use.
   *
   * @param token - The token from the cookie.
   * @returns The session, or null if it has ended, been idle too long, or never existed.
   */
  async findActive(token: string): Promise<ActiveSession | null> {
    const [rows] = await this.database.query<[SessionRow[], number]>(
      `UPDATE sessions s SET last_seen_at = now()
         FROM users u
        WHERE s.token_hash = $1 AND u.id = s.user_id AND u.is_active
          AND s.revoked_at IS NULL AND s.expires_at > now()
          AND s.last_seen_at > now() - make_interval(mins => $2)
       RETURNING s.id, u.id AS "userId", u.display_name AS "displayName", u.role,
                 s.mfa_verified_at IS NOT NULL AS "codeVerified",
                 u.mfa_enabled_at IS NOT NULL AS "codeEnabled"`,
      [hashToken(token), this.settings.SESSION_IDLE_MINUTES],
    );
    const [row] = rows;
    if (!row) return null;
    const { codeVerified, codeEnabled, ...session } = row;
    return { ...session, nextStep: this.findNextStep(codeVerified, codeEnabled) };
  }

  /**
   * Ends one session immediately.
   *
   * @param sessionId - The session to end.
   */
  async end(sessionId: string): Promise<void> {
    await this.database.update(SessionEntity, { id: sessionId }, { revokedAt: new Date() });
  }

  /** Works out what is still missing before the user can see patient data. */
  private findNextStep(codeVerified: boolean, codeEnabled: boolean): SignInStep {
    if (codeVerified) return 'DONE';
    if (codeEnabled) return 'ENTER_CODE';
    return this.settings.MFA_REQUIRED ? 'SET_UP_CODE' : 'DONE';
  }
}
