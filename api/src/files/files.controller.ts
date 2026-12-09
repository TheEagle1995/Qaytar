import { BadRequestException, Controller, Get, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthUser, CurrentUser } from '../common/auth.decorators';
import { FilePurpose } from '../generated/prisma/enums';
import { FilesService, MAX_FILE_BYTES } from './files.service';

@ApiTags('files')
@ApiBearerAuth()
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiQuery({ name: 'purpose', enum: FilePurpose })
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }))
  async upload(
    @CurrentUser() u: AuthUser,
    @Query('purpose') purpose: FilePurpose,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('file maydoni kerak');
    if (!Object.values(FilePurpose).includes(purpose)) throw new BadRequestException('purpose noto\'g\'ri');
    const f = await this.files.upload(u.id, purpose, file.buffer);
    return { key: f.key, mime: f.mime, size: f.size };
  }

  @Get(':key')
  async get(@CurrentUser() u: AuthUser, @Param('key') key: string, @Res() res: Response) {
    const { file, stream } = await this.files.open(u, key);
    res.setHeader('Content-Type', file.mime);
    res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
    stream.on('error', () => res.status(404).end());
    stream.pipe(res);
  }
}
