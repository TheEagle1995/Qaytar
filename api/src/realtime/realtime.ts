import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { AppConfig } from '../config/app-config.service';
import { AccessPayload } from '../common/guards';

/**
 * Bir tomonlama real-time kanal: server → klient (bitim holati, taklif, xabar).
 * Klient yozish amallarini REST orqali bajaradi — bitta validatsiya/avtorizatsiya yo'li.
 * Ko'p instansiya uchun: @socket.io/redis-adapter ulanadi (main.ts).
 */
@WebSocketGateway({ namespace: '/rt', cors: { origin: '*' } })
export class RealtimeGateway implements OnGatewayConnection {
  private readonly log = new Logger('Realtime');
  @WebSocketServer() server: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = (client.handshake.auth?.token as string | undefined) ?? '';
      const p = await this.jwt.verifyAsync<AccessPayload>(token, { secret: this.config.get('JWT_ACCESS_SECRET') });
      await client.join(`u:${p.sub}`);
    } catch {
      client.disconnect(true);
    }
  }
}

export type RealtimeEvent = 'deal.updated' | 'offer.created' | 'offer.updated' | 'message.created';

@Injectable()
export class RealtimeService {
  constructor(private readonly gateway: RealtimeGateway) {}

  emit(userIds: string[], event: RealtimeEvent, data: unknown): void {
    if (!this.gateway.server) return;
    const rooms = userIds.map((id) => `u:${id}`);
    this.gateway.server.to(rooms).emit(event, data);
  }
}
