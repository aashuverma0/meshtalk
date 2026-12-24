import { SEO_ROUTES, type RouteSeoData } from "../src/data/seoRoutes";
import { generateJsonLd } from "../src/data/jsonLdSchemas";

export function renderHeadTags(route: RouteSeoData): string {
  const canonicalUrl = route.path === "/" ? "https://chitchatpro.buzz/" : `https://chitchatpro.buzz${route.path}`;
  const ogImageUrl = "https://chitchatpro.buzz/assets/og-image.jpg";
  const jsonLdScripts = generateJsonLd(route)
    .map((json) => `<script type="application/ld+json">\n${json}\n</script>`)
    .join("\n    ");

  return `
    <title>${route.title}</title>
    <meta name="description" content="${route.description}" />
    <meta name="keywords" content="${route.keyword}, ChitChat, mesh messenger, offline P2P, Android mesh" />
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

export function renderStaticBody(route: RouteSeoData): string {
  const isHome = route.path === "/";

  // Common Header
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

  // Breadcrumbs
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

  // Common Footer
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
        <div>© 2026 ChitChat (chitchatpro.buzz). All rights reserved.</div>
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
      <div class="min-h-screen bg-black text-white relative font-sans overflow-x-hidden">
        ${headerHtml}
        
        <main class="relative z-10 max-w-5xl mx-auto px-4 sm:px-8 pt-12 pb-16 text-center">
          <div class="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-emerald-400 text-xs font-bold tracking-wider uppercase mb-6 backdrop-blur-xl">
            <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            ZERO INTERNET · 100% OFFLINE RADIO MESH
          </div>

          <h1 class="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.12] mb-6">
            Message, Talk and Share Without Internet
          </h1>

          <p class="text-base sm:text-lg md:text-xl text-slate-300 max-w-2xl mx-auto leading-relaxed mb-8">
            Connect nearby phones through Bluetooth & Local Wi-Fi mesh. Enjoy AES-256 encrypted messaging, high-speed file transfer up to 80 MB/s under supported local network conditions, and instant push-to-talk walkie-talkie.
          </p>

          <div class="flex flex-col sm:flex-row items-center justify-center gap-4 max-w-md mx-auto mb-16">
            <a href="/download" class="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-2xl font-bold text-base bg-indigo-600 hover:bg-indigo-500 text-white shadow-xl shadow-indigo-600/30 transition-all transform hover:scale-[1.02]">
              <span>⬇ Download ChitChat APK</span>
            </a>
            <a href="/pricing" class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-4 rounded-2xl font-bold text-base bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/20 transition-all">
              <span>View Pricing Plans</span>
            </a>
          </div>

          <!-- Feature Grid -->
          <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-left my-16" aria-label="Key Features">
            <a href="/mesh-networking" class="p-6 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 hover:border-indigo-500/40 transition-all block">
              <div class="text-2xl mb-2">📡</div>
              <h3 class="font-bold text-sm text-white mb-1">Zero Internet Mesh</h3>
              <p class="text-xs text-slate-400 leading-relaxed">Direct device-to-device radio. Packets hop across devices up to 7 hops securely.</p>
            </a>

            <a href="/file-transfer" class="p-6 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 hover:border-emerald-500/40 transition-all block">
              <div class="text-2xl mb-2">⚡</div>
              <h3 class="font-bold text-sm text-white mb-1">Up to 80 MB/s Transfer</h3>
              <p class="text-xs text-slate-400 leading-relaxed">Direct P2P socket pipeline transfers media in seconds under supported local network conditions.</p>
            </a>

            <a href="/offline-walkie-talkie" class="p-6 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 hover:border-violet-500/40 transition-all block">
              <div class="text-2xl mb-2">🎙️</div>
              <h3 class="font-bold text-sm text-white mb-1">Walkie-Talkie PTT</h3>
              <p class="text-xs text-slate-400 leading-relaxed">Instant push-to-talk audio streaming with near-zero lag for real-time offline team voice.</p>
            </a>

            <a href="/offline-messaging" class="p-6 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 hover:border-amber-500/40 transition-all block">
              <div class="text-2xl mb-2">🛡️</div>
              <h3 class="font-bold text-sm text-white mb-1">AES-256 Encryption</h3>
              <p class="text-xs text-slate-400 leading-relaxed">End-to-end PBKDF2 key derivation protects private messages across all hops.</p>
            </a>
          </section>

          <!-- Separate Online Video Section with Clear Disclaimer -->
          <section class="mt-16 p-8 sm:p-12 rounded-3xl bg-gradient-to-b from-red-500/10 via-purple-500/5 to-transparent border border-red-500/30 text-center" aria-label="WebRTC Online Video Chat">
            <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-500/20 text-red-300 text-xs font-bold uppercase tracking-wide mb-4">
              <span>🌐 WebRTC Online Feature (Requires Internet)</span>
            </div>
            <h2 class="text-2xl sm:text-3xl font-black text-white mb-3">Live P2P Random Video Chat & Location Radar</h2>
            <p class="text-sm text-slate-300 max-w-xl mx-auto mb-6">
              Looking to chat with strangers online? Connect 1-on-1 with global peers via WebRTC video and geolocation radar. Unlike our offline Android app, this web feature requires an active internet connection.
            </p>
            <a href="/random-video-chat" class="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-gradient-to-r from-red-500 to-indigo-600 text-white font-bold text-sm hover:scale-105 transition-all">
              <span>Open Live Video Match</span>
            </a>
          </section>

          <!-- Visible FAQs matching Schema -->
          <section class="mt-20 text-left max-w-3xl mx-auto" aria-label="Frequently Asked Questions">
            <h2 class="text-2xl font-black text-white mb-6 text-center">Frequently Asked Questions</h2>
            <div class="space-y-4">
              ${route.faqs.map((faq) => `
                <div class="p-5 rounded-xl bg-white/[0.03] border border-white/10">
                  <h3 class="font-bold text-sm text-white mb-2">${faq.q}</h3>
                  <p class="text-xs text-slate-400 leading-relaxed">${faq.a}</p>
                </div>
              `).join("")}
            </div>
          </section>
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
            <h3 class="font-bold text-sm text-white mb-1">Get Started with ChitChat PRO Today</h3>
            <p class="text-xs text-slate-300">Download the official ChitChat PRO APK v1.0.0 or explore PRO subscription plans.</p>
          </div>
          <div class="flex items-center gap-3 shrink-0">
            <a href="/download" class="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition-all">
              Download APK
            </a>
            <a href="/pricing" class="px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/20 font-bold text-xs transition-all">
              View Pricing
            </a>
          </div>
        </section>
      </main>

      ${footerHtml}
    </div>
  `;
}
