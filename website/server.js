const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { WebSocketServer } = require('ws');
const cors = require('cors');
const dotenv = require('dotenv');

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { instamojo } = require('./instamojo_service');
const { db } = require('./subscriptions_db');

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3000;
const BASE_URL = (process.env.BASE_URL || 'https://chitchatpro.buzz').replace(/\/+$/, '');

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// APK File Paths
const apkPath = path.join(__dirname, 'public', 'download', 'ChitChat.apk');

// Route: Direct APK Download
app.get('/download/ChitChat.apk', (req, res) => {
  if (!fs.existsSync(apkPath)) {
    return res.status(404).send('ChitChat.apk not found.');
  }

  const stat = fs.statSync(apkPath);
  res.writeHead(200, {
    'Content-Type': 'application/vnd.android.package-archive',
    'Content-Length': stat.size,
    'Content-Disposition': 'attachment; filename="ChitChat.apk"',
  });

  const readStream = fs.createReadStream(apkPath);
  readStream.pipe(res);
});

// Route: Release Info
app.get('/api/release', (req, res) => {
  let sizeBytes = 0;
  if (fs.existsSync(apkPath)) {
    sizeBytes = fs.statSync(apkPath).size;
  }
  res.json({
    appName: 'ChitChat',
    subtitle: 'Direct peer-to-peer · zero internet',
    author: 'Design by Rupesh Verma',
    version: '1.0.0',
    versionCode: 1,
    sizeBytes: sizeBytes,
    sizeMB: (sizeBytes / (1024 * 1024)).toFixed(1),
    downloadUrl: '/download/ChitChat.apk',
    releasedAt: '2026-08-27',
    features: [
      'Zero internet P2P Mesh Communication (Nearby Connections & WebRTC)',
      'High-Speed Turbo Direct Socket File Transfer (up to 80 MB/s)',
      'End-to-End AES-256 Encrypted Private Channels (/lock)',
      'Instant Walkie-Talkie Push-to-Talk & Voice Notes',
      'Decentralized Offline Cashu eCash Micropayments',
      'Emergency Instant Panic Shredder (/panic & /shred)'
    ]
  });
});

// Route: Network discovery helper (shows LAN IPs to connect other devices)
app.get('/api/network', (req, res) => {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const k in interfaces) {
    for (const k2 in interfaces[k]) {
      const address = interfaces[k][k2];
      if (address.family === 'IPv4' && !address.internal) {
        addresses.push(address.address);
      }
    }
  }
  res.json({
    addresses,
    port: PORT,
    urls: addresses.map(ip => `http://${ip}:${PORT}`)
  });
});

// ============================================================================
// 💳 INSTAMOJO PAYMENT GATEWAY & SUBSCRIPTION API ROUTES
// ============================================================================

/**
 * Public configuration endpoint for frontend checkout
 */
app.get('/api/payment-config', (req, res) => {
  res.json({
    success: true,
    merchant_name: 'ChitChat PRO',
    plans: {
      monthly: { amount: 99, name: 'Monthly Plan', interval: 'month' },
      annual: { amount: 499, name: 'Annual VIP', interval: 'year' }
    },
    currency: 'INR',
    gateway_configured: instamojo.hasCredentials()
  });
});

/**
 * STEP 1: Create Instamojo Payment Request Order
 * POST /api/create-instamojo-order
 * Body: { user_id, plan, amount, buyer_name, email, phone }
 * Returns: { success: true, payment_url: longurl, payment_request_id: id }
 */
app.post('/api/create-instamojo-order', async (req, res) => {
  try {
    const userId = (req.body.user_id || req.body.deviceId || '').trim();
    if (!userId) {
      return res.status(400).json({
        success: false,
        error: 'Validation Error: user_id is required to link the Pro subscription.'
      });
    }

    const plan = (req.body.plan || 'monthly').toLowerCase();
    let amount = Number(req.body.amount);
    if (Number.isNaN(amount) || amount <= 0) {
      amount = plan === 'annual' ? 499 : 99;
    }

    const buyerName = (req.body.buyer_name || 'Chitchat Member').trim();
    const email = (req.body.email || '').trim();
    const phone = (req.body.phone || '').trim();

    const redirectUrl = `${BASE_URL}/payment-success?user_id=${encodeURIComponent(userId)}&plan=${encodeURIComponent(plan)}`;
    const webhookUrl = `${BASE_URL}/api/instamojo-webhook?user_id=${encodeURIComponent(userId)}`;

    console.log(`[Instamojo] Creating payment request for user: ${userId}, plan: ${plan}, amount: ₹${amount}`);

    // Call Instamojo API to generate payment request
    const order = await instamojo.createPaymentRequest({
      purpose: `Chitchat Pro Subscription - ${userId}`,
      amount,
      buyerName,
      email,
      phone,
      redirectUrl,
      webhookUrl
    });

    // Save pending order in the database
    await db.createPendingOrder({
      paymentRequestId: order.id,
      userId,
      plan,
      amount,
      buyerName,
      buyerEmail: email,
      metadata: { phone }
    });

    return res.status(200).json({
      success: true,
      payment_url: order.longurl,
      payment_request_id: order.id,
      amount: order.amount,
      plan,
      user_id: userId
    });
  } catch (error) {
    console.error('[Instamojo] Error creating payment request:', error.message);
    const statusCode = error.message.includes('Validation') ? 400 : 500;
    return res.status(statusCode).json({
      success: false,
      error: error.message || 'Failed to initialize payment request'
    });
  }
});

