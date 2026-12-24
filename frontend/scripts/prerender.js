import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, "../dist");

// 1. Comprehensive SEO Routes Registry
const SEO_ROUTES = {
  "/": {
    path: "/",
    title: "Offline Messaging App Without Internet | ChitChat PRO",
    h1: "Offline Messaging App Without Internet",
    description: "ChitChat PRO is a zero-internet mesh messenger for Android. Chat, talk via push-to-talk walkie-talkie, and transfer files nearby over Bluetooth and Wi-Fi Direct.",
    keyword: "ChitChat PRO, offline messaging app without internet, Bluetooth mesh messenger, offline P2P chat, Android walkie talkie app, Wi-Fi Direct file transfer",
    badge: "100% Offline Radio Mesh",
    lead: "Direct peer-to-peer communication powered by device radio mesh. Connect nearby phones without cell towers, Wi-Fi routers, or internet data plans.",
    overview: "ChitChat PRO turns your smartphone into an independent radio node. Using multi-hop Bluetooth Low Energy and high-speed Wi-Fi Direct, nearby devices form an ad-hoc decentralized mesh network that lets you message, talk, and exchange files off the grid.",
    howItWorks: [
      { step: "01", title: "Install ChitChat PRO", desc: "Download and install the lightweight ChitChat PRO APK on any Android 8.0+ smartphone with zero account or phone number required." },
      { step: "02", title: "Connect Nearby Devices", desc: "Enable Bluetooth and Wi-Fi to automatically discover surrounding peer devices and form an encrypted local mesh network." },
      { step: "03", title: "Start Communicating", desc: "Exchange text messages, push-to-talk walkie-talkie audio, and high-speed files without cellular data or internet access." }
    ],
    supportedDevices: "Android 8.0 (Oreo) and above with Bluetooth 4.2+ and Wi-Fi Direct hardware support.",
    internetRequired: false,
    internetNote: "Offline mesh core features require zero internet. The optional Omegle Live random video chat on the website uses WebRTC and requires internet.",
    securityLimitations: "Local peer radio signals are bounded by physical range and obstacles. AES-256 encrypted payload protection prevents interception by intermediate relays.",
    useCases: [
      { title: "Road Trips and Travel", desc: "Stay coordinated between multiple vehicles on remote highways, mountain passes, and cross-border expeditions where cellular roaming is unavailable or expensive." },
      { title: "Internet Outages", desc: "Keep households, neighborhoods, and colleagues connected during severe power blackouts, fiber cuts, or regional telecom infrastructure failures." },
      { title: "Remote Locations", desc: "Maintain reliable peer-to-peer contact in wilderness trails, deep valleys, mining sites, offshore vessels, and rural regions completely outside cellular coverage." },
      { title: "Events and Festivals", desc: "Bypass suffocating cellular congestion at crowded music festivals, sporting arenas, rallies, and conventions where mobile carriers drop connections." },
      { title: "Outdoor Teams", desc: "Equip hiking expeditions, search groups, construction crews, and campus security with instant push-to-talk voice and real-time location radar coordination." },
      { title: "Emergency Communication", desc: "Provide resilient lifeline communication for families and first responders during natural disasters, floods, earthquakes, and emergency civil disruptions." }
    ],
    faqs: [
      { q: "Do both devices need ChitChat PRO installed to connect?", a: "Yes. Both devices must have ChitChat PRO installed and open (or running in the background) with Bluetooth and Wi-Fi enabled to discover each other and exchange messages." },
      { q: "What is the maximum offline communication range?", a: "Direct device-to-device range is 30 to 100 meters depending on obstacles. With mesh multi-hop relaying, messages can travel across multiple intermediate devices, extending the network coverage significantly across large campuses, hiking trails, or event venues." },
      { q: "How does mesh relaying work across intermediate devices?", a: "When a recipient is out of direct range, ChitChat PRO forwards encrypted packets through intermediate ChitChat PRO users. The intermediate devices cannot read your messages because payloads are encrypted end-to-end with AES-256." },
      { q: "Does ChitChat PRO require a SIM card or phone number?", a: "No. ChitChat PRO requires zero account registration, no phone number, no email address, and no SIM card. Your cryptographic identity is generated locally on your device." },
      { q: "Can I send voice notes or use walkie-talkie mode offline?", a: "Yes. ChitChat PRO includes real-time push-to-talk (PTT) walkie-talkie functionality that streams voice audio directly over local Wi-Fi Direct and BLE without needing cellular connectivity." },
      { q: "Can I send photos, videos, and files without internet?", a: "Yes. ChitChat PRO establishes high-speed direct peer-to-peer Wi-Fi sockets, allowing you to transfer photos, videos, documents, and APK files at speeds up to 80 MB/s without internet access." },
      { q: "Is my communication secure and encrypted?", a: "Yes. All offline peer-to-peer communications use AES-256 encryption with local cryptographic key exchange. No central server stores, monitors, or logs your conversations." },
      { q: "Does ChitChat PRO drain battery in the background?", a: "ChitChat PRO is engineered for battery efficiency using low-energy Bluetooth (BLE) discovery protocols and sleep cycles, minimizing battery impact during background mesh listening." },
      { q: "What happens if my phone is seized or inspected?", a: "ChitChat PRO includes an emergency data shredder command (/panic) that instantly overwrites and deletes all local chat histories, peer records, and cryptographic tokens from device storage." },
      { q: "What is Omegle Live and does it require internet?", a: "Omegle Live is a separate, browser-based online 1-on-1 random video chat feature that requires an active internet connection. It is not part of the offline mesh messenger." },
      { q: "Is ChitChat PRO really 100% free with no hidden subscriptions?", a: "Yes. The ChitChat PRO offline mesh messenger app for Android is 100% free to download and use with no hidden subscriptions, ads, or paywalls." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" }
    ]
  },

  "/offline-messaging": {
    path: "/offline-messaging",
    title: "Offline Chat App for Android Using Bluetooth | ChitChat PRO",
    h1: "Offline Messaging for Nearby Android Devices",
    description: "Send private, encrypted text messages to nearby Android devices without internet or cellular reception using Bluetooth and Wi-Fi Direct peer-to-peer radio.",
    keyword: "offline chat app for Android, ChitChat PRO, Bluetooth messaging, offline texting without data, local encrypted chat, P2P mesh SMS alternative",
    badge: "Direct Radio Texting",
    lead: "Send instant text messages, emojis, and broadcast alerts to nearby phones without mobile data, SIM cards, or central cloud servers.",
    overview: "ChitChat PRO's offline messaging protocol transforms each Android smartphone into an autonomous transceiver. Whether you are navigating remote trails or subway tunnels without cell signal, you can discover nearby peers, start private 1-on-1 encrypted chats, or join local public broadcast channels.",
    howItWorks: [
      { step: "01", title: "Device Pairing via BLE", desc: "Background Bluetooth scanning identifies nearby active ChitChat PRO instances within radio range without requiring manual pairing." },
      { step: "02", title: "End-to-End Encryption", desc: "Each chat session generates unique ephemeral session keys to guarantee that only the intended recipient can read your message." },
      { step: "03", title: "Store & Forward Queue", desc: "If a peer temporarily walks out of range, outgoing messages buffer securely in local memory until a relay node bridges the path." }
    ],
    supportedDevices: "Android 8.0 (API 26) through Android 14+; BLE 4.2 or 5.0+ recommended.",
    internetRequired: false,
    internetNote: "100% offline. Zero cellular data, SIM card, or Wi-Fi internet connection needed.",
    securityLimitations: "Messages cannot be delivered if all mesh nodes are beyond radio range. Message payloads are end-to-end encrypted with AES-256.",
    useCases: [
      { title: "Subway & Underground Travel", desc: "Chat with travel companions in underground metros and basements where cellular signal drops completely." },
      { title: "Remote Work Sites & Mining", desc: "Maintain real-time operational communications across construction zones, oil rigs, and agricultural expanses." },
      { title: "Campus & School Communication", desc: "Form localized student study groups and class channels without consuming limited cellular data quotas." }
    ],
    faqs: [
      { q: "Do I need a SIM card to send offline messages?", a: "No. ChitChat PRO communicates entirely over device radios (Bluetooth & Wi-Fi Direct). You can use any compatible Android device, even without a SIM card." },
      { q: "Can other nearby devices read my private chats?", a: "No. Private chats are encrypted end-to-end using AES-256. Relay devices forward raw encrypted ciphertext and cannot read the underlying content." },
      { q: "How many devices can participate in a local channel?", a: "Dozens of devices can connect simultaneously within range, broadcasting to shared channels like #mesh." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "Offline Messaging", url: "https://chitchatpro.buzz/offline-messaging" }
    ]
  },

  "/mesh-networking": {
    path: "/mesh-networking",
    title: "Bluetooth Mesh Messaging App | ChitChat PRO",
    h1: "How ChitChat PRO Mesh Networking Works",
    description: "Learn how ChitChat PRO's multi-hop Bluetooth mesh network relays encrypted packets across up to 7 devices, extending communication range without cell towers.",
    keyword: "Bluetooth mesh messaging app, ChitChat PRO, multi-hop radio mesh, disaster emergency communication network, decentralized wireless network Android",
    badge: "Multi-Hop Topology",
    lead: "Every device acts as a client and a relay router. Messages hop seamlessly across intermediary phones to span kilometers of terrain.",
    overview: "Traditional cellular networks rely on centralized base stations. When base stations fail or have no coverage, communication stops. ChitChat PRO's mesh architecture turns every active smartphone into an autonomous packet relay. By hopping packets across up to 7 intermediary nodes, our mesh network expands coverage organically as more users join.",
    howItWorks: [
      { step: "01", title: "Decentralized Routing", desc: "Nodes maintain an in-memory routing table of peer IDs, link signals, and hop counts without contacting any central coordinator." },
      { step: "02", title: "Multi-Hop Forwarding", desc: "When Node A sends to Node D through Nodes B and C, each intermediary verifies packet checksums and retransmits the encrypted payload." },
      { step: "03", title: "Self-Healing Lattice", desc: "If a relay node moves away, the network dynamically discovers alternate paths through other active nodes in milliseconds." }
    ],
    supportedDevices: "Compatible with all Android devices supporting Bluetooth LE multi-role (Advertiser + Scanner).",
    internetRequired: false,
    internetNote: "Fully self-contained mesh protocol. Does not require internet, satellite uplinks, or external base stations.",
    securityLimitations: "Network throughput decreases marginally with each additional hop. Packet lifetime is limited to 7 hops to prevent broadcast storms.",
    useCases: [
      { title: "Search & Rescue Operations", desc: "Search teams fan out across rugged mountain terrain, forming a continuous radio link back to base camp." },
      { title: "Disaster Preparedness Networks", desc: "Neighborhoods establish self-sustaining community communication grids that survive major utility failures." },
      { title: "Maritime & Coastal Boating", desc: "Flotillas of boats communicate across open water within line-of-sight peer hops without satellite fees." }
    ],
    faqs: [
      { q: "How many hops does ChitChat PRO support?", a: "ChitChat PRO supports up to 7 sequential peer hops, allowing messages to travel several hundred meters or across large facilities." },
      { q: "Does relaying messages drain my phone battery?", a: "ChitChat PRO uses low-duty BLE scanning intervals and sleep cycles, consuming approximately 1.5% to 3% battery per hour during active mesh operation." },
      { q: "What happens if an intermediary node goes offline?", a: "The mesh protocol automatically reroutes packets through other available nearby nodes with zero user intervention." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "Mesh Networking", url: "https://chitchatpro.buzz/mesh-networking" }
    ]
  },

  "/offline-walkie-talkie": {
    path: "/offline-walkie-talkie",
    title: "Offline Walkie-Talkie App Without Internet | ChitChat PRO",
    h1: "Push-to-Talk Without Mobile Data",
    description: "Turn your Android phone into an instant push-to-talk (PTT) radio. Stream real-time low-latency voice to nearby peers without mobile data or cellular service.",
    keyword: "offline walkie-talkie app without internet, ChitChat PRO, push-to-talk Android, PTT walkie-talkie Wi-Fi Direct, off-grid radio voice chat",
    badge: "Low-Latency PTT Voice",
    lead: "Instant half-duplex voice streaming at the touch of a button. Communicate directly with team members with near-zero latency.",
    overview: "Experience crystal-clear voice communication wherever cellular service is unavailable. ChitChat PRO's Push-to-Talk (PTT) engine compresses voice audio using an optimized lightweight codec and streams it directly across local high-bandwidth Wi-Fi Direct and BLE channels for real-time team coordination.",
    howItWorks: [
      { step: "01", title: "Hold to Transmit", desc: "Press and hold the PTT microphone button to claim the local voice channel and begin streaming audio packets." },
      { step: "02", title: "Low-Latency Compression", desc: "Voice is sampled and compressed on-the-fly into micro-frames designed for rapid UDP peer transmission." },
      { step: "03", title: "Immediate Playback", desc: "Receiving devices playback the audio stream in real time with sub-150ms latency across direct local radio links." }
    ],
    supportedDevices: "Android phones with microphone and Wi-Fi Direct or Bluetooth 5.0+ capabilities.",
    internetRequired: false,
    internetNote: "Operates 100% offline. No cellular plan, VOIP server, or internet connection is used.",
    securityLimitations: "Channel is half-duplex (one speaker at a time per channel). Channel range is determined by direct Wi-Fi Direct radio line-of-sight.",
    useCases: [
      { title: "Event Staff & Security", desc: "Coordinate stage crews, security teams, and ushers at crowded festivals without walkie-talkie hardware." },
      { title: "Warehouse & Logistics", desc: "Keep forklift operators and inventory managers synchronized across large fulfillment facilities." },
      { title: "Outdoor Sports & Biking", desc: "Communicate instantaneously with biking and climbing partners without taking your hands off equipment." }
    ],
    faqs: [
      { q: "Is the voice quality comparable to traditional walkie-talkies?", a: "ChitChat PRO provides significantly cleaner digital audio than analog UHF/VHF radios without static or frequency interference." },
      { q: "Can multiple people talk at the exact same moment?", a: "Like standard two-way radios, PTT operates in half-duplex mode to prevent channel collisions and ensure clear communication." },
      { q: "Does the walkie-talkie feature cost extra?", a: "PTT is available with full unlimited transmission in ChitChat PRO." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "Walkie-Talkie", url: "https://chitchatpro.buzz/offline-walkie-talkie" }
    ]
  },

  "/file-transfer": {
    path: "/file-transfer",
    title: "Share Files Without Internet on Android | ChitChat PRO",
    h1: "Fast Peer-to-Peer Offline File Transfer",
    description: "Transfer large photos, videos, and documents peer-to-peer at up to 80 MB/s under supported local network conditions with zero mobile data usage.",
    keyword: "share files without internet Android, ChitChat PRO, Wi-Fi Direct file transfer, offline P2P file sharing, fast local file transfer",
    badge: "High-Speed P2P Pipe",
    lead: "Send full-resolution images, 4K videos, APKs, and documents directly between devices at up to 80 MB/s under supported local network conditions.",
    overview: "Cloud file transfers consume precious cellular data quotas and slow down in poor coverage areas. ChitChat PRO establishes direct, point-to-point Wi-Fi Direct socket pipelines between nearby devices, allowing high-speed peer-to-peer file transfers with zero intermediate cloud servers.",
    howItWorks: [
      { step: "01", title: "Select Any File Type", desc: "Choose photos, video recordings, audio files, documents, or installed application APKs from your device." },
      { step: "02", title: "Direct Socket Link", desc: "Devices negotiate a dedicated high-bandwidth Wi-Fi Direct link with hardware-accelerated throughput." },
      { step: "03", title: "Instant Verification", desc: "Files stream with block-level SHA-256 integrity verification to guarantee bit-perfect file reception." }
    ],
    supportedDevices: "Android 8.0+ devices with Wi-Fi Direct (P2P) certification.",
    internetRequired: false,
    internetNote: "Transfers occur directly between devices over local radio. Zero internet data consumed.",
    securityLimitations: "Max theoretical speed of up to 80 MB/s depends on device Wi-Fi chips, channel congestion, and physical proximity.",
    useCases: [
      { title: "High-Res Photo & Video Sharing", desc: "Photographers and travelers share original uncompressed 4K media without cloud compression." },
      { title: "App & APK Distribution", desc: "Share essential utility APKs and offline maps with friends who have no cellular data access." },
      { title: "Field Data & Document Exchange", desc: "Surveys, blueprints, and sensor logs shared immediately between engineers at remote job sites." }
    ],
    faqs: [
      { q: "Does file transfer compress my images or videos?", a: "Never. ChitChat PRO transfers byte-for-byte exact copies of your files without downsampling or quality degradation." },
      { q: "What is the maximum transfer speed?", a: "Speeds reach up to 80 MB/s under supported local 5GHz Wi-Fi Direct conditions. Typical transfers average 25-50 MB/s." },
      { q: "Are there limits on file sizes?", a: "ChitChat PRO Free allows files up to 25 MB. ChitChat PRO removes size limits entirely." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "File Transfer", url: "https://chitchatpro.buzz/file-transfer" }
    ]
  },

  "/download": {
    path: "/download",
    title: "Download ChitChat PRO APK – Offline Mesh Messenger",
    h1: "Download the Official ChitChat PRO APK",
    description: "Download the official ChitChat PRO APK v1.0.0 for Android 8.0+. Enjoy 100% offline peer-to-peer messaging, file sharing, and push-to-talk walkie-talkie.",
    keyword: "ChitChat PRO APK download, download ChitChat.apk, verified offline messenger APK, free Android 8+ APK download",
    badge: "Official Android APK",
    lead: "Get the latest official release of ChitChat PRO. Direct APK download, virus-scanned, verified cryptographic signature, and instant offline setup.",
    overview: "ChitChat PRO v1.0.0 is packaged as a standalone Android APK that installs cleanly on all modern Android smartphones. It requires zero cloud account creation, zero phone numbers, and zero tracking permissions. Download once and chat forever without internet access.",
    howItWorks: [
      { step: "01", title: "Download APK", desc: "Tap Download to save the verified ChitChat.apk package to your Android device." },
      { step: "02", title: "Grant Radio Permissions", desc: "Allow Bluetooth Nearby Devices and Location permissions (required by Android OS for BLE beaconing)." },
      { step: "03", title: "Launch and Mesh", desc: "Open the app, choose an optional local display handle, and immediately discover nearby peers." }
    ],
    supportedDevices: "Android 8.0 (Oreo) and above. Minimum 2GB RAM. Bluetooth 4.2+ or 5.0+.",
    internetRequired: false,
    internetNote: "Downloading the APK requires an initial internet connection. Once downloaded, the application functions 100% offline.",
    securityLimitations: "Ensure you download only from chitchatpro.buzz to guarantee file integrity and signature authenticity.",
    useCases: [
      { title: "Standalone Sideloading", desc: "Install directly on devices without requiring Google Play Services or active Google accounts." },
      { title: "Backup Device Provisioning", desc: "Store the APK on an SD card or flash drive for emergency communications deployment." },
      { title: "Fleet Distribution", desc: "Quickly distribute the app across corporate, rescue, or field team devices via local Wi-Fi or USB." }
    ],
    faqs: [
      { q: "Why does Android warn about installing from unknown sources?", a: "This is a standard Android security notice shown whenever an APK is installed directly outside the Play Store. ChitChat PRO is fully verified and clean." },
      { q: "Do I need Google Play Services installed?", a: "No. ChitChat PRO does not use Google Play Services or Firebase. It runs autonomously on all Android forks, including de-googled ROMs." },
      { q: "How do I update the APK in the future?", a: "You can download newer versions from chitchatpro.buzz or receive updates offline peer-to-peer from nearby updated peers." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "Download", url: "https://chitchatpro.buzz/download" }
    ]
  },

  "/how-it-works": {
    path: "/how-it-works",
    title: "How Offline Mesh Messaging Works | ChitChat PRO",
    h1: "How ChitChat PRO Communicates Without Internet",
    description: "Discover how ChitChat PRO uses device-to-device Bluetooth and local Wi-Fi to establish direct decentralized mesh links without internet, servers, or towers.",
    keyword: "how mesh networking works, ChitChat PRO mesh technology, decentralized radio packet hopping, BLE Wi-Fi Direct protocol",
    badge: "Technical Architecture",
    lead: "Understand the deep technical architecture behind zero-internet mesh routing, packet serialization, and cryptographic payload protection.",
    overview: "ChitChat PRO operates on a fundamentally decentralized communications paradigm. Instead of sending packets to a remote datacenter via cellular towers and internet service providers, ChitChat PRO uses standard consumer hardware radios to establish ad-hoc peer networks that route data locally.",
    howItWorks: [
      { step: "01", title: "Radio Beaconing", desc: "BLE advertising channels broadcast encrypted discovery packets containing the node's ephemeral ID and route metrics." },
      { step: "02", title: "Opportunistic Relay", desc: "Neighboring nodes receive and buffer messages, passing them along the lowest-latency route toward the target recipient." },
      { step: "03", title: "Direct High-Speed Handoff", desc: "For voice streams and large files, nodes negotiate a Wi-Fi Direct link to exchange high-throughput data at up to 80 MB/s." }
    ],
    supportedDevices: "Android devices with BLE and Wi-Fi Direct hardware.",
    internetRequired: false,
    internetNote: "100% offline mesh architecture. Completely decoupled from cellular backbones.",
    securityLimitations: "Throughput scales with physical node density. Radio range is subject to physical terrain and wall interference.",
    useCases: [
      { title: "Emergency Communications Architecture", desc: "Resilient infrastructure for disaster management agencies and community resilience groups." },
      { title: "Privacy-Conscious Organizations", desc: "Guaranteed air-gapped communications where zero data ever leaves the local physical perimeter." },
      { title: "Educational Networking Labs", desc: "Demonstrating real-world ad-hoc mesh networking principles without expensive hardware." }
    ],
    faqs: [
      { q: "Can messages jump through walls?", a: "Bluetooth and Wi-Fi signals penetrate standard interior walls, though reinforced concrete and metal will attenuate range." },
      { q: "How is packet looping prevented in multi-hop?", a: "Each packet contains a unique cryptographic hash and time-to-live counter (max 7 hops). Nodes ignore duplicate hashes." },
      { q: "Is internet ever accessed in the background?", a: "No. The offline Android app contains zero telemetry, analytics, or background internet network calls." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "How It Works", url: "https://chitchatpro.buzz/how-it-works" }
    ]
  },

  "/omegle-live": {
    path: "/omegle-live",
    title: "Omegle Live — Free Random Video Chat Online | ChitChat PRO",
    h1: "Omegle Live: Talk to Random Strangers Online",
    description: "Start random 1-on-1 video chat with strangers worldwide on Omegle Live by ChitChat PRO. Safe, fast WebRTC connections with zero registration required.",
    keyword: "Omegle Live, ChitChat PRO, Omegle alternative, free random video chat, anonymous stranger video call WebRTC, talk to strangers online no registration",
    badge: "WebRTC Online Video Feature",
    lead: "Meet random people worldwide through live peer-to-peer video, voice and text chat. View real-time connection information and instantly move to the next partner.",
    overview: "Omegle Live connects you 1-on-1 with random peers worldwide using direct WebRTC streaming. With location radar, skip controls, and zero registration, experience spontaneous video matchmaking directly in your browser. Note: Omegle Live requires an active internet connection. ChitChat PRO is an independent platform and is not affiliated with or endorsed by the original Omegle service.",
    howItWorks: [
      { step: "01", title: "Join Global Matchmaker", desc: "Join the active global queue to match with an online stranger looking for live video chat." },
      { step: "02", title: "Direct WebRTC Stream", desc: "Browsers negotiate encrypted audio/video peer-to-peer streaming with ultra-low latency." },
      { step: "03", title: "Location Radar & Next", desc: "View partner's location radar details or hit Next / Esc to instantly match with someone new." }
    ],
    supportedDevices: "Modern desktop and mobile web browsers with camera/microphone access (Chrome, Safari, Edge, Firefox, Android, iOS).",
    internetRequired: true,
    internetNote: "Omegle Live requires an active internet connection. ChitChat PRO is an independent platform and is not affiliated with or endorsed by the original Omegle service.",
    securityLimitations: "Live video connections stream directly between peers via WebRTC. Do not share personal passwords, financial details, or sensitive info.",
    useCases: [
      { title: "Spontaneous Global Socializing", desc: "Meet interesting new people and build international connections across the globe." },
      { title: "Language Practice & Cultural Exchange", desc: "Talk directly with native language speakers in real-time interactive video conversations." },
      { title: "Real-Time P2P Streaming", desc: "Experience direct browser-to-browser WebRTC connection with live geolocation radar telemetry." }
    ],
    faqs: [
      { q: "What is Omegle Live?", a: "Omegle Live is a browser-based peer-to-peer random video, voice, and text chat feature powered by WebRTC." },
      { q: "Does Omegle Live require internet?", a: "Yes. Omegle Live connects with peers across the internet and strictly requires an active internet connection." },
      { q: "Is ChitChat PRO connected with the original Omegle?", a: "No. ChitChat PRO is an independent platform and is not affiliated with, operated by, or endorsed by the original Omegle service." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "Omegle Live", url: "https://chitchatpro.buzz/omegle-live" }
    ]
  },

  "/omegle-live/chat": {
    path: "/omegle-live/chat",
    title: "Omegle Live Video Chat Room | ChitChat PRO",
    h1: "Live 1-on-1 Video Chat with Strangers",
    description: "Connect instantly to random video and text chat with strangers worldwide on ChitChat PRO Omegle Live. Real-time encrypted WebRTC peer-to-peer connection.",
    keyword: "Omegle Live video chat app, ChitChat PRO live chat, free 1-on-1 random video call, WebRTC stranger cam chat, instant matchmaking",
    badge: "Interactive Video Room",
    lead: "Full-screen live peer-to-peer video, audio, and encrypted text chat with strangers worldwide.",
    overview: "Omegle Live Chat connects your browser directly with another online stranger via encrypted WebRTC peer-to-peer data channels and media streams.",
    howItWorks: [
      { step: "01", title: "Allow Camera/Mic", desc: "Grant permission or choose text-only mode to start video or text matchmaking." },
      { step: "02", title: "Instant Match", desc: "Cloudflare global matchmaker pairs you with another active peer in seconds." },
      { step: "03", title: "Chat & Skip", desc: "Enjoy your conversation or press Next / hit Esc anytime to match with someone new." }
    ],
    supportedDevices: "Chrome, Safari, Edge, Firefox on Android, iOS, Windows, Mac, and Linux.",
    internetRequired: true,
    internetNote: "Requires an active internet connection (Wi-Fi or mobile data).",
    securityLimitations: "End-to-end peer-to-peer streaming. Never share sensitive personal or payment details.",
    useCases: [
      { title: "Spontaneous Conversations", desc: "Meet and talk with people across different continents." },
      { title: "Text & Video Exchange", desc: "Chat via video, microphone audio, or text-only fallback." }
    ],
    faqs: [
      { q: "Is registration required?", a: "No, Omegle Live requires zero registration, account creation, or login." },
      { q: "Can I use text-only mode?", a: "Yes, you can chat in text-only mode without enabling camera or microphone." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "Omegle Live", url: "https://chitchatpro.buzz/omegle-live" },
      { name: "Live Chat", url: "https://chitchatpro.buzz/omegle-live/chat" }
    ]
  },

  "/random-video-chat": {
    path: "/random-video-chat",
    title: "Live P2P Random Video Chat | ChitChat PRO",
    h1: "Live Peer-to-Peer Video Chat",
    description: "Connect 1-on-1 with random peers worldwide via WebRTC video, audio, and location radar. Note: this online feature requires an active internet connection.",
    keyword: "P2P random video chat, ChitChat PRO, live stranger video call, online WebRTC random chat, meet people online without account",
    badge: "WebRTC Online Feature",
    lead: "Instant 1-on-1 video, voice, and text match with strangers worldwide. Features real-time location radar showing partner country, city, and latency.",
    overview: "In addition to offline mesh technology, ChitChat PRO offers an online WebRTC-powered video matchmaking experience directly on our website. Connect with random strangers worldwide for spontaneous conversations with ultra-low latency direct peer-to-peer streaming.",
    howItWorks: [
      { step: "01", title: "Join Matchmaking Queue", desc: "Our Cloudflare D1 signaling engine pairs you instantly with another active stranger looking to chat." },
      { step: "02", title: "Direct WebRTC Handshake", desc: "Browsers negotiate a direct peer-to-peer audio/video connection using standard STUN/TURN protocols." },
      { step: "03", title: "Instant Skip or Chat", desc: "Chat via video, audio, and text with instant Geolocation Radar. Press Next or hit Esc to match someone new." }
    ],
    supportedDevices: "Modern desktop and mobile web browsers (Chrome, Safari, Edge, Firefox) with camera/mic permissions.",
    internetRequired: true,
    internetNote: "IMPORTANT: Unlike the offline Android APK, this web video chat feature runs over the global internet and requires an active internet connection.",
    securityLimitations: "Video and audio stream directly between peer browsers via WebRTC. Do not share sensitive personal information with strangers.",
    useCases: [
      { title: "Language Learning & Cultural Exchange", desc: "Practice foreign languages with native speakers worldwide in spontaneous video conversations." },
      { title: "Spontaneous Global Socializing", desc: "Meet new people and make international friends from the comfort of your web browser." },
      { title: "P2P Technology Demonstration", desc: "Experience direct browser-to-browser WebRTC streaming with live geolocation telemetry." }
    ],
    faqs: [
      { q: "Does the live video chat require internet?", a: "YES. Unlike our offline Android APK mesh features, live video chat is a website-based WebRTC feature that requires an active internet connection." },
      { q: "Is my video recorded or stored on any server?", a: "No. Video and audio streams directly peer-to-peer between browsers. Our servers only facilitate the initial match handshake." },
      { q: "How does the Location Radar work?", a: "When connected, Cloudflare Edge geolocation data displays the approximate city, region, and country flag of your partner." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "Random Video Chat", url: "https://chitchatpro.buzz/random-video-chat" }
    ]
  },

  "/pricing": {
    path: "/pricing",
    title: "ChitChat PRO Pricing – Monthly & Annual Plans",
    h1: "ChitChat PRO Pricing and Subscription Plans",
    description: "Explore ChitChat PRO pricing: Free tier with essential mesh messaging, or ChitChat PRO from ₹99/mo for unlimited chats, fast file transfers, and walkie-talkie.",
    keyword: "ChitChat PRO pricing, ChitChat PRO subscription, offline messenger PRO plans, ChitChat PRO monthly annual UPI payment",
    badge: "Transparent Plans",
    lead: "Start with our 100% free mesh tier, or upgrade to ChitChat PRO for unlimited messages, push-to-talk walkie-talkie, and high-speed file transfers.",
    overview: "ChitChat PRO believes in accessible decentralized communication for everyone. The core Free Mesh Tier is free forever with zero ads. For power users, event organizers, and rescue teams needing limitless throughput, ChitChat PRO offers affordable monthly and annual billing.",
    howItWorks: [
      { step: "01", title: "Select Your Plan", desc: "Choose Free Mesh Tier, PRO Monthly at ₹99/month, or PRO Annual at ₹499/year (save 58%)." },
      { step: "02", title: "Secure Checkout", desc: "Pay securely via Instamojo / Razorpay supporting UPI, Credit/Debit cards, and Net Banking." },
      { step: "03", title: "Instant Activation", desc: "Receive digital license activation immediately on your registered device." }
    ],
    supportedDevices: "All Android devices running ChitChat PRO v1.0.0+.",
    internetRequired: false,
    internetNote: "Payment checkout requires an internet connection; once activated, PRO features operate 100% offline.",
    securityLimitations: "PRO features are tied cryptographically to your registered device ID.",
    useCases: [
      { title: "Individual Outdoor Enthusiasts", desc: "Enjoy unrestricted file transfers and voice PTT during camping, trekking, and road trips." },
      { title: "Event Production & Security Teams", desc: "Equip operations staff with reliable digital walkie-talkies without leasing costly hardware." },
      { title: "Family Emergency Preparedness", desc: "Secure multi-device year-round communication readiness with the discounted Annual plan." }
    ],
    faqs: [
      { q: "Is the basic version of ChitChat PRO really free?", a: "Yes. The Free Mesh Tier is 100% free forever with essential mesh messaging, 7-hop relay, and AES-256 encryption." },
      { q: "What payment methods are supported for ChitChat PRO?", a: "We support UPI (Google Pay, PhonePe, Paytm), credit/debit cards, and net banking via verified payment gateways." },
      { q: "Can I cancel my subscription at any time?", a: "Yes. Subscriptions can be managed or canceled anytime with zero hidden cancellation fees." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "Pricing", url: "https://chitchatpro.buzz/pricing" }
    ]
  },

  "/faq": {
    path: "/faq",
    title: "ChitChat PRO FAQ – Offline Messaging, Range & Security",
    h1: "Frequently Asked Questions",
    description: "Get answers to common questions about ChitChat PRO offline mesh messaging, communication range, battery usage, AES-256 encryption, and device compatibility.",
    keyword: "ChitChat PRO FAQ, offline messaging questions, does ChitChat work without internet, mesh radio communication FAQ",
    badge: "Help & Knowledge Base",
    lead: "Everything you need to know about ChitChat PRO's offline mesh technology, privacy architecture, device compatibility, and PRO features.",
    overview: "Find answers to frequently asked technical and general questions about how ChitChat PRO achieves zero-internet messaging, multi-hop mesh relays, battery efficiency, and end-to-end security.",
    howItWorks: [
      { step: "01", title: "Browse Topics", desc: "Review answers across connectivity, range, encryption, battery, and pricing." },
      { step: "02", title: "Technical Verification", desc: "All explanations adhere strictly to our verified protocol specifications." },
      { step: "03", title: "Get Support", desc: "Need more assistance? Reach our engineering and support team directly via our Contact page." }
    ],
    supportedDevices: "Android 8.0+ and modern web browsers.",
    internetRequired: false,
    internetNote: "Browse FAQs offline in our app or online at chitchatpro.buzz.",
    securityLimitations: "All security parameters reflect AES-256 standard cryptographic implementations.",
    useCases: [
      { title: "Troubleshooting Device Pairing", desc: "Resolve Bluetooth scanning permissions and antenna optimizations." },
      { title: "Understanding Range Dynamics", desc: "Learn how environmental factors affect line-of-sight peer communication." },
      { title: "PRO Subscription Guidance", desc: "Find details on digital fulfillment, billing cycles, and refund eligibility." }
    ],
    faqs: [
      { q: "How does ChitChat PRO work without internet or mobile data?", a: "ChitChat PRO connects directly to nearby smartphones using Bluetooth Low Energy and Wi-Fi Direct radios built into your device, completely bypassing cellular networks and internet routers." },
      { q: "What is the physical range of a single connection?", a: "Direct line-of-sight range is between 30 and 100 meters. Multi-hop mesh relay extends this across up to 7 intermediate devices." },
      { q: "Does the app consume high battery in the background?", a: "No. ChitChat PRO uses intelligent duty cycling to keep battery consumption low, typically 1.5% to 3% per hour." },
      { q: "What is the difference between offline mesh and live video chat?", a: "The Android APK is 100% offline mesh radio. The live video chat on our website is an online WebRTC feature that requires an active internet connection." },
      { q: "Is my personal data safe?", a: "Yes. Offline mesh messages are encrypted with AES-256. No personal metadata or chat history is ever uploaded to any cloud server." },
      { q: "How can I download the Android APK?", a: "You can download the verified APK directly from our official download page at https://chitchatpro.buzz/download." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "FAQ", url: "https://chitchatpro.buzz/faq" }
    ]
  },

  "/privacy": {
    path: "/privacy",
    title: "Privacy Policy | ChitChat PRO",
    h1: "ChitChat PRO Privacy Policy",
    description: "Read ChitChat PRO's privacy policy covering offline zero-data telemetry, and how IP addresses, approximate location, and WebRTC signaling are handled for online chat.",
    keyword: "ChitChat PRO privacy policy, zero data collection messenger, private decentralized chat, safe WebRTC video call",
    badge: "Privacy First",
    lead: "Clear, transparent privacy documentation explaining zero-telemetry offline mesh messaging and responsible handling of online video chat data.",
    overview: "At ChitChat PRO (chitchatpro.buzz), privacy is our founding principle. Our offline Android application collects zero personal data, maintains no cloud user accounts, and stores zero chat history on external servers. For our web-based live random video feature, we explain transparently how IP addresses, approximate geolocation, and WebRTC signaling are processed.",
    howItWorks: [
      { step: "01", title: "Offline Zero Data", desc: "The Android APK has no server endpoints, analytics trackers, or telemetry SDKs." },
      { step: "02", title: "Online Signaling Only", desc: "Web video chat uses ephemeral in-memory matchmaking; no audio, video, or chat logs are ever recorded." },
      { step: "03", title: "Secure Processing", desc: "Payment information for PRO subscriptions is processed directly by PCI-DSS compliant gateways." }
    ],
    supportedDevices: "All supported platforms.",
    internetRequired: false,
    internetNote: "Policy applies to all offline and online ChitChat PRO digital services.",
    securityLimitations: "User is responsible for not sharing sensitive personal credentials with unknown peers.",
    useCases: [
      { title: "Air-Gapped Communication", desc: "Communicate with complete peace of mind knowing no cloud telemetry exists." },
      { title: "Transparent WebRTC Operation", desc: "Understand how ephemeral geolocation telemetry enables partner discovery." }
    ],
    faqs: [
      { q: "Does the Android APK collect or sell my data?", a: "No. The offline Android APK contains zero tracking libraries and transmits zero data over the internet." },
      { q: "How does the website use my IP address?", a: "For the online video matchmaking feature, your IP address is processed temporarily by Cloudflare to determine approximate city and country for partner matching. It is never sold or retained permanently." },
      { q: "Are WebRTC video calls recorded?", a: "No. Video and voice data stream directly between peer browsers and never touch our servers." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "Privacy Policy", url: "https://chitchatpro.buzz/privacy" }
    ]
  },

  "/terms": {
    path: "/terms",
    title: "Terms and Conditions | ChitChat PRO",
    h1: "Terms and Conditions of Use",
    description: "Review the terms and conditions for using ChitChat PRO offline mesh app and ChitChat PRO subscription services.",
    keyword: "ChitChat PRO terms of service, acceptable use policy, decentralized messenger license",
    badge: "Legal Agreement",
    lead: "Terms governing the use of ChitChat PRO software, website services, and PRO digital subscriptions.",
    overview: "These Terms and Conditions govern your access to and use of the ChitChat PRO mobile application, website, and digital subscription services. By downloading or accessing our services, you agree to comply with these terms.",
    howItWorks: [
      { step: "01", title: "Acceptance", desc: "Using the software constitutes agreement to these terms and our Privacy Policy." },
      { step: "02", title: "Lawful Use", desc: "Users agree not to use mesh or online features for unlawful, abusive, or harmful activities." },
      { step: "03", title: "Software License", desc: "ChitChat PRO grants a personal, revocable, non-exclusive license to use the software." }
    ],
    supportedDevices: "All devices accessing ChitChat PRO services.",
    internetRequired: false,
    internetNote: "Applies to both offline software usage and online website visits.",
    securityLimitations: "Service is provided 'as-is' without warranties of uninterrupted radio availability.",
    useCases: [
      { title: "Compliance Review", desc: "Understand permissible use and licensing terms for personal and commercial team deployments." }
    ],
    faqs: [
      { q: "Can I use ChitChat PRO for commercial team operations?", a: "Yes. ChitChat PRO licenses permit commercial deployment across team devices." },
      { q: "What are the rules for online random video chat?", a: "Users must be at least 18 years of age and refrain from nudity, harassment, or illegal conduct." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "Terms & Conditions", url: "https://chitchatpro.buzz/terms" }
    ]
  },

  "/refund": {
    path: "/refund",
    title: "Refund and Cancellation Policy | ChitChat PRO",
    h1: "Refund & Cancellation Policy",
    description: "Understand ChitChat PRO's refund and cancellation policies for ChitChat PRO monthly and annual digital subscriptions.",
    keyword: "ChitChat PRO refund policy, digital subscription refund, cancellation terms, billing support",
    badge: "Buyer Protection",
    lead: "Fair, straightforward refund policies for ChitChat PRO digital upgrades and subscriptions.",
    overview: "We strive to deliver exceptional offline communication capabilities with ChitChat PRO. If you experience technical defects or are unsatisfied with your digital upgrade, review our refund policy below.",
    howItWorks: [
      { step: "01", title: "Eligibility Window", desc: "Refund requests submitted within 48 hours of initial purchase for unactivated or defective licenses are eligible for review." },
      { step: "02", title: "Submit Request", desc: "Contact support@chitchatpro.buzz with your order ID, payment receipt, and registered device ID." },
      { step: "03", title: "Prompt Processing", desc: "Approved refunds are credited back to the original payment source within 5-7 business days." }
    ],
    supportedDevices: "All platforms.",
    internetRequired: false,
    internetNote: "Refunds apply to digital subscription purchases.",
    securityLimitations: "Abusive or fraudulent chargeback attempts will result in permanent device blacklisting.",
    useCases: [
      { title: "Subscription Cancellation", desc: "Cancel recurring monthly plans anytime before the next billing cycle." }
    ],
    faqs: [
      { q: "How long do refunds take to reflect in my bank account?", a: "Once approved, refunds typically appear within 5 to 7 business days depending on your bank or payment provider." },
      { q: "Can I get a refund if my device doesn't support Wi-Fi Direct?", a: "Yes, if reported within 48 hours of purchase due to verified hardware incompatibility." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "Refund Policy", url: "https://chitchatpro.buzz/refund" }
    ]
  },

  "/contact": {
    path: "/contact",
    title: "Contact ChitChat PRO Support",
    h1: "Contact Us",
    description: "Get in touch with the ChitChat PRO team for support, feature feedback, partnership inquiries, or PRO subscription assistance.",
    keyword: "ChitChat PRO support contact, developer email, customer support chitchatpro.buzz",
    badge: "Direct Communication",
    lead: "Have questions or need technical support? Contact the ChitChat PRO engineering and customer support team.",
    overview: "Whether you need assistance troubleshooting offline radio settings, have questions regarding enterprise team licenses, or want to report a bug, we are here to help.",
    howItWorks: [
      { step: "01", title: "Choose Channel", desc: "Reach us via email, official Telegram channel, or our online helpdesk." },
      { step: "02", title: "Provide Context", desc: "Include your Android OS version, smartphone model, and brief issue description." },
      { step: "03", title: "Direct Response", desc: "Our engineering team responds within 24 business hours." }
    ],
    supportedDevices: "All supported platforms.",
    internetRequired: true,
    internetNote: "Submitting contact forms requires an active internet connection.",
    securityLimitations: "Never send private passwords or cryptographic keys in support emails.",
    useCases: [
      { title: "Technical Support", desc: "Get help configuring Android device permissions and Wi-Fi Direct settings." },
      { title: "Enterprise & Bulk Licensing", desc: "Discuss custom deployment terms for search and rescue or security organizations." }
    ],
    faqs: [
      { q: "What is the official support email?", a: "You can email our official team at support@chitchatpro.buzz or contact the developer directly at rupeshverma.work@gmail.com." },
      { q: "How quickly does support respond?", a: "We typically respond to inquiries within 12 to 24 hours on business days." }
    ],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "Contact", url: "https://chitchatpro.buzz/contact" }
    ]
  },

  "/404": {
    path: "/404",
    title: "Page Not Found | ChitChat PRO",
    h1: "404 - Page Not Found",
    description: "The page you were looking for does not exist on ChitChat PRO. Return to our homepage to explore offline mesh communication.",
    keyword: "page not found, ChitChat PRO, offline mesh messenger",
    badge: "HTTP 404",
    lead: "The link you followed may be broken or the page may have been moved. Return to the ChitChat PRO homepage or explore our features below.",
    overview: "We could not find the requested URL on our servers. You can explore our offline mesh features, download the APK, or view our pricing plans.",
    howItWorks: [
      { step: "01", title: "Check the URL", desc: "Ensure there are no typos in the web address." },
      { step: "02", title: "Explore Features", desc: "Visit our offline messaging, mesh networking, or file transfer sections." },
      { step: "03", title: "Return Home", desc: "Head back to https://chitchatpro.buzz/ to experience zero-internet mesh chat." }
    ],
    supportedDevices: "All platforms.",
    internetRequired: false,
    internetNote: "Standard 404 response.",
    securityLimitations: "None.",
    useCases: [],
    faqs: [],
    breadcrumbs: [
      { name: "Home", url: "https://chitchatpro.buzz/" },
      { name: "404", url: "https://chitchatpro.buzz/404" }
    ]
  }
};

