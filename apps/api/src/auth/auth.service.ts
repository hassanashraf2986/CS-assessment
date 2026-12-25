import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import type { EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../common/request-context.js';
import { UserEntity } from '../database/entities.js';
import { hashPassword, passwordMatches } from './passwords.js';
import { SessionService } from './session.service.js';
import { SignInAttempts } from './sign-in-attempts.js';

const REFUSED =
  'Email or password is incorrect. After several wrong attempts, sign-in pauses for up to 15 minutes.';

/** Checks passwords and starts sessions. */
@Injectable()
export class AuthService {
  /** Compared when there is no such user, so that both cases take the same time. */
  private readonly decoyHash = hashPassword('no account uses this password');

  constructor(
    @InjectEntityManager() private readonly database: EntityManager,
    private readonly sessions: SessionService,
    private readonly attempts: SignInAttempts,
    private readonly audit: AuditService,
  ) {}

  /**
   * Checks an email address and password. Every refusal looks the same to the user, so nobody can
   * find out which accounts exist or are paused. The real reason is in the audit log.
   *
   * @param context - Where the request came from.
   * @param email - The email address as typed.
   * @param password - The password as typed.
   * @returns A token for a new session. A one-time code may still be needed.
   * @throws UnauthorizedException if the user cannot sign in.
   */
  async signIn(context: RequestContext, email: string, password: string): Promise<string> {
    const user = await this.database.findOneBy(UserEntity, { email: email.trim().toLowerCase() });
    const matches = await passwordMatches(user?.passwordHash ?? (await this.decoyHash), password);
    const paused = !!user?.lockedUntil && user.lockedUntil > new Date();

    if (!user || !matches || paused || !user.isActive) {
      if (user && !matches && !paused) await this.attempts.recordFailure(user.id);
      const reason = !user
        ? 'UNKNOWN_USER'
        : paused
          ? 'PAUSED'
          : matches
            ? 'INACTIVE'
            : 'WRONG_PASSWORD';
      // The typed email is not recorded, because people sometimes type a password there.
      await this.audit.record(context, {
        action: 'SIGN_IN',
        outcome: 'FAILED',
        entityType: 'user',
        entityIds: user ? [user.id] : [],
        details: { reason },
      });
      throw new UnauthorizedException(REFUSED);
    }

    const codeNeeded = user.mfaEnabledAt !== null;
    // Otherwise someone who knows the password could reset the count and keep guessing codes.
    if (!codeNeeded) await this.attempts.reset(user.id);
    await this.audit.record(
      { ...context, user },
      { action: 'SIGN_IN', entityType: 'user', entityIds: [user.id] },
    );
    return this.sessions.start(user.id, false);
  }
}
