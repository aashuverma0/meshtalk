/**
 * ChitChat iOS PWA Application Controller
 * Optimized for WebKit / Safari and standalone PWA on iPhone & iPad.
 * Designed by Rupesh Verma
 */

document.addEventListener('DOMContentLoaded', async () => {
  // 1. Register Service Worker for 100% Offline PWA functionality
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      console.log('[PWA] Service Worker registered with scope:', reg.scope);
    } catch (err) {
      console.warn('[PWA] Service Worker registration failed:', err);
    }
  }

  // 2. Initialize Mesh & Crypto Engines
  const mesh = new MeshEngine();
  await mesh.init();

  // 3. UI Element References
  const messageTimeline = document.getElementById('chat-timeline');
  const msgInput = document.getElementById('msg-input');
  const sendBtn = document.getElementById('send-btn');
  const pttBtn = document.getElementById('ptt-btn');
  const fileInput = document.getElementById('file-input');
  const attachBtn = document.getElementById('attach-btn');
  const tabRoom = document.getElementById('tab-room');
  const tabPrivate = document.getElementById('tab-private');
  const tabPeers = document.getElementById('tab-peers');
  const peerCountText = document.getElementById('peer-count-text');
  const logoTitle = document.getElementById('logo-title');

  // Name Entry & Live Online Elements
  const nameModalOverlay = document.getElementById('name-modal-overlay');
  const nameInputField = document.getElementById('name-input-field');
  const submitNameBtn = document.getElementById('submit-name-btn');
  const headerUserBadge = document.getElementById('header-user-badge');
  const headerDisplayName = document.getElementById('header-display-name');
  const onlineCounterText = document.getElementById('online-counter-text');

  // Check URL name parameter or prompt user immediately if not set
  const urlParams = new URLSearchParams(window.location.search);
  const paramName = urlParams.get('name');
  if (paramName && paramName.trim()) {
    mesh.setDisplayName(paramName.trim());
  }

  const storedName = localStorage.getItem('chitchat_display_name');
  const isDefaultName = !storedName || storedName.startsWith('MeshUser_') || storedName.startsWith('Peer_');

  function updateHeaderName() {
    if (headerDisplayName) {
      headerDisplayName.textContent = mesh.displayName;
    }
  }

  updateHeaderName();

  // If user hasn't set a custom name, prompt them immediately
  if (isDefaultName) {
    if (nameInputField) nameInputField.value = '';
    nameModalOverlay?.classList.remove('hidden');
    setTimeout(() => nameInputField?.focus(), 200);
  }

  function handleSaveName() {
    const val = nameInputField?.value?.trim();
    if (!val) {
      nameInputField?.focus();
      return;
    }
    mesh.setDisplayName(val);
    updateHeaderName();
    nameModalOverlay?.classList.add('hidden');
    haptic.success();
    renderTimeline();
  }

  submitNameBtn?.addEventListener('click', handleSaveName);
  nameInputField?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveName();
    }
  });

  // Tap header name badge to change name anytime
  headerUserBadge?.addEventListener('click', () => {
    if (nameInputField) {
      nameInputField.value = mesh.displayName.startsWith('MeshUser_') ? '' : mesh.displayName;
    }
    nameModalOverlay?.classList.remove('hidden');
    setTimeout(() => nameInputField?.focus(), 150);
  });

  let currentTab = 'room'; // 'room' | 'private' | 'peers'
  let activePeerId = null;

  // ------------------------------------------------------------------------
  // Haptic feedback helpers
  // ------------------------------------------------------------------------
  const haptic = window.haptics || {
    selection: () => {},
    light: () => {},
    medium: () => {},
    heavy: () => {},
    success: () => {},
    error: () => {}
  };

  // ------------------------------------------------------------------------
  // Tab Switching
  // ------------------------------------------------------------------------
  function setTab(tab) {
    if (currentTab === tab) return;
    haptic.selection();
    currentTab = tab;

    [tabRoom, tabPrivate, tabPeers].forEach(btn => btn?.classList.remove('active'));
    if (tab === 'room') tabRoom?.classList.add('active');
    if (tab === 'private') tabPrivate?.classList.add('active');
    if (tab === 'peers') tabPeers?.classList.add('active');

    renderTimeline();
  }

  tabRoom?.addEventListener('click', () => setTab('room'));
  tabPrivate?.addEventListener('click', () => setTab('private'));
  tabPeers?.addEventListener('click', () => setTab('peers'));

  // ------------------------------------------------------------------------
  // Rendering Timeline
  // ------------------------------------------------------------------------
  function renderTimeline() {
    if (!messageTimeline) return;
    messageTimeline.innerHTML = '';

    if (currentTab === 'peers') {
      renderPeersView();
      return;
    }

    const filtered = mesh.messages.filter(m => {
      if (currentTab === 'room') return !m.targetId || m.targetId === '#mesh';
      if (currentTab === 'private') {
        if (activePeerId) {
          return (
            (m.targetId === activePeerId && (m.senderId === mesh.deviceId || m.isMine)) ||
            (m.senderId === activePeerId) ||
            (m.targetId === activePeerId)
          );
        }
        return m.targetId && m.targetId !== '#mesh';
      }
      return true;
    });

    if (filtered.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'ios-empty-state';
      emptyState.innerHTML = `
        <div class="ios-empty-icon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          </svg>
        </div>
        <div class="ios-empty-title">${currentTab === 'room' ? 'The room is open' : 'No private chats'}</div>
        <div class="ios-empty-desc">
          ${currentTab === 'room' 
            ? 'Real-time room open. Anyone who opens ChitChat on iPhone, Android, or PC connects automatically.' 
            : 'Select a discovered peer from the Radar tab to start real-time encrypted private chat.'}
        </div>
      `;
      messageTimeline.appendChild(emptyState);
      return;
    }

    filtered.forEach(msg => {
      const isMe = msg.senderId === mesh.deviceId;
      const bubble = document.createElement('div');
      bubble.className = `ios-msg-bubble ${isMe ? 'me' : 'peer'}`;

      const timeStr = new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      let mediaHtml = '';
      if (msg.mediaType === 'image') {
        mediaHtml = `<div class="ios-media-preview"><img src="${msg.mediaData}" alt="shared photo"></div>`;
      } else if (msg.mediaType === 'video') {
        mediaHtml = `<div class="ios-media-preview"><video src="${msg.mediaData}" controls playsinline></video></div>`;
      } else if (msg.mediaType === 'audio') {
        mediaHtml = `
          <div style="margin-top: 6px;">
            <audio src="${msg.mediaData}" controls style="width: 100%; height: 36px;"></audio>
          </div>
        `;
      }

      bubble.innerHTML = `
        ${!isMe ? `<div class="ios-msg-sender">${escapeHtml(msg.senderName || 'Peer')}</div>` : ''}
        ${msg.text ? `<div class="ios-msg-text">${escapeHtml(msg.text)}</div>` : ''}
        ${mediaHtml}
        <div class="ios-msg-footer">
          <span>${timeStr}</span>
          ${isMe ? '<span>✓</span>' : ''}
        </div>
      `;

      messageTimeline.appendChild(bubble);
    });

    messageTimeline.scrollTop = messageTimeline.scrollHeight;
  }

  function renderPeersView() {
    const peers = Array.from(mesh.peers.values()).filter(p => mesh._isRealHumanName ? mesh._isRealHumanName(p.name) : true);

    // Radar Scanning Header Card
    const radarHeader = document.createElement('div');
    radarHeader.className = 'ios-radar-visual-card';
    radarHeader.innerHTML = `
      <div class="ios-radar-rings-wrap">
        <div class="ios-radar-ring ring-1"></div>
        <div class="ios-radar-ring ring-2"></div>
        <div class="ios-radar-ring ring-3"></div>
        <div class="ios-radar-sweep"></div>
        <div class="ios-radar-center-dot"></div>
      </div>
      <div class="ios-radar-info">
        <div class="ios-radar-info-title">Mesh Radar Active</div>
        <div class="ios-radar-info-sub">${peers.length > 0 ? `${peers.length} nearby peer${peers.length > 1 ? 's' : ''} in direct range` : 'Scanning for active peers...'}</div>
      </div>
    `;
    messageTimeline.appendChild(radarHeader);

    if (peers.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'ios-empty-state';
      emptyState.innerHTML = `
        <div class="ios-empty-icon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"/><path d="m4.93 4.93 4.24 4.24"/><path d="m14.83 9.17 4.24-4.24"/><path d="m14.83 14.83 4.24 4.24"/><path d="m9.17 14.83-4.24 4.24"/>
          </svg>
        </div>
        <div class="ios-empty-title">Waiting for nearby peers</div>
        <div class="ios-empty-desc">
          Tell a friend to open ChitChat on their iPhone, Android, or laptop. As soon as they enter their name, they appear here live on your radar!
        </div>
      `;
      messageTimeline.appendChild(emptyState);
      return;
    }

    peers.forEach(peer => {
      const peerCard = document.createElement('div');
      peerCard.className = 'ios-peer-card';
      peerCard.innerHTML = `
        <div class="ios-peer-left">
          <div class="ios-peer-avatar">
            <span>${(peer.name || 'P')[0].toUpperCase()}</span>
            <div class="ios-peer-status-dot"></div>
          </div>
          <div class="ios-peer-meta">
            <div class="ios-peer-name">${escapeHtml(peer.name)}</div>
            <div class="ios-peer-detail">
              <span class="ios-signal-bars">
                <span class="bar bar-1"></span>
                <span class="bar bar-2"></span>
                <span class="bar bar-3"></span>
              </span>
              <span>Direct P2P · Online</span>
            </div>
          </div>
        </div>
        <button class="ios-peer-chat-btn" data-peer-id="${peer.deviceId}">
          <span>Chat</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="9 18 15 12 9 6"/>
          </svg>
        </button>
      `;

      peerCard.querySelector('button')?.addEventListener('click', () => {
        haptic.medium();
        activePeerId = peer.deviceId;
        mesh.sendConsentRequest(peer.deviceId);
        setTab('private');
      });

      messageTimeline.appendChild(peerCard);
    });
  }

  // ------------------------------------------------------------------------
  // Sending Messages
  // ------------------------------------------------------------------------
  async function handleSend() {
    const text = msgInput?.value?.trim();
    if (!text) return;

    haptic.medium();

    // Emergency Panic Command
    if (text === '/panic' || text === '/shred') {
      if (confirm('🚨 Emergency Panic: Permanently shred all chats and cryptographic keys?')) {
        await mesh.panicWipe();
        haptic.heavy();
        location.reload();
      }
      msgInput.value = '';
      return;
    }

    await mesh.sendMessage({
      text: text,
      targetId: currentTab === 'private' ? activePeerId : '#mesh'
    });

    msgInput.value = '';
    renderTimeline();
  }

  sendBtn?.addEventListener('click', handleSend);
  msgInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSend();
    }
  });

  // ------------------------------------------------------------------------
  // Photo & File Attachments
  // ------------------------------------------------------------------------
  attachBtn?.addEventListener('click', () => {
    haptic.light();
    fileInput?.click();
  });

  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    haptic.medium();
    const reader = new FileReader();
    reader.onload = async () => {
      const isImg = file.type.startsWith('image/');
      const isVid = file.type.startsWith('video/');

      await mesh.sendMessage({
        text: file.name,
        targetId: currentTab === 'private' ? activePeerId : '#mesh',
        mediaType: isImg ? 'image' : (isVid ? 'video' : 'file'),
        mediaData: reader.result
      });
      renderTimeline();
    };
    reader.readAsDataURL(file);
    fileInput.value = '';
  });

  // ------------------------------------------------------------------------
  // WebKit Walkie-Talkie & Voice Notes
  // ------------------------------------------------------------------------
  let mediaRecorder = null;
  let audioChunks = [];

  pttBtn?.addEventListener('click', async () => {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      mediaRecorder.stop();
      pttBtn.classList.remove('recording');
      haptic.medium();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunks = [];

      // Detect supported mime type for iOS Safari WebKit
      let mimeType = 'audio/mp4';
      if (!MediaRecorder.isTypeSupported('audio/mp4')) {
        mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      }

      mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach(track => track.stop());
        const blob = new Blob(audioChunks, { type: mimeType || 'audio/mp4' });
        const reader = new FileReader();
        reader.onload = async () => {
          await mesh.sendMessage({
            text: '🎤 Voice Note',
            targetId: currentTab === 'private' ? activePeerId : '#mesh',
            mediaType: 'audio',
            mediaData: reader.result
          });
          renderTimeline();
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorder.start();
      pttBtn.classList.add('recording');
      haptic.heavy();
    } catch (err) {
      alert('Microphone access is required for Walkie-Talkie & Voice Notes.');
    }
  });

  // ------------------------------------------------------------------------
  // Logo Panic Gesture (Triple Tap)
  // ------------------------------------------------------------------------
  let tapCount = 0;
  let lastTap = 0;
  logoTitle?.addEventListener('click', () => {
    const now = Date.now();
    if (now - lastTap < 600) {
      tapCount++;
    } else {
      tapCount = 1;
    }
    lastTap = now;

    if (tapCount >= 3) {
      tapCount = 0;
      haptic.heavy();
      if (confirm('🚨 Panic Shred: Permanently wipe all encrypted conversations?')) {
        mesh.panicWipe().then(() => location.reload());
      }
    }
  });

  // ------------------------------------------------------------------------
  // Event listeners from MeshEngine
  // ------------------------------------------------------------------------
  mesh.onPeersChanged = (peersOrCount) => {
    const peersList = Array.isArray(peersOrCount) ? peersOrCount : [];
    const peersCount = peersList.length;
    const totalOnline = peersCount + 1; // Active peers + self

    if (onlineCounterText) {
      onlineCounterText.textContent = `${totalOnline} Online`;
    }

    if (peerCountText) {
      peerCountText.textContent = peersCount > 0 
        ? `🟢 ${totalOnline} users connected in room`
        : '🟢 1 user online (You) · Waiting for peers...';
    }

    if (currentTab === 'peers') renderPeersView();
  };

  mesh.onMessageReceived = (msg) => {
    haptic.light();
    renderTimeline();
  };

  // Initial render
  renderTimeline();

  function escapeHtml(str) {
    return (str || '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }
});
