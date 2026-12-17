import type { Server as HttpServer, IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  LoggerPort,
  RealtimeEventBusPort,
  TokenServicePort,
} from '../../application/ports/index.js';

interface ClientSession {
  readonly ws: WebSocket;
  readonly userId: string;
  readonly username: string;
  watchlistIds: Set<string> | null;
  isAlive: boolean;
}

export interface WebSocketGatewayDeps {
  readonly tokens: TokenServicePort;
  readonly eventBus: RealtimeEventBusPort;
  readonly logger: LoggerPort;
  readonly path?: string;
  readonly heartbeatIntervalMs?: number;
}

export interface WebSocketGatewayHandle {
  readonly connectionCount: () => number;
  close(): Promise<void>;
}

function extractToken(req: IncomingMessage): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) return token;
  }

  try {
    const host = req.headers.host ?? 'localhost';
    const url = new URL(req.url ?? '/', `http://${host}`);
    const queryToken = url.searchParams.get('token')?.trim();
    if (queryToken) return queryToken;
  } catch {
    return null;
  }

  return null;
}

function extractPathname(req: IncomingMessage): string {
  try {
    const host = req.headers.host ?? 'localhost';
    return new URL(req.url ?? '/', `http://${host}`).pathname;
  } catch {
    return '/';
  }
}

export function attachWebSocketGateway(
  server: HttpServer,
  deps: WebSocketGatewayDeps,
): WebSocketGatewayHandle {
  const wsPath = deps.path ?? '/ws';
  const wss = new WebSocketServer({ noServer: true });
  const sessions = new Set<ClientSession>();

  const unsubscribeBus = deps.eventBus.subscribe((event) => {
    for (const session of sessions) {
      if (session.userId !== event.userId) continue;
      if (
        event.type === 'alert.created' &&
        session.watchlistIds &&
        session.watchlistIds.size > 0 &&
        !session.watchlistIds.has(event.alert.watchlistId)
      ) {
        continue;
      }
      if (session.ws.readyState === WebSocket.OPEN) {
        session.ws.send(JSON.stringify(event));
      }
    }
  });

  const onAuthenticatedConnection = (
    ws: WebSocket,
    sessionMeta: { userId: string; username: string },
  ) => {
    const session: ClientSession = {
      ws,
      userId: sessionMeta.userId,
      username: sessionMeta.username,
      watchlistIds: null,
      isAlive: true,
    };
    sessions.add(session);

    ws.send(
      JSON.stringify({
        type: 'connected',
        userId: session.userId,
        username: session.username,
      }),
    );

    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as {
          type?: unknown;
          watchlistIds?: unknown;
        };
        if (msg.type === 'ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
          }
          return;
        }
        if (msg.type === 'subscribe') {
          if (Array.isArray(msg.watchlistIds)) {
            const validIds = msg.watchlistIds.filter(
              (id): id is string => typeof id === 'string' && id.length > 0,
            );
            session.watchlistIds = validIds.length > 0 ? new Set(validIds) : null;
          } else {
            session.watchlistIds = null;
          }
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'subscribed',
                watchlistIds: session.watchlistIds ? Array.from(session.watchlistIds) : [],
              }),
            );
          }
        }
      } catch {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON control frame' }));
        }
      }
    });

    ws.on('close', () => {
      sessions.delete(session);
    });
  };

  const upgradeHandler = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (extractPathname(req) !== wsPath) {
      return;
    }

    const token = extractToken(req);
    if (!token) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    try {
      const payload = deps.tokens.verifyAccessToken(token);
      wss.handleUpgrade(req, socket, head, (ws) => {
        onAuthenticatedConnection(ws, {
          userId: payload.userId,
          username: payload.username,
        });
      });
    } catch {
      deps.logger.warn('Rejected WebSocket upgrade with invalid JWT');
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
    }
  };

  server.on('upgrade', upgradeHandler);

  const heartbeatMs = deps.heartbeatIntervalMs ?? 30_000;
  const heartbeatTimer = setInterval(() => {
    for (const session of sessions) {
      if (!session.isAlive) {
        session.ws.terminate();
        sessions.delete(session);
        continue;
      }
      session.isAlive = false;
      if (session.ws.readyState === WebSocket.OPEN) {
        session.ws.ping();
      }
    }
  }, heartbeatMs);
  heartbeatTimer.unref();

  return {
    connectionCount: () => sessions.size,
    async close(): Promise<void> {
      clearInterval(heartbeatTimer);
      unsubscribeBus();
      server.off('upgrade', upgradeHandler);
      for (const session of sessions) {
        session.ws.close(1001, 'Server shutting down');
      }
      sessions.clear();
      await new Promise<void>((resolve) => {
        wss.close(() => resolve());
      });
    },
  };
}
