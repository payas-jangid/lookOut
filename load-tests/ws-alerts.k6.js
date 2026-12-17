import http from 'k6/http';
import ws from 'k6/ws';
import { check } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:4000';
const WS_URL = __ENV.WS_URL || 'ws://127.0.0.1:4000';

export const options = {
  vus: 25,
  duration: '20s',
  thresholds: {
    checks: ['rate>0.99'],
  },
};

export function setup() {
  const guestRes = http.post(`${BASE_URL}/api/v1/auth/guest`);
  return { accessToken: guestRes.json().accessToken };
}

export default function (data) {
  const url = `${WS_URL}/ws?token=${data.accessToken}`;
  const res = ws.connect(url, {}, (socket) => {
    let connectedOk = false;
    let pongOk = false;

    socket.on('message', (msg) => {
      const parsed = JSON.parse(msg);
      if (parsed.type === 'connected') {
        connectedOk = true;
        socket.send(JSON.stringify({ type: 'ping' }));
      } else if (parsed.type === 'pong') {
        pongOk = true;
        socket.close();
      }
    });

    socket.setTimeout(() => {
      check(null, {
        'received ws connected': () => connectedOk,
        'received ws pong': () => pongOk,
      });
      socket.close();
    }, 3000);
  });

  check(res, { 'ws status 101': (r) => r && r.status === 101 });
}
