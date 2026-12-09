import { Controller, Get, Module } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../common/auth.decorators';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('materials')
@Controller('materials')
class MaterialsController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  list() {
    return this.prisma.material.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } });
  }
}

@Module({ controllers: [MaterialsController] })
export class MaterialsModule {}
