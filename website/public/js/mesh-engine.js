/**
 * ChitChat Web P2P Mesh Engine
 * Implements gossip mesh routing, 7-hop TTL, multi-transport (BroadcastChannel + WebSocket LAN),
 * consent protocol, groups, and IndexedDB message persistence.
 */
class MeshEngine {
  constructor() {
    this.kServiceId = 'com.meshtalk.offline.chat';
    this.kMaxHops = 7;
    this.roomId = '#mesh';

    // Device Identity
    this.deviceId = localStorage.getItem('chitchat_device_id') || this._generateId('dev_');
    localStorage.setItem('chitchat_device_id', this.deviceId);

    this.displayName = localStorage.getItem('chitchat_display_name') || 'MeshUser_' + this.deviceId.slice(-4);
    localStorage.setItem('chitchat_display_name', this.displayName);

    this.roomPasscode = localStorage.getItem('chitchat_room_passcode') || '';

    // State
    this.peers = new Map(); // deviceId -> { deviceId, name, lastSeen, transport }
    this.seenUids = new Set();
    this.consent = JSON.parse(localStorage.getItem('chitchat_consent') || '{}'); // deviceId -> state
    this.groups = JSON.parse(localStorage.getItem('chitchat_groups') || '[]');
    this.messages = []; // in-memory loaded chat history
    
    // Daily free quota (60 messages)
    this.dailyFreeLimit = 60;
    this.isPro = localStorage.getItem('chitchat_is_pro') === 'true';

    // Event callbacks
    this.onPeersChanged = null;
    this.onMessageReceived = null;
    this.onConsentReceived = null;
    this.onGroupInvite = null;
    this.onStatusLine = null;
    this.onVoiceReceived = null;

    // Transports
    this.broadcastChannel = null;
    this.socket = null;
    this.socketConnected = false;
  }

  _generateId(prefix = '') {
    return prefix + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
  }

