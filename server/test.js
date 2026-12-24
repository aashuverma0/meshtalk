const http = require('http');
const crypto = require('crypto');
const app = require('./index');

let server;
const PORT = 3456;
const BASE_URL = `http://localhost:${PORT}`;

function makeRequest(path, method = 'GET', data = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const postData = data ? JSON.stringify(data) : null;

    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method: method,
      headers: {
        'Content-Type': 'application/json',
        ...(postData ? { 'Content-Length': Buffer.byteLength(postData) } : {}),
      },
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          resolve({ status: res.statusCode, body: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, body: body });
        }
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function runTests() {
  console.log('🧪 Starting Razorpay Integration Backend Tests...\n');
  let passed = 0;
  let failed = 0;

  server = app.listen(PORT);

  try {
    // Test 1: Config endpoint
    console.log('Test 1: GET /api/config');
    const configRes = await makeRequest('/api/config');
    if (configRes.status === 200 && configRes.body.key_id === process.env.RAZORPAY_KEY_ID) {
      console.log('  ✅ Passed: Public Key ID returned correctly.');
      passed++;
    } else {
      console.error('  ❌ Failed:', configRes);
      failed++;
    }

    // Test 2: Create Order - Validation Failure (< 100 paise)
    console.log('\nTest 2: POST /api/create-order with amount < 100 paise');
    const invalidOrderRes = await makeRequest('/api/create-order', 'POST', { amount: 50 });
    if (invalidOrderRes.status === 400 && invalidOrderRes.body.success === false) {
      console.log('  ✅ Passed: Rejected amount < 100 paise with status 400.');
      passed++;
    } else {
      console.error('  ❌ Failed:', invalidOrderRes);
      failed++;
    }

    // Test 3: Create Order - Valid Order Creation
    console.log('\nTest 3: POST /api/create-order with valid amount (9900 paise = ₹99)');
    const createOrderRes = await makeRequest('/api/create-order', 'POST', {
      amount: 9900,
      currency: 'INR',
      receipt: 'test_rcpt_1001',
    });

    let orderId = '';
    if (createOrderRes.status === 200 && createOrderRes.body.order_id && createOrderRes.body.order_id.startsWith('order_')) {
      orderId = createOrderRes.body.order_id;
      console.log(`  ✅ Passed: Razorpay order created successfully (Order ID: ${orderId}).`);
      passed++;
    } else {
      console.error('  ❌ Failed:', createOrderRes);
      failed++;
    }

    // Test 4: Verify Payment - Missing Fields
    console.log('\nTest 4: POST /api/verify-payment with missing fields');
    const missingFieldsRes = await makeRequest('/api/verify-payment', 'POST', {
      razorpay_order_id: 'order_test_123',
    });
    if (missingFieldsRes.status === 400 && missingFieldsRes.body.success === false) {
      console.log('  ✅ Passed: Rejected missing fields with status 400.');
      passed++;
    } else {
      console.error('  ❌ Failed:', missingFieldsRes);
      failed++;
    }

    // Test 5: Verify Payment - Invalid Signature
    console.log('\nTest 5: POST /api/verify-payment with invalid signature');
    const invalidSigRes = await makeRequest('/api/verify-payment', 'POST', {
      razorpay_order_id: 'order_test_123',
      razorpay_payment_id: 'pay_test_456',
      razorpay_signature: 'invalid_tampered_signature_hex_code_1234567890abcdef',
    });
    if (invalidSigRes.status === 400 && invalidSigRes.body.success === false) {
      console.log('  ✅ Passed: Rejected invalid signature with status 400.');
      passed++;
    } else {
      console.error('  ❌ Failed:', invalidSigRes);
      failed++;
    }

    // Test 6: Verify Payment - Valid HMAC Signature
    console.log('\nTest 6: POST /api/verify-payment with valid cryptographic HMAC-SHA256 signature');
    const testOrderId = orderId || 'order_test_mock_12345';
    const testPaymentId = 'pay_test_mock_98765';
    const hmac = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
    hmac.update(`${testOrderId}|${testPaymentId}`);
    const validSignature = hmac.digest('hex');

    const validSigRes = await makeRequest('/api/verify-payment', 'POST', {
      razorpay_order_id: testOrderId,
      razorpay_payment_id: testPaymentId,
      razorpay_signature: validSignature,
    });

    if (validSigRes.status === 200 && validSigRes.body.success === true) {
      console.log('  ✅ Passed: Verified valid HMAC signature with status 200.');
      passed++;
    } else {
      console.error('  ❌ Failed:', validSigRes);
      failed++;
    }

    console.log(`\n========================================`);
    console.log(`Summary: ${passed} passed, ${failed} failed`);
    console.log(`========================================\n`);

    if (failed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error('Test execution error:', err);
    process.exit(1);
  } finally {
    server.close();
  }
}

runTests();
