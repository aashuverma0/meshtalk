const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const { WebSocketServer, WebSocket } = require('ws');

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '100mb' }));

// Set explicit MIME types for PWA assets
express.static.mime.define({
  'application/manifest+json': ['webmanifest'],
  'application/json': ['json'],
  'application/javascript': ['js']
});

// Serve PWA static assets with cache headers
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.json')) {
      // Never cache service worker or manifest
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
  }
}));

// Fallback to PWA index for client-side navigation
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// WebSocket LAN Signaling Mesh Relay
const wss = new WebSocketServer({ server, path: '/mesh-relay' });
const clients = new Map(); // ws -> { deviceId, name, ip }

wss.on('connection', (ws, req) => {
  const ip = req.socket.remoteAddress;

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());

      if (msg.type === 'announce') {
        clients.set(ws, {
          deviceId: msg.deviceId,
          name: msg.name,
          ip: ip
        });
      }

      // Broadcast to all other connected peers on the local Wi-Fi / Hotspot
      for (const [client, meta] of clients.entries()) {
        if (client !== ws && client.readyState === WebSocket.OPEN) {
          client.send(data.toString());
        }
      }
    } catch (err) {
      console.error('[PWA Mesh Relay] Invalid payload:', err.message);
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
  });

  ws.on('error', (err) => {
    console.error('[PWA Mesh Relay] WS error:', err.message);
    clients.delete(ws);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`=================================================`);
  console.log(`  ChitChat iOS PWA running on http://localhost:${PORT}`);
  console.log(`  P2P LAN Mesh Hub active on ws://0.0.0.0:${PORT}/mesh-relay`);
  console.log(`  Designed by Rupesh Verma for iPhone & iPad`);
  console.log(`=================================================`);
});