// 2. Structured Data (JSON-LD) Generator
function generateJsonLd(route) {
  const schemas = [];

  // WebSite Schema
  schemas.push({
    "@context": "https://schema.org",
    "@type": "WebSite",
    "name": "ChitChat PRO",
    "url": "https://chitchatpro.buzz/",
    "description": "Zero-internet decentralized mesh messenger for Android.",
    "potentialAction": {
      "@type": "SearchAction",
      "target": "https://chitchatpro.buzz/faq?q={search_term_string}",
      "query-input": "required name=search_term_string"
    }
  });

  // Organization Schema
  schemas.push({
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "ChitChat PRO",
    "url": "https://chitchatpro.buzz/",
    "logo": "https://chitchatpro.buzz/icons/icon-512.png",
    "contactPoint": {
      "@type": "ContactPoint",
      "email": "support@chitchatpro.buzz",
      "contactType": "Customer Support"
    }
  });

  // MobileApplication Schema with Pricing
  if (route.path === "/" || route.path === "/download" || route.path === "/pricing") {
    schemas.push({
      "@context": "https://schema.org",
      "@type": "MobileApplication",
      "name": "ChitChat PRO",
      "operatingSystem": "Android 8.0+",
      "applicationCategory": "CommunicationApplication",
      "downloadUrl": "https://chitchatpro.buzz/download",
      "offers": [
        {
          "@type": "Offer",
          "name": "Free Mesh Tier",
          "price": "0",
          "priceCurrency": "INR"
        },
        {
          "@type": "Offer",
          "name": "ChitChat PRO Monthly",
          "price": "99",
          "priceCurrency": "INR",
          "priceValidUntil": "2027-12-31"
        },
        {
          "@type": "Offer",
          "name": "ChitChat PRO Annual",
          "price": "499",
          "priceCurrency": "INR",
          "priceValidUntil": "2027-12-31"
        }
      ]
    });
  }

  // BreadcrumbList Schema
  if (route.path !== "/" && route.breadcrumbs.length > 0) {
    schemas.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": route.breadcrumbs.map((bc, index) => ({
        "@type": "ListItem",
        "position": index + 1,
        "name": bc.name,
        "item": bc.url
      }))
    });
  }

  // FAQPage Schema
  if (route.faqs && route.faqs.length > 0) {
    schemas.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "mainEntity": route.faqs.map((faq) => ({
        "@type": "Question",
        "name": faq.q,
        "acceptedAnswer": {
          "@type": "Answer",
          "text": faq.a
        }
      }))
    });
  }

  return schemas.map((s) => JSON.stringify(s, null, 2));
}

