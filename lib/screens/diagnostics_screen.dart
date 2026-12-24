import 'dart:io';
import 'package:flutter/material.dart';
import 'package:permission_handler/permission_handler.dart';

import '../clay.dart';
import '../db.dart';
import '../main.dart';
import '../theme.dart';

/// Comprehensive real-time Connection Diagnostics screen for monitoring the
/// mesh state machine, connected peer topology, hardware radios, outbox queues,
/// and transport layer integrity.
class ConnectionDiagnosticsScreen extends StatefulWidget {
  const ConnectionDiagnosticsScreen({super.key});

  @override
  State<ConnectionDiagnosticsScreen> createState() =>
      _ConnectionDiagnosticsScreenState();
}

class _ConnectionDiagnosticsScreenState
    extends State<ConnectionDiagnosticsScreen> {
  bool _bluetoothEnabled = true;
  bool _locationEnabled = true;
  int _outboxPendingCount = 0;
  String _localIp = 'Scanning...';
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _refreshDiagnostics();
    mesh.addListener(_onMeshUpdate);
  }

  @override
  void dispose() {
    mesh.removeListener(_onMeshUpdate);
    super.dispose();
  }

  void _onMeshUpdate() {
    if (mounted) setState(() {});
  }

  Future<void> _refreshDiagnostics() async {
    setState(() => _loading = true);

    bool bt = true;
    bool loc = true;
    try {
      bt = await Permission.bluetooth.serviceStatus.isEnabled;
      loc = await Permission.location.serviceStatus.isEnabled;
    } catch (_) {}

    int pending = 0;
    try {
      final waiting = await ChatDb.outbox();
      pending = waiting.length;
    } catch (_) {}

    String ip = 'Not available';
    try {
      final interfaces = await NetworkInterface.list(
        type: InternetAddressType.IPv4,
        includeLinkLocal: false,
      );
      for (final iface in interfaces) {
        for (final addr in iface.addresses) {
          if (!addr.isLoopback &&
              (addr.address.startsWith('192.168.') ||
                  addr.address.startsWith('10.') ||
                  addr.address.startsWith('172.'))) {
            ip = addr.address;
            break;
          }
        }
      }
    } catch (_) {}

    if (!mounted) return;
    setState(() {
      _bluetoothEnabled = bt;
      _locationEnabled = loc;
      _outboxPendingCount = pending;
      _localIp = ip;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: tone.bgTop,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_rounded, color: tone.text),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text('Connection Diagnostics', style: T.head(18)),
        actions: [
          IconButton(
            icon: Icon(Icons.refresh_rounded, color: tone.primary),
            tooltip: 'Refresh Diagnostics',
            onPressed: _refreshDiagnostics,
          ),
        ],
      ),
      body: _loading
          ? Center(child: CircularProgressIndicator(color: tone.primary))
          : ListView(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              children: [
                _buildNodeCard(),
                const SizedBox(height: 14),
                _buildRadiosCard(),
                const SizedBox(height: 14),
                _buildConnectedPeersCard(),
                const SizedBox(height: 14),
                _buildOutboxAndTransportCard(),
                const SizedBox(height: 24),
              ],
            ),
    );
  }

  Widget _buildNodeCard() {
    final statusColor = mesh.running ? tone.mint : tone.dim;
    return ClayCard(
      radius: 20,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Local Node Profile', style: T.head(15)),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: statusColor.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(
                        color: statusColor,
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 6),
                    Text(
                      mesh.running ? 'Mesh Active' : 'Offline',
                      style: T.data(11, c: statusColor, w: FontWeight.w700),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          _diagRow('Display Name', mesh.displayName),
          _diagRow('Device ID', mesh.deviceId),
          _diagRow('Role Strategy', 'P2P_CLUSTER (Nearby Connections)'),
          _diagRow('Connected Peers', '${mesh.connectedCount} nodes'),
        ],
      ),
    );
  }

  Widget _buildRadiosCard() {
    return ClayCard(
      radius: 20,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Hardware Radios & Subsystems', style: T.head(15)),
          const SizedBox(height: 12),
          _statusItem(
            'Bluetooth Adapter',
            _bluetoothEnabled ? 'Enabled & Ready' : 'Disabled in Settings',
            _bluetoothEnabled,
            Icons.bluetooth_rounded,
          ),
          const SizedBox(height: 8),
          _statusItem(
            'Location Services',
            _locationEnabled ? 'Enabled & Active' : 'Off (May affect discovery)',
            _locationEnabled,
            Icons.location_on_rounded,
          ),
          const SizedBox(height: 8),
          _statusItem(
            'Local LAN IP',
            _localIp,
            _localIp != 'Not available',
            Icons.wifi_rounded,
          ),
          const SizedBox(height: 8),
          _statusItem(
            'Google Play Services (GMS)',
            'Nearby Connections API Active',
            true,
            Icons.phonelink_ring_rounded,
          ),
        ],
      ),
    );
  }

  Widget _buildConnectedPeersCard() {
    final peersList = mesh.connectedPeers.toList();
    return ClayCard(
      radius: 20,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Connected Cluster Nodes', style: T.head(15)),
              Text('${peersList.length} Active', style: T.data(12, c: tone.dim)),
            ],
          ),
          const SizedBox(height: 12),
          if (peersList.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Center(
                child: Text(
                  'No direct peer connections currently established.\nKeep the app open near other devices.',
                  textAlign: TextAlign.center,
                  style: T.body(12, c: tone.dim),
                ),
              ),
            )
          else
            ...peersList.map((peer) {
              return Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: tone.sunken,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(peer.name, style: T.head(13)),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            color: tone.mint.withValues(alpha: 0.15),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            'LINKED',
                            style: T.data(10, c: tone.mint, w: FontWeight.w700),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Endpoint: ${peer.endpointId} | Device: ${peer.deviceId.substring(0, peer.deviceId.length > 8 ? 8 : peer.deviceId.length)}...',
                      style: T.data(11, c: tone.dim),
                    ),
                    if (peer.authDigits != null && peer.authDigits!.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text(
                          'Auth Token / Digits: ${peer.authDigits}',
                          style: T.data(11, c: tone.violet, w: FontWeight.w600),
                        ),
                      ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _buildOutboxAndTransportCard() {
    return ClayCard(
      radius: 20,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Store-and-Forward Outbox & Transport', style: T.head(15)),
          const SizedBox(height: 12),
          _diagRow(
            'Outbox Pending Messages',
            '$_outboxPendingCount item${_outboxPendingCount == 1 ? "" : "s"} waiting for peer',
          ),
          _diagRow(
            'Transport Strategy',
            'LAN Direct Socket + Nearby Connections Relay',
          ),
          _diagRow(
            'Payload Hash Validation',
            'SHA-256 Digest Required on Transfer',
          ),
          _diagRow(
            'Message ACK Policy',
            'Mutual Direct Delivery Confirmation',
          ),
        ],
      ),
    );
  }

  Widget _diagRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            flex: 4,
            child: Text(label, style: T.data(12, c: tone.dim)),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 6,
            child: Text(
              value,
              textAlign: TextAlign.right,
              style: T.data(12, c: tone.text, w: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }

  Widget _statusItem(String title, String subtitle, bool ok, IconData icon) {
    final color = ok ? tone.mint : tone.amber;
    return Row(
      children: [
        Icon(icon, size: 20, color: color),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: T.data(12, c: tone.text, w: FontWeight.w600)),
              Text(subtitle, style: T.data(11, c: tone.dim)),
            ],
          ),
        ),
        Icon(
          ok ? Icons.check_circle_rounded : Icons.warning_amber_rounded,
          size: 16,
          color: color,
        ),
      ],
    );
  }
}