  _isRealHumanName(name) {
    if (!name || typeof name !== 'string') return false;
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 32) return false;
    const lower = trimmed.toLowerCase();
    if (
      trimmed.startsWith('MeshUser_') ||
      trimmed.startsWith('Peer_') ||
      trimmed.startsWith('node_') ||
      trimmed.startsWith('dev_') ||
      lower.includes('bot') ||
      lower.includes('crawl') ||
      lower.includes('spider') ||
      lower.includes('probe') ||
      lower.includes('checker') ||
      lower === 'anonymous' ||
      lower === 'unknown'
    ) {
      return false;
    }
    return true;
  }

  async init() {
    await this._initDatabase();
    this._initBroadcastChannel();
    this._initWebSocket();

    // Fast cloud mesh synchronization over the internet (1000ms for instantaneous cross-device chat)
    setInterval(() => this._syncWithCloud(), 1000);
    this._syncWithCloud();

    // Periodic heartbeat (3s) to prune stale peers and broadcast presence
    setInterval(() => this._heartbeat(), 3000);

    // Instant sync whenever user switches to tab or unlocks phone
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        this._syncWithCloud();
        if (this._isRealHumanName(this.displayName)) {
          this._broadcastPresence();
        }
      }
    });
    window.addEventListener('focus', () => {
      this._syncWithCloud();
      if (this._isRealHumanName(this.displayName)) {
        this._broadcastPresence();
      }
    });

    // Leave beacon on tab close / reload: instantly tells server to prune peer
    const sendLeaveBeacon = () => {
      try {
        const leaveUrl = `/api/mesh/leave?room=${encodeURIComponent(this.roomId || '#mesh')}&device=${encodeURIComponent(this.deviceId)}`;
        if (navigator.sendBeacon) {
          navigator.sendBeacon(leaveUrl);
        } else {
          fetch(leaveUrl, { method: 'POST', keepalive: true }).catch(() => {});
        }
      } catch (e) {}
    };
    window.addEventListener('beforeunload', sendLeaveBeacon);
    window.addEventListener('pagehide', sendLeaveBeacon);

    // Initial announce only if user has a real human name
    if (this._isRealHumanName(this.displayName)) {
      setTimeout(() => this._broadcastPresence(), 400);
    }
  }

  setDisplayName(newName) {
    if (!newName || !newName.trim()) return;
    this.displayName = newName.trim();
    localStorage.setItem('chitchat_display_name', this.displayName);

    // Update WebSocket profile
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify({
          type: 'profile',
          name: this.displayName,
          deviceId: this.deviceId,
          roomId: this.roomId || '#mesh'
        }));
      } catch (e) {}
    }

    // Broadcast presence immediately
    if (this._isRealHumanName(this.displayName)) {
      this._broadcastPresence();
    }

    // Trigger cloud sync to update KV
    this._syncWithCloud();
  }

  // IndexedDB setup - starts 100% clean every session
  _initDatabase() {
    return new Promise((resolve) => {
      // Clear in-memory and local storage message history on startup
      this.messages = [];
      try {
        localStorage.removeItem('chitchat_messages');
      } catch (e) {}

      const request = indexedDB.open('ChitChatWebDB', 2);
      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('messages')) {
          const store = db.createObjectStore('messages', { keyPath: 'id', autoIncrement: true });
          store.createIndex('peerId', 'peerId', { unique: false });
          store.createIndex('uid', 'uid', { unique: false });
        }
      };
      request.onsuccess = (e) => {
        this.db = e.target.result;
        // Wipe historical store so user always starts with a clean fresh mesh
        try {
          const tx = this.db.transaction('messages', 'readwrite');
          tx.objectStore('messages').clear();
        } catch (err) {}
        this.messages = [];
        resolve();
      };
      request.onerror = () => {
        this.messages = [];
        resolve();
      };
    });
  }

  async saveMessage(msg) {
    this.messages.push(msg);
  }

  // Cross-tab zero-latency local mesh
  _initBroadcastChannel() {
    if (typeof BroadcastChannel !== 'undefined') {
      this.broadcastChannel = new BroadcastChannel('chitchat_mesh_channel');
      this.broadcastChannel.onmessage = (event) => {
        this._handleIncomingPacket(event.data, 'broadcast_channel');
      };
    }
  }

  // Multi-device internet & LAN WebSocket mesh
  _initWebSocket() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${location.host}/mesh-relay?room=${encodeURIComponent(this.roomId || '#mesh')}&device=${encodeURIComponent(this.deviceId)}&name=${encodeURIComponent(this.displayName)}`;

    try {
      this.socket = new WebSocket(wsUrl);
      this.socket.onopen = () => {
        this.socketConnected = true;
        if (this._isRealHumanName(this.displayName)) {
          this.socket.send(JSON.stringify({
            type: 'profile',
            name: this.displayName,
            deviceId: this.deviceId,
            roomId: this.roomId || '#mesh'
          }));
          this._broadcastPresence();
        }
      };
      this.socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'peer_joined' || data.type === 'peer_updated') {
            if (data.peer && data.peer.deviceId !== this.deviceId && this._isRealHumanName(data.peer.name)) {
              this._recordPeer(data.peer.deviceId, data.peer.name, 'internet');
            }
          } else if (data.type === 'peer_left') {
            this.peers.delete(data.deviceId);
            this._notifyPeersChanged();
          } else if (data.type === 'mesh_envelope') {
            this._handleIncomingPacket(data.envelope, 'internet');
          } else if (data.type === 'CHAT_MESSAGE' || data.type === 'chat_message') {
            const env = data.payload || data;
            this._handleIncomingPacket(env, 'internet');
          } else if (data.type === 'welcome') {
            if (data.peers) {
              data.peers.forEach(p => {
                if (p.deviceId !== this.deviceId && this._isRealHumanName(p.name)) {
                  this._recordPeer(p.deviceId, p.name, 'internet');
                }
              });
            }
            // Welcome history is empty on initial join for clean slate
            if (Array.isArray(data.history)) {
              data.history.forEach(item => {
                const env = item.envelope || item.payload || item;
                this._handleIncomingPacket(env, 'internet_history');
              });
            }
          }
        } catch (e) {}
      };
      this.socket.onclose = () => {
        this.socketConnected = false;
        setTimeout(() => this._initWebSocket(), 3000);
      };
    } catch (e) {}
  }

  // Real-time synchronization over the internet with Cloudflare KV
  async _syncWithCloud() {
    try {
      const nameParam = this._isRealHumanName(this.displayName) ? encodeURIComponent(this.displayName) : '';
      const res = await fetch(
        `/api/mesh/sync?room=${encodeURIComponent(this.roomId || '#mesh')}&device=${encodeURIComponent(this.deviceId)}&name=${nameParam}&since=${this.lastSyncTimestamp || 0}`,
        {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' }
        }
      );
      if (!res.ok) return;
      const data = await res.json();
      this.lastSyncTimestamp = data.timestamp || Date.now();

      if (Array.isArray(data.peers)) {
        const liveIds = new Set();
        data.peers.forEach(p => {
          if (p.deviceId !== this.deviceId && this._isRealHumanName(p.name)) {
            liveIds.add(p.deviceId);
            this._recordPeer(p.deviceId, p.name, 'internet');
          }
        });
      }

      if (Array.isArray(data.history)) {
        for (const item of data.history) {
          await this._handleIncomingPacket(item, 'cloud_sync');
        }
      }
    } catch (e) {}
  }

  _recordPeer(deviceId, name, transport) {
    if (!deviceId || deviceId === this.deviceId) return;
    if (!this._isRealHumanName(name)) return; // Strictly ignore bots and auto-generated IDs

    const cleanName = name.trim();
    const existing = this.peers.get(deviceId);
    if (!existing || existing.name !== cleanName) {
      this.peers.set(deviceId, {
        deviceId,
        id: deviceId,
        name: cleanName,
        transport: transport || 'internet',
        lastSeen: Date.now()
      });
      this._notifyPeersChanged();
    } else {
      existing.lastSeen = Date.now();
    }
  }

  _broadcastPresence() {
    if (!this._isRealHumanName(this.displayName)) return;
    this._sendRaw({
      t: 'ping',
      type: 'ping',
      from: this.deviceId,
      senderId: this.deviceId,
      name: this.displayName,
      senderName: this.displayName,
      at: Date.now(),
      timestamp: Date.now()
    });
  }

  _heartbeat() {
    const now = Date.now();
    // Prune peers not heard from in 15 seconds (prevents ghost/fake peers)
    let changed = false;
    for (const [id, peer] of this.peers.entries()) {
      if (now - peer.lastSeen > 15000 || !this._isRealHumanName(peer.name)) {
        this.peers.delete(id);
        changed = true;
      }
    }
    if (changed) this._notifyPeersChanged();
    if (this._isRealHumanName(this.displayName)) {
      this._broadcastPresence();
    }
  }

  _notifyPeersChanged() {
    if (this.onPeersChanged) {
      this.onPeersChanged(Array.from(this.peers.values()));
    }
  }

  // Sends packet over available transports
  _sendRaw(payload, toDeviceId = null) {
    const targetRoom = this.roomId || '#mesh';
    const packet = {
      type: 'mesh_envelope',
      to: toDeviceId,
      envelope: payload,
      payload: payload,
      roomId: targetRoom
    };

    // 1. BroadcastChannel (local cross-tab)
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(packet);
      } catch (e) {}
    }

    // 2. WebSocket (real-time internet push)
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify(packet));
      } catch (e) {}
    }

    // 3. HTTP Mesh Relay fallback (guarantees cross-device global sync & persistence)
    const t = payload.t || payload.type;
    if (t === 'msg' || t === 'CHAT_MESSAGE' || t === 'gmsg' || t === 'voice' || payload.text || payload.mediaData) {
      fetch(`/api/mesh/send?room=${encodeURIComponent(targetRoom)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(packet),
        keepalive: true
      })
      .then(r => r.json())
      .then(resp => {
        if (resp && resp.id) this.seenUids.add(resp.id);
      })
      .catch(() => {});
    }
  }

  async _handleIncomingPacket(raw, transport) {
    if (!raw) return;
    const env = raw.payload || raw.envelope || raw;
    if (!env) return;

    const fromId = env.senderId || env.from;
    const senderName = env.senderName || env.name;
    if (fromId === this.deviceId) return;

    // Record presence of sender ONLY if it's a real human name
    if (fromId && this._isRealHumanName(senderName)) {
      this._recordPeer(fromId, senderName, transport || 'internet');
    }

    if (env.t === 'ping' || env.type === 'ping') {
      if (this._isRealHumanName(this.displayName)) {
        this._sendRaw({
          t: 'pong',
          type: 'pong',
          from: this.deviceId,
          senderId: this.deviceId,
          name: this.displayName,
          senderName: this.displayName,
          at: Date.now(),
          timestamp: Date.now()
        });
      }
      return;
    }

    if (env.t === 'pong' || env.type === 'pong') return;

    // Deduplication check
    const uid = env.id || env.uid;
    if (uid) {
      if (this.seenUids.has(uid)) return;
      this.seenUids.add(uid);
      if (this.seenUids.size > 1500) {
        const first = this.seenUids.values().next().value;
        this.seenUids.delete(first);
      }
    }

    if (env.t === 'dmreq' || env.type === 'dmreq') {
      this._onDmRequest(env);
      return;
    }
    if (env.t === 'dmok' || env.type === 'dmok') {
      this._onDmAnswer(env, true);
      return;
    }
    if (env.t === 'dmno' || env.type === 'dmno') {
      this._onDmAnswer(env, false);
      return;
    }
    if (env.t === 'gmsg' || env.type === 'gmsg') {
      await this._onGroupMessage(env);
      return;
    }
    if (env.t === 'ginv' || env.type === 'ginv') {
      this._onGroupInvite(env);
      return;
    }
    if (env.t === 'voice' || env.type === 'voice' || env.mediaType === 'audio') {
      if (this.onVoiceReceived) this.onVoiceReceived(env);
    }

    // Default: chat message processing
    await this._onMessageEnvelope(env);
  }

  async _onMessageEnvelope(env) {
    const fromId = env.senderId || env.from || 'peer_node';
    const target = env.targetId || env.to || '#mesh';
    const isDirect = target && target !== '#mesh' && target === this.deviceId;
    const isRoom = !target || target === '#mesh' || target === this.roomId;
    if (!isDirect && !isRoom) return;

    let body = env.text !== undefined ? env.text : (env.body || '');
    let isEncrypted = env.enc === true || (typeof CryptoEngine !== 'undefined' && CryptoEngine.isEncrypted(body));
    let decryptedBody = body;

    if (isEncrypted && typeof CryptoEngine !== 'undefined') {
      if (this.roomPasscode) {
        const dec = await CryptoEngine.decrypt(body, this.roomPasscode);
        if (dec !== null) {
          decryptedBody = dec;
          isEncrypted = false;
        }
      }
    }

    const uid = env.id || env.uid || this._generateId('msg_');
    const msg = {
      id: uid,
      uid: uid,
      senderId: fromId,
      senderName: env.senderName || env.name || 'Nearby Peer',
      peerId: isRoom ? this.roomId : fromId,
      peerName: env.senderName || env.name || 'Nearby Peer',
      kind: env.mediaType || (env.kind === 'voice' ? 'audio' : (env.kind || 'text')),
      mediaType: env.mediaType || (env.kind === 'voice' ? 'audio' : (env.kind || null)),
      mediaData: env.mediaData || env.mediaUrl || null,
      fileName: env.fileName || null,
      fileSize: env.fileSize || 0,
      durationMs: env.durationMs || null,
      text: decryptedBody,
      rawBody: body,
      isEncrypted: isEncrypted,
      targetId: target,
      timestamp: Number(env.timestamp || env.at || Date.now()),
      createdAt: Number(env.timestamp || env.at || Date.now()),
      hops: typeof env.hops === 'number' ? env.hops : 1,
      roomId: env.roomId || this.roomId || '#mesh',
      isMine: false,
      status: 'delivered'
    };

    // Avoid duplicate message objects in state
    if (!this.messages.some(m => (m.id && m.id === uid) || (m.uid && m.uid === uid))) {
      await this.saveMessage(msg);
      if (this.onMessageReceived) this.onMessageReceived(msg);
    }
  }

  // Unified send message method matching app.js controller
  async sendMessage(opts = {}) {
    const text = opts.text || '';
    const targetId = opts.targetId || '#mesh';
    const mediaType = opts.mediaType || null;
    const mediaData = opts.mediaData || null;
    const fileName = opts.fileName || null;
    const fileSize = opts.fileSize || null;

    if (!text && !mediaData) return null;

    const uid = this._generateId('msg_');
    const isLocked = Boolean(this.roomPasscode && this.roomPasscode.trim().length > 0);
    let outboundBody = text;

    if (isLocked && text && typeof CryptoEngine !== 'undefined') {
      try {
        outboundBody = await CryptoEngine.encrypt(text, this.roomPasscode.trim());
      } catch (e) {}
    }

    const localMsg = {
      id: uid,
      uid: uid,
      senderId: this.deviceId,
      senderName: this.displayName,
      peerId: targetId === '#mesh' ? this.roomId : targetId,
      peerName: this.displayName,
      kind: mediaType || 'text',
      mediaType: mediaType,
      mediaData: mediaData,
      fileName: fileName,
      fileSize: fileSize,
      durationMs: opts.durationMs || null,
      text: text,
      body: outboundBody,
      rawBody: outboundBody,
      isEncrypted: isLocked,
      targetId: targetId,
      timestamp: Date.now(),
      createdAt: Date.now(),
      hops: 1,
      roomId: this.roomId || '#mesh',
      isMine: true,
      status: 'sent'
    };

    this.seenUids.add(uid);
    await this.saveMessage(localMsg);

    const envelope = {
      t: 'msg',
      type: 'CHAT_MESSAGE',
      uid: uid,
      id: uid,
      from: this.deviceId,
      senderId: this.deviceId,
      name: this.displayName,
      senderName: this.displayName,
      body: outboundBody,
      text: outboundBody,
      mediaType: mediaType,
      mediaData: mediaData,
      fileName: fileName,
      fileSize: fileSize,
      to: targetId,
      targetId: targetId,
      at: localMsg.timestamp,
      timestamp: localMsg.timestamp,
      ttl: this.kMaxHops,
      enc: isLocked,
      roomId: this.roomId || '#mesh'
    };

    this._sendRaw(envelope, targetId === '#mesh' ? null : targetId);
    return localMsg;
  }

  // Backward compatibility alias for app.js
  sendConsentRequest(peerDeviceId) {
    return this.askToChatPrivately(peerDeviceId);
  }

  async sendRoomMessage(text, kind = 'text', mediaMeta = {}) {
    return this.sendMessage({
      text,
      mediaType: kind === 'voice' ? 'audio' : kind,
      targetId: '#mesh',
      ...mediaMeta
    });
  }

  async sendDirectMessage(peerDeviceId, text, kind = 'text', mediaMeta = {}) {
    return this.sendMessage({
      text,
      mediaType: kind,
      targetId: peerDeviceId,
      ...mediaMeta
    });
  }

  // Private Chat Consent Workflow
  askToChatPrivately(peerDeviceId) {
    this.consent[peerDeviceId] = 'asked';
    this._persistConsent();
    this._sendRaw({
      t: 'dmreq',
      to: peerDeviceId,
      from: this.deviceId,
      name: this.displayName
    }, peerDeviceId);
    if (this.onStatusLine) this.onStatusLine(`Asked ${this.peers.get(peerDeviceId)?.name || 'peer'} for private chat`);
  }

  answerPrivateRequest(peerDeviceId, allow) {
    this.consent[peerDeviceId] = allow ? 'allowed' : 'blocked';
    this._persistConsent();
    this._sendRaw({
      t: allow ? 'dmok' : 'dmno',
      to: peerDeviceId,
      from: this.deviceId,
      name: this.displayName
    }, peerDeviceId);
  }

  _onDmRequest(env) {
    if (this.consent[env.from] === 'allowed') {
      this.answerPrivateRequest(env.from, true);
      return;
    }
    if (this.consent[env.from] === 'blocked') {
      this.answerPrivateRequest(env.from, false);
      return;
    }
    this.consent[env.from] = 'incoming';
    this._persistConsent();
    if (this.onConsentReceived) this.onConsentReceived(env.from, env.name);
  }

  _onDmAnswer(env, allowed) {
    this.consent[env.from] = allowed ? 'allowed' : 'refused';
    this._persistConsent();
    if (this.onStatusLine) {
      this.onStatusLine(`${env.name || 'Peer'} ${allowed ? 'accepted' : 'declined'} private chat`);
    }
  }

  _persistConsent() {
    localStorage.setItem('chitchat_consent', JSON.stringify(this.consent));
  }

  // Group Chats
  createGroup(name, memberDeviceIds) {
    const group = {
      id: '#g:' + this._generateId(),
      name,
      createdAt: Date.now(),
      members: [
        { deviceId: this.deviceId, name: this.displayName },
        ...memberDeviceIds.map(id => ({ deviceId: id, name: this.peers.get(id)?.name || 'Member' }))
      ]
    };
    this.groups.push(group);
    localStorage.setItem('chitchat_groups', JSON.stringify(this.groups));

    // Send invites
    memberDeviceIds.forEach(id => {
      this._sendRaw({
        t: 'ginv',
        to: id,
        from: this.deviceId,
        name: this.displayName,
        group
      }, id);
    });

    return group;
  }

  async sendToGroup(groupId, text, kind = 'text', mediaMeta = {}) {
    const group = this.groups.find(g => g.id === groupId);
    if (!group) return null;

    const uid = this._generateId('gmsg_');
    const env = {
      t: 'gmsg',
      uid,
      gid: groupId,
      from: this.deviceId,
      name: this.displayName,
      body: text,
      kind,
      ttl: this.kMaxHops,
      at: Date.now(),
      ...mediaMeta
    };

    const localMsg = {
      uid,
      peerId: groupId,
      peerName: this.displayName,
      kind,
      text,
      mediaUrl: mediaMeta.mediaUrl || null,
      fileName: mediaMeta.fileName || null,
      fileSize: mediaMeta.fileSize || 0,
      durationMs: mediaMeta.durationMs || null,
      isMine: true,
      status: 'sent',
      createdAt: Date.now()
    };

    await this.saveMessage(localMsg);
    this._sendRaw(env);
    return localMsg;
  }

  async _onGroupMessage(env) {
    const group = this.groups.find(g => g.id === env.gid);
    if (!group) return;

    const msg = {
      uid: env.uid,
      peerId: env.gid,
      peerName: env.name || 'Group Member',
      kind: env.kind || 'text',
      text: env.body || '',
      mediaUrl: env.mediaUrl || null,
      fileName: env.fileName || null,
      fileSize: env.fileSize || 0,
      durationMs: env.durationMs || null,
      isMine: false,
      status: 'delivered',
      createdAt: env.at || Date.now()
    };

    await this.saveMessage(msg);
    if (this.onMessageReceived) this.onMessageReceived(msg);

    // Relay if ttl > 1
    if (env.ttl > 1) {
      this._sendRaw({ ...env, ttl: env.ttl - 1 });
    }
  }

  _onGroupInvite(env) {
    if (!env.group) return;
    if (!this.groups.some(g => g.id === env.group.id)) {
      this.groups.push(env.group);
      localStorage.setItem('chitchat_groups', JSON.stringify(this.groups));
      if (this.onGroupInvite) this.onGroupInvite(env.group);
    }
  }

  // Voice Walkie Talkie Stream
  sendVoiceChunk(base64Audio) {
    this._sendRaw({
      t: 'voice',
      from: this.deviceId,
      name: this.displayName,
      chunk: base64Audio
    });
  }

  // Emergency Panic Shredder
  async panicWipe() {
    this.messages = [];
    localStorage.removeItem('chitchat_messages');
    localStorage.removeItem('chitchat_consent');
    localStorage.removeItem('chitchat_groups');
    localStorage.removeItem('chitchat_room_passcode');
    this.consent = {};
    this.groups = [];
    this.roomPasscode = '';

    if (this.db) {
      const tx = this.db.transaction('messages', 'readwrite');
      tx.objectStore('messages').clear();
    }
  }

  // Message Quota Manager
  _consumeMessageQuota() {
    if (this.isPro) return true;
    const today = new Date().toISOString().slice(0, 10);
    const savedDate = localStorage.getItem('chitchat_quota_date');
    let count = parseInt(localStorage.getItem('chitchat_quota_count') || '0', 10);

    if (savedDate !== today) {
      count = 0;
      localStorage.setItem('chitchat_quota_date', today);
    }

    if (count >= this.dailyFreeLimit) {
      return false;
    }

    count++;
    localStorage.setItem('chitchat_quota_count', count.toString());
    return true;
  }

  getQuotaStatus() {
    if (this.isPro) return { isPro: true, remaining: Infinity, limit: Infinity };
    const today = new Date().toISOString().slice(0, 10);
    const savedDate = localStorage.getItem('chitchat_quota_date');
    let count = parseInt(localStorage.getItem('chitchat_quota_count') || '0', 10);
    if (savedDate !== today) count = 0;
    return {
      isPro: false,
      used: count,
      remaining: Math.max(0, this.dailyFreeLimit - count),
      limit: this.dailyFreeLimit
    };
  }
}

window.MeshEngine = MeshEngine;
