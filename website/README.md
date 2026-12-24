# ChitChat Web & APK Download Portal

> **Direct peer-to-peer · zero internet**  
> *Design by Rupesh Verma*

This is the dedicated web application and APK download portal for **ChitChat (MeshTalk)**.

---

## 🌟 Key Features

1. **Direct Android APK Download**:
   - High-speed direct streaming download of `ChitChat.apk` (v1.0.0, 57.8 MB).
   - Mobile QR code for instant camera scan & download on Android phones.
   - Release specs: Android 8.0+ supported, AES-256 encrypted, 100% offline.

2. **Full Browser-Based Web Mesh Client**:
   - **Multi-Transport P2P Mesh**: Cross-tab local mesh (`BroadcastChannel`) + Local Wi-Fi mesh (`WebSocket` relay) + WebRTC data transport.
   - **Public Room (`#mesh`)**: Decentralized room chat with 7-hop TTL gossip flooding.
   - **Encrypted Channels**: Type `/lock <password>` to encrypt the room with AES-256-CBC and 10,000-round PBKDF2 key derivation (100% compatible with the ChitChat mobile app's `CryptoBox`).
   - **Private 1-on-1 Chats**: Direct peer discovery with consent protocol (`dmreq` / `dmok` / `dmno`).
   - **Group Chats**: Create multi-user groups with member-filtered routing.
   - **Photos, Videos & File Sharing**: High-speed binary transfer with live speed gauge and download buttons.
   - **Voice Notes & Walkie-Talkie (Push-to-Talk)**: Record voice notes or hold the PTT button to stream live audio chunks to nearby peers.
   - **Cashu eCash Micropayments**: Generate and claim offline bearer voucher tokens in Satoshis.
   - **Emergency Panic Shredder**: Type `/panic` or `/shred` to wipe all local messages, keys, and cached data.

---

## 🚀 How to Run

### 1. Install Dependencies
```bash
cd website
npm install
```

### 2. Start the Server
```bash
npm start
```
By default, the server starts on `http://localhost:3000`.

### 3. Open in Browser
- Open `http://localhost:3000` on your computer or phone.
- Any other phone or laptop connected to the same Wi-Fi or hotspot can open `http://<your-computer-ip>:3000` to mesh chat and download the APK directly!

---

## 📁 Directory Structure
```
website/
├── package.json          # Node.js manifest & dependencies
├── server.js             # Express server + WebSocket LAN Mesh Hub + APK streaming
├── public/
│   ├── index.html        # Main landing page + Live Web App interface
│   ├── css/
│   │   └── style.css     # Claymorphism & Glassmorphism design tokens
│   ├── js/
│   │   ├── crypto-engine.js  # Web Crypto AES-256-CBC & PBKDF2 engine
│   │   ├── mesh-engine.js    # Gossip routing, transports, & IndexedDB persistence
│   │   └── app.js            # UI controller, audio recorder, and Cashu eCash
│   ├── assets/
│   │   └── icon.png          # App icon (512x512)
│   └── download/
│       └── ChitChat.apk      # 57.8 MB Android Release APK
└── README.md
```
