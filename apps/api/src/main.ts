import 'reflect-metadata';
import { ConsoleLogger } from '@nestjs/common';
import { loadApiSettings } from './common/settings.js';
import { createApp } from './create-app.js';

const settings = loadApiSettings(process.env);
const app = await createApp(settings, {
  logger: new ConsoleLogger({ json: true, logLevels: ['log', 'warn', 'error', 'fatal'] }),
});
await app.listen(settings.API_PORT, settings.API_HOST);
