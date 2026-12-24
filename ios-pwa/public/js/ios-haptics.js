/**
 * Synthesized iOS Haptics Engine for WebKit & Safari
 * Emulates native iPhone Taptic Engine clicks using Web Audio micro-pulses
 * with automatic fallback to navigator.vibrate where supported.
 */
class IOSHaptics {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        this.ctx = new AudioContext();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _pulse(freq, duration, gainValue = 0.15) {
    if (!this.enabled) return;
    try {
      this._ensureContext();
      if (!this.ctx) return;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(30, this.ctx.currentTime + duration);

      gain.gain.setValueAtTime(gainValue, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {
      // Audio context might be restricted before first user touch
    }
  }

  selection() {
    if ('vibrate' in navigator) navigator.vibrate(8);
    this._pulse(140, 0.015, 0.1);
  }

  light() {
    if ('vibrate' in navigator) navigator.vibrate(12);
    this._pulse(160, 0.02, 0.15);
  }

  medium() {
    if ('vibrate' in navigator) navigator.vibrate(20);
    this._pulse(120, 0.035, 0.22);
  }

  heavy() {
    if ('vibrate' in navigator) navigator.vibrate([30, 40, 30]);
    this._pulse(85, 0.06, 0.35);
  }

  success() {
    if ('vibrate' in navigator) navigator.vibrate([10, 30, 15]);
    this.light();
    setTimeout(() => this.medium(), 60);
  }

  error() {
    if ('vibrate' in navigator) navigator.vibrate([40, 50, 40]);
    this._pulse(65, 0.08, 0.4);
  }
}

window.haptics = new IOSHaptics();
