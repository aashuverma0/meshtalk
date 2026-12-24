const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const crypto = require('crypto');
const Razorpay = require('razorpay');

// Load environment variables from .env (checks server/.env and root .env)
dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../website/.env') });

const { instamojo } = require('./instamojo_service');
const { db } = require('./subscriptions_db');

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_URL = (process.env.BASE_URL || 'https://chitchatpro.buzz').replace(/\/+$/, '');

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Helper to initialize Razorpay instance
function getRazorpayInstance() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    throw new Error('Razorpay credentials are missing in environment variables.');
  }

  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
}

/**
 * Public configuration endpoint (Returns public KEY_ID only, never KEY_SECRET)
 */
app.get('/api/config', (req, res) => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  if (!keyId) {
    return res.status(500).json({
      success: false,
      error: 'RAZORPAY_KEY_ID is not configured on the server.',
    });
  }
  return res.status(200).json({
    key_id: keyId,
  });
});

/**
 * STEP 1: BACKEND - Create Order
 * POST /api/create-order
 * Body: { amount (in paise), currency (optional, default 'INR'), receipt (optional) }
 * Returns: { order_id, amount, currency }
 */
app.post('/api/create-order', async (req, res) => {
  try {
    const rawAmount = req.body.amount;
    const amount = Number.parseInt(rawAmount, 10);
    const currency = (req.body.currency || 'INR').toUpperCase();
    const receipt = req.body.receipt || `rcpt_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const notes = req.body.notes || {};

    // Validate minimum amount (100 paise = ₹1.00)
    if (Number.isNaN(amount) || amount < 100) {
      return res.status(400).json({
        success: false,
        error: 'Validation Error: amount is required and must be at least 100 paise (₹1.00).',
      });
    }

    const razorpay = getRazorpayInstance();

    const orderOptions = {
      amount,
      currency,
      receipt,
      notes,
    };

    const order = await razorpay.orders.create(orderOptions);

    return res.status(200).json({
      success: true,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      receipt: order.receipt,
      key_id: process.env.RAZORPAY_KEY_ID,
    });
  } catch (error) {
    console.error('Error creating Razorpay order:', error);

    // Authentication failure check
    if (error.statusCode === 401 || (error.error && error.error.code === 'BAD_REQUEST_ERROR' && error.error.description?.toLowerCase().includes('auth'))) {
      return res.status(401).json({
        success: false,
        error: 'Razorpay authentication failed. Check your RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.',
      });
    }

    const statusCode = error.statusCode || 500;
    const errorMessage = error.error ? error.error.description || error.error.message : error.message || 'Internal Server Error while creating order';

    return res.status(statusCode).json({
      success: false,
      error: errorMessage,
    });
  }
});

/**
 * STEP 3: BACKEND - Verify Signature
 * POST /api/verify-payment
 * Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
 * Algorithm: HMAC-SHA256(order_id + "|" + payment_id, KEY_SECRET)
 */
app.post('/api/verify-payment', (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    // Validate required fields
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        error: 'Missing required parameters: razorpay_order_id, razorpay_payment_id, and razorpay_signature are all required.',
      });
    }

    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      return res.status(500).json({
        success: false,
        error: 'Server configuration error: RAZORPAY_KEY_SECRET is missing.',
      });
    }

    // Generate expected HMAC-SHA256 signature
    const hmac = crypto.createHmac('sha256', keySecret);
    hmac.update(`${razorpay_order_id}|${razorpay_payment_id}`);
    const expectedSignature = hmac.digest('hex');

    // Timing-safe comparison to prevent timing attacks
    const expectedBuffer = Buffer.from(expectedSignature, 'utf-8');
    const receivedBuffer = Buffer.from(razorpay_signature, 'utf-8');

    let isValid = false;
    if (expectedBuffer.length === receivedBuffer.length) {
      isValid = crypto.timingSafeEqual(expectedBuffer, receivedBuffer);
    }

    if (isValid) {
      return res.status(200).json({
        success: true,
        message: 'Payment verified successfully.',
        order_id: razorpay_order_id,
        payment_id: razorpay_payment_id,
      });
    } else {
      return res.status(400).json({
        success: false,
        error: 'Invalid payment signature. Verification failed.',
      });
    }
  } catch (error) {
    console.error('Error verifying payment signature:', error);
    return res.status(500).json({
      success: false,
      error: error.message || 'Internal Server Error while verifying payment.',
    });
  }
});

// ============================================================================
// 💳 INSTAMOJO PAYMENT GATEWAY & SUBSCRIPTION API ROUTES
// ============================================================================

/**
 * Public configuration endpoint for Instamojo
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

    const order = await instamojo.createPaymentRequest({
      purpose: `Chitchat Pro Subscription - ${userId}`,
      amount,
      buyerName,
      email,
      phone,
      redirectUrl,
      webhookUrl
    });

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
 * Verifies HMAC-SHA1 MAC signature using INSTAMOJO_SALT.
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

    const isCredit = status && status.toLowerCase() === 'credit';

    if (isCredit) {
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

    let sub = await db.getUserSubscription(userId);
    if (sub && sub.isPro) {
      return res.status(200).json({
        success: true,
        verified: true,
        subscription: sub
      });
    }

    if (instamojo.hasCredentials() && (payment_request_id || payment_id)) {
      try {
        const details = await instamojo.getPaymentDetails({
          paymentRequestId: payment_request_id,
          paymentId: payment_id
        });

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

// Health check route
app.get('/api/health', (req, res) => {

  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    razorpay_key_configured: Boolean(process.env.RAZORPAY_KEY_ID),
  });
});

// Export app for testing and server startup
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`🚀 MeshTalk Razorpay Server listening on http://localhost:${PORT}`);
    console.log(`💳 Razorpay Key ID: ${process.env.RAZORPAY_KEY_ID || 'Not set'}`);
  });
}

module.exports = app;
