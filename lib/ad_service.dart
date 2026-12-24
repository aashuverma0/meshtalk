import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:google_mobile_ads/google_mobile_ads.dart';

import 'subscription_service.dart';

/// Centralized manager for Google AdMob in ChitChat.
///
/// Features:
/// - Handles initialization with error resilience.
/// - Uses official App ID: ca-app-pub-9136501192089035~2583674539
/// - Uses official Ad Unit ID: ca-app-pub-9136501192089035/8055493067
/// - Uses standard Google Test Ad Unit in debug mode to protect your AdMob account from invalid traffic strikes.
/// - Automatically suppresses ads when user unlocks ChitChat PRO.
/// - Gracefully collapses without UI disruption if device is offline (zero-internet mesh mode).
class AdService {
  static final AdService instance = AdService._();
  AdService._();

  /// Official production AdMob Ad Unit ID provided by user
  static const String bannerAdUnitId = 'ca-app-pub-9136501192089035/8055493067';

  /// Standard Google Test Banner Unit ID (avoids AdMob account bans during local debugging)
  static const String testBannerAdUnitId = 'ca-app-pub-3940256099942544/6300978111';

  static String get effectiveBannerAdUnitId {
    if (kDebugMode) {
      return testBannerAdUnitId;
    }
    return bannerAdUnitId;
  }

  bool _initialized = false;
  bool get isInitialized => _initialized;

  Future<void> init() async {
    if (_initialized) return;
    try {
      await MobileAds.instance.initialize();
      _initialized = true;
      debugPrint('AdMob initialized successfully');
    } catch (e) {
      debugPrint('AdMob initialization error: $e');
    }
  }
}

/// A responsive, claymorphism-compatible Banner Ad widget.
///
/// Disappears completely with zero height if:
/// 1. User has ChitChat PRO active.
/// 2. Device is offline and ad fails to load.
/// 3. Ad has not loaded yet.
class ChitChatBannerAd extends StatefulWidget {
  const ChitChatBannerAd({super.key});

  @override
  State<ChitChatBannerAd> createState() => _ChitChatBannerAdState();
}

class _ChitChatBannerAdState extends State<ChitChatBannerAd> {
  BannerAd? _bannerAd;
  bool _isLoaded = false;

  @override
  void initState() {
    super.initState();
    _initAndLoad();
  }

  void _initAndLoad() {
    if (subscriptions.isPro) return;

    _bannerAd = BannerAd(
      adUnitId: AdService.effectiveBannerAdUnitId,
      size: AdSize.banner,
      request: const AdRequest(),
      listener: BannerAdListener(
        onAdLoaded: (ad) {
          if (!mounted) {
            ad.dispose();
            return;
          }
          setState(() => _isLoaded = true);
        },
        onAdFailedToLoad: (ad, error) {
          debugPrint('AdMob Banner failed to load (offline or pending): $error');
          ad.dispose();
          _bannerAd = null;
          if (mounted) {
            setState(() => _isLoaded = false);
          }
        },
      ),
    );

    _bannerAd?.load();
  }

  @override
  void dispose() {
    _bannerAd?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: subscriptions,
      builder: (context, _) {
        if (subscriptions.isPro || !_isLoaded || _bannerAd == null) {
          return const SizedBox.shrink();
        }

        return SafeArea(
          top: false,
          child: Container(
            alignment: Alignment.center,
            width: _bannerAd!.size.width.toDouble(),
            height: _bannerAd!.size.height.toDouble(),
            margin: const EdgeInsets.only(top: 4, bottom: 6),
            child: AdWidget(ad: _bannerAd!),
          ),
        );
      },
    );
  }
}

