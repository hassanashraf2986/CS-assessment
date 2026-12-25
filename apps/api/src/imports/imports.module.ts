import { Module } from '@nestjs/common';
import { ImportStore } from './import-store.js';
import { ImportsService } from './imports.service.js';

/** Uploading lab files and seeing what happened to them. */
@Module({ providers: [ImportsService, ImportStore] })
export class ImportsModule {}
