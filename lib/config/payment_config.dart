library;

/// ============================================================================
/// 💳 CHITCHAT SECURE PAYMENT CONFIGURATION
/// ============================================================================
/// 100% white-labeled: Gateway details operate completely in the background.
/// No gateway names are displayed to end-users in the UI.
///
/// ⬇️ WHERE TO CONFIGURE YOUR KEYS & LINKS ⬇️
///
/// [OPTION 1 - RECOMMENDED: Direct Smart Payment Links (No Server Needed)]
/// 1. Create a Payment Link in your Instamojo dashboard:
///    - Monthly plan: ₹99
///    - Annual plan: ₹499
/// 2. Set Redirect URL in dashboard to: https://chitchatpro.buzz/payment-success
/// 3. Paste the links in `directMonthlyLink` and `directAnnualLink` below.
///
/// [OPTION 2 - Native Android SDK with Backend Order Generation]
/// 1. Create your backend order endpoint (e.g. Cloudflare Worker or Node server).
/// 2. In your backend, call Instamojo:
///    POST https://api.instamojo.com/v2/gateway/orders/
///    Headers: { 'X-Api-Key': 'YOUR_KEY', 'X-Auth-Token': 'YOUR_TOKEN' }
/// 3. Set `backendCreateOrderUrl` below.
///
/// ============================================================================

class PaymentConfig {
  /// Base website payment bridge URL
  static const String baseWebsitePayUrl = String.fromEnvironment(
    'PAYMENT_BRIDGE_URL',
    defaultValue: 'https://chitchatpro.buzz/pay',
  );

  /// ⬇️ PASTE YOUR INSTAMOJO DIRECT PAYMENT LINKS HERE ⬇️
  static const String directMonthlyLink = String.fromEnvironment(
    'MONTHLY_PAYMENT_LINK',
    defaultValue: 'https://dazto006.mojo.page/pro-plan-subscription-chitchat-pro',
  );

  static const String directAnnualLink = String.fromEnvironment(
    'ANNUAL_PAYMENT_LINK',
    defaultValue: 'https://dazto006.mojo.page/pro-plan-subscription-chitchat-pro',
  );

  /// Native SDK Environment: 'production' or 'test'
  static const String sdkEnvironment = String.fromEnvironment(
    'INSTAMOJO_ENV',
    defaultValue: 'production',
  );

  /// Backend endpoint to generate Gateway Order IDs for native SDK
  static const String backendCreateOrderUrl = String.fromEnvironment(
    'ORDER_CREATE_URL',
    defaultValue: 'https://chitchatpro.buzz/api/create-order',
  );

  /// Merchant display name
  static const String merchantName = 'ChitChat PRO';

  /// Subscription Prices in INR
  static const int monthlyPriceInr = 99;
  static const int annualPriceInr = 499;
  static const int lifetimePriceInr = 999;

  /// Currency code
  static const String currency = 'INR';

  /// Support contact information
  static const String supportEmail = 'aashuveo3@gmail.com';
  static const String supportPhone = '+91 7610262658';

  /// Base API URL for backend verification & status synchronization
  static const String baseApiUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://chitchatpro.buzz',
  );

  /// Endpoint to verify and fetch user subscription status
  static String getSubscriptionStatusUrl(String userId) =>
      '$baseApiUrl/api/subscription-status?user_id=${Uri.encodeComponent(userId)}';

  /// Whether to directly open Instamojo Gateway Link (true) or intermediate website checkout (false)
  static const bool openDirectGateway = true;

  /// Helper to get the payment URL with device/user ID and selected plan
  static Uri getPaymentUrl({required String userId, String plan = 'monthly'}) {
    final isAnnual = plan.toLowerCase() == 'annual';
    if (openDirectGateway) {
      final gatewayLink = isAnnual ? directAnnualLink : directMonthlyLink;
      return Uri.parse(gatewayLink);
    }
    final cleanPlan = isAnnual ? 'annual' : 'pro';
    return Uri.parse(
      '$baseWebsitePayUrl?user_id=${Uri.encodeComponent(userId)}&plan=$cleanPlan',
    );
  }
}

