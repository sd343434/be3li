import type { INestApplication } from '@nestjs/common';
import { WebSocketServer } from 'ws';
import { AuctionEvents } from './auction-events';
import { AuctionsService } from './auctions.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Live auction updates: `ws://…/ws?auction=<id>`. Read-only — viewers receive
 * the state on connecting and again after every bid; bids themselves go
 * through the normal authenticated API.
 */
export function attachAuctionSocket(app: INestApplication): WebSocketServer {
  const events = app.get(AuctionEvents);
  const auctions = app.get(AuctionsService);
  const server = new WebSocketServer({ server: app.getHttpServer(), path: '/ws', maxPayload: 1024 });

  server.on('connection', (socket, request) => {
    const id = new URL(request.url ?? '', 'http://localhost').searchParams.get('auction') ?? '';
    if (!UUID.test(id)) return socket.close(1008, 'auction id required');
    const stop = events.subscribe(id, (update) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(update));
    });
    socket.on('close', stop);
    socket.on('error', stop);
    // Viewers only listen; anything they send is ignored.
    void auctions.snapshot(id).catch(() => socket.close(1011));
  });
  return server;
}
