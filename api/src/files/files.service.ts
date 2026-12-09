import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuthUser } from '../common/auth.decorators';
import { FilePurpose } from '../generated/prisma/enums';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { FileStorage } from './storage';

export const MAX_FILE_BYTES = 8 * 1024 * 1024;

/** Kengaytmaga ishonmaymiz — magic byte'lar bo'yicha aniqlaymiz */
function sniffImage(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { mime: 'image/png', ext: 'png' };
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP')
    return { mime: 'image/webp', ext: 'webp' };
  return null;
}

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
  ) {}

  async upload(ownerId: string, purpose: FilePurpose, data: Buffer) {
    if (data.length > MAX_FILE_BYTES) throw new BadRequestException('Fayl 8 MB dan oshmasligi kerak');
    const kind = sniffImage(data);
    if (!kind) throw new BadRequestException('Faqat JPEG, PNG yoki WEBP rasm');
    const key = `${randomUUID()}.${kind.ext}`;
    await this.storage.put(key, data);
    return this.prisma.fileObject.create({ data: { key, ownerId, purpose, mime: kind.mime, size: data.length } });
  }

  /** Pasport/selfi faqat egasi va adminga. Qolgan rasmlar har qanday kirgan foydalanuvchiga. */
  async open(user: AuthUser, key: string) {
    const file = await this.prisma.fileObject.findUnique({ where: { key } });
    if (!file) throw new NotFoundException('Fayl topilmadi');
    if (file.purpose === 'VERIFICATION' && file.ownerId !== user.id && user.role !== 'ADMIN')
      throw new ForbiddenException();
    return { file, stream: this.storage.stream(key) };
  }

  /** Boshqa modullar foydalanuvchi yuborgan kalitlarni tekshiradi: egasi u, maqsadi to'g'ri. */
  async assertOwned(tx: Tx | PrismaService, ownerId: string, keys: string[], purpose: FilePurpose): Promise<void> {
    if (!keys.length) return;
    const unique = [...new Set(keys)];
    const n = await tx.fileObject.count({ where: { key: { in: unique }, ownerId, purpose } });
    if (n !== unique.length) throw new BadRequestException('Fayl topilmadi yoki sizga tegishli emas');
  }
}