/**
 * STEP 2: Instamojo Webhook Handler (CRITICAL SECURITY)
 * POST /api/instamojo-webhook
 * Content-Type: application/x-www-form-urlencoded
 * 
 * Verifies the HMAC-SHA1 MAC signature using INSTAMOJO_SALT.
 * Only unlocks Pro access when signature is valid and status is 'Credit'.
 */
app.post('/api/instamojo-webhook', async (req, res) => {
  try {
    const payload = req.body;

    console.log('[Instamojo Webhook] Received webhook notification:', {
      payment_id: payload.payment_id,
      payment_request_id: payload.payment_request_id,
      status: payload.status,
      amount: payload.amount,
      buyer: payload.buyer
    });

    // 1. VERIFY HMAC-SHA1 MAC SIGNATURE
    const isSignatureValid = instamojo.verifyWebhookSignature(payload);
    if (!isSignatureValid) {
      console.warn('⚠️ [Instamojo Webhook] SECURITY ALERT: Invalid MAC signature received! Rejecting spoofed payload.');
      return res.status(400).json({
        success: false,
        error: 'Invalid MAC signature verification failed.'
      });
    }

    const {
      payment_id,
      payment_request_id,
      status,
      amount,
      buyer,
      purpose
    } = payload;

    // 2. RESOLVE USER ID
    // Priority: query param -> pending order lookup by payment_request_id -> purpose string parsing
    let userId = (req.query.user_id || '').trim();
    let orderPlan = 'monthly';

    if (payment_request_id) {
      const pendingOrder = await db.getOrderByRequestId(payment_request_id);
      if (pendingOrder) {
        userId = userId || pendingOrder.userId;
        orderPlan = pendingOrder.plan || orderPlan;
      }
    }

    if (!userId && purpose) {
      const match = purpose.match(/Chitchat Pro Subscription - (.+)/i);
      if (match) {
        userId = match[1].trim();
      }
    }

    if (!userId) {
      console.warn('[Instamojo Webhook] Could not resolve user_id for payment:', payment_id);
      userId = `unknown_${payment_id}`;
    }

    // 3. CHECK PAYMENT CREDIT STATUS
    const isCredit = status && status.toLowerCase() === 'credit';

    if (isCredit) {
      // Payment Successful: Update User Subscription in DB
      const updatedSub = await db.markUserPro({
        userId,
        paymentId: payment_id,
        paymentRequestId: payment_request_id,
        plan: orderPlan,
        amount: amount || (orderPlan === 'annual' ? 499 : 99),
        buyerEmail: buyer || '',
        rawPayload: payload
      });

      console.log(`✅ [Instamojo Webhook] Payment ${payment_id} verified. User ${userId} is now PRO until ${updatedSub.expiryDateIso}.`);

      return res.status(200).json({
        success: true,
        message: 'Payment verified and Pro subscription activated.',
        user_id: userId,
        payment_id
      });
    } else {
      // Payment Cancelled, Failed, or Refunded
      console.warn(`⚠️ [Instamojo Webhook] Payment ${payment_id} status is not credit: ${status}`);

      await db.recordPaymentFailure({
        paymentRequestId: payment_request_id,
        paymentId: payment_id,
        status: status || 'Failed',
        reason: payload.failure || `Status: ${status}`,
        rawPayload: payload
      });

      return res.status(200).json({
        success: true,
        message: `Payment status ${status} recorded.`
      });
    }
  } catch (error) {
    console.error('[Instamojo Webhook] Internal error processing webhook:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal server error while processing webhook.'
    });
  }
});

/**
 * STEP 3: Check Current Verified Subscription Status
 * GET /api/subscription-status?user_id={USER_ID}
 * Used by Chitchat Mobile App and /payment-success page to verify active status
 */
app.get('/api/subscription-status', async (req, res) => {
  try {
    const userId = (req.query.user_id || req.query.deviceId || '').trim();
    if (!userId) {
      return res.status(400).json({
        success: false,
        error: 'Missing required query parameter: user_id'
      });
    }

    const sub = await db.getUserSubscription(userId);

    return res.status(200).json({
      success: true,
      subscription: sub
    });
  } catch (error) {
    console.error('[Subscription] Error fetching status:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to fetch subscription status'
    });
  }
});

/**
 * STEP 4: Server-Side Success Page Verification Check
 * POST /api/verify-instamojo-payment
 * Body: { user_id, payment_id, payment_request_id }
 */
