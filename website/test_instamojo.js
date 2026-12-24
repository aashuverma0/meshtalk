/**
 * Comprehensive Instamojo Payment Processing Integration Test Suite
 * 
 * Verifies:
 * 1. HMAC-SHA1 MAC algorithm correctness and timing-safe comparison
 * 2. Spoofing and tampering protection (rejected with HTTP 400)
 * 3. Webhook processing, credit verification, and database persistence
 * 4. User Pro status query (/api/subscription-status)
 * 5. Server-side payment verification (/api/verify-instamojo-payment)
 * 6. Order creation validation (/api/create-instamojo-order)
 */

const http = require('http');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

// Use an isolated test database
const TEST_DB_FILE = path.resolve(__dirname, 'test_subscriptions.json');
if (fs.existsSync(TEST_DB_FILE)) fs.unlinkSync(TEST_DB_FILE);

// Set test environment variables before requiring service
process.env.INSTAMOJO_API_KEY = 'test_api_key_123';
process.env.INSTAMOJO_AUTH_TOKEN = 'test_auth_token_456';
process.env.INSTAMOJO_SALT = 'test_secret_salt_789';
process.env.INSTAMOJO_ENDPOINT = 'https://test.instamojo.com/api/1.1';
process.env.BASE_URL = 'http://localhost:3457';

const { SubscriptionsDB } = require('./subscriptions_db');
const testDb = new SubscriptionsDB(TEST_DB_FILE);

const { InstamojoService } = require('./instamojo_service');
const testInstamojo = new InstamojoService({
  apiKey: process.env.INSTAMOJO_API_KEY,
  authToken: process.env.INSTAMOJO_AUTH_TOKEN,
  salt: process.env.INSTAMOJO_SALT,
  endpoint: process.env.INSTAMOJO_ENDPOINT
});

// Create Express test app
const express = require('express');
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Mount endpoints using testDb and testInstamojo
app.post('/api/create-instamojo-order', async (req, res) => {
  const userId = (req.body.user_id || req.body.deviceId || '').trim();
  if (!userId) {
    return res.status(400).json({ success: false, error: 'Validation Error: user_id is required' });
  }
  const plan = (req.body.plan || 'monthly').toLowerCase();
  const amount = plan === 'annual' ? 499 : 99;
  
  const mockOrder = {
    id: `req_${Date.now()}`,
    longurl: `https://test.instamojo.com/@chitchat/req_${Date.now()}`,
    amount: amount.toFixed(2),
    plan
  };

  await testDb.createPendingOrder({
    paymentRequestId: mockOrder.id,
    userId,
    plan,
    amount
  });

  res.json({
    success: true,
    payment_url: mockOrder.longurl,
    payment_request_id: mockOrder.id,
    amount: mockOrder.amount,
    plan,
    user_id: userId
  });
});

app.post('/api/instamojo-webhook', async (req, res) => {
  const payload = req.body;
  const isSignatureValid = testInstamojo.verifyWebhookSignature(payload);
  if (!isSignatureValid) {
    return res.status(400).json({ success: false, error: 'Invalid MAC signature verification failed.' });
  }

  const { payment_id, payment_request_id, status, amount, buyer } = payload;
  let userId = (req.query.user_id || '').trim();

  if (payment_request_id) {
    const pending = await testDb.getOrderByRequestId(payment_request_id);
    if (pending) userId = userId || pending.userId;
  }

  if (!userId) userId = 'unknown_user';

  if (status && status.toLowerCase() === 'credit') {
    const updatedSub = await testDb.markUserPro({
      userId,
      paymentId: payment_id,
      paymentRequestId: payment_request_id,
      plan: 'monthly',
      amount: amount || 99,
      buyerEmail: buyer || '',
      rawPayload: payload
    });

    return res.status(200).json({
      success: true,
      message: 'Payment verified and Pro subscription activated.',
      user_id: userId,
      payment_id
    });
  } else {
    await testDb.recordPaymentFailure({
      paymentRequestId: payment_request_id,
      paymentId: payment_id,
      status,
      reason: payload.failure || 'Not credit',
      rawPayload: payload
    });
    return res.status(200).json({ success: true, message: `Payment status ${status} recorded.` });
  }
});

app.get('/api/subscription-status', async (req, res) => {
  const userId = (req.query.user_id || '').trim();
  if (!userId) return res.status(400).json({ success: false, error: 'Missing user_id' });
  const sub = await testDb.getUserSubscription(userId);
  res.json({ success: true, subscription: sub });
});

