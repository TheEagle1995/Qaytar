import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { CollectorsModule } from './collectors/collectors.module';
import { JwtAuthGuard, RolesGuard } from './common/guards';
import { PrismaExceptionFilter } from './common/prisma-exception.filter';
import { AppConfig } from './config/app-config.service';
import { validateEnv } from './config/env';
import { DealsModule } from './deals/deals.module';
import { FilesModule } from './files/files.module';
import { HealthController } from './health.controller';
import { JobsModule } from './jobs/jobs.module';
import { MaterialsModule } from './materials/materials.module';
import { PricingModule } from './pricing/pricing.module';
import { PrismaModule } from './prisma/prisma.module';
import { RealtimeModule } from './realtime/realtime.module';
import { RecurringModule } from './recurring/recurring.module';
import { RedisModule } from './redis/redis.module';
import { RequestsModule } from './requests/requests.module';
import { UsersModule } from './users/users.module';

@Global()
@Module({ providers: [AppConfig], exports: [AppConfig] })
class AppConfigModule {}

const schedulingEnabled = process.env.NODE_ENV !== 'test';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    AppConfigModule,
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 120 }],
      // e2e testlar bitta IP'dan o'nlab foydalanuvchi yaratadi; OTP limitlari baribir Redis'da raqam bo'yicha ishlaydi
      skipIf: () => process.env.NODE_ENV === 'test',
    }),
    ...(schedulingEnabled ? [ScheduleModule.forRoot()] : []),
    PrismaModule,
    RedisModule,
    RealtimeModule,
    AuthModule,
    FilesModule,
    PricingModule,
    UsersModule,
    MaterialsModule,
    CollectorsModule,
    RequestsModule,
    DealsModule,
    RecurringModule,
    AdminModule,
    JobsModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
  ],
})
export class AppModule {}
