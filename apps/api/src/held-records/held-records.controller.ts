import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import type { HeldRecordDetail, HeldRecordSummary, Page } from '@lrp/shared';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AllowRoles } from '../auth/access.js';
import { PageQuery } from '../common/paging.js';
import { CurrentContext } from '../common/portal-request.js';
import type { UserContext } from '../common/request-context.js';
import { HeldRecordsService } from './held-records.service.js';

/** Which held records to list. */
export class HeldRecordsQuery extends PageQuery {
  @ApiPropertyOptional({ enum: ['open', 'closed'], default: 'open' })
  @IsOptional()
  @IsIn(['open', 'closed'])
  status: 'open' | 'closed' = 'open';
}

/** What staff must write to close a held record. */
export class CloseBody {
  @ApiProperty({ example: 'Lab A will resend with the correct date.' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5, { message: 'Write a short note about what was done' })
  @MaxLength(1000, { message: 'Keep the note under 1,000 characters' })
  note: string;
}

/** The review list. Lab Staff only. */
@ApiTags('Review list')
@Controller('held-records')
@AllowRoles('LAB_STAFF')
export class HeldRecordsController {
  constructor(private readonly heldRecords: HeldRecordsService) {}

  /** Lists held records, with possibly critical ones first. */
  @Get()
  list(
    @CurrentContext() context: UserContext,
    @Query() { status, page }: HeldRecordsQuery,
  ): Promise<Page<HeldRecordSummary>> {
    return this.heldRecords.list(context, status === 'closed', page);
  }

  /** Shows one held record beside the original from the lab. */
  @Get(':id')
  findOne(
    @CurrentContext() context: UserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<HeldRecordDetail> {
    return this.heldRecords.findDetail(context, id);
  }

  /** Closes a held record with a note. */
  @Post(':id/close')
  @HttpCode(204)
  close(
    @CurrentContext() context: UserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { note }: CloseBody,
  ): Promise<void> {
    return this.heldRecords.close(context, id, note);
  }
}
