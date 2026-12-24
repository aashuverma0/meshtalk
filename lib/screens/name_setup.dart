import 'package:flutter/material.dart';

import '../clay.dart';
import '../main.dart';
import '../theme.dart';

/// Asked once, before anything else, and never with a default filled in.
///
/// The name typed here is the only thing other people see. A shared fallback
/// like "My phone" would make a busy room unreadable — six phones, six
/// identical labels — so the app does not open until this is answered.
class NameSetupScreen extends StatefulWidget {
  final VoidCallback onDone;
  const NameSetupScreen({super.key, required this.onDone});

  @override
  State<NameSetupScreen> createState() => _NameSetupScreenState();
}

class _NameSetupScreenState extends State<NameSetupScreen> {
  final _controller = TextEditingController();
  final _focus = FocusNode();
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _controller.addListener(() => setState(() {}));
    WidgetsBinding.instance.addPostFrameCallback((_) => _focus.requestFocus());
  }

  @override
  void dispose() {
    _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  bool get _valid => _controller.text.trim().isNotEmpty;

  Future<void> _save() async {
    if (!_valid || _saving) return;
    setState(() => _saving = true);
    Feel.ok();

    await mesh.setName(_controller.text);
    if (!mounted) return;
    widget.onDone();
  }

  @override
  Widget build(BuildContext context) {
    return ClaySky(
      energy: 0.5,
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 32),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text('chitchat', style: T.head(34)),
                      const SizedBox(width: 10),
                      ClayPill(
                        tint: tone.mint,
                        child: Text('mesh',
                            style: TextStyle(
                              fontFamily: 'JetBrainsMono',
                              fontSize: 11,
                              color: tone.mint,
                              fontWeight: FontWeight.w700,
                            )),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Text(
                    'What should people call you?',
                    textAlign: TextAlign.center,
                    style: T.head(19),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    'Everyone nearby sees this name on your messages. '
                    'Pick something they will recognise.',
                    textAlign: TextAlign.center,
                    style: T.body(13.5, c: tone.dim),
                  ),
                  const SizedBox(height: 30),
                  ClayCard(
                    radius: 22,
                    padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 4),
                    child: TextField(
                      controller: _controller,
                      focusNode: _focus,
                      textAlign: TextAlign.center,
                      textCapitalization: TextCapitalization.words,
                      textInputAction: TextInputAction.done,
                      onSubmitted: (_) => _save(),
                      maxLength: 24,
                      style: T.head(20),
                      cursorColor: tone.amber,
                      decoration: InputDecoration(
                        border: InputBorder.none,
                        counterText: '',
                        hintText: 'Your name',
                        hintStyle: T.head(20, c: tone.faint),
                      ),
                    ),
                  ),
                  const SizedBox(height: 22),
                  FilledButton(
                    onPressed: _valid && !_saving ? _save : null,
                    style: FilledButton.styleFrom(
                      backgroundColor: tone.amber,
                      foregroundColor: tone.bgBottom,
                      disabledBackgroundColor: Colors.white.withValues(alpha: 0.07),
                      disabledForegroundColor: tone.faint,
                      minimumSize: const Size(0, 52),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(18),
                      ),
                    ),
                    child: _saving
                        ? SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(
                                strokeWidth: 2, color: tone.bgBottom),
                          )
                        : Text('Start chatting',
                            style: T.head(15.5, c: _valid ? tone.bgBottom : tone.faint)),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'You can change it later from the card icon at the top.',
                    textAlign: TextAlign.center,
                    style: T.data(10.5, c: tone.faint),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
