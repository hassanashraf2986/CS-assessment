import { type NestApplicationOptions, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { prepareRequest } from './common/portal-request.js';
import { ProblemDetailsFilter } from './common/problem-details.filter.js';
import { logRequest } from './common/request-log.js';
import type { ApiSettings } from './common/settings.js';

/** Largest JSON request accepted. File uploads have their own limit. */
const MAX_JSON_BYTES = '20kb';

/** Publishes the API documentation. Demo only, so production does not describe itself. */
function publishDocumentation(app: NestExpressApplication): void {
  const description = new DocumentBuilder()
    .setTitle('Lab Results Portal API')
    .setDescription('Sign in through the web page first. Patient data here is fictional.')
    .setVersion('1.0')
    .build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, description));
}

/**
 * Builds the API with every protection in place. Tests use this too, so they exercise the same
 * protections as production.
 *
 * @param settings - Checked settings.
 * @param options - Extra NestJS options, such as a logger.
 * @returns The application, ready to listen.
 */
export async function createApp(
  settings: ApiSettings,
  options: NestApplicationOptions = {},
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(settings), {
    ...options,
    bodyParser: false,
  });
  // Exactly one server, the web app, sits in front of the API. Its note of the user's address is
  // believed; anything the user claims about their own address is not.
  app.set('trust proxy', 1);
  app.use(prepareRequest, logRequest, helmet(), cookieParser());
  app.useBodyParser('json', { limit: MAX_JSON_BYTES });
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.enableShutdownHooks();
  if (settings.APP_ENV === 'demo') publishDocumentation(app);
  return app;
}
