import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service.js';

/** Makes the audit log available everywhere, because every module must record what it does. */
@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