app.post('/api/verify-instamojo-payment', async (req, res) => {
  try {
    const { user_id, payment_id, payment_request_id } = req.body;
    const userId = (user_id || '').trim();

    if (!userId) {
      return res.status(400).json({
        success: false,
        error: 'Validation Error: user_id is required'
      });
    }

    // 1. Check if DB already shows this user as Pro
    let sub = await db.getUserSubscription(userId);
    if (sub && sub.isPro) {
      return res.status(200).json({
        success: true,
        verified: true,
        subscription: sub
      });
    }

    // 2. Direct server-to-server check with Instamojo API if credentials exist
    if (instamojo.hasCredentials() && (payment_request_id || payment_id)) {
      try {
        const details = await instamojo.getPaymentDetails({
          paymentRequestId: payment_request_id,
          paymentId: payment_id
        });

        // Check if payment was credited
        let isPaid = false;
        let finalPaymentId = payment_id;
        let finalAmount = 99;

        if (details.payment_request) {
          const pr = details.payment_request;
          finalAmount = Number(pr.amount) || 99;
          if (pr.payments && pr.payments.length > 0) {
            const creditPayment = pr.payments.find(p => p.status?.toLowerCase() === 'credit');
            if (creditPayment) {
              isPaid = true;
              finalPaymentId = creditPayment.payment_id;
            }
          }
        } else if (details.payment) {
          isPaid = details.payment.status?.toLowerCase() === 'credit';
          finalPaymentId = details.payment.payment_id;
        }

        if (isPaid) {
          const pendingOrder = payment_request_id ? await db.getOrderByRequestId(payment_request_id) : null;
          sub = await db.markUserPro({
            userId,
            paymentId: finalPaymentId,
            paymentRequestId: payment_request_id,
            plan: pendingOrder?.plan || 'monthly',
            amount: finalAmount,
            rawPayload: details
          });

          return res.status(200).json({
            success: true,
            verified: true,
            subscription: sub
          });
        }
      } catch (apiErr) {
        console.warn('[Verify Payment] Instamojo direct check warning:', apiErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      verified: Boolean(sub && sub.isPro),
      subscription: sub || { userId, isPro: false, status: 'pending_verification' }
    });
  } catch (error) {
    console.error('[Verify Payment] Error:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to verify payment'
    });
  }
});


// WebSocket P2P Mesh LAN Signaling & Relay Hub
const wss = new WebSocketServer({ server });
const activeClients = new Map(); // ws -> { id, name, deviceId }

wss.on('connection', (ws) => {
  const clientId = 'web_' + Math.random().toString(36).substring(2, 9);
  activeClients.set(ws, { id: clientId, name: 'WebPeer_' + clientId.slice(-4), deviceId: clientId });

  // Notify client of their assigned ID and existing peers
  ws.send(JSON.stringify({
    type: 'welcome',
    clientId,
    peers: Array.from(activeClients.values()).filter(c => c.id !== clientId)
  }));

  // Broadcast peer joined to everyone else
  broadcast({
    type: 'peer_joined',
    peer: activeClients.get(ws)
  }, ws);

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);

      if (data.type === 'profile') {
        const client = activeClients.get(ws);
        if (client) {
          client.name = data.name || client.name;
          client.deviceId = data.deviceId || client.deviceId;
          broadcast({
            type: 'peer_updated',
            peer: client
          }, ws);
        }
        return;
      }

      // Mesh Packet / Envelope Relay
      if (data.type === 'mesh_envelope' || data.type === 'lan' || data.type === 'voice_chunk') {
        if (data.to) {
          // Direct unicast to target peer
          for (const [peerWs, peerData] of activeClients.entries()) {
            if (peerData.deviceId === data.to || peerData.id === data.to) {
              if (peerWs.readyState === 1) {
                peerWs.send(JSON.stringify(data));
              }
              break;
            }
          }
        } else {
          // Mesh broadcast (Room / Flood)
          broadcast(data, ws);
        }
      }
    } catch (e) {
      console.error('Error handling WS message:', e.message);
    }
  });

  ws.on('close', () => {
    const client = activeClients.get(ws);
    activeClients.delete(ws);
    if (client) {
      broadcast({
        type: 'peer_left',
        peerId: client.id,
        deviceId: client.deviceId
      });
    }
  });
});

function broadcast(data, excludeWs = null) {
  const msg = JSON.stringify(data);
  for (const client of activeClients.keys()) {
    if (client !== excludeWs && client.readyState === 1) {
      client.send(msg);
    }
  }
}

server.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`🚀 ChitChat Web App & APK Portal is LIVE on port ${PORT}`);
  console.log(`   Local URL:    http://localhost:${PORT}`);
  
  const interfaces = os.networkInterfaces();
  for (const k in interfaces) {
    for (const k2 in interfaces[k]) {
      const address = interfaces[k][k2];
      if (address.family === 'IPv4' && !address.internal) {
        console.log(`   Network URL:  http://${address.address}:${PORT}`);
      }
    }
  }
  console.log(`   APK Download: http://localhost:${PORT}/download/ChitChat.apk`);
  console.log(`======================================================\n`);
});
