import { Module } from '@nestjs/common';
import { ImportStore } from './import-store.js';
import { ImportsController } from './imports.controller.js';
import { ImportsService } from './imports.service.js';

/** Uploading lab files and seeing what happened to them. */
@Module({ controllers: [ImportsController], providers: [ImportsService, ImportStore] })
export class ImportsModule {}
