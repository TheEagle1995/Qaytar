import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import { Prisma } from '../generated/prisma/client';

/** Prisma xatolarini HTTP javobga aylantiradi (aks holda 500 bo'lib ketadi). */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(e: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const map: Record<string, [number, string]> = {
      P2002: [HttpStatus.CONFLICT, 'Bunday yozuv allaqachon mavjud'],
      P2025: [HttpStatus.NOT_FOUND, 'Yozuv topilmadi'],
      P2003: [HttpStatus.BAD_REQUEST, 'Bog\'langan yozuv topilmadi'],
    };
    const [status, message] = map[e.code] ?? [HttpStatus.INTERNAL_SERVER_ERROR, 'Ma\'lumotlar bazasi xatosi'];
    res.status(status).json({ statusCode: status, message, code: e.code });
  }
}