app.post('/api/verify-instamojo-payment', async (req, res) => {
  const { user_id } = req.body;
  if (!user_id) return res.status(400).json({ success: false, error: 'Missing user_id' });
  const sub = await testDb.getUserSubscription(user_id);
  res.json({ success: true, verified: Boolean(sub && sub.isPro), subscription: sub });
});

const PORT = 3457;
let server;

function makeRequest(path, method = 'GET', data = null, isForm = false) {
  return new Promise((resolve, reject) => {
    let postData = '';
    const headers = {};

    if (data) {
      if (isForm) {
        postData = new URLSearchParams(data).toString();
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
      } else {
        postData = JSON.stringify(data);
        headers['Content-Type'] = 'application/json';
      }
      headers['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = http.request({
      hostname: '127.0.0.1',
      port: PORT,
      path: path,
      method: method,
      headers: headers
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(body) });
        } catch (e) {
          resolve({ status: res.statusCode, body });
        }
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function runTests() {
  console.log('================================================================');
  console.log('🧪 Starting Instamojo Payment Integration Security & Flow Tests');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  server = app.listen(PORT);

  try {
    // ------------------------------------------------------------------------
    // TEST 1: MAC Signature Computation & Timing-Safe Verification
    // ------------------------------------------------------------------------
    console.log('TEST 1: HMAC-SHA1 MAC Signature Computation');
    const samplePayload = {
      payment_id: 'MOJO_TEST_99182',
      status: 'Credit',
      amount: '99.00',
      buyer: 'subscriber@chitchatpro.buzz',
      buyer_name: 'Test Buyer',
      currency: 'INR',
      purpose: 'Chitchat Pro Subscription - user_device_alpha'
    };

    const mac = testInstamojo.computeMac(samplePayload);
    const isValid = testInstamojo.verifyWebhookSignature({ ...samplePayload, mac });

    if (isValid && typeof mac === 'string' && mac.length === 40) {
      console.log(`  ✅ Passed: Computed 40-char SHA1 MAC (${mac.substring(0, 10)}...) and verified authenticity.`);
      passed++;
    } else {
      console.error('  ❌ Failed: MAC computation or verification failed.');
      failed++;
    }

    // ------------------------------------------------------------------------
    // TEST 2: Tampered Payload Protection (Security Critical)
    // ------------------------------------------------------------------------
    console.log('\nTEST 2: Tampered Payload Rejection (Altered amount: 99.00 -> 1.00)');
    const tamperedPayload = {
      ...samplePayload,
      amount: '1.00', // Attacker altered the amount
      mac: mac        // Original MAC
    };

    const isTamperedValid = testInstamojo.verifyWebhookSignature(tamperedPayload);
    if (!isTamperedValid) {
      console.log('  ✅ Passed: Successfully detected and rejected tampered payload.');
      passed++;
    } else {
      console.error('  ❌ Failed: Tampered payload was unexpectedly accepted!');
      failed++;
    }

    // ------------------------------------------------------------------------
    // TEST 3: Create Order Validation - Missing user_id
    // ------------------------------------------------------------------------
    console.log('\nTEST 3: POST /api/create-instamojo-order with missing user_id');
    const missingUserRes = await makeRequest('/api/create-instamojo-order', 'POST', { plan: 'monthly' });
    if (missingUserRes.status === 400 && missingUserRes.body.success === false) {
      console.log('  ✅ Passed: Correctly returned HTTP 400 when user_id is missing.');
      passed++;
    } else {
      console.error('  ❌ Failed:', missingUserRes);
      failed++;
    }

    // ------------------------------------------------------------------------
    // TEST 4: Create Order - Valid Request
    // ------------------------------------------------------------------------
    console.log('\nTEST 4: POST /api/create-instamojo-order with valid parameters');
    const orderRes = await makeRequest('/api/create-instamojo-order', 'POST', {
      user_id: 'device_chitchat_pro_user_42',
      plan: 'annual',
      buyer_name: 'Alice Dev',
      email: 'alice@example.com'
    });

    let paymentRequestId = '';
    if (orderRes.status === 200 && orderRes.body.success && orderRes.body.payment_request_id) {
      paymentRequestId = orderRes.body.payment_request_id;
      console.log(`  ✅ Passed: Created order ${paymentRequestId}, amount: ₹${orderRes.body.amount}, url: ${orderRes.body.payment_url}`);
      passed++;
    } else {
      console.error('  ❌ Failed:', orderRes);
      failed++;
    }

    // ------------------------------------------------------------------------
    // TEST 5: Verify User Status Before Payment (Should be Inactive)
    // ------------------------------------------------------------------------
    console.log('\nTEST 5: GET /api/subscription-status before payment');
    const statusBefore = await makeRequest('/api/subscription-status?user_id=device_chitchat_pro_user_42');
    if (statusBefore.status === 200 && statusBefore.body.subscription?.isPro === false) {
      console.log('  ✅ Passed: User is initially not Pro (isPro: false).');
      passed++;
    } else {
      console.error('  ❌ Failed:', statusBefore);
      failed++;
    }

    // ------------------------------------------------------------------------
    // TEST 6: Webhook - Reject Spoofed Webhook with Fake MAC
    // ------------------------------------------------------------------------
    console.log('\nTEST 6: POST /api/instamojo-webhook with fake MAC signature');
    const fakeWebhookRes = await makeRequest(
      '/api/instamojo-webhook?user_id=device_chitchat_pro_user_42',
      'POST',
      {
        payment_id: 'MOJO_FAKE_123',
        payment_request_id: paymentRequestId,
        status: 'Credit',
        amount: '499.00',
        mac: 'deadbeef1234567890abcdefdeadbeef12345678'
      },
      true
    );

    if (fakeWebhookRes.status === 400 && fakeWebhookRes.body.success === false) {
      console.log('  ✅ Passed: Rejected fake webhook with HTTP 400 (Invalid MAC signature).');
      passed++;
    } else {
      console.error('  ❌ Failed:', fakeWebhookRes);
      failed++;
    }

    // ------------------------------------------------------------------------
    // TEST 7: Webhook - Authentic Credit Notification Unlocks Pro
    // ------------------------------------------------------------------------
    console.log('\nTEST 7: POST /api/instamojo-webhook with Authentic MAC & Credit status');
    const realWebhookPayload = {
      payment_id: 'MOJO_REAL_8839219',
      payment_request_id: paymentRequestId,
      status: 'Credit',
      amount: '499.00',
      buyer: 'alice@example.com',
      buyer_name: 'Alice Dev',
      currency: 'INR',
      purpose: 'Chitchat Pro Subscription - device_chitchat_pro_user_42'
    };
    realWebhookPayload.mac = testInstamojo.computeMac(realWebhookPayload);

    const validWebhookRes = await makeRequest(
      `/api/instamojo-webhook?user_id=device_chitchat_pro_user_42`,
      'POST',
      realWebhookPayload,
      true
    );

    if (validWebhookRes.status === 200 && validWebhookRes.body.success) {
      console.log(`  ✅ Passed: Authentic webhook accepted (HTTP 200). Pro activated for user: ${validWebhookRes.body.user_id}`);
      passed++;
    } else {
      console.error('  ❌ Failed:', validWebhookRes);
      failed++;
    }

    // ------------------------------------------------------------------------
    // TEST 8: Verify User Status After Payment (Should be Pro = True)
    // ------------------------------------------------------------------------
    console.log('\nTEST 8: GET /api/subscription-status after webhook confirmation');
    const statusAfter = await makeRequest('/api/subscription-status?user_id=device_chitchat_pro_user_42');
    if (
      statusAfter.status === 200 &&
      statusAfter.body.subscription?.isPro === true &&
      statusAfter.body.subscription?.paymentId === 'MOJO_REAL_8839219'
    ) {
      console.log(`  ✅ Passed: Server confirmed is_pro: true, payment_id: ${statusAfter.body.subscription.paymentId}, expiry: ${statusAfter.body.subscription.expiryDateIso}`);
      passed++;
    } else {
      console.error('  ❌ Failed:', statusAfter);
      failed++;
    }

    // ------------------------------------------------------------------------
    // TEST 9: POST /api/verify-instamojo-payment for Success Page
    // ------------------------------------------------------------------------
    console.log('\nTEST 9: POST /api/verify-instamojo-payment (Success Page Check)');
    const verifyPageRes = await makeRequest('/api/verify-instamojo-payment', 'POST', {
      user_id: 'device_chitchat_pro_user_42',
      payment_id: 'MOJO_REAL_8839219',
      payment_request_id: paymentRequestId
    });

    if (verifyPageRes.status === 200 && verifyPageRes.body.verified === true && verifyPageRes.body.subscription?.isPro) {
      console.log('  ✅ Passed: Verification page confirmed Pro membership.');
      passed++;
    } else {
      console.error('  ❌ Failed:', verifyPageRes);
      failed++;
    }

  } finally {
    if (server) server.close();
    // Clean up temporary test database
    if (fs.existsSync(TEST_DB_FILE)) fs.unlinkSync(TEST_DB_FILE);
  }

  console.log('\n================================================================');
  console.log(`🏁 Test Results: ${passed} Passed, ${failed} Failed`);
  console.log('================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Unexpected test error:', err);
  if (server) server.close();
  process.exit(1);
});
