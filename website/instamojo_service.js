/**
 * Instamojo Payment Gateway Service
 * 
 * Handles:
 * 1. Instamojo Payment Request Creation (v1.1 / v2 compatible)
 * 2. HMAC-SHA1 MAC Signature Verification for Webhook payloads
 * 3. Server-to-server payment status verification fallback
 */

const crypto = require('crypto');

class InstamojoService {
  constructor(options = {}) {
    this.apiKey = options.apiKey || process.env.INSTAMOJO_API_KEY;
    this.authToken = options.authToken || process.env.INSTAMOJO_AUTH_TOKEN;
    this.salt = options.salt || process.env.INSTAMOJO_SALT;
    this.endpoint = options.endpoint || process.env.INSTAMOJO_ENDPOINT || 'https://www.instamojo.com/api/1.1';
    
    // Normalize endpoint (strip trailing slash)
    this.endpoint = this.endpoint.replace(/\/+$/, '');
  }

  /**
   * Validates that required credentials are configured
   */
  hasCredentials() {
    return Boolean(this.apiKey && this.authToken && this.salt);
  }

  /**
   * Helper to build request headers
   */
  _getHeaders() {
    if (!this.apiKey || !this.authToken) {
      throw new Error('Instamojo credentials missing: INSTAMOJO_API_KEY and INSTAMOJO_AUTH_TOKEN are required.');
    }

    return {
      'X-Api-Key': this.apiKey,
      'X-Auth-Token': this.authToken,
      'Accept': 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded'
    };
  }

  /**
   * Creates an Instamojo Payment Request
   * 
   * @param {Object} params
   * @param {string} params.purpose - Transaction description (e.g. "Chitchat Pro Subscription")
   * @param {number|string} params.amount - Amount in INR (e.g. 99, 499)
   * @param {string} [params.buyerName] - Buyer's display name
   * @param {string} [params.email] - Buyer's email
   * @param {string} [params.phone] - Buyer's phone
   * @param {string} params.redirectUrl - Web return redirect URL
   * @param {string} params.webhookUrl - Secure webhook endpoint URL
   * @returns {Promise<{ id: string, longurl: string, status: string, amount: string }>}
   */
  async createPaymentRequest({
    purpose,
    amount,
    buyerName = '',
    email = '',
    phone = '',
    redirectUrl,
    webhookUrl
  }) {
    if (!purpose) throw new Error('Missing purpose parameter');
    if (!amount || Number(amount) < 9) throw new Error('Amount must be at least ₹9.00');
    if (!redirectUrl) throw new Error('Missing redirectUrl parameter');
    if (!webhookUrl) throw new Error('Missing webhookUrl parameter');

    const formattedAmount = Number(amount).toFixed(2);
    const form = new URLSearchParams();
    form.append('purpose', purpose);
    form.append('amount', formattedAmount);
    form.append('redirect_url', redirectUrl);
    form.append('webhook', webhookUrl);
    form.append('send_email', 'False');
    form.append('send_sms', 'False');
    form.append('allow_repeated_payments', 'False');

    if (buyerName && buyerName.trim()) {
      form.append('buyer_name', buyerName.trim());
    }
    if (email && email.trim()) {
      form.append('email', email.trim());
    }
    if (phone && phone.trim()) {
      form.append('phone', phone.trim());
    }

    const url = `${this.endpoint}/payment-requests/`;

    const response = await fetch(url, {
      method: 'POST',
      headers: this._getHeaders(),
      body: form.toString()
    });

    const responseData = await response.json();

    if (!response.ok || !responseData.success) {
      const errorDetail = responseData.message || JSON.stringify(responseData);
      throw new Error(`Instamojo Payment Request Creation Failed (${response.status}): ${errorDetail}`);
    }

    const pr = responseData.payment_request;
    return {
      id: pr.id,
      longurl: pr.longurl,
      status: pr.status,
      amount: pr.amount,
      purpose: pr.purpose,
      createdAt: pr.created_at
    };
  }

  /**
   * Computes the HMAC-SHA1 Message Authentication Code (MAC) for a payload
   * using the private Instamojo SALT.
   * 
   * Algorithm:
   * 1. Remove 'mac' field from payload.
   * 2. Sort all remaining keys alphabetically (case-insensitive ASCII order).
   * 3. Join all values using the pipe character '|'.
   * 4. Hash the resulting string with HMAC-SHA1 using the salt.
   * 
   * @param {Object} payload - Webhook POST data object
   * @param {string} [saltOverride] - Optional custom salt
   * @returns {string} Calculated hex MAC
   */
  computeMac(payload, saltOverride = null) {
    const salt = saltOverride || this.salt;
    if (!salt) {
      throw new Error('INSTAMOJO_SALT is required to compute MAC.');
    }

    // 1. Exclude 'mac' key
    const keys = Object.keys(payload).filter(key => key.toLowerCase() !== 'mac');

    // 2. Sort keys alphabetically
    keys.sort();

    // 3. Concatenate all values separated by '|'
    const message = keys.map(key => String(payload[key] ?? '')).join('|');

    // 4. Compute HMAC-SHA1
    const hmac = crypto.createHmac('sha1', salt);
    hmac.update(message);
    return hmac.digest('hex');
  }

  /**
   * Verifies an incoming webhook payload's MAC signature against the private SALT.
   * Uses timing-safe string comparison to protect against timing attacks.
   * 
   * @param {Object} payload - The webhook body object
   * @returns {boolean} True if signature is authentic, false otherwise
   */
  verifyWebhookSignature(payload) {
    if (!payload || typeof payload !== 'object') {
      return false;
    }

    const receivedMac = payload.mac;
    if (!receivedMac || typeof receivedMac !== 'string') {
      return false;
    }

    try {
      const expectedMac = this.computeMac(payload);

      const receivedBuffer = Buffer.from(receivedMac.toLowerCase(), 'utf-8');
      const expectedBuffer = Buffer.from(expectedMac.toLowerCase(), 'utf-8');

      if (receivedBuffer.length !== expectedBuffer.length) {
        return false;
      }

      return crypto.timingSafeEqual(receivedBuffer, expectedBuffer);
    } catch (err) {
      console.error('[InstamojoService] MAC verification error:', err.message);
      return false;
    }
  }

  /**
   * Queries Instamojo server directly to verify payment status
   * (Fallback verification when user lands on success page before webhook finishes)
   * 
   * @param {Object} params
   * @param {string} params.paymentRequestId
   * @param {string} params.paymentId
   */
  async getPaymentDetails({ paymentRequestId, paymentId }) {
    if (!paymentRequestId && !paymentId) {
      throw new Error('paymentRequestId or paymentId is required');
    }

    let url;
    if (paymentRequestId && paymentId) {
      url = `${this.endpoint}/payment-requests/${paymentRequestId}/${paymentId}/`;
    } else if (paymentRequestId) {
      url = `${this.endpoint}/payment-requests/${paymentRequestId}/`;
    } else {
      url = `${this.endpoint}/payments/${paymentId}/`;
    }

    const response = await fetch(url, {
      method: 'GET',
      headers: this._getHeaders()
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(`Failed to fetch payment details from Instamojo (${response.status}): ${JSON.stringify(data)}`);
    }

    return data;
  }
}

// Export singleton & class
const instamojo = new InstamojoService();
module.exports = { InstamojoService, instamojo };
