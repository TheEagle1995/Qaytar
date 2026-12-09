import { Global, Module } from '@nestjs/common';
import { RealtimeGateway, RealtimeService } from './realtime';

@Global()
@Module({ providers: [RealtimeGateway, RealtimeService], exports: [RealtimeService] })
export class RealtimeModule {}
