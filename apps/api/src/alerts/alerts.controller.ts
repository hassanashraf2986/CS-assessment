import { Controller, Get } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { ApiTags } from '@nestjs/swagger';
import type { Alerts } from '@lrp/shared';
import type { EntityManager } from 'typeorm';
import { AllowRoles, Public } from '../auth/access.js';
import { CurrentContext } from '../common/portal-request.js';
import type { UserContext } from '../common/request-context.js';

/** Counts that need attention, and the health check. Neither contains patient details. */
@ApiTags('Status')
@Controller()
export class AlertsController {
  constructor(@InjectEntityManager() private readonly database: EntityManager) {}

  /** Counts held records that may be critical and, for doctors, unreviewed critical results. */
  @Get('alerts')
  @AllowRoles('DOCTOR', 'LAB_STAFF')
  async count(@CurrentContext() { user }: UserContext): Promise<Alerts> {
    const [counts] = await this.database.query<Alerts[]>(
      `SELECT (SELECT count(*)::int FROM held_records
                WHERE closed_at IS NULL AND may_be_critical) AS "heldMayBeCritical",
              (SELECT count(*)::int FROM lab_results l
                WHERE l.flag = 'CRITICAL' AND NOT EXISTS
                  (SELECT 1 FROM result_reviews v WHERE v.result_id = l.id)) AS "unreviewedCritical"`,
    );
    const { heldMayBeCritical = 0, unreviewedCritical = 0 } = counts ?? {};
    return {
      heldMayBeCritical,
      unreviewedCritical: user.role === 'DOCTOR' ? unreviewedCritical : null,
    };
  }

  /** Reports that the API can reach its database. */
  @Get('health')
  @Public()
  async checkHealth(): Promise<{ status: 'ok' }> {
    await this.database.query('SELECT 1');
    return { status: 'ok' };
  }
}