// 3. Head Tags Generator
function renderHeadTags(route) {
  const canonicalUrl = route.path === "/" ? "https://chitchatpro.buzz/" : `https://chitchatpro.buzz${route.path}`;
  const ogImageUrl = "https://chitchatpro.buzz/assets/og-image.jpg";
  const jsonLdScripts = generateJsonLd(route)
    .map((json) => `<script type="application/ld+json">\n${json}\n</script>`)
    .join("\n    ");

  return `
    <meta name="description" content="${route.description}" />
    <meta name="keywords" content="${route.keyword}, ChitChat PRO, mesh messenger, offline P2P, Android mesh" />
    <link rel="canonical" href="${canonicalUrl}" />

    <!-- Open Graph / Facebook -->
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${canonicalUrl}" />
    <meta property="og:title" content="${route.title}" />
    <meta property="og:description" content="${route.description}" />
    <meta property="og:image" content="${ogImageUrl}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:site_name" content="ChitChat PRO" />

    <!-- Twitter Cards -->
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:url" content="${canonicalUrl}" />
    <meta name="twitter:title" content="${route.title}" />
    <meta name="twitter:description" content="${route.description}" />
    <meta name="twitter:image" content="${ogImageUrl}" />

    <!-- Structured Data JSON-LD -->
    ${jsonLdScripts}
  `.trim();
}

