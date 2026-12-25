import { Module } from '@nestjs/common';
import { PatientsController } from './patients.controller.js';
import { ResultsController } from './results.controller.js';
import { ResultsService } from './results.service.js';

/** Reading and reviewing results. */
@Module({ controllers: [ResultsController, PatientsController], providers: [ResultsService] })
export class ResultsModule {}
