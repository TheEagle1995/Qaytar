import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { RULES } from '../config/business-rules';
import { isWithinServiceBounds } from '../common/geo';
import { presentCollector } from '../common/presenters';
import { FilesService } from '../files/files.service';
import { addHours } from '../common/time';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCollectorProfileDto, SetPricesDto, SubmitVerificationDto, UpdateCollectorProfileDto } from './collectors.dto';

const REQUIRED_DOCS = { INDIVIDUAL: ['PASSPORT', 'SELFIE'], COMPANY: ['TIN_CERTIFICATE', 'PASSPORT'] } as const;

@Injectable()
export class CollectorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  async create(userId: string, dto: CreateCollectorProfileDto) {
    this.assertBounds(dto.baseLat, dto.baseLng);
    const exists = await this.prisma.collectorProfile.findUnique({ where: { userId } });
    if (exists) throw new ConflictException('Profil allaqachon mavjud');
    return this.prisma.collectorProfile.create({
      data: {
        userId,
        kind: dto.kind,
        displayName: dto.displayName.trim(),
        companyName: dto.kind === 'COMPANY' ? dto.companyName?.trim() : null,
        tin: dto.kind === 'COMPANY' ? dto.tin : null,
        vehicle: dto.vehicle,
        serviceRadiusM: dto.serviceRadiusM,
        baseLat: dto.baseLat,
        baseLng: dto.baseLng,
      },
    });
  }

  async update(userId: string, dto: UpdateCollectorProfileDto) {
    const p = await this.getOwn(userId);
    if ((dto.kind && dto.kind !== p.kind) || (dto.tin !== undefined && dto.tin !== p.tin)) {
      if (p.verificationStatus === 'VERIFIED' || p.verificationStatus === 'PENDING')
        throw new BadRequestException('Tasdiqlangan profilda tur va STIR o\'zgartirilmaydi');
    }
    const lat = dto.baseLat ?? p.baseLat;
    const lng = dto.baseLng ?? p.baseLng;
    this.assertBounds(lat, lng);
    return this.prisma.collectorProfile.update({
      where: { userId },
      data: {
        kind: dto.kind,
        displayName: dto.displayName?.trim(),
        companyName: dto.companyName?.trim(),
        tin: dto.tin,
        vehicle: dto.vehicle,
        serviceRadiusM: dto.serviceRadiusM,
        baseLat: dto.baseLat,
        baseLng: dto.baseLng,
        isAvailable: dto.isAvailable,
      },
    });
  }

  async getOwn(userId: string) {
    const p = await this.prisma.collectorProfile.findUnique({
      where: { userId },
      include: { prices: { include: { material: true }, orderBy: { material: { sortOrder: 'asc' } } }, documents: true },
    });
    if (!p) throw new NotFoundException('Avval yig\'uvchi profilini yarating');
    return p;
  }

  /** Topshiruvchi ko'radigan ochiq profil: ishonch signallari, narx ro'yxati, so'nggi baholar */
  async publicProfile(collectorId: string) {
    const p = await this.prisma.collectorProfile.findUnique({
      where: { userId: collectorId },
      include: {
        user: true,
        prices: { include: { material: true }, orderBy: { material: { sortOrder: 'asc' } } },
      },
    });
    if (!p) throw new NotFoundException('Yig\'uvchi topilmadi');
    const recent = await this.prisma.rating.findMany({
      where: { rateeId: collectorId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { stars: true, tags: true, comment: true, createdAt: true },
    });
    return {
      ...presentCollector(p, p.user),
      prices: p.prices.map((x) => ({ materialId: x.materialId, nameUz: x.material.nameUz, pricePerKg: x.pricePerKg, updatedAt: x.updatedAt })),
      recentRatings: recent,
    };
  }

  /**
   * Narx ro'yxati: upsert / o'chirish. 24 soatda bir marta (birinchi to'ldirish bundan mustasno).
   * Har o'zgarish tarixga yoziladi — mediana va nizolar uchun audit.
   */
  async setPrices(userId: string, dto: SetPricesDto) {
    const p = await this.getOwn(userId);
    const ids = dto.items.map((i) => i.materialId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Material takrorlangan');
    const known = await this.prisma.material.count({ where: { id: { in: ids }, active: true } });
    if (known !== ids.length) throw new BadRequestException('Noma\'lum material');

    const hasPrices = p.prices.length > 0;
    if (hasPrices) {
      const last = await this.prisma.collectorPriceHistory.findFirst({
        where: { collectorId: userId },
        orderBy: { createdAt: 'desc' },
      });
      const firstFillAt = await this.prisma.collectorPriceHistory.findFirst({
        where: { collectorId: userId },
        orderBy: { createdAt: 'asc' },
      });
      // Birinchi to'ldirishdan keyin 1 soat ichida tuzatish erkin — keyin cooldown
      const inGrace = firstFillAt && Date.now() - firstFillAt.createdAt.getTime() < 3_600_000;
      if (!inGrace && last && addHours(last.createdAt, RULES.pricing.changeCooldownHours) > new Date()) {
        throw new HttpException(
          `Narxlarni 24 soatda bir marta o'zgartirish mumkin. Keyingi: ${addHours(last.createdAt, RULES.pricing.changeCooldownHours).toISOString()}`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      for (const item of dto.items) {
        if (item.pricePerKg === null) {
          await tx.collectorPrice.deleteMany({ where: { collectorId: userId, materialId: item.materialId } });
        } else {
          await tx.collectorPrice.upsert({
            where: { collectorId_materialId: { collectorId: userId, materialId: item.materialId } },
            create: { collectorId: userId, materialId: item.materialId, pricePerKg: item.pricePerKg },
            update: { pricePerKg: item.pricePerKg },
          });
        }
      }
      await tx.collectorPriceHistory.createMany({
        data: dto.items.map((i) => ({ collectorId: userId, materialId: i.materialId, pricePerKg: i.pricePerKg })),
      });
    });
    return (await this.getOwn(userId)).prices;
  }

  async submitVerification(userId: string, dto: SubmitVerificationDto) {
    const p = await this.getOwn(userId);
    if (p.verificationStatus === 'VERIFIED') throw new BadRequestException('Profil allaqachon tasdiqlangan');
    if (p.verificationStatus === 'PENDING') throw new BadRequestException('Hujjatlar ko\'rib chiqilmoqda');

    const kinds = new Set(dto.documents.map((d) => d.kind));
    const missing = REQUIRED_DOCS[p.kind].filter((k) => !kinds.has(k));
    if (missing.length) throw new BadRequestException(`Yetishmayotgan hujjatlar: ${missing.join(', ')}`);

    await this.files.assertOwned(this.prisma, userId, dto.documents.map((d) => d.fileKey), 'VERIFICATION');
    await this.prisma.$transaction([
      this.prisma.verificationDocument.deleteMany({ where: { collectorId: userId } }),
      this.prisma.verificationDocument.createMany({
        data: dto.documents.map((d) => ({ collectorId: userId, kind: d.kind, fileKey: d.fileKey })),
      }),
      this.prisma.collectorProfile.update({
        where: { userId },
        data: { verificationStatus: 'PENDING', verificationNote: null },
      }),
    ]);
    return { status: 'PENDING' };
  }

  private assertBounds(lat: number, lng: number): void {
    if (!isWithinServiceBounds(lat, lng)) throw new BadRequestException('Manzil xizmat hududidan tashqarida');
  }
}

