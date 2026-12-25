import { Module } from '@nestjs/common';
import { ResultsController } from './results.controller.js';
import { ResultsService } from './results.service.js';

/** Reading and reviewing results. */
@Module({ controllers: [ResultsController], providers: [ResultsService] })
export class ResultsModule {}
