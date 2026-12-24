import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:startapp_sdk/startapp.dart';

import '../subscription_service.dart';

/// Centralized manager for Start.io (StartApp) SDK in ChitChat.
///
/// Features:
/// - Official App ID: 208132828.
/// - Safe initialization with graceful offline error handling.
/// - Automatic test ads enablement in debug mode to protect publisher account.
/// - Preloading and lifecycle management for Interstitial Ads.
/// - Automatic suppression of all ads for ChitChat PRO subscribers.
/// - Claymorphism-compatible, responsive bottom banner ad widget.
class StartAppService {
  static final StartAppService instance = StartAppService._();
  StartAppService._();

  /// Official Start.io App ID provided by user
  static const String appId = '208132828';

  final StartAppSdk _sdk = StartAppSdk();
  StartAppInterstitialAd? _interstitialAd;
  bool _initialized = false;
  DateTime? _lastAdShownTime;

  /// Minimum duration between consecutive interstitial ads (prevents spamming users)
  static const Duration _minIntervalBetweenInterstitials = Duration(seconds: 30);

  bool get isInitialized => _initialized;
  bool get hasInterstitialLoaded => _interstitialAd != null;

  /// Initialize Start.io SDK
  Future<void> init() async {
    if (_initialized) return;

    try {
      if (kDebugMode) {
        await _sdk.setTestAdsEnabled(true);
        debugPrint('[StartApp] Test ads enabled for debug build.');
      }

      _initialized = true;
      debugPrint('[StartApp] SDK initialized successfully with App ID: $appId');

      // Preload the first interstitial ad if user is not PRO
      if (!subscriptions.isPro) {
        unawaited(loadInterstitialAd());
      }
    } catch (e) {
      debugPrint('[StartApp] Initialization warning: $e');
    }
  }

  Completer<StartAppInterstitialAd?>? _loadCompleter;

  /// Preload an interstitial ad in background and return the ad when ready
  Future<StartAppInterstitialAd?> loadInterstitialAd() async {
    if (subscriptions.isPro) return null;
    if (_interstitialAd != null) return _interstitialAd;
    if (_loadCompleter != null) return _loadCompleter!.future;

    final completer = Completer<StartAppInterstitialAd?>();
    _loadCompleter = completer;

    try {
      debugPrint('[StartApp] Loading interstitial ad...');
      final ad = await _sdk.loadInterstitialAd(
        mode: StartAppInterstitialAdMode.automatic,
        onAdDisplayed: () {
          debugPrint('[StartApp] Interstitial ad displayed.');
          _lastAdShownTime = DateTime.now();
        },
        onAdHidden: () {
          debugPrint('[StartApp] Interstitial ad closed by user.');
          _interstitialAd = null;
          // Preload next interstitial in background
          unawaited(loadInterstitialAd());
        },
        onAdNotDisplayed: () {
          debugPrint('[StartApp] Interstitial ad could not be displayed.');
          _interstitialAd = null;
          unawaited(loadInterstitialAd());
        },
      );

      _interstitialAd = ad;
      debugPrint('[StartApp] Interstitial ad loaded and ready.');
      completer.complete(ad);
      return ad;
    } catch (e) {
      debugPrint('[StartApp] Interstitial load failed: $e');
      _interstitialAd = null;
      completer.complete(null);
      return null;
    } finally {
      _loadCompleter = null;
    }
  }

