/**
 * ChitChat Subscriptions Database Service
 * 
 * Provides storage and lookup for:
 * 1. Pending Instamojo orders (mapped by payment_request_id)
 * 2. Active Pro subscriptions (mapped by user_id)
 * 3. Payment transaction audit log
 * 
 * Includes persistent file storage out of the box with atomic write guarantees,
 * plus clear inline comments on how to plug in PostgreSQL, MongoDB, Prisma, or Supabase.
 */

const fs = require('fs');
const path = require('path');

const DB_FILE = path.resolve(__dirname, 'subscriptions.json');

class SubscriptionsDB {
  constructor(filePath = DB_FILE) {
    this.filePath = filePath;
    this.data = {
      orders: {},       // payment_request_id -> order details
      subscriptions: {},// user_id -> subscription details
      transactions: []  // audit log of all completed/failed webhook events
    };
    this._load();
  }

  /**
   * Loads persisted data from disk if file exists
   */
  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        this.data = {
          orders: parsed.orders || {},
          subscriptions: parsed.subscriptions || {},
          transactions: parsed.transactions || []
        };
      }
    } catch (err) {
      console.warn('[SubscriptionsDB] Warning loading data file, initializing empty state:', err.message);
    }
  }

  /**
   * Persists current state atomically using a temporary file rename
   */
  _save() {
    try {
      const tempPath = `${this.filePath}.tmp.${Date.now()}`;
      fs.writeFileSync(tempPath, JSON.stringify(this.data, null, 2), 'utf-8');
      fs.renameSync(tempPath, this.filePath);
    } catch (err) {
      console.error('[SubscriptionsDB] Error saving data file:', err);
    }
  }

  /**
   * Records a newly generated payment request order
   * 
   * =========================================================================
   * 🔌 SQL / POSTGRESQL / PRISMA PLUG-IN EXAMPLE:
   * await prisma.orders.create({
   *   data: { payment_request_id, user_id, plan, amount, status: 'pending' }
   * });
   * =========================================================================
   */
  async createPendingOrder({ paymentRequestId, userId, plan = 'monthly', amount = 99, buyerName = '', buyerEmail = '', metadata = {} }) {
    const order = {
      paymentRequestId,
      userId,
      plan,
      amount: Number(amount),
      buyerName,
      buyerEmail,
      metadata,
      status: 'pending',
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    this.data.orders[paymentRequestId] = order;
    this._save();
    return order;
  }

  /**
   * Retrieves an order by Instamojo payment_request_id
   */
  async getOrderByRequestId(paymentRequestId) {
    return this.data.orders[paymentRequestId] || null;
  }

  /**
   * Activates or extends Pro membership for a user upon verified payment
   * 
   * =========================================================================
   * 🔌 SUPABASE / POSTGRESQL / MONGODB PLUG-IN EXAMPLE:
   * await supabase.from('users').upsert({
   *   id: userId,
   *   is_pro: true,
   *   pro_since: new Date(),
   *   pro_expiry: new Date(Date.now() + durationMs),
   *   payment_id: paymentId,
   *   plan: plan
   * });
   * =========================================================================
   */
  async markUserPro({ userId, paymentId, paymentRequestId, plan = 'monthly', amount = 99, buyerEmail = '', rawPayload = {} }) {
    // 30 days for monthly, 365 days for annual
    const durationDays = plan === 'annual' ? 365 : 30;
    const now = Date.now();
    const durationMs = durationDays * 24 * 60 * 60 * 1000;

    // Check if user already has an active Pro subscription that can be extended
    const existing = this.data.subscriptions[userId];
    let expiryTimestamp = now + durationMs;
    if (existing && existing.isPro && existing.expiryDate && existing.expiryDate > now) {
      // Extend existing subscription
      expiryTimestamp = existing.expiryDate + durationMs;
    }

    const subscription = {
      userId,
      isPro: true,
      plan,
      amount: Number(amount),
      paymentId,
      paymentRequestId,
      proSince: existing?.proSince || now,
      expiryDate: expiryTimestamp,
      expiryDateIso: new Date(expiryTimestamp).toISOString(),
      buyerEmail: buyerEmail || existing?.buyerEmail || '',
      status: 'Credit',
      updatedAt: now
    };

    // Update subscription record
    this.data.subscriptions[userId] = subscription;

    // Update order status if order exists
    if (paymentRequestId && this.data.orders[paymentRequestId]) {
      this.data.orders[paymentRequestId].status = 'Credit';
      this.data.orders[paymentRequestId].paymentId = paymentId;
      this.data.orders[paymentRequestId].updatedAt = now;
    }

    // Append to audit log
    this.data.transactions.push({
      event: 'payment_success',
      userId,
      paymentId,
      paymentRequestId,
      amount,
      plan,
      timestamp: now,
      raw: rawPayload
    });

    this._save();
    return subscription;
  }

  /**
   * Records a failed, refunded, or cancelled payment
   */
  async recordPaymentFailure({ paymentRequestId, paymentId, status = 'Failed', reason = '', rawPayload = {} }) {
    const now = Date.now();
    if (paymentRequestId && this.data.orders[paymentRequestId]) {
      this.data.orders[paymentRequestId].status = status;
      this.data.orders[paymentRequestId].failureReason = reason;
      this.data.orders[paymentRequestId].updatedAt = now;
    }

    this.data.transactions.push({
      event: 'payment_failure',
      paymentRequestId,
      paymentId,
      status,
      reason,
      timestamp: now,
      raw: rawPayload
    });

    this._save();
  }

  /**
   * Retrieves current verified subscription status for a user
   * Automatically validates expiry date against current time
   */
  async getUserSubscription(userId) {
    if (!userId) return null;

    const sub = this.data.subscriptions[userId];
    if (!sub) {
      return {
        userId,
        isPro: false,
        status: 'inactive'
      };
    }

    const now = Date.now();
    const isExpired = sub.expiryDate ? now > sub.expiryDate : false;

    if (isExpired && sub.isPro) {
      sub.isPro = false;
      sub.status = 'expired';
      this._save();
    }

    return {
      userId: sub.userId,
      isPro: sub.isPro,
      plan: sub.plan,
      paymentId: sub.paymentId,
      proSince: sub.proSince,
      expiryDate: sub.expiryDate,
      expiryDateIso: sub.expiryDateIso,
      status: sub.status
    };
  }

  /**
   * Helper to inspect all active subscriptions (admin / debugging)
   */
  async getAllSubscriptions() {
    return this.data.subscriptions;
  }
}

// Export singleton instance
const db = new SubscriptionsDB();
module.exports = { SubscriptionsDB, db };
