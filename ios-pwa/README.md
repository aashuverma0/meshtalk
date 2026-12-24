# ChitChat — iPhone (iOS) Progressive Web App (PWA)

ChitChat is a zero-internet decentralized peer-to-peer mesh messenger designed specifically for **iPhone & iPad**.

## 📱 Features for iOS
- **Full Offline PWA**: Works 100% offline via Service Worker (`sw.js`) cache-first engine.
- **Cupertino Safe-Area Layout**: Automatically adapts to iPhone 14/15/16 Pro Dynamic Island and home swipe indicator (`env(safe-area-inset)`).
- **Apple Touch Icons**: Pre-configured high-resolution icons (180x180, 192x192, 512x512).
- **Synthesized iOS Haptics**: Uses Web Audio micro-pulses to emulate the authentic iPhone Taptic Engine clicks.
- **Step-by-step "Add to Home Screen" Guide**: Guides Safari users on how to install ChitChat to their iPhone Home Screen.
- **P2P Mesh Messaging**: Public Room (`#mesh`), private 1-on-1 encrypted chat, photos/videos/files, and WebKit-compatible Walkie-Talkie voice notes.
- **Emergency Panic Shredder**: Triple-tap on logo or `/panic` shreds all chats and keys instantly.

## 🚀 How to Run Locally

```bash
cd ios-pwa
npm install
npm start
```
Then open `http://localhost:3001` in Safari on your Mac or iPhone.

## 📲 How to Install on iPhone (Safari)
1. Open your hosted URL (or local IP e.g. `http://192.168.1.X:3001`) in **Safari**.
2. Tap the **Share button** (⎋) in Safari's bottom toolbar.
3. Scroll down and tap **"Add to Home Screen"** (⊞).
4. Tap **"Add"** in the top right corner.
5. ChitChat will appear on your iPhone Home Screen with its custom app icon and run in standalone fullscreen mode without Safari browser UI!
