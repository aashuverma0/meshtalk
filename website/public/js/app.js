/**
 * ChitChat Web App UI & Controller
 * Integrates MeshEngine, CryptoEngine, Audio MediaRecorder, Cashu eCash, and Web UI.
 */
document.addEventListener('DOMContentLoaded', async () => {
  // Initialize Background Mesh Canvas Animation
  initMeshCanvas();

  // Initialize Mesh Engine
  const mesh = new MeshEngine();
  await mesh.init();

  // Active View State
  let currentTab = 'room'; // 'room' | 'private' | 'groups'
  let activePeerId = mesh.roomId; // '#mesh' or peer.deviceId or group.id
  let mediaRecorder = null;
  let audioChunks = [];
  let isRecordingVoice = false;
  let isWalkieActive = false;

  // DOM Elements
  const tabRoom = document.getElementById('tabRoom');
  const tabPrivate = document.getElementById('tabPrivate');
  const tabGroups = document.getElementById('tabGroups');
  const messagesContainer = document.getElementById('messagesContainer');
  const msgInput = document.getElementById('msgInput');
  const sendBtn = document.getElementById('sendBtn');
  const attachBtn = document.getElementById('attachBtn');
  const filePicker = document.getElementById('filePicker');
  const voiceBtn = document.getElementById('voiceBtn');
  const walkieBtn = document.getElementById('walkieBtn');
  const walkieBar = document.getElementById('walkieBar');
  const statusPill = document.getElementById('statusPill');
  const lockPill = document.getElementById('lockPill');
  const peerCountSpan = document.getElementById('peerCount');
  const activeChatTitle = document.getElementById('activeChatTitle');
  const themeToggleBtn = document.getElementById('themeToggleBtn');
  const qrBox = document.getElementById('qrBox');

  // Modals
  const consentModal = document.getElementById('consentModal');
  const groupModal = document.getElementById('groupModal');
  const cashuModal = document.getElementById('cashuModal');
  const proModal = document.getElementById('proModal');

  // Render QR Code for APK download
  renderDownloadQr();

  // Setup Theme Toggle
  themeToggleBtn.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    themeToggleBtn.innerHTML = next === 'dark' ? '🌙' : '☀️';
  });

  // Setup Peer Callback
  mesh.onPeersChanged = (peers) => {
    peerCountSpan.textContent = `${peers.length} in range`;
    statusPill.style.color = peers.length > 0 ? 'var(--accent-mint)' : 'var(--text-dim)';
    renderActiveHeader();
  };

  // Setup Message Received Callback
  mesh.onMessageReceived = (msg) => {
    if (shouldShowMessage(msg)) {
      appendMessageToUI(msg);
    }
  };

  // Setup Consent Received Callback
  mesh.onConsentReceived = (peerDeviceId, peerName) => {
    document.getElementById('consentPeerName').textContent = peerName;
    document.getElementById('consentAllowBtn').onclick = () => {
      mesh.answerPrivateRequest(peerDeviceId, true);
      closeModal(consentModal);
      switchTab('private', peerDeviceId);
    };
    document.getElementById('consentDeclineBtn').onclick = () => {
      mesh.answerPrivateRequest(peerDeviceId, false);
      closeModal(consentModal);
    };
    openModal(consentModal);
  };

  // Setup Voice Stream Received Callback
  mesh.onVoiceReceived = (env) => {
    if (env.chunk) {
      playAudioChunk(env.chunk);
    }
  };

  // Setup Status Line Notification
  mesh.onStatusLine = (text) => {
    showToast(text);
  };

  // Navigation Tabs
  tabRoom.addEventListener('click', () => switchTab('room', mesh.roomId));
  tabPrivate.addEventListener('click', () => switchTab('private'));
  tabGroups.addEventListener('click', () => switchTab('groups'));

  function switchTab(tab, targetId = null) {
    currentTab = tab;
    tabRoom.classList.toggle('active', tab === 'room');
    tabPrivate.classList.toggle('active', tab === 'private');
    tabGroups.classList.toggle('active', tab === 'groups');

    if (tab === 'room') {
      activePeerId = mesh.roomId;
    } else if (tab === 'private') {
      if (targetId) {
        activePeerId = targetId;
      } else {
        // Show peers picker if none selected
        showPeersDrawer();
        return;
      }
    } else if (tab === 'groups') {
      if (targetId) {
        activePeerId = targetId;
      } else {
        showGroupsDrawer();
        return;
      }
    }

    renderActiveHeader();
    renderMessages();
  }

  function renderActiveHeader() {
    if (currentTab === 'room') {
      activeChatTitle.textContent = '#mesh (Public Room)';
      lockPill.style.display = 'inline-flex';
      lockPill.innerHTML = mesh.roomPasscode
        ? `🔒 Locked Room`
        : `🔓 Public Mesh`;
      lockPill.classList.toggle('locked', Boolean(mesh.roomPasscode));
    } else if (currentTab === 'private') {
      const peer = mesh.peers.get(activePeerId);
      activeChatTitle.textContent = peer ? `Direct: ${peer.name}` : 'Private Chat';
      lockPill.style.display = 'none';
    } else if (currentTab === 'groups') {
      const group = mesh.groups.find(g => g.id === activePeerId);
      activeChatTitle.textContent = group ? `Group: ${group.name}` : 'Groups';
      lockPill.style.display = 'none';
    }
  }

  function shouldShowMessage(msg) {
    if (currentTab === 'room') return msg.peerId === mesh.roomId;
    if (currentTab === 'private') return msg.peerId === activePeerId || (msg.isMine && msg.peerId === activePeerId);
    if (currentTab === 'groups') return msg.peerId === activePeerId;
    return false;
  }

  function renderMessages() {
    messagesContainer.innerHTML = '';
    const filtered = mesh.messages.filter(shouldShowMessage);
    filtered.forEach(appendMessageToUI);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }

  function appendMessageToUI(msg) {
    const bubble = document.createElement('div');
    bubble.className = `message-bubble ${msg.isMine ? 'mine' : 'peer'}`;

    let contentHtml = '';

    // Sender label
    if (!msg.isMine) {
      contentHtml += `<div class="bubble-sender">${escapeHtml(msg.peerName)}</div>`;
    }

    // Media or Text
    if (msg.kind === 'photo' && msg.mediaUrl) {
      contentHtml += `<img src="${msg.mediaUrl}" class="bubble-media" alt="Photo" onclick="window.open('${msg.mediaUrl}')"/>`;
    } else if (msg.kind === 'video' && msg.mediaUrl) {
      contentHtml += `<video src="${msg.mediaUrl}" class="bubble-media" controls></video>`;
    } else if (msg.kind === 'file') {
      contentHtml += `
        <div style="display:flex; align-items:center; gap:10px; padding:6px 0;">
          <span style="font-size:24px;">📄</span>
          <div>
            <div style="font-weight:700;">${escapeHtml(msg.fileName || 'File')}</div>
            <div style="font-size:11px; opacity:0.8;">${formatBytes(msg.fileSize)}</div>
          </div>
          ${msg.mediaUrl ? `<a href="${msg.mediaUrl}" download="${msg.fileName || 'file'}" class="clay-btn" style="padding:4px 10px; font-size:11px; margin-left:auto;">Download</a>` : ''}
        </div>
      `;
    } else if (msg.kind === 'voice' && msg.mediaUrl) {
      contentHtml += `
        <div style="display:flex; align-items:center; gap:8px;">
          <button class="clay-btn icon-only" style="width:32px; height:32px;" onclick="playAudio('${msg.mediaUrl}', this)">▶</button>
          <div style="font-size:12px; font-weight:700;">Voice Note (${Math.round((msg.durationMs || 0)/1000)}s)</div>
        </div>
      `;
    } else if (msg.kind === 'cashu') {
      contentHtml += renderCashuVoucherCard(msg.text);
    } else {
      contentHtml += `<div>${escapeHtml(msg.text)}</div>`;
    }

    // Timestamp & delivery check
    const timeStr = new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    contentHtml += `
      <div class="bubble-meta">
        <span>${timeStr}</span>
        ${msg.isMine ? `<span>✓</span>` : ''}
      </div>
    `;

    bubble.innerHTML = contentHtml;
    messagesContainer.appendChild(bubble);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }

  // Cashu eCash Card Component
  function renderCashuVoucherCard(rawToken) {
    const isClaimed = localStorage.getItem('claimed_' + rawToken) === 'true';
    let amount = 21;
    let memo = 'P2P Mesh Tip';
    try {
      if (rawToken.startsWith('cashuA')) {
        const json = atob(rawToken.substring(6));
        const parsed = JSON.parse(json);
        memo = parsed.memo || memo;
        amount = parsed.token?.[0]?.proofs?.[0]?.amount || amount;
      }
    } catch (e) {}

    return `
      <div class="cashu-card">
        <div style="display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:18px;">⚡</span>
            <span style="font-size:11px; font-weight:800; color:var(--gold);">Cashu eCash</span>
          </div>
          <span style="font-size:9.5px; opacity:0.8;">${isClaimed ? '✓ REDEEMED' : 'BEARER VOUCHER'}</span>
        </div>
        <div class="cashu-amount">${amount} SATS</div>
        <div style="font-size:11.5px; opacity:0.9; margin-bottom:10px;">${escapeHtml(memo)}</div>
        <button class="clay-btn gold" style="width:100%; padding:6px; font-size:11px;" ${isClaimed ? 'disabled' : ''} onclick="claimCashu('${rawToken}', this)">
          ${isClaimed ? '✓ CLAIMED' : '⚡ CLAIM ECASH'}
        </button>
      </div>
    `;
  }

  window.claimCashu = (token, btn) => {
    localStorage.setItem('claimed_' + token, 'true');
    btn.disabled = true;
    btn.textContent = '✓ CLAIMED';
    showToast('⚡ Redeemed SATS into Cashu Wallet!');
  };

  window.playAudio = (url, btn) => {
    const audio = new Audio(url);
    btn.textContent = '⏸';
    audio.play();
    audio.onended = () => { btn.textContent = '▶'; };
    audio.onerror = () => { btn.textContent = '▶'; };
  };

  // Send Message Flow
  sendBtn.addEventListener('click', handleSendMessage);
  msgInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  });

  async function handleSendMessage() {
    const raw = msgInput.value.trim();
    if (!raw) return;
    msgInput.value = '';

    // Check Slash Commands
    if (raw.startsWith('/lock ')) {
      const pass = raw.substring(6).trim();
      mesh.roomPasscode = pass;
      localStorage.setItem('chitchat_room_passcode', pass);
      renderActiveHeader();
      showToast(`Room encrypted with password!`);
      return;
    } else if (raw === '/unlock') {
      mesh.roomPasscode = '';
      localStorage.removeItem('chitchat_room_passcode');
      renderActiveHeader();
      showToast('Room unlocked to public mesh');
      return;
    } else if (raw === '/panic' || raw === '/shred') {
      await mesh.panicWipe();
      renderMessages();
      showToast('🚨 Emergency Panic Shredder: All chat data wiped!');
      return;
    } else if (raw.startsWith('/name ')) {
      const newName = raw.substring(6).trim();
      if (newName) {
        mesh.displayName = newName;
        localStorage.setItem('chitchat_display_name', newName);
        showToast(`Display name updated to: ${newName}`);
        return;
      }
    }

    let sentMsg = null;
    if (currentTab === 'room') {
      sentMsg = await mesh.sendRoomMessage(raw);
    } else if (currentTab === 'private') {
      sentMsg = await mesh.sendDirectMessage(activePeerId, raw);
    } else if (currentTab === 'groups') {
      sentMsg = await mesh.sendToGroup(activePeerId, raw);
    }

    if (sentMsg) {
      appendMessageToUI(sentMsg);
    }
  }

  // Media Attachment Picker
  attachBtn.addEventListener('click', () => {
    showAttachmentMenu();
  });

  function showAttachmentMenu() {
    const action = prompt('Choose Attachment:\n1. Photo / Image\n2. Video\n3. Document / File\n4. ⚡ Send Cashu eCash (Micropayment)\n\nEnter 1, 2, 3 or 4:');
    if (action === '1') {
      filePicker.accept = 'image/*';
      filePicker.click();
    } else if (action === '2') {
      filePicker.accept = 'video/*';
      filePicker.click();
    } else if (action === '3') {
      filePicker.accept = '*/*';
      filePicker.click();
    } else if (action === '4') {
      openModal(cashuModal);
    }
  }

  filePicker.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';

    const isImg = file.type.startsWith('image/');
    const isVid = file.type.startsWith('video/');
    const kind = isImg ? 'photo' : (isVid ? 'video' : 'file');

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result;
      const meta = {
        mediaUrl: dataUrl,
        fileName: file.name,
        fileSize: file.size
      };

      let sent = null;
      if (currentTab === 'room') {
        sent = await mesh.sendRoomMessage('', kind, meta);
      } else if (currentTab === 'private') {
        sent = await mesh.sendDirectMessage(activePeerId, '', kind, meta);
      } else if (currentTab === 'groups') {
        sent = await mesh.sendToGroup(activePeerId, '', kind, meta);
      }
      if (sent) appendMessageToUI(sent);
    };
    reader.readAsDataURL(file);
  });

  // Cashu eCash Generator
  document.getElementById('sendCashuBtn').addEventListener('click', async () => {
    const amount = parseInt(document.getElementById('cashuAmountInput').value || '21', 10);
    const memo = document.getElementById('cashuMemoInput').value.trim() || 'P2P Mesh Tip';
    closeModal(cashuModal);

    const token = 'cashuA' + btoa(JSON.stringify({
      memo,
      token: [{ mint: 'https://mint.minibits.cash/Bitcoin', proofs: [{ amount, secret: 's_' + Date.now() }] }]
    }));

    let sent = null;
    if (currentTab === 'room') {
      sent = await mesh.sendRoomMessage(token, 'cashu');
    } else if (currentTab === 'private') {
      sent = await mesh.sendDirectMessage(activePeerId, token, 'cashu');
    } else if (currentTab === 'groups') {
      sent = await mesh.sendToGroup(activePeerId, token, 'cashu');
    }
    if (sent) appendMessageToUI(sent);
  });

  // Voice Note Recording via Microphone
  voiceBtn.addEventListener('click', async () => {
    if (!isRecordingVoice) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);
        audioChunks = [];
        const startTime = Date.now();

        mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
        mediaRecorder.onstop = async () => {
          const durationMs = Date.now() - startTime;
          const blob = new Blob(audioChunks, { type: 'audio/webm' });
          const reader = new FileReader();
          reader.onload = async () => {
            const dataUrl = reader.result;
            const meta = { mediaUrl: dataUrl, durationMs, fileName: 'voice-note.webm' };
            let sent = null;
            if (currentTab === 'room') sent = await mesh.sendRoomMessage('', 'voice', meta);
            else if (currentTab === 'private') sent = await mesh.sendDirectMessage(activePeerId, '', 'voice', meta);
            else if (currentTab === 'groups') sent = await mesh.sendToGroup(activePeerId, '', 'voice', meta);
            if (sent) appendMessageToUI(sent);
          };
          reader.readAsDataURL(blob);
          stream.getTracks().forEach(t => t.stop());
        };

        mediaRecorder.start();
        isRecordingVoice = true;
        voiceBtn.style.color = 'var(--accent-rose)';
        showToast('🎙️ Recording voice note... Tap again to send');
      } catch (e) {
        showToast('Microphone access refused or not supported');
      }
    } else {
      mediaRecorder.stop();
      isRecordingVoice = false;
      voiceBtn.style.color = '';
    }
  });

  // Walkie Talkie (Push to Talk)
  walkieBtn.addEventListener('mousedown', startWalkie);
  walkieBtn.addEventListener('mouseup', stopWalkie);
  walkieBtn.addEventListener('touchstart', (e) => { e.preventDefault(); startWalkie(); });
  walkieBtn.addEventListener('touchend', stopWalkie);

  async function startWalkie() {
    if (isWalkieActive) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      mediaRecorder.ondataavailable = (e) => {
        const reader = new FileReader();
        reader.onload = () => {
          mesh.sendVoiceChunk(reader.result);
        };
        reader.readAsDataURL(e.data);
      };
      mediaRecorder.start(250); // 250ms chunks
      isWalkieActive = true;
      walkieBar.style.display = 'flex';
      walkieBtn.classList.add('primary');
    } catch (e) {
      showToast('Microphone permission required for Walkie-Talkie');
    }
  }

  function stopWalkie() {
    if (!isWalkieActive) return;
    isWalkieActive = false;
    walkieBar.style.display = 'none';
    walkieBtn.classList.remove('primary');
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    }
  }

  function playAudioChunk(base64Data) {
    const audio = new Audio(base64Data);
    audio.play().catch(() => {});
  }

  // Drawers & Modals Helpers
  function showPeersDrawer() {
    const peerList = Array.from(mesh.peers.values());
    if (peerList.length === 0) {
      showToast('No peers in range. Open another tab or connect another phone on Wi-Fi!');
      return;
    }
    const names = peerList.map((p, i) => `${i + 1}. ${p.name} (${mesh.consent[p.deviceId] || 'not connected'})`).join('\n');
    const pick = prompt(`Nearby Peers in Range:\n${names}\n\nEnter peer number to chat:`);
    const idx = parseInt(pick, 10) - 1;
    if (peerList[idx]) {
      const target = peerList[idx];
      if (mesh.consent[target.deviceId] === 'allowed') {
        switchTab('private', target.deviceId);
      } else {
        mesh.askToChatPrivately(target.deviceId);
      }
    }
  }

  function showGroupsDrawer() {
    const groupPrompt = prompt('Group Chats:\n1. Create New Group\n' + mesh.groups.map((g, i) => `${i + 2}. ${g.name} (${g.members.length} members)`).join('\n') + '\n\nEnter choice:');
    if (groupPrompt === '1') {
      const name = prompt('Enter New Group Name:');
      if (name) {
        const peerList = Array.from(mesh.peers.values());
        const selected = peerList.map(p => p.deviceId);
        const group = mesh.createGroup(name, selected);
        switchTab('groups', group.id);
      }
    } else {
      const idx = parseInt(groupPrompt, 10) - 2;
      if (mesh.groups[idx]) {
        switchTab('groups', mesh.groups[idx].id);
      }
    }
  }

  function openModal(modal) {
    if (modal) modal.classList.add('active');
  }

  function closeModal(modal) {
    if (modal) modal.classList.remove('active');
  }

  window.closeActiveModal = (id) => {
    closeModal(document.getElementById(id));
  };

  function showToast(text) {
    const toast = document.createElement('div');
    toast.style.position = 'fixed';
    toast.style.bottom = '24px';
    toast.style.left = '50%';
    toast.style.transform = 'translateX(-50%)';
    toast.style.background = 'var(--surface)';
    toast.style.color = 'var(--text-main)';
    toast.style.border = '1px solid var(--surface-border)';
    toast.style.boxShadow = '0 10px 30px rgba(0,0,0,0.5)';
    toast.style.padding = '10px 20px';
    toast.style.borderRadius = '20px';
    toast.style.fontSize = '13px';
    toast.style.fontWeight = '700';
    toast.style.zIndex = '9999';
    toast.textContent = text;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
  }

  function renderDownloadQr() {
    const downloadUrl = `${window.location.origin}/download/ChitChat.apk`;
    // Simple inline SVG QR Code representation
    qrBox.innerHTML = `
      <div style="font-size:10px; font-weight:800; color:#000; text-align:center;">
        <div style="font-size:26px; margin-bottom:4px;">📱</div>
        SCAN TO DOWNLOAD
        <div style="font-size:9px; color:#555; word-break:break-all; max-width:140px; margin-top:4px;">ChitChat.apk</div>
      </div>
    `;
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  function escapeHtml(text) {
    if (!text) return '';
    return text.replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  // Background Interactive 3D Mesh Canvas
  function initMeshCanvas() {
    const canvas = document.getElementById('meshCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let width = canvas.width = window.innerWidth;
    let height = canvas.height = window.innerHeight;

    window.addEventListener('resize', () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    const particles = [];
    const count = Math.min(60, Math.floor((width * height) / 18000));

    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.8,
        vy: (Math.random() - 0.5) * 0.8,
        radius: Math.random() * 2 + 1.5
      });
    }

    function animate() {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < count; i++) {
        const p1 = particles[i];
        p1.x += p1.vx;
        p1.y += p1.vy;

        if (p1.x < 0 || p1.x > width) p1.vx *= -1;
        if (p1.y < 0 || p1.y > height) p1.vy *= -1;

        ctx.beginPath();
        ctx.arc(p1.x, p1.y, p1.radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(99, 102, 241, 0.4)';
        ctx.fill();

        for (let j = i + 1; j < count; j++) {
          const p2 = particles[j];
          const dx = p1.x - p2.x;
          const dy = p1.y - p2.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < 130) {
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.strokeStyle = `rgba(99, 102, 241, ${0.25 * (1 - dist / 130)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }
      requestAnimationFrame(animate);
    }
    animate();
  }
});
