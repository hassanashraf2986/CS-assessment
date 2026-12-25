import { Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import type { EntityManager } from 'typeorm';

/** Limits how often a password or one-time code can be guessed for one account. */
@Injectable()
export class SignInAttempts {
  constructor(@InjectEntityManager() private readonly database: EntityManager) {}

  /**
   * Counts a wrong password or code. The account pauses for 1 minute after the fifth in a row,
   * 5 minutes after the sixth, and 15 minutes after every later one.
   *
   * @param userId - The account.
   */
  async recordFailure(userId: string): Promise<void> {
    await this.database.query(
      `UPDATE users
          SET failed_login_count = failed_login_count + 1,
              locked_until = CASE
                WHEN failed_login_count + 1 >= 7 THEN now() + interval '15 minutes'
                WHEN failed_login_count + 1 = 6 THEN now() + interval '5 minutes'
                WHEN failed_login_count + 1 = 5 THEN now() + interval '1 minute'
              END
        WHERE id = $1`,
      [userId],
    );
  }

  /**
   * Clears the count after a complete sign-in.
   *
   * @param userId - The account.
   */
  async reset(userId: string): Promise<void> {
    await this.database.query(
      'UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = $1',
      [userId],
    );
  }
}
