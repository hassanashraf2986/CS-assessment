import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { ImportDetail, ImportSummary, Page } from '@lrp/shared';
import { AllowRoles } from '../auth/access.js';
import { PageQuery } from '../common/paging.js';
import { CurrentContext } from '../common/portal-request.js';
import type { UserContext } from '../common/request-context.js';
import { MAX_FILE_BYTES } from '../domain/parsers/parse-lab-file.js';
import { ImportsService } from './imports.service.js';

/**
 * Files slightly over our limit are still read, so that the attempt appears in the import
 * history. Anything larger is cut off while it is being received.
 */
const RECEIVE_LIMIT_BYTES = MAX_FILE_BYTES + 1024 * 1024;

/** Uploading lab files and seeing what happened to them. Lab Staff only. */
@ApiTags('Imports')
@Controller('imports')
@AllowRoles('LAB_STAFF')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  /** Imports one CSV or JSON file from a lab. The file stays in memory and is never run. */
  @Post()
  @HttpCode(200)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { files: 1, fields: 0, parts: 1, fileSize: RECEIVE_LIMIT_BYTES },
    }),
  )
  async upload(
    @CurrentContext() context: UserContext,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<ImportSummary> {
    if (!file) throw new BadRequestException('Choose a file to upload.');
    // Browsers send the name as UTF-8, but the upload library reads it as Latin-1.
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
    return this.imports.importFile(context, { name, content: file.buffer });
  }

  /** Lists uploaded files, newest first. */
  @Get()
  list(@Query() { page }: PageQuery): Promise<Page<ImportSummary>> {
    return this.imports.list(page);
  }

  /** Shows what happened to every record in one file. */
  @Get(':id')
  findOne(
    @CurrentContext() context: UserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportDetail> {
    return this.imports.findDetail(context, id);
  }
}
