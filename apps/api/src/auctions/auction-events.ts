import { Injectable } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import type { AuctionUpdate } from '@be3li/shared';

/**
 * In-process channel between the bidding code and the live-updates socket.
 * One API instance for now; with several, this becomes a Redis channel.
 */
@Injectable()
export class AuctionEvents {
  private readonly emitter = new EventEmitter().setMaxListeners(0);

  publish(auctionId: string, update: AuctionUpdate): void {
    this.emitter.emit(auctionId, update);
  }

  /** Returns a function that stops listening. */
  subscribe(auctionId: string, listener: (update: AuctionUpdate) => void): () => void {
    this.emitter.on(auctionId, listener);
    return () => this.emitter.off(auctionId, listener);
  }
}
