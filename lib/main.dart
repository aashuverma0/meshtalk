import 'dart:async';
import 'package:flutter/material.dart';
import 'package:image_picker_android/image_picker_android.dart';
import 'package:image_picker_platform_interface/image_picker_platform_interface.dart';
import 'package:permission_handler/permission_handler.dart';

import 'ad_service.dart';
import 'mesh_service.dart';
import 'screens/name_setup.dart';
import 'screens/shell.dart';
import 'services/permission_service.dart';
import 'services/startapp_service.dart';
import 'subscription_service.dart';
import 'theme.dart';

import 'package:app_links/app_links.dart';
import 'widgets/congratulations_dialog.dart';

/// One shared instance for the whole app. No state-management package needed:
/// this is a ChangeNotifier and the screens listen to it directly.
final mesh = MeshService();

/// Global navigator key for presenting alerts and deep link modals across the entire app
final GlobalKey<NavigatorState> rootNavigatorKey = GlobalKey<NavigatorState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Use Android's own photo picker. The default path is ACTION_GET_CONTENT,
  // which opens a multi-select grid where tapping a picture only ticks it and
  // nothing is sent until you spot the Done button. The real picker returns the
  // moment you tap, which is what people expect from a chat app.
  final picker = ImagePickerPlatform.instance;
  if (picker is ImagePickerAndroid) picker.useAndroidPhotoPicker = true;

  await subscriptions.init();
  await mesh.init();

  // Start radios immediately before the first frame without waiting on
  // remote ad networks or internet connectivity.
  if (mesh.hasName) unawaited(mesh.start(silent: true));

  // Initialize advertising SDKs in background without blocking local mesh
  unawaited(AdService.instance.init());
  unawaited(StartAppService.instance.init());

  runApp(const ChitchatApp());
}

class ChitchatApp extends StatefulWidget {
  const ChitchatApp({super.key});

  @override
  State<ChitchatApp> createState() => _ChitchatAppState();
}

class _ChitchatAppState extends State<ChitchatApp> with WidgetsBindingObserver {
  late final AppLinks _appLinks;
  StreamSubscription<Uri>? _linkSub;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _initDeepLinks();
  }

  Future<void> _initDeepLinks() async {
    _appLinks = AppLinks();

    // Check if app was opened directly from a deep link (cold start)
    try {
      final initialUri = await _appLinks.getInitialLink();
      if (initialUri != null) {
        _handleDeepLink(initialUri);
      }
    } catch (e) {
      debugPrint('Deep link cold start error: $e');
    }

    // Listen to deep links while app is running in background or foreground
    _linkSub = _appLinks.uriLinkStream.listen(
      (uri) => _handleDeepLink(uri),
      onError: (err) => debugPrint('Deep link stream error: $err'),
    );
  }

  void _handleDeepLink(Uri uri) async {
    debugPrint('Received Deep Link: $uri');
    final isSuccessPayment = (uri.scheme == 'chitchat' &&
            (uri.host == 'payment-success' ||
                uri.host == 'sync' ||
                uri.path.contains('payment-success'))) ||
        (uri.host == 'chitchatpro.buzz' && uri.path.contains('payment-success'));

    if (isSuccessPayment) {
      final paramUserId = (uri.queryParameters['user_id'] ?? mesh.deviceId).trim();
      final paymentId = uri.queryParameters['payment_id'] ??
          uri.queryParameters['payment_request_id'] ?? 'VERIFIED_PRO';

      // CRITICAL: Perform server-side subscription verification instead of blindly trusting URL params
      final isVerifiedPro = await subscriptions.syncWithServer(paramUserId.isNotEmpty ? paramUserId : mesh.deviceId);

      if (isVerifiedPro) {
        Feel.heavy();

        // If paywall or another modal is on top, pop it if possible
        final navState = rootNavigatorKey.currentState;
        if (navState != null && navState.canPop()) {
          navState.pop();
        }

        final navContext = rootNavigatorKey.currentContext;
        if (navContext != null && navContext.mounted) {
          await CongratulationsDialog.show(
            navContext,
            paymentId: subscriptions.paymentId ?? paymentId,
          );
        }
      } else {
        debugPrint('[DeepLink] Payment confirmation still pending from server.');
      }
    }
  }

  @override
  void dispose() {
    _linkSub?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      mesh.onAppResume();
      // Auto-sync subscription status when user returns from browser checkout
      if (!subscriptions.isPro && mesh.deviceId.isNotEmpty) {
        subscriptions.syncWithServer(mesh.deviceId);
      }
    } else if (state == AppLifecycleState.detached) {
      mesh.stop(byUser: false);
    }
  }


  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: themes,
        builder: (context, _) {
          // Resolve the palette before anything paints, so light and dark are
          // never one frame out of step with the mode.
          themes.sync(MediaQuery.platformBrightnessOf(context));

          return MaterialApp(
            // Rebuilding from scratch on a mode change is the point: colours
            // are read from a global, so anything Flutter would otherwise keep
            // alive unchanged would keep the old palette with it.
            navigatorKey: rootNavigatorKey,
            key: ValueKey(tone.brightness),
            title: 'chitchat',
            debugShowCheckedModeBanner: false,
            themeMode: themes.mode,
            theme: chitchatTheme(Palette.light),
            darkTheme: chitchatTheme(Palette.dark),
            home: const PermissionGate(),
          );
        },
      );
}