// 4. Pre-Rendered Semantic HTML Body Generator
function renderStaticBody(route) {
  const isHome = route.path === "/";

  const headerHtml = `
    <header class="flex flex-wrap sm:flex-nowrap justify-between items-center gap-3 w-full z-20 py-4 px-4 sm:px-8 max-w-7xl mx-auto border-b border-white/10">
      <a href="/" class="flex items-center gap-2.5 sm:gap-3 group" title="ChitChat PRO Home">
        <div class="w-9 sm:w-10 h-9 sm:h-10 rounded-2xl bg-gradient-to-tr from-indigo-500 via-violet-500 to-emerald-400 p-0.5 shadow-lg shadow-indigo-500/25 shrink-0">
          <div class="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center">
            <span class="text-lg sm:text-xl">💬</span>
          </div>
        </div>
        <span class="font-black tracking-tight text-xl text-white group-hover:text-indigo-300 transition-colors">ChitChat PRO</span>
      </a>

      <nav class="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-300" aria-label="Main Navigation">
        <a href="/offline-messaging" class="hover:text-white transition-colors">Offline Chat</a>
        <a href="/mesh-networking" class="hover:text-white transition-colors">Mesh Network</a>
        <a href="/offline-walkie-talkie" class="hover:text-white transition-colors">Walkie-Talkie</a>
        <a href="/file-transfer" class="hover:text-white transition-colors">File Transfer</a>
        <a href="/how-it-works" class="hover:text-white transition-colors">How It Works</a>
        <a href="/pricing" class="hover:text-white transition-colors">Pricing</a>
      </nav>

      <div class="flex items-center gap-2 sm:gap-2.5">
        <a href="/download" class="px-3 sm:px-4 py-2 rounded-full text-xs font-bold bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/20 backdrop-blur-xl transition-all flex items-center gap-1.5 shadow-sm">
          <span>⬇ APK</span>
        </a>
        <a href="/omegle-live" class="px-3.5 sm:px-4 py-2 rounded-full text-xs font-bold bg-red-600/30 hover:bg-red-600/50 text-red-200 border border-red-500/40 backdrop-blur-xl transition-all flex items-center gap-1.5">
          <span class="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse"></span>
          <span>Omegle Live</span>
        </a>
      </div>
    </header>
  `;

  const breadcrumbsHtml = route.breadcrumbs.length > 1 ? `
    <nav class="py-3 px-4 sm:px-8 max-w-7xl mx-auto w-full text-xs text-slate-400 flex items-center gap-2" aria-label="Breadcrumb">
      ${route.breadcrumbs.map((bc, i) => {
        const isLast = i === route.breadcrumbs.length - 1;
        return isLast
          ? `<span class="text-indigo-300 font-semibold" aria-current="page">${bc.name}</span>`
          : `<a href="${bc.url.replace('https://chitchatpro.buzz', '') || '/'}" class="hover:text-white transition-colors">${bc.name}</a> <span>/</span>`;
      }).join("")}
    </nav>
  ` : "";

  const footerHtml = `
    <footer class="mt-20 border-t border-white/10 bg-slate-950/80 backdrop-blur-xl py-12 px-4 sm:px-8 text-slate-400 text-xs">
      <div class="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-8 mb-10">
        <div>
          <div class="flex items-center gap-2 font-black text-white text-base mb-3">
            <span>💬</span> <span>CHITCHAT PRO</span>
          </div>
          <p class="text-slate-400 text-xs leading-relaxed mb-4">
            Zero-internet decentralized mesh messenger for Android. Message, talk, and share files nearby without cell reception or internet.
          </p>
          <div class="text-[11px] text-slate-500">Design by Rupesh Verma</div>
        </div>

        <div>
          <h4 class="font-bold text-white text-xs uppercase tracking-wider mb-3">Mesh Features</h4>
          <ul class="space-y-2">
            <li><a href="/offline-messaging" class="hover:text-white transition-colors">Offline Messaging</a></li>
            <li><a href="/mesh-networking" class="hover:text-white transition-colors">Bluetooth Mesh Network</a></li>
            <li><a href="/offline-walkie-talkie" class="hover:text-white transition-colors">Push-to-Talk Walkie-Talkie</a></li>
            <li><a href="/file-transfer" class="hover:text-white transition-colors">P2P File Transfer</a></li>
            <li><a href="/how-it-works" class="hover:text-white transition-colors">How Mesh Works</a></li>
          </ul>
        </div>

        <div>
          <h4 class="font-bold text-white text-xs uppercase tracking-wider mb-3">Web & Apps</h4>
          <ul class="space-y-2">
            <li><a href="/download" class="hover:text-white transition-colors">Download Android APK</a></li>
            <li><a href="/random-video-chat" class="hover:text-white transition-colors">Live Random Video Chat (WebRTC)</a></li>
            <li><a href="/pricing" class="hover:text-white transition-colors">ChitChat PRO Pricing</a></li>
            <li><a href="/faq" class="hover:text-white transition-colors">Frequently Asked Questions</a></li>
          </ul>
        </div>

        <div>
          <h4 class="font-bold text-white text-xs uppercase tracking-wider mb-3">Legal & Support</h4>
          <ul class="space-y-2">
            <li><a href="/privacy" class="hover:text-white transition-colors">Privacy Policy</a></li>
            <li><a href="/terms" class="hover:text-white transition-colors">Terms of Service</a></li>
            <li><a href="/refund" class="hover:text-white transition-colors">Refund & Cancellation</a></li>
            <li><a href="/contact" class="hover:text-white transition-colors">Contact Support</a></li>
          </ul>
        </div>
      </div>

      <div class="max-w-7xl mx-auto pt-6 border-t border-white/5 flex flex-col sm:flex-row justify-between items-center gap-4 text-slate-500 text-[11px]">
        <div>© 2026 ChitChat PRO (chitchatpro.buzz). All rights reserved.</div>
        <div class="flex gap-4">
          <a href="/privacy" class="hover:text-slate-400">Privacy</a>
          <a href="/terms" class="hover:text-slate-400">Terms</a>
          <a href="/sitemap.xml" class="hover:text-slate-400">Sitemap</a>
        </div>
      </div>
    </footer>
  `;

  if (isHome) {
    return `
      <div class="min-h-screen bg-[#07070B] text-white relative font-sans overflow-x-hidden flex flex-col">
        <!-- Compact Header (Mobile <= 56px / h-14) -->
        <header class="h-14 sm:h-16 w-full z-30 px-4 sm:px-8 border-b border-white/10 bg-[#07070B]/90 backdrop-blur-md sticky top-0 flex items-center justify-between">
          <!-- Small Logo -->
          <a href="/" class="flex items-center gap-2 group" title="ChitChat PRO">
            <div class="w-8 h-8 rounded-xl bg-gradient-to-tr from-red-500 via-purple-600 to-indigo-600 p-0.5 shadow-md flex items-center justify-center shrink-0">
              <span class="text-sm">⚡</span>
            </div>
            <span class="font-extrabold tracking-tight text-base sm:text-lg text-white group-hover:text-indigo-300 transition-colors">ChitChat PRO</span>
          </a>

          <!-- Desktop Navigation -->
          <nav class="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-300" aria-label="Main Navigation">
            <a href="/omegle-live" class="text-red-400 hover:text-red-300 transition-colors flex items-center gap-1.5 font-bold">
              <span class="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse"></span>
              Omegle Live
            </a>
            <a href="#offline-app" class="hover:text-white transition-colors">Offline App</a>
            <a href="/download" class="hover:text-white transition-colors">Download</a>
            <a href="/pricing" class="hover:text-white transition-colors">Pricing</a>
            <a href="/faq" class="hover:text-white transition-colors">FAQ</a>
          </nav>

          <!-- Action Buttons / Mobile Header -->
          <div class="flex items-center gap-2 sm:gap-3">
            <a href="/omegle-live/chat" class="px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-red-600 to-indigo-600 hover:from-red-500 hover:to-indigo-500 text-white shadow-md shadow-red-500/20 transition-all flex items-center gap-1.5">
              <span class="w-1.5 h-1.5 rounded-full bg-white animate-ping"></span>
              <span>Go Live</span>
            </a>
            <a href="/download" class="hidden sm:inline-flex px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 transition-all">
              Download App
            </a>
          </div>
        </header>

        <main class="flex-1 w-full">
          <!-- 1. HOMEPAGE HERO (Visible inside first mobile viewport without scrolling) -->
          <section class="relative pt-6 pb-10 sm:pt-14 sm:pb-20 px-4 sm:px-6 max-w-4xl mx-auto text-center">
            <div class="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-bold uppercase tracking-wider mb-4">
              <span class="w-2 h-2 rounded-full bg-red-400 animate-pulse"></span>
              <span>18+ Random Video Chat</span>
            </div>

            <h1 class="text-3xl sm:text-5xl md:text-6xl font-black text-white tracking-tight leading-tight mb-4">
              Meet Someone New, Instantly
            </h1>

            <p class="text-sm sm:text-lg text-slate-300 max-w-xl mx-auto mb-6 sm:mb-8 leading-relaxed">
              Private random video, voice and text chat. No account required.
            </p>

            <div class="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 mb-5 max-w-md mx-auto">
              <a href="/omegle-live/chat" class="w-full sm:w-auto px-8 py-4 rounded-xl bg-gradient-to-r from-red-600 via-rose-600 to-indigo-600 hover:scale-105 text-white font-extrabold text-base shadow-xl shadow-red-500/30 transition-all flex items-center justify-center gap-2">
                <span>Start Omegle Live</span>
                <span>⚡</span>
              </a>
              <a href="#offline-app" class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 font-semibold text-xs sm:text-sm transition-all flex items-center justify-center gap-2">
                <span>Download Offline Chat App</span>
              </a>
            </div>

            <div class="text-xs text-slate-400 font-medium tracking-wide">
              18+ Only • No Registration • Skip Anytime
            </div>

            <!-- Real-time Stats: Visitors & Live Users -->
            <div class="mt-5 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5">
              <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-slate-300 text-xs sm:text-sm font-medium backdrop-blur-xl">
                <span class="text-base">👥</span>
                <span class="text-slate-400 font-semibold">Visitors:</span>
                <span class="text-white font-extrabold tracking-tight">1</span>
              </div>
              <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs sm:text-sm font-medium backdrop-blur-xl">
                <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span class="text-emerald-300/80 font-semibold">Live Now:</span>
                <span class="font-extrabold tracking-tight text-emerald-300">0</span>
              </div>
            </div>
          </section>

          <!-- 2. THREE OMEGLE BENEFITS -->
          <section class="py-8 px-4 sm:px-6 max-w-5xl mx-auto border-t border-white/5">
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div class="p-5 rounded-2xl bg-white/[0.02] border border-white/5">
                <div class="text-2xl mb-2">⚡</div>
                <h3 class="font-bold text-white text-sm mb-1">Instant Matchmaking</h3>
                <p class="text-xs text-slate-400 leading-relaxed">Instant peer pairing using our ultra-low latency WebRTC distributed coordination.</p>
              </div>
              <div class="p-5 rounded-2xl bg-white/[0.02] border border-white/5">
                <div class="text-2xl mb-2">🔒</div>
                <h3 class="font-bold text-white text-sm mb-1">Complete Anonymity</h3>
                <p class="text-xs text-slate-400 leading-relaxed">No account, phone number, or registration required. Your chats remain private and unlogged.</p>
              </div>
              <div class="p-5 rounded-2xl bg-white/[0.02] border border-white/5">
                <div class="text-2xl mb-2">🛡️</div>
                <h3 class="font-bold text-white text-sm mb-1">Safe & Moderated</h3>
                <p class="text-xs text-slate-400 leading-relaxed">Age verification gates, skip at will, and instant reporting keep the community clean.</p>
              </div>
            </div>
          </section>

          <!-- 3. OFFLINE APP INTRODUCTION -->
          <section id="offline-app" class="py-12 px-4 sm:px-6 max-w-5xl mx-auto border-t border-white/5">
            <div class="text-center max-w-2xl mx-auto mb-8">
              <div class="inline-block px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-400 text-xs font-semibold uppercase tracking-wider mb-2">
                Offline Mesh App
              </div>
              <h2 class="text-2xl sm:text-3xl font-bold text-white mb-2">ChitChat PRO Offline Messenger</h2>
              <p class="text-xs sm:text-sm text-slate-400">
                Off-the-grid direct communication. Message, talk, and share files without internet or cellular connectivity.
              </p>
            </div>

            <!-- THREE OFFLINE FEATURES -->
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
              <div class="p-5 rounded-2xl bg-white/[0.02] border border-white/5">
                <div class="text-indigo-400 text-xl mb-2">💬</div>
                <h3 class="font-bold text-white text-sm mb-1">Zero-Internet Messaging</h3>
                <p class="text-xs text-slate-400 leading-relaxed">Send encrypted text messages to nearby Android devices using Bluetooth and local Wi-Fi Direct.</p>
              </div>
              <div class="p-5 rounded-2xl bg-white/[0.02] border border-white/5">
                <div class="text-indigo-400 text-xl mb-2">🎙️</div>
                <h3 class="font-bold text-white text-sm mb-1">Push-to-Talk Walkie-Talkie</h3>
                <p class="text-xs text-slate-400 leading-relaxed">Stream real-time voice audio packets directly to nearby peers for outdoor teams and emergencies.</p>
              </div>
              <div class="p-5 rounded-2xl bg-white/[0.02] border border-white/5">
                <div class="text-indigo-400 text-xl mb-2">📁</div>
                <h3 class="font-bold text-white text-sm mb-1">High-Speed File Transfer</h3>
                <p class="text-xs text-slate-400 leading-relaxed">Share photos, documents, and APK packages at speeds up to 80 MB/s over direct peer sockets.</p>
              </div>
            </div>

            <!-- DOWNLOAD CTA -->
            <div class="p-6 rounded-2xl bg-gradient-to-r from-indigo-950/40 to-slate-900/50 border border-indigo-500/20 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h3 class="font-bold text-white text-sm sm:text-base mb-1">Download ChitChat PRO for Android</h3>
                <p class="text-xs text-slate-400">Free lightweight APK • Android 8.0+ • No SIM required</p>
              </div>
              <a href="/download" class="w-full sm:w-auto px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-lg transition-all text-center">
                Download APK
              </a>
            </div>
          </section>

          <!-- 4. FOUR FAQS -->
          <section class="py-12 px-4 sm:px-6 max-w-3xl mx-auto border-t border-white/5" aria-label="Frequently Asked Questions">
            <h2 class="text-xl font-bold text-white text-center mb-6">Frequently Asked Questions</h2>
            <div class="space-y-3">
              <div class="p-4 rounded-xl bg-white/[0.02] border border-white/5">
                <h3 class="font-bold text-sm text-white mb-1">What is Omegle Live and do I need an account?</h3>
                <p class="text-xs text-slate-400 leading-relaxed">Omegle Live is a free, web-based random video and text chat service. No account, password, or download is required. Simply click Start Omegle Live to connect with someone new.</p>
              </div>
              <div class="p-4 rounded-xl bg-white/[0.02] border border-white/5">
                <h3 class="font-bold text-sm text-white mb-1">How does the offline chat app work without internet?</h3>
                <p class="text-xs text-slate-400 leading-relaxed">The ChitChat PRO Android app uses Bluetooth and Wi-Fi Direct radios built into your device to form an ad-hoc local mesh lattice, allowing nearby phones to exchange messages directly without cell towers.</p>
              </div>
              <div class="p-4 rounded-xl bg-white/[0.02] border border-white/5">
                <h3 class="font-bold text-sm text-white mb-1">What is the range of offline mesh communication?</h3>
                <p class="text-xs text-slate-400 leading-relaxed">Direct device-to-device range is roughly 30 to 100 meters. With multi-hop mesh routing, messages hop through intermediary peer devices to span greater distances.</p>
              </div>
              <div class="p-4 rounded-xl bg-white/[0.02] border border-white/5">
                <h3 class="font-bold text-sm text-white mb-1">Are my conversations private and secure?</h3>
                <p class="text-xs text-slate-400 leading-relaxed">Yes. Offline mesh messages use end-to-end payload encryption. Omegle Live streams peer-to-peer using WebRTC without central recording or storage.</p>
              </div>
            </div>
          </section>
        </main>

        <!-- Concise Footer with Legal Disclaimer -->
        <footer class="border-t border-white/10 bg-[#07070B] py-8 px-4 sm:px-8 text-slate-400 text-xs">
          <div class="max-w-5xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-4 mb-6">
            <div class="flex items-center gap-2">
              <span class="text-indigo-400 font-bold">⚡ ChitChat PRO</span>
            </div>
            <div class="flex flex-wrap justify-center gap-4 text-xs">
              <a href="/omegle-live" class="hover:text-white transition-colors">Omegle Live</a>
              <a href="/offline-messaging" class="hover:text-white transition-colors">Offline Messaging</a>
              <a href="/mesh-networking" class="hover:text-white transition-colors">Mesh Networking</a>
              <a href="/download" class="hover:text-white transition-colors">Download</a>
              <a href="/pricing" class="hover:text-white transition-colors">Pricing</a>
              <a href="/faq" class="hover:text-white transition-colors">FAQ</a>
              <a href="/privacy" class="hover:text-white transition-colors">Privacy</a>
              <a href="/terms" class="hover:text-white transition-colors">Terms</a>
            </div>
          </div>
          <div class="max-w-5xl mx-auto pt-4 border-t border-white/5 text-center text-[11px] text-slate-500">
            ChitChat PRO is an independent platform and is not affiliated with the former Omegle service.
          </div>
        </footer>
      </div>
    `;
  }

  // Dedicated Omegle Live Page Template
  if (route.path === "/omegle-live") {
    return `
    <div class="min-h-screen bg-black text-white relative font-sans overflow-x-hidden flex flex-col">
      ${headerHtml}
      
      <main class="flex-1 max-w-4xl mx-auto px-4 sm:px-8 pt-8 pb-16 w-full text-center">
        <div class="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-bold uppercase tracking-wider mb-4">
          <span class="w-2 h-2 rounded-full bg-red-400"></span>
          <span>18+ Random Video Chat</span>
        </div>

        <h1 class="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight text-white mb-4 leading-tight">
          Meet Someone New, Instantly
        </h1>

        <p class="text-sm sm:text-lg text-slate-300 max-w-xl mx-auto mb-8 leading-relaxed">
          Private random video, voice and text chat. Connect with online peers worldwide directly in your browser. No account required.
        </p>

        <div class="mb-10">
          <a href="/omegle-live/chat" class="inline-flex items-center justify-center gap-2 px-8 py-4 rounded-2xl bg-gradient-to-r from-red-500 via-purple-600 to-indigo-600 text-white font-extrabold text-base sm:text-lg shadow-2xl shadow-red-500/40 hover:scale-105 transition-all">
            <span>Start Omegle Live ⚡</span>
          </a>
          <div class="mt-4 text-xs text-slate-400 font-semibold">
            18+ Only • No Registration • Skip Anytime
          </div>

          <!-- Real-time Stats: Visitors & Live Users -->
          <div class="mt-5 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5">
            <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-slate-300 text-xs sm:text-sm font-medium backdrop-blur-xl">
              <span class="text-base">👥</span>
              <span class="text-slate-400 font-semibold">Visitors:</span>
              <span class="text-white font-extrabold tracking-tight">1</span>
            </div>
            <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs sm:text-sm font-medium backdrop-blur-xl">
              <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span class="text-emerald-300/80 font-semibold">Live Now:</span>
              <span class="font-extrabold tracking-tight text-emerald-300">0</span>
            </div>
          </div>
        </div>

        <!-- 18+ and Safety Notice Card -->
        <div class="mb-12 p-5 rounded-2xl bg-red-950/20 border border-red-500/25 text-left flex items-start gap-3">
          <div>
            <h2 class="text-sm font-bold text-red-200 mb-1">18+ and Community Safety Policy</h2>
            <p class="text-xs text-red-200/80 leading-relaxed">
              Omegle Live is strictly for adults aged 18 and older. Harassment, nudity, hate speech, and unlawful behavior are strictly prohibited. Streams connect directly between peer browsers via WebRTC. Never share personal passwords, financial details, or sensitive credentials.
            </p>
          </div>
        </div>

        <!-- Three How It Works Steps -->
        <section class="mb-14 text-left">
          <h2 class="text-xl font-bold text-white mb-6 text-center">How It Works</h2>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            ${route.howItWorks.map((step) => `
              <div class="p-5 rounded-2xl bg-white/[0.03] border border-white/10">
                <div class="text-xs font-mono font-bold text-indigo-400 mb-2">${step.step}</div>
                <h3 class="font-bold text-sm text-white mb-1">${step.title}</h3>
                <p class="text-xs text-slate-400 leading-relaxed">${step.desc}</p>
              </div>
            `).join("")}
          </div>
        </section>

        <!-- Three FAQs -->
        <section class="mb-12 text-left" aria-label="Frequently Asked Questions">
          <h2 class="text-xl font-bold text-white mb-6 text-center">Frequently Asked Questions</h2>
          <div class="space-y-3">
            ${route.faqs.map((faq) => `
              <div class="p-4 rounded-xl bg-white/[0.03] border border-white/10">
                <h3 class="font-bold text-sm text-white mb-1.5">${faq.q}</h3>
                <p class="text-xs text-slate-400 leading-relaxed">${faq.a}</p>
              </div>
            `).join("")}
          </div>
        </section>

        <!-- Compact Legal Disclaimer -->
        <div class="p-4 rounded-xl bg-white/[0.02] border border-white/10 text-center text-xs text-slate-400 mb-6">
          ChitChat PRO is an independent platform and is not affiliated with the former Omegle service.
        </div>
      </main>

      ${footerHtml}
    </div>
    `;
  }

  // Feature / Policy Page Template
  return `
    <div class="min-h-screen bg-black text-white relative font-sans overflow-x-hidden">
      ${headerHtml}
      ${breadcrumbsHtml}

      <main class="relative z-10 max-w-4xl mx-auto px-4 sm:px-8 pt-8 pb-16">
        <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-bold tracking-wider uppercase mb-4">
          <span>${route.badge}</span>
        </div>

        <h1 class="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-white mb-4">
          ${route.h1}
        </h1>

        <p class="text-base sm:text-lg text-slate-300 leading-relaxed mb-10 pb-6 border-b border-white/10">
          ${route.lead}
        </p>

        <!-- Overview Section -->
        <section class="mb-12">
          <h2 class="text-xl font-bold text-white mb-3">Overview</h2>
          <p class="text-sm text-slate-300 leading-relaxed">${route.overview}</p>
        </section>

        <!-- How It Works Section -->
        ${route.howItWorks.length > 0 ? `
          <section class="mb-12">
            <h2 class="text-xl font-bold text-white mb-4">How It Works</h2>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              ${route.howItWorks.map((step) => `
                <div class="p-5 rounded-2xl bg-white/[0.03] border border-white/10">
                  <div class="text-xs font-mono font-bold text-indigo-400 mb-2">${step.step}</div>
                  <h3 class="font-bold text-sm text-white mb-1">${step.title}</h3>
                  <p class="text-xs text-slate-400 leading-relaxed">${step.desc}</p>
                </div>
              `).join("")}
            </div>
          </section>
        ` : ""}

        <!-- Hardware & Connectivity Specifications -->
        <section class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-12">
          <div class="p-5 rounded-2xl bg-white/[0.03] border border-white/10">
            <h3 class="font-bold text-xs uppercase tracking-wider text-slate-400 mb-2">Supported Devices</h3>
            <p class="text-xs text-slate-300 leading-relaxed">${route.supportedDevices}</p>
          </div>
          <div class="p-5 rounded-2xl bg-white/[0.03] border border-white/10">
            <h3 class="font-bold text-xs uppercase tracking-wider ${route.internetRequired ? 'text-amber-400' : 'text-emerald-400'} mb-2">
              ${route.internetRequired ? '⚠️ Internet Required' : '✓ Zero Internet Required'}
            </h3>
            <p class="text-xs text-slate-300 leading-relaxed">${route.internetNote}</p>
          </div>
        </section>

        <!-- Security & Real-World Use Cases -->
        ${route.useCases.length > 0 ? `
          <section class="mb-12">
            <h2 class="text-xl font-bold text-white mb-4">Real-World Use Cases</h2>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
              ${route.useCases.map((uc) => `
                <div class="p-4 rounded-xl bg-white/[0.02] border border-white/5">
                  <h3 class="font-bold text-xs text-white mb-1.5">${uc.title}</h3>
                  <p class="text-xs text-slate-400 leading-relaxed">${uc.desc}</p>
                </div>
              `).join("")}
            </div>
          </section>
        ` : ""}

        <!-- Visible FAQs -->
        ${route.faqs.length > 0 ? `
          <section class="mb-12" aria-label="Frequently Asked Questions">
            <h2 class="text-xl font-bold text-white mb-4">Frequently Asked Questions</h2>
            <div class="space-y-3">
              ${route.faqs.map((faq) => `
                <div class="p-4 rounded-xl bg-white/[0.03] border border-white/10">
                  <h3 class="font-bold text-sm text-white mb-1.5">${faq.q}</h3>
                  <p class="text-xs text-slate-400 leading-relaxed">${faq.a}</p>
                </div>
              `).join("")}
            </div>
          </section>
        ` : ""}

        <!-- Action Banner -->
        <section class="mt-12 p-6 rounded-2xl bg-gradient-to-r from-indigo-900/30 to-violet-900/30 border border-indigo-500/30 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <h3 class="font-bold text-base text-white mb-1">Ready to Communicate Without Internet?</h3>
            <p class="text-xs text-slate-300">Download the official ChitChat PRO APK v1.0.0 or explore PRO plans.</p>
          </div>
          <div class="flex items-center gap-3 shrink-0">
            <a href="/download" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-lg transition-all">Download APK</a>
            <a href="/pricing" class="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs transition-all">Pricing</a>
          </div>
        </section>
      </main>

      ${footerHtml}
    </div>
  `;
}

