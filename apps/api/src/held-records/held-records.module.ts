import { Module } from '@nestjs/common';
import { HeldRecordsController } from './held-records.controller.js';
import { HeldRecordsService } from './held-records.service.js';

/** The review list of records that could not be imported safely. */
@Module({ controllers: [HeldRecordsController], providers: [HeldRecordsService] })
export class HeldRecordsModule {}
