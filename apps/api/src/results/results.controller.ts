import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import type { FlagLevel, Page, ResultDetail, ResultSummary } from '@lrp/shared';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { AllowRoles } from '../auth/access.js';
import { PageQuery } from '../common/paging.js';
import { CurrentContext } from '../common/portal-request.js';
import type { UserContext } from '../common/request-context.js';
import { ResultsService } from './results.service.js';

const FLAGS: FlagLevel[] = ['NORMAL', 'ABNORMAL', 'CRITICAL'];

/** Filters for the list of results. */
export class SearchBody extends PageQuery {
  @ApiPropertyOptional({ enum: FLAGS })
  @IsOptional()
  @IsIn(FLAGS)
  flag?: FlagLevel;

  @ApiPropertyOptional({ description: 'Leave out to see both.' })
  @IsOptional()
  @IsBoolean()
  reviewed?: boolean;

  @ApiPropertyOptional({ description: 'Part of a name, or an NHS number.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  patient?: string;
}

/** Reading and reviewing results. Doctors only. */
@ApiTags('Results')
@Controller('results')
@AllowRoles('DOCTOR')
export class ResultsController {
  constructor(private readonly results: ResultsService) {}

  /**
   * Lists results. This is a POST so that names and NHS numbers stay out of web addresses,
   * which are kept in browser history and server logs.
   */
  @Post('search')
  @HttpCode(200)
  search(
    @CurrentContext() context: UserContext,
    @Body() filters: SearchBody,
  ): Promise<Page<ResultSummary>> {
    return this.results.search(context, filters);
  }

  /** Shows one result. */
  @Get(':id')
  findOne(
    @CurrentContext() context: UserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ResultDetail> {
    return this.results.findDetail(context, id);
  }

  /** Marks one result as reviewed by the signed-in doctor. */
  @Post(':id/review')
  @HttpCode(200)
  review(
    @CurrentContext() context: UserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ResultDetail> {
    return this.results.review(context, id);
  }
}