// 5. Pre-Render Executor
function prerenderAll() {
  console.log("⚡ Starting ChitChat PRO Static Pre-Rendering (SSG)...");

  const templatePath = path.join(distDir, "index.html");
  if (!fs.existsSync(templatePath)) {
    console.error("❌ Error: dist/index.html not found. Run 'vite build' first.");
    process.exit(1);
  }

  const templateHtml = fs.readFileSync(templatePath, "utf-8");
  const routes = Object.values(SEO_ROUTES);
  let count = 0;

  for (const route of routes) {
    const headTags = renderHeadTags(route);
    const bodyContent = renderStaticBody(route);

    let html = templateHtml;

    // Check if this route belongs to Omegle Live
    const isOmegleRoute =
      route.path === "/omegle-live" ||
      route.path === "/omegle-live/chat" ||
      route.path === "/random-video-chat" ||
      route.path.startsWith("/omegle-live");

    if (isOmegleRoute) {
      // Completely remove all ad scripts (Monetag, Google AdSense) from Omegle Live
      html = html.replace(/<script[^>]*src=["'][^"']*(?:quge5|adsbygoogle)[^"']*["'][^>]*>[\s\S]*?<\/script>\s*/gi, "");
      html = html.replace(/<script[^>]*data-zone=["']277085["'][^>]*>[\s\S]*?<\/script>\s*/gi, "");
      html = html.replace(/<!--\s*(?:Google AdSense|Monetag Tag)[\s\S]*?-->\s*/gi, "");
    }

    // Replace title
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${route.title}</title>`);

    // Remove existing meta description if present
    html = html.replace(/<meta\s+name=["']description["'][\s\S]*?>/gi, "");

    // Remove existing canonical link if present
    html = html.replace(/<link\s+rel=["']canonical["'][\s\S]*?>/gi, "");

    // Inject rich head tags right before </head>
    html = html.replace("</head>", `  ${headTags}\n  </head>`);

    // Inject pre-rendered body markup into <div id="root"></div>
    html = html.replace(
      '<div id="root"></div>',
      `<div id="root">${bodyContent}</div>`
    );

    // Target path
    let outPath;
    if (route.path === "/") {
      outPath = path.join(distDir, "index.html");
    } else if (route.path === "/404") {
      outPath = path.join(distDir, "404.html");
    } else {
      const cleanSubDir = route.path.replace(/^\//, "");
      const dirPath = path.join(distDir, cleanSubDir);
      if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
      }
      outPath = path.join(dirPath, "index.html");
    }

    fs.writeFileSync(outPath, html, "utf-8");
    count++;
    console.log(`  ✓ Pre-rendered: ${route.path} -> ${path.relative(distDir, outPath)}`);
  }

  console.log(`\n🎉 Successfully pre-rendered ${count} static SEO pages into ${distDir}!\n`);
}

prerenderAll();
