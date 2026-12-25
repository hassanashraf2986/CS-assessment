import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { PatientResults } from '@lrp/shared';
import { AllowRoles } from '../auth/access.js';
import { CurrentContext } from '../common/portal-request.js';
import type { UserContext } from '../common/request-context.js';
import { ResultsService } from './results.service.js';

/** One patient's results, from every lab. Doctors only. */
@ApiTags('Patients')
@Controller('patients')
@AllowRoles('DOCTOR')
export class PatientsController {
  constructor(private readonly results: ResultsService) {}

  /** Lists every imported result for one patient. The ID is our own, never an NHS number. */
  @Get(':id/results')
  findResults(
    @CurrentContext() context: UserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PatientResults> {
    return this.results.findByPatient(context, id);
  }
}
