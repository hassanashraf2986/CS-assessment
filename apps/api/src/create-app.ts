import type { NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import type { ApiSettings } from './common/settings.js';

/**
 * Builds the API. Tests use this too, so they exercise the same protections as production.
 *
 * @param settings - Checked settings.
 * @param options - Extra NestJS options, such as a logger.
 * @returns The application, ready to listen.
 */
export async function createApp(
  settings: ApiSettings,
  options: NestApplicationOptions = {},
): Promise<NestExpressApplication> {
  return NestFactory.create<NestExpressApplication>(AppModule.forRoot(settings), options);
}
