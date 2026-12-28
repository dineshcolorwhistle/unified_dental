import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { v4 as uuidv4 } from 'uuid';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class NotificationsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(NotificationsGateway.name);

  constructor(private readonly jwtService: JwtService) {}

  async handleConnection(client: Socket) {
    try {
      const authHeader = client.handshake.headers.authorization || client.handshake.auth?.token;
      if (!authHeader) {
        client.disconnect();
        return;
      }

      const token = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : authHeader;
      const payload = this.jwtService.verify(token);

      client.data.user = payload;

      // Join user specific room
      client.join(`user:${payload.sub}`);

      // Join tenant specific room if tenantId present
      if (payload.tenantId) {
        client.join(`tenant:${payload.tenantId}`);
      }

      // Join branch specific room if scoped to a single branch
      const effectiveBranchId = payload.activeContext?.branchId || payload.branchId;
      if (effectiveBranchId && effectiveBranchId !== 'all') {
        client.join(`branch:${effectiveBranchId}`);
      }

      this.logger.log(`⚡ Client connected: User ${payload.sub} (Socket: ${client.id})`);
    } catch (e) {
      this.logger.warn(`WebSocket auth failed: ${e.message}`);
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`⚡ Client disconnected: ${client.id}`);
  }

  sendToUser(userId: string, event: string, payload: any) {
    if (this.server) {
      this.server.to(`user:${userId}`).emit(event, payload);
    }
  }

  sendToTenant(tenantId: string, event: string, payload: any) {
    if (this.server) {
      this.server.to(`tenant:${tenantId}`).emit(event, payload);
    }
  }

  /**
   * Broadcasts a clinic synchronization event to the tenant room and optionally
   * targeted user rooms (deduplicated at Socket.IO room level).
   */
  emitClinicSync(params: {
    tenantId?: string | null;
    event: string;
    payload: Record<string, any>;
    userIds?: Array<string | null | undefined>;
  }) {
    if (!this.server) return;

    const enrichedPayload = {
      eventId: params.payload?.eventId || uuidv4(),
      emittedAt: params.payload?.emittedAt || new Date().toISOString(),
      ...params.payload,
    };

    const rooms: string[] = [];
    if (params.tenantId) {
      rooms.push(`tenant:${params.tenantId}`);
    }
    if (params.userIds && params.userIds.length > 0) {
      for (const uid of params.userIds) {
        if (uid) rooms.push(`user:${uid}`);
      }
    }

    const uniqueRooms = Array.from(new Set(rooms));
    if (uniqueRooms.length === 0) return;

    let emitter = this.server.to(uniqueRooms[0]);
    for (let i = 1; i < uniqueRooms.length; i++) {
      emitter = emitter.to(uniqueRooms[i]);
    }
    emitter.emit(params.event, enrichedPayload);
  }
}