/// Android 12+ needs Bluetooth scan, advertise and connect granted at runtime,
/// plus location, or Nearby silently finds nothing and never says why. This
/// screen exists so that failure is impossible to miss.
class PermissionGate extends StatefulWidget {
  const PermissionGate({super.key});

  @override
  State<PermissionGate> createState() => _PermissionGateState();
}

class _PermissionGateState extends State<PermissionGate> {
  late bool _checking = !mesh.running;
  late bool _granted = mesh.running;
  bool _permanentlyDenied = false;
  bool _locationServiceOff = false;

  @override
  void initState() {
    super.initState();
    _request();
  }

  Future<void> _request() async {
    if (!mesh.running) setState(() => _checking = true);

    final result = await PermissionService.requestPermissions();

    if (result.granted && mesh.hasName) {
      await mesh.start();
    }

    if (!mounted) return;
    setState(() {
      // On API 33+, location switch is not required for Bluetooth/Wi-Fi mesh when using neverForLocation
      final radioOk = result.sdkInt >= 33 || result.locationSwitchEnabled;
      _granted = result.granted && radioOk;
      _locationServiceOff = !radioOk;
      _permanentlyDenied = result.permanentlyDenied;
      _checking = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_checking) {
      return Scaffold(
        body: Center(child: CircularProgressIndicator(color: tone.amber)),
      );
    }

    if (_granted) {
      if (!mesh.hasName) {
        return NameSetupScreen(onDone: () async {
          await mesh.start();
          if (mounted) setState(() {});
        });
      }
      return const ChitchatShell();
    }

    final isGpsOff = _locationServiceOff;

    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                isGpsOff
                    ? Icons.location_off_rounded
                    : Icons.bluetooth_disabled_rounded,
                color: tone.amber,
                size: 48,
              ),
              const SizedBox(height: 24),
              Text(
                isGpsOff
                    ? 'Turn On Location (GPS)'
                    : 'chitchat needs a few permissions',
                textAlign: TextAlign.center,
                style: T.head(22),
              ),
              const SizedBox(height: 12),
              Text(
                isGpsOff
                    ? 'Android requires phone Location/GPS hardware switch to be ON for offline Bluetooth/Wi-Fi mesh discovery. Please turn ON Location in quick settings.'
                    : _permanentlyDenied
                        ? 'Bluetooth and location were turned off for this app. Open Settings, allow them, then come back.'
                        : 'Bluetooth and location let this app see phones near you. Nothing is sent anywhere — there is no server in this app.',
                textAlign: TextAlign.center,
                style: T.body(14, c: tone.dim),
              ),
              const SizedBox(height: 28),
              FilledButton(
                onPressed: () {
                  Feel.tap();
                  _permanentlyDenied ? openAppSettings() : _request();
                },
                style: FilledButton.styleFrom(
                  backgroundColor: tone.amber,
                  foregroundColor: tone.bgBottom,
                  minimumSize: const Size(200, 48),
                ),
                child: Text(
                  isGpsOff
                      ? 'Re-check Location Switch'
                      : _permanentlyDenied
                          ? 'Open Settings'
                          : 'Allow',
                  style: T.head(15, c: tone.bgBottom),
                ),
              ),
              const SizedBox(height: 12),
              TextButton(
                onPressed: () => showOemBatteryGuide(context),
                child: Text('OEM Background / Battery Tips (Xiaomi/Vivo/Oppo)',
                    style: T.body(12, c: tone.faint)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

void showOemBatteryGuide(BuildContext context) {
  showModalBottomSheet(
    context: context,
    backgroundColor: Colors.transparent,
    isScrollControlled: true,
    builder: (ctx) => Padding(
      padding: const EdgeInsets.all(16),
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: tone.surface,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: tone.amber.withValues(alpha: 0.4)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.battery_charging_full_rounded,
                    color: tone.amber, size: 24),
                const SizedBox(width: 10),
                Text('Background & Battery Guide', style: T.head(17)),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              'Xiaomi / Realme / Oppo / Vivo / Samsung aggressively kill Nearby background services. To ensure messages arrive reliably:',
              style: T.body(13, c: tone.dim),
            ),
            const SizedBox(height: 14),
            _guideStep('1', 'Open Phone Settings → Apps → ChitChat'),
            _guideStep('2',
                'Battery / Power → Select "No Restrictions" or "Unrestricted"'),
            _guideStep('3', 'Enable "Autostart" / "Allow background activity"'),
            _guideStep('4',
                'Ensure Location (GPS) & Bluetooth switches are turned ON'),
            const SizedBox(height: 18),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: () {
                  Navigator.pop(ctx);
                  openAppSettings();
                },
                style: FilledButton.styleFrom(
                  backgroundColor: tone.amber,
                  foregroundColor: Colors.black,
                ),
                child:
                    Text('Open App Settings', style: T.head(14, c: Colors.black)),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

Widget _guideStep(String num, String text) => Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          CircleAvatar(
            radius: 10,
            backgroundColor: tone.amber.withValues(alpha: 0.2),
            child:
                Text(num, style: T.data(11, c: tone.amber, w: FontWeight.bold)),
          ),
          const SizedBox(width: 8),
          Expanded(child: Text(text, style: T.body(12.5, c: tone.text))),
        ],
      ),
    );
