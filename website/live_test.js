/**
 * Live Instamojo Direct REST API Diagnostic & Test Runner
 */

const dotenv = require('dotenv');
const path = require('path');
dotenv.config({ path: path.resolve(__dirname, '.env') });

const { instamojo } = require('./instamojo_service');

async function runLiveDiagnostics() {
  console.log('================================================================');
  console.log('🔍 INSTAMOJO DIRECT REST API LIVE DIAGNOSTIC TEST');
  console.log('================================================================\n');

  console.log('1. Checking Environment Variables:');
  console.log('   - Endpoint:   ', process.env.INSTAMOJO_ENDPOINT || '(default)');
  console.log('   - API Key:    ', process.env.INSTAMOJO_API_KEY ? `${process.env.INSTAMOJO_API_KEY.slice(0, 8)}... (${process.env.INSTAMOJO_API_KEY.length} chars)` : 'MISSING');
  console.log('   - Auth Token: ', process.env.INSTAMOJO_AUTH_TOKEN ? `${process.env.INSTAMOJO_AUTH_TOKEN.slice(0, 8)}... (${process.env.INSTAMOJO_AUTH_TOKEN.length} chars)` : 'MISSING');
  console.log('   - Salt:       ', process.env.INSTAMOJO_SALT ? `${process.env.INSTAMOJO_SALT.slice(0, 8)}... (${process.env.INSTAMOJO_SALT.length} chars)` : 'MISSING');

  // Check duplicate key issue
  if (process.env.INSTAMOJO_API_KEY && process.env.INSTAMOJO_AUTH_TOKEN && process.env.INSTAMOJO_API_KEY === process.env.INSTAMOJO_AUTH_TOKEN) {
    console.log('\n⚠️  KEY DETECTED AS DUPLICATE:');
    console.log('   INSTAMOJO_API_KEY and INSTAMOJO_AUTH_TOKEN have identical values!');
    console.log('   In Instamojo Direct REST API, "Private API Key" and "Private Auth Token" are TWO DIFFERENT strings.');
  }

  console.log('\n2. Testing Live HTTP Connection to Instamojo REST Gateway:');
  const endpoint = (process.env.INSTAMOJO_ENDPOINT || 'https://www.instamojo.com/api/1.1').replace(/\/+$/, '');
  const url = `${endpoint}/payment-requests/`;
  console.log(`   POST ${url}`);

  const form = new URLSearchParams({
    purpose: 'Chitchat Pro Subscription - live_test',
    amount: '99.00',
    buyer_name: 'Chitchat Test',
    email: 'test@chitchatpro.buzz',
    redirect_url: 'https://chitchatpro.buzz/payment-success',
    webhook: 'https://chitchatpro.buzz/api/instamojo-webhook',
    send_email: 'False',
    send_sms: 'False',
    allow_repeated_payments: 'False'
  });

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'X-Api-Key': process.env.INSTAMOJO_API_KEY,
        'X-Auth-Token': process.env.INSTAMOJO_AUTH_TOKEN,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json'
      },
      body: form.toString()
    });

    console.log(`   HTTP Response Status: ${response.status} ${response.statusText}`);
    const data = await response.json();
    console.log('   Gateway Response Body:');
    console.log(JSON.stringify(data, null, 4));

    if (response.ok && data.success) {
      console.log('\n✅ DIRECT REST API TEST SUCCESSFUL!');
      console.log(`   Payment URL generated: ${data.payment_request?.longurl}`);
      console.log(`   Payment Request ID:    ${data.payment_request?.id}`);
    } else {
      console.log('\n❌ DIRECT REST API AUTHENTICATION FAILED');
      console.log(`   Reason: ${data.message || JSON.stringify(data)}`);
    }
  } catch (err) {
    console.error(`\n❌ Network Connection Error: ${err.message}`);
  }

  console.log('\n3. Testing Local Webhook HMAC-SHA1 Verification Engine:');
  const testPayload = {
    payment_id: 'MOJO_LIVE_TEST_1001',
    status: 'Credit',
    amount: '99.00',
    buyer: 'test@chitchatpro.buzz',
    currency: 'INR'
  };
  const mac = instamojo.computeMac(testPayload);
  const isMacValid = instamojo.verifyWebhookSignature({ ...testPayload, mac });
  console.log(`   HMAC-SHA1 Generated: ${mac}`);
  console.log(`   Verification Match:  ${isMacValid ? '✅ VALID (Timing-Safe Match)' : '❌ INVALID'}`);
}

runLiveDiagnostics();
