import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { CurrentUser } from '@lrp/shared';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { AnyContext, CurrentContext, type PortalRequest } from '../common/portal-request.js';
import type { RequestContext, UserContext } from '../common/request-context.js';
import { API_SETTINGS, type ApiSettings } from '../common/settings.js';
import { BeforeCode, Public } from './access.js';
import { AuthService } from './auth.service.js';
import { MAX_PASSWORD_LENGTH } from './passwords.js';
import { clearSessionCookie, writeSessionCookie } from './session-cookie.js';
import { SessionService } from './session.service.js';

/** Sign-ins allowed per minute from one address. A whole clinic may share one address. */
const SIGN_INS_PER_MINUTE = 30;

/** What the sign-in form sends. */
export class SignInBody {
  @ApiProperty({ example: 'doctor@demo.example' })
  @IsEmail({}, { message: 'Enter an email address in the correct format' })
  @MaxLength(254)
  email: string;

  @ApiProperty()
  @IsString()
  @MinLength(1, { message: 'Enter your password' })
  @MaxLength(MAX_PASSWORD_LENGTH)
  password: string;
}

/** Signing in and out. */
@ApiTags('Sign-in')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Inject(API_SETTINGS) private readonly settings: ApiSettings,
  ) {}

  /** Checks a password and starts a session. */
  @Post('login')
  @Public()
  @HttpCode(204)
  @Throttle({ default: { limit: SIGN_INS_PER_MINUTE, ttl: 60_000 } })
  async signIn(
    @AnyContext() context: RequestContext,
    @Body() body: SignInBody,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = await this.auth.signIn(context, body.email, body.password);
    writeSessionCookie(response, this.settings, token);
  }

  /** Describes the signed-in user and any step still missing. Also keeps the session alive. */
  @Get('me')
  @BeforeCode()
  describeUser(
    @CurrentContext() { user }: UserContext,
    @Req() request: PortalRequest,
  ): CurrentUser {
    return {
      id: user.id,
      displayName: user.displayName,
      role: user.role,
      nextStep: request.nextStep ?? 'ENTER_CODE',
      idleMinutes: this.settings.SESSION_IDLE_MINUTES,
    };
  }

  /** Ends the session on the server and removes the cookie. */
  @Post('logout')
  @BeforeCode()
  @HttpCode(204)
  async signOut(
    @CurrentContext() context: UserContext,
    @Req() request: PortalRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    if (request.sessionId) await this.sessions.end(request.sessionId);
    await this.audit.record(context, { action: 'SIGN_OUT' });
    clearSessionCookie(response, this.settings);
  }
}
