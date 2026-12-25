import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import type { MfaSetup } from '@lrp/shared';
import { generateSecret, generateURI, verify } from 'otplib';
import { toDataURL } from 'qrcode';
import type { EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import type { UserContext } from '../common/request-context.js';
import { API_SETTINGS, type ApiSettings } from '../common/settings.js';
import { UserEntity } from '../database/entities.js';
import { openSecret, sealSecret } from './secret-box.js';
import { SessionService } from './session.service.js';
import { SignInAttempts } from './sign-in-attempts.js';

const ISSUER = 'Lab Results Portal';

/** Codes change every 30 seconds. One step either way allows for a slightly wrong clock. */
const TOLERANCE_SECONDS = 30;

const REFUSED =
  'That code is not correct, or has already been used. Wait for a new code and try again. After several wrong attempts, sign-in pauses for up to 15 minutes.';

/** One-time codes from an authenticator app, as a second step after the password. */
@Injectable()
export class MfaService {
  constructor(
    @InjectEntityManager() private readonly database: EntityManager,
    @Inject(API_SETTINGS) private readonly settings: ApiSettings,
    private readonly sessions: SessionService,
    private readonly attempts: SignInAttempts,
    private readonly audit: AuditService,
  ) {}

  /**
   * Creates a secret for the user's authenticator app. Codes are needed only after the user has
   * proved, by entering one, that the app works.
   *
   * @param context - The user, who has already given a correct password.
   * @returns The secret, as text and as a QR code. It is never shown again.
   * @throws ConflictException if codes are already set up. Only an administrator can reset them.
   */
  async setUp(context: UserContext): Promise<MfaSetup> {
    const { id } = context.user;
    const secret = generateSecret();
    const [rows] = await this.database.query<[{ email: string }[], number]>(
      `UPDATE users SET mfa_secret_encrypted = $2
        WHERE id = $1 AND mfa_enabled_at IS NULL RETURNING email`,
      [id, sealSecret(secret, this.settings.MFA_ENCRYPTION_KEY, id)],
    );
    const [user] = rows;
    if (!user) throw new ConflictException('One-time codes are already set up for this account.');
    const qrCode = await toDataURL(generateURI({ issuer: ISSUER, label: user.email, secret }));
    return { secret, qrCode };
  }

  /**
   * Checks a one-time code and, if it is right, replaces the session with a fully signed-in one.
   *
   * @param context - The user, who has already given a correct password.
   * @param sessionId - The session to replace.
   * @param code - The six digits as typed.
   * @returns A token for the new session.
   * @throws BadRequestException if the code is wrong or was used before.
   */
  async verifyCode(context: UserContext, sessionId: string, code: string): Promise<string> {
    const user = await this.database.findOneBy(UserEntity, { id: context.user.id });
    if (!user?.mfaSecretEncrypted) throw new BadRequestException('Set up one-time codes first.');

    const paused = !!user.lockedUntil && user.lockedUntil > new Date();
    const accepted = !paused && (await this.useCode(user, user.mfaSecretEncrypted, code));
    const about = { entityType: 'user' as const, entityIds: [user.id] };
    if (!accepted) {
      if (!paused) await this.attempts.recordFailure(user.id);
      await this.audit.record(context, {
        action: 'SIGN_IN_CODE',
        outcome: 'FAILED',
        ...about,
        details: { reason: paused ? 'PAUSED' : 'WRONG_CODE' },
      });
      throw new BadRequestException(REFUSED);
    }

    await this.attempts.reset(user.id);
    const action = user.mfaEnabledAt ? 'SIGN_IN_CODE' : 'MFA_ENABLED';
    await this.audit.record(context, { action, ...about });
    // A new token means that one stolen before this step never becomes fully signed in.
    await this.sessions.end(sessionId);
    return this.sessions.start(user.id, true);
  }

  /** Checks a code and marks it as used, in one step, so that it can never work twice. */
  private async useCode(user: UserEntity, sealed: Buffer, code: string): Promise<boolean> {
    const result = await verify({
      secret: openSecret(sealed, this.settings.MFA_ENCRYPTION_KEY, user.id),
      token: code,
      epochTolerance: TOLERANCE_SECONDS,
    });
    if (!result.valid || !('timeStep' in result)) return false;
    const [rows] = await this.database.query<[unknown[], number]>(
      `UPDATE users SET mfa_last_used_step = $2, mfa_enabled_at = COALESCE(mfa_enabled_at, now())
        WHERE id = $1 AND mfa_secret_encrypted = $3
          AND (mfa_last_used_step IS NULL OR mfa_last_used_step < $2) RETURNING id`,
      [user.id, result.timeStep, sealed],
    );
    return rows.length === 1;
  }
}

/** Refuses a request that somehow has no session. The guard should make this impossible. */
export function requireSession(sessionId: string | undefined): string {
  if (!sessionId) throw new UnauthorizedException('Please sign in.');
  return sessionId;
}