  /// Show the preloaded interstitial ad.
  ///
  /// Set [force] to `true` during testing to bypass the 30-second frequency limit.
  /// Returns `true` if ad was shown, `false` otherwise.
  /// Always calls [onDismissed] even if ad fails or is skipped (e.g. for PRO users).
  Future<bool> showInterstitialAd({bool force = false, VoidCallback? onDismissed}) async {
    // 1. Pro users see no ads
    if (subscriptions.isPro) {
      onDismissed?.call();
      return false;
    }

    // 2. Frequency capping check (bypassed if force == true)
    if (!force && _lastAdShownTime != null) {
      final elapsed = DateTime.now().difference(_lastAdShownTime!);
      if (elapsed < _minIntervalBetweenInterstitials) {
        debugPrint('[StartApp] Interstitial skipped: frequency limit (${elapsed.inSeconds}s < ${_minIntervalBetweenInterstitials.inSeconds}s)');
        onDismissed?.call();
        return false;
      }
    }

    // 3. If not yet loaded or forced, wait for load to complete
    var ad = _interstitialAd;
    ad ??= await loadInterstitialAd();

    // 4. Show ad if ready
    if (ad != null) {
      try {
        _interstitialAd = null;
        final shown = await ad.show();
        debugPrint('[StartApp] Interstitial ad show result: $shown');
        onDismissed?.call();
        // Trigger background preload for next time
        unawaited(loadInterstitialAd());
        return shown;
      } catch (e) {
        debugPrint('[StartApp] Error showing interstitial ad: $e');
        onDismissed?.call();
        unawaited(loadInterstitialAd());
        return false;
      }
    } else {
      debugPrint('[StartApp] Interstitial ad not available.');
      onDismissed?.call();
      return false;
    }
  }

  int _messagesSinceLastAd = 0;
  static const int _messageAdThreshold = 4;

  /// Call when a message is sent. Automatically triggers an interstitial ad
  /// every [_messageAdThreshold] messages (respecting the 30-second frequency cap).
  void onMessageSent() {
    if (subscriptions.isPro) return;
    _messagesSinceLastAd++;
    if (_messagesSinceLastAd >= _messageAdThreshold) {
      _messagesSinceLastAd = 0;
      unawaited(showInterstitialAd());
    }
  }

  /// Call on natural navigation transitions (e.g. leaving chat or switching tabs).
  void onNavigationTransition() {
    if (subscriptions.isPro) return;
    unawaited(showInterstitialAd());
  }
}

/// A responsive, claymorphism-compatible Start.io (StartApp) Banner Ad widget.
///
/// Automatically hides itself if:
/// 1. User is subscribed to ChitChat PRO.
/// 2. Device is offline and ad fails to load.
/// 3. Ad has not loaded yet.
class StartAppBottomBanner extends StatefulWidget {
  const StartAppBottomBanner({super.key});

  @override
  State<StartAppBottomBanner> createState() => _StartAppBottomBannerState();
}

class _StartAppBottomBannerState extends State<StartAppBottomBanner> {
  final StartAppSdk _sdk = StartAppSdk();
  StartAppBannerAd? _bannerAd;
  bool _isLoading = false;

  @override
  void initState() {
    super.initState();
    subscriptions.addListener(_onSubChanged);
    _loadBanner();
  }

  @override
  void dispose() {
    subscriptions.removeListener(_onSubChanged);
    super.dispose();
  }

  void _onSubChanged() {
    if (subscriptions.isPro && mounted) {
      setState(() {
        _bannerAd = null;
      });
    }
  }

  Future<void> _loadBanner() async {
    if (subscriptions.isPro) return;
    if (_isLoading) return;
    _isLoading = true;

    try {
      final ad = await _sdk.loadBannerAd(
        StartAppBannerType.BANNER,
        onAdImpression: () {
          debugPrint('[StartApp] Banner impression recorded.');
        },
        onAdClicked: () {
          debugPrint('[StartApp] Banner clicked.');
        },
      );

      if (mounted) {
        setState(() {
          _bannerAd = ad;
          _isLoading = false;
        });
      }
    } catch (error) {
      debugPrint('[StartApp] Banner load error: $error');
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (subscriptions.isPro || _bannerAd == null) {
      return const SizedBox.shrink();
    }

    return SafeArea(
      top: false,
      child: Container(
        height: 50,
        alignment: Alignment.center,
        child: StartAppBanner(_bannerAd!),
      ),
    );
  }
}
