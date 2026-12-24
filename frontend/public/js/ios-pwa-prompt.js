/**
 * iOS PWA Install Prompt Sheet
 * Detects iOS Safari and provides step-by-step native instructions to install
 * the app to the iPhone Home Screen with standalone icon.
 */
document.addEventListener('DOMContentLoaded', () => {
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

  // Do not show if already installed in standalone mode
  if (isStandalone) {
    console.log('[PWA] Running in native standalone mode on iOS');
    return;
  }

  // Check if dismissed recently (within 24 hours)
  const dismissedTime = localStorage.getItem('chitchat_ios_prompt_dismissed');
  if (dismissedTime && (Date.now() - parseInt(dismissedTime, 10)) < 24 * 60 * 60 * 1000) {
    return;
  }

  // Create iOS Install Sheet
  const sheet = document.createElement('div');
  sheet.id = 'ios-install-sheet';
  sheet.className = 'ios-sheet-overlay';
  sheet.innerHTML = `
    <div class="ios-sheet">
      <div class="ios-sheet-handle"></div>
      <div class="ios-sheet-header">
        <img src="/icons/apple-touch-icon.png" class="ios-sheet-icon" alt="ChitChat">
        <div class="ios-sheet-title-group">
          <div class="ios-sheet-title">Install ChitChat on iPhone</div>
          <div class="ios-sheet-sub">Direct P2P mesh · Zero internet needed</div>
        </div>
        <button id="ios-sheet-close" class="ios-btn-close">✕</button>
      </div>

      <div class="ios-steps-container">
        <div class="ios-step-item">
          <div class="ios-step-num">1</div>
          <div class="ios-step-content">
            Tap the <strong>Share</strong> button in Safari's bottom toolbar
            <div class="ios-step-icon-badge">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>
                <polyline points="16 6 12 2 8 6"/>
                <line x1="12" y1="2" x2="12" y2="15"/>
              </svg>
            </div>
          </div>
        </div>

        <div class="ios-step-divider"></div>

        <div class="ios-step-item">
          <div class="ios-step-num">2</div>
          <div class="ios-step-content">
            Scroll down and select <strong>"Add to Home Screen"</strong>
            <div class="ios-step-icon-badge">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                <line x1="12" y1="8" x2="12" y2="16"/>
                <line x1="8" y1="12" x2="16" y2="12"/>
              </svg>
            </div>
          </div>
        </div>
      </div>

      <button id="ios-sheet-action" class="ios-primary-btn">
        Got it, let's chat!
      </button>
    </div>
  `;

  // Append after a short delay
  setTimeout(() => {
    document.body.appendChild(sheet);
    if (window.haptics) window.haptics.light();

    const closeSheet = () => {
      sheet.classList.add('fade-out');
      localStorage.setItem('chitchat_ios_prompt_dismissed', Date.now().toString());
      setTimeout(() => sheet.remove(), 350);
    };

    document.getElementById('ios-sheet-close')?.addEventListener('click', closeSheet);
    document.getElementById('ios-sheet-action')?.addEventListener('click', () => {
      if (window.haptics) window.haptics.medium();
      closeSheet();
    });
  }, 1200);
});
