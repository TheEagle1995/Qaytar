import { INestApplication, ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';

/** main.ts va e2e testlar uchun umumiy sozlama — testlar production bilan bir xil quvurdan o'tadi */
export function configureApp(app: INestApplication, corsOrigins = '*'): void {
  app.setGlobalPrefix('v1', { exclude: ['health'] });
  app.use(helmet());
  app.enableCors({ origin: corsOrigins === '*' ? true : corsOrigins.split(',') });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.enableShutdownHooks();
}
