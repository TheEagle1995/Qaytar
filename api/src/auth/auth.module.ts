import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AppConfig } from '../config/app-config.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { ConsoleSmsProvider, EskizSmsProvider, SmsProvider } from './sms/sms.provider';

@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [
    AuthService,
    OtpService,
    {
      provide: SmsProvider,
      inject: [AppConfig],
      useFactory: (config: AppConfig) =>
        config.get('SMS_PROVIDER') === 'eskiz' ? new EskizSmsProvider(config) : new ConsoleSmsProvider(),
    },
  ],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
