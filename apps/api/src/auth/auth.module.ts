import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccessGuard } from './access.guard.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { MfaService } from './mfa.service.js';
import { SameOriginGuard } from './same-origin.guard.js';
import { SessionService } from './session.service.js';
import { SignInAttempts } from './sign-in-attempts.js';

/** Requests allowed per minute from one address, across the whole API. */
const REQUESTS_PER_MINUTE = 600;

/** Sign-in, sessions and the guards that protect every route, in the order they run. */
@Module({
  imports: [ThrottlerModule.forRoot([{ limit: REQUESTS_PER_MINUTE, ttl: 60_000 }])],
  controllers: [AuthController],
  providers: [
    AuthService,
    MfaService,
    SessionService,
    SignInAttempts,
    { provide: APP_GUARD, useClass: SameOriginGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
})
export class AuthModule {}
