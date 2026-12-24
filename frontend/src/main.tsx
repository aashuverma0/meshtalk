import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// Register Service Worker with live update checks
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      // Proactively check for new versions on load
      reg.update().catch(() => {});

      // Check if a new service worker is waiting to activate
      const notifyUpdate = (waitingWorker: ServiceWorker) => {
        const canReload = !(window as any).__CHITCHAT_IN_ACTIVE_CHAT;
        if (canReload) {
          waitingWorker.postMessage({ type: 'SKIP_WAITING' });
        } else {
          // Notify app about available update via custom event
          window.dispatchEvent(new CustomEvent('chitchat:sw-update-available', { detail: { waitingWorker } }));
        }
      };

      if (reg.waiting) {
        notifyUpdate(reg.waiting);
      }

      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (newWorker) {
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              notifyUpdate(newWorker);
            }
          });
        }
      });

      // Handle controllerchange safely
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing || (window as any).__CHITCHAT_IN_ACTIVE_CHAT) {
          if ((window as any).__CHITCHAT_IN_ACTIVE_CHAT) {
            window.dispatchEvent(new CustomEvent('chitchat:sw-update-pending'));
          }
          return;
        }
        refreshing = true;
        window.location.reload();
      });
    } catch (err) {
      console.log('SW registration error:', err);
    }
  });
}

const rootElement = document.getElementById('root')!;
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
);
