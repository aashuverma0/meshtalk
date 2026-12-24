import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { CinematicFooter } from "@/components/ui/motion-footer";
import { PolicyModal, type PolicyTab } from "@/components/ui/policy-modal";
import { getApkDownloadUrl } from "@/config/downloadConfig";
import { 
  Radio, 
  Shield, 
  Zap, 
  Volume2, 
  Download as DownloadIcon, 
  HelpCircle, 
  ArrowRight, 
  Video, 
  Menu as MenuIcon, 
  X as CloseIcon,
  Sparkles,
  ChevronDown,
  Share2
} from "lucide-react";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

interface DemoProps {
  onNavigate?: (path: string) => void;
}

export default function Demo({ onNavigate }: DemoProps) {
  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>, href: string) => {
    if (href.startsWith("#")) {
      e.preventDefault();
      const el = document.querySelector(href);
      if (el) {
        el.scrollIntoView({ behavior: "smooth" });
      }
      setIsMobileMenuOpen(false);
      return;
    }

    if (href.startsWith("/") && onNavigate) {
      e.preventDefault();
      onNavigate(href);
      window.scrollTo({ top: 0, behavior: "smooth" });
      setIsMobileMenuOpen(false);
    }
  };

  const heroTextRef = useRef<HTMLHeadingElement>(null);
  const [policyTab, setPolicyTab] = useState<PolicyTab | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [totalVisitors, setTotalVisitors] = useState<number>(1);
  const [liveUsers, setLiveUsers] = useState<number>(0);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const downloadUrl = getApkDownloadUrl();

  useEffect(() => {
    let active = true;
    const fetchVisitorsAndStats = async () => {
      try {
        const res = await fetch("/api/visitors", { cache: "no-store" });
        if (res.ok && active) {
          const data = await res.json();
          if (typeof data.totalVisitors === "number") {
            setTotalVisitors(data.totalVisitors);
          }
          if (typeof data.liveUsers === "number") {
            setLiveUsers(data.liveUsers);
          }
        }
      } catch {}
    };

    fetchVisitorsAndStats();
    const interval = setInterval(fetchVisitorsAndStats, 4500);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const hash = window.location.hash.replace("#", "") as PolicyTab;
      if (["pricing", "terms", "privacy", "refund", "contact"].includes(hash)) {
        setPolicyTab(hash);
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const ctx = gsap.context(() => {
      if (heroTextRef.current) {
        gsap.fromTo(
          heroTextRef.current,
          { y: 25, opacity: 0, scale: 0.98 },
          { y: 0, opacity: 1, scale: 1, duration: 0.9, ease: "power3.out" }
        );
      }
    });

    return () => ctx.revert();
  }, []);

  return (
    <div className="min-h-screen bg-black text-white relative selection:bg-indigo-500/30 font-sans overflow-x-hidden">
      {/* Policy and Pricing Modal */}
      <PolicyModal 
        isOpen={policyTab !== null} 
        activeTab={policyTab || "pricing"} 
        onClose={() => {
          setPolicyTab(null);
          if (window.location.hash) {
            history.pushState("", document.title, window.location.pathname + window.location.search);
          }
        }} 
        onSelectTab={(tab) => setPolicyTab(tab)}
      />

      {/* 
        ========================================================================
        1. MODERN HEADER (DESKTOP + MOBILE <= 56PX)
        ========================================================================
      */}
      <header className="sticky top-0 z-40 w-full h-14 max-h-[56px] bg-black/85 backdrop-blur-xl border-b border-white/10 transition-all flex items-center">
        <div className="flex justify-between items-center w-full max-w-7xl mx-auto px-4 sm:px-8">
          {/* Logo */}
          <a 
            href="/" 
            onClick={(e) => handleLinkClick(e, "/")} 
            className="flex items-center gap-2.5 group cursor-pointer" 
            title="ChitChat PRO Home"
          >
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-500 via-violet-500 to-emerald-400 p-0.5 shadow-md shadow-indigo-500/25 shrink-0">
              <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
                <span className="text-sm">💬</span>
              </div>
            </div>
            <span className="font-black tracking-tight text-lg text-white group-hover:text-indigo-300 transition-colors">
              ChitChat PRO
            </span>
          </a>

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-xs font-semibold text-slate-300" aria-label="Main Navigation">
            <a 
              href="/omegle-live/chat" 
              onClick={(e) => handleLinkClick(e, "/omegle-live/chat")} 
              className="text-red-400 hover:text-red-300 flex items-center gap-1.5 transition-colors font-bold"
            >
              <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
              <span>Omegle Live</span>
            </a>
            <a 
              href="#offline-app" 
              onClick={(e) => handleLinkClick(e, "#offline-app")} 
              className="hover:text-white transition-colors"
            >
              Offline App
            </a>
            <a 
              href="#download" 
              onClick={(e) => handleLinkClick(e, "#download")} 
              className="hover:text-white transition-colors"
            >
              Download
            </a>
            <a 
              href="/pricing" 
              onClick={(e) => handleLinkClick(e, "/pricing")} 
              className="hover:text-white transition-colors"
            >
              Pricing
            </a>
            <a 
              href="#faq" 
              onClick={(e) => handleLinkClick(e, "#faq")} 
              className="hover:text-white transition-colors"
            >
              FAQ
            </a>
          </nav>

          {/* Desktop Action & Mobile Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Prominent Go Live Button (Desktop & Mobile) */}
            <button
              onClick={() => onNavigate?.("/omegle-live/chat")}
              className="h-10 min-h-[40px] px-3 sm:px-4 rounded-xl text-xs font-black bg-gradient-to-r from-red-500 to-indigo-600 hover:from-red-600 hover:to-indigo-700 text-white shadow-lg shadow-red-500/25 active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              title="Start Omegle Live"
            >
              <Video className="w-3.5 h-3.5" />
              <span>Go Live</span>
            </button>

            {/* Mobile Hamburger Toggle Button */}
            <button
              onClick={() => setIsMobileMenuOpen((prev) => !prev)}
              className="md:hidden w-10 h-10 min-w-[40px] min-h-[40px] flex items-center justify-center p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              aria-label="Toggle Menu"
            >
              {isMobileMenuOpen ? <CloseIcon className="w-5 h-5" /> : <MenuIcon className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer Menu */}
      {isMobileMenuOpen && (
        <div className="fixed inset-x-0 top-14 z-30 bg-black/95 border-b border-white/10 backdrop-blur-2xl p-6 animate-in slide-in-from-top-4 duration-200 md:hidden shadow-2xl">
          <nav className="flex flex-col gap-4 text-sm font-bold">
            <a
              href="/omegle-live/chat"
              onClick={(e) => handleLinkClick(e, "/omegle-live/chat")}
              className="min-h-[48px] flex items-center gap-2.5 text-red-400 hover:text-red-300 py-1"
            >
              <Video className="w-4 h-4" />
              <span>Start Omegle Live</span>
            </a>
            <a
              href="#offline-app"
              onClick={(e) => handleLinkClick(e, "#offline-app")}
              className="min-h-[48px] flex items-center gap-2.5 text-slate-200 hover:text-white py-1"
            >
              <Radio className="w-4 h-4 text-emerald-400" />
              <span>Offline Messaging App</span>
            </a>
            <a
              href="/mesh-networking"
              onClick={(e) => handleLinkClick(e, "/mesh-networking")}
              className="min-h-[48px] flex items-center gap-2.5 text-slate-200 hover:text-white py-1"
            >
              <Zap className="w-4 h-4 text-indigo-400" />
              <span>Mesh Networking</span>
            </a>
            <a
              href="/offline-walkie-talkie"
              onClick={(e) => handleLinkClick(e, "/offline-walkie-talkie")}
              className="min-h-[48px] flex items-center gap-2.5 text-slate-200 hover:text-white py-1"
            >
              <Volume2 className="w-4 h-4 text-amber-400" />
              <span>Walkie-Talkie</span>
            </a>
            <a
              href="/file-transfer"
              onClick={(e) => handleLinkClick(e, "/file-transfer")}
              className="min-h-[48px] flex items-center gap-2.5 text-slate-200 hover:text-white py-1"
            >
              <Share2 className="w-4 h-4 text-blue-400" />
              <span>File Transfer</span>
            </a>
            <a
              href="/pricing"
              onClick={(e) => handleLinkClick(e, "/pricing")}
              className="min-h-[48px] flex items-center gap-2.5 text-slate-200 hover:text-white py-1"
            >
              <span>Pricing</span>
            </a>
            <a
              href="#faq"
              onClick={(e) => handleLinkClick(e, "#faq")}
              className="min-h-[48px] flex items-center gap-2.5 text-slate-200 hover:text-white py-1"
            >
              <span>FAQ</span>
            </a>
            <div className="pt-2 border-t border-white/10 flex flex-col gap-2.5">
              <a
                href={downloadUrl}
                download="ChitChat.apk"
                className="min-h-[48px] flex items-center justify-center gap-2 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs"
              >
                <DownloadIcon className="w-4 h-4 text-indigo-300" />
                <span>Download Android APK</span>
              </a>
            </div>
          </nav>
        </div>
      )}

      {/* 
        ========================================================================
        2. HERO SECTION — OMEGLE LIVE FIRST (VISIBLE IN FIRST MOBILE VIEWPORT)
        ========================================================================
      */}
      <main className="relative pt-6 sm:pt-12 pb-14 px-4 sm:px-6 md:px-8 max-w-5xl mx-auto w-full z-10">
        {/* Ambient Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-72 bg-gradient-to-b from-red-600/20 via-purple-600/10 to-transparent blur-3xl pointer-events-none -z-10" />

        <div className="flex flex-col items-center text-center max-w-3xl mx-auto">
          {/* Eyebrow */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-bold tracking-wider uppercase mb-4 backdrop-blur-xl">
            <span className="w-2 h-2 rounded-full bg-red-400 animate-ping" />
            <span>18+ Random Video Chat</span>
          </div>

          {/* H1 */}
          <h1 
            ref={heroTextRef}
            className="text-2xl xs:text-3xl sm:text-5xl md:text-6xl font-black tracking-tight text-white mb-3 sm:mb-4 leading-tight"
          >
            Meet Someone New, <br />
            <span className="bg-gradient-to-r from-red-400 via-purple-300 to-indigo-400 bg-clip-text text-transparent">
              Instantly
            </span>
          </h1>

          {/* Description */}
          <p className="text-sm sm:text-base md:text-lg text-slate-300 max-w-xl mx-auto mb-6 sm:mb-8 leading-relaxed">
            Private random video, voice and text chat. No account required.
          </p>

          {/* Primary & Secondary Call to Actions */}
          <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto mb-5">
            <button
              onClick={() => onNavigate?.("/omegle-live/chat")}
              className="w-full sm:w-auto min-h-[48px] px-8 py-3.5 sm:py-4 rounded-2xl bg-gradient-to-r from-red-500 via-purple-600 to-indigo-600 hover:from-red-600 hover:via-purple-700 hover:to-indigo-700 text-white font-extrabold text-base sm:text-lg shadow-2xl shadow-red-500/35 hover:scale-105 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2.5"
            >
              <Sparkles className="w-5 h-5 text-amber-300" />
              <span>Start Omegle Live</span>
              <ArrowRight className="w-5 h-5" />
            </button>

            <a
              href="#offline-app"
              onClick={(e) => handleLinkClick(e, "#offline-app")}
              className="w-full sm:w-auto min-h-[48px] px-6 py-3.5 sm:py-4 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] text-slate-200 hover:text-white font-bold text-sm sm:text-base border border-white/15 backdrop-blur-xl transition-all flex items-center justify-center gap-2"
            >
              <Radio className="w-4 h-4 text-emerald-400" />
              <span>Download Offline Chat App</span>
            </a>
          </div>

          {/* Trust Row */}
          <div className="text-xs sm:text-sm text-slate-400 font-semibold flex items-center justify-center gap-2">
            <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>18+ Only • No Registration • Skip Anytime</span>
          </div>

          {/* Real-time Stats: Visitors & Live Users */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5">
            {/* Visitors Counter (kitne log aage chale gaye) */}
            <div 
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-slate-300 text-xs sm:text-sm font-medium backdrop-blur-xl shadow-sm"
              title="Total unique visitors who visited ChitChat PRO"
            >
              <span className="text-base">👥</span>
              <span className="text-slate-400 font-semibold">Visitors:</span>
              <span className="text-white font-extrabold tracking-tight">
                {totalVisitors.toLocaleString()}
              </span>
            </div>

            {/* Real-time Live Online */}
            <div 
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs sm:text-sm font-medium backdrop-blur-xl"
              title="Users currently active and online right now"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#10B981]" />
              <span className="text-emerald-300/80 font-semibold">Live Now:</span>
              <span className="font-extrabold tracking-tight text-emerald-300">
                {liveUsers.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      </main>

      {/* 
        ========================================================================
        3. THREE OMEGLE BENEFITS
        ========================================================================
      */}
      <section className="px-4 sm:px-6 md:px-8 py-12 max-w-5xl mx-auto w-full z-20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 backdrop-blur-xl">
            <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/25 flex items-center justify-center text-red-400 mb-3">
              <Zap className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white mb-1.5">Instant Matching</h3>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Connect 1-on-1 with live random peers worldwide in seconds with zero waiting queues.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 backdrop-blur-xl">
            <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/25 flex items-center justify-center text-purple-400 mb-3">
              <Shield className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white mb-1.5">100% Anonymous</h3>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              No account, email, or phone number required. Direct peer-to-peer WebRTC video stream.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 backdrop-blur-xl">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center text-indigo-400 mb-3">
              <ArrowRight className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white mb-1.5">Skip Anytime</h3>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Not vibing with your partner? Tap Next to immediately match with someone new.
            </p>
          </div>
        </div>
      </section>

      {/* 
        ========================================================================
        4. OFFLINE APP INTRODUCTION & THREE OFFLINE FEATURES
        ========================================================================
      */}
      <section id="offline-app" className="px-4 sm:px-6 md:px-8 py-14 max-w-5xl mx-auto w-full z-20">
        <div className="rounded-3xl bg-gradient-to-b from-white/[0.06] to-white/[0.02] border border-white/10 p-6 sm:p-10 backdrop-blur-2xl shadow-2xl">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold uppercase tracking-wider mb-3">
              100% Zero-Internet Radio Mesh
            </div>
            <h2 className="text-2xl sm:text-4xl font-black text-white mb-3">
              ChitChat PRO Offline Messenger
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              When cell towers, Wi-Fi networks, and power grids fail, ChitChat PRO transforms your smartphone into an independent radio node using Bluetooth and Wi-Fi Direct.
            </p>
          </div>

          {/* Three Offline Features */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
            <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center mb-2.5">
                <Radio className="w-4 h-4" />
              </div>
              <h3 className="font-bold text-sm text-white mb-1">Radio Mesh Texting</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Chat privately 1-on-1 or broadcast to local channels without mobile data, SIM cards, or servers.
              </p>
              <a 
                href="/offline-messaging" 
                onClick={(e) => handleLinkClick(e, "/offline-messaging")}
                className="mt-3 text-xs text-emerald-400 hover:text-emerald-300 font-semibold inline-flex items-center gap-1"
              >
                <span>Learn more</span>
                <ArrowRight className="w-3 h-3" />
              </a>
            </div>

            <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center mb-2.5">
                <Volume2 className="w-4 h-4" />
              </div>
              <h3 className="font-bold text-sm text-white mb-1">Walkie-Talkie (PTT)</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Hold to speak and stream low-latency push-to-talk voice directly to nearby team members off-grid.
              </p>
              <a 
                href="/offline-walkie-talkie" 
                onClick={(e) => handleLinkClick(e, "/offline-walkie-talkie")}
                className="mt-3 text-xs text-indigo-400 hover:text-indigo-300 font-semibold inline-flex items-center gap-1"
              >
                <span>Learn more</span>
                <ArrowRight className="w-3 h-3" />
              </a>
            </div>

            <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10">
              <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-400 flex items-center justify-center mb-2.5">
                <Share2 className="w-4 h-4" />
              </div>
              <h3 className="font-bold text-sm text-white mb-1">Offline File Sharing</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Transfer photos, videos, and APK documents peer-to-peer at up to 80 MB/s under supported local network conditions.
              </p>
              <a 
                href="/file-transfer" 
                onClick={(e) => handleLinkClick(e, "/file-transfer")}
                className="mt-3 text-xs text-purple-400 hover:text-purple-300 font-semibold inline-flex items-center gap-1"
              >
                <span>Learn more</span>
                <ArrowRight className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 
        ========================================================================
        5. DOWNLOAD CTA SECTION
        ========================================================================
      */}
      <section id="download" className="px-4 sm:px-6 md:px-8 py-12 max-w-5xl mx-auto w-full z-20">
        <div className="rounded-3xl bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/10 p-6 sm:p-10 backdrop-blur-2xl shadow-2xl text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 text-xs font-bold uppercase tracking-wider mb-3">
            Standalone Android APK
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-white mb-2">
            Get the Official ChitChat PRO App
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto mb-6">
            Install directly on any Android 8.0+ device and start chatting off-grid in under 60 seconds.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <a
              href={downloadUrl}
              download="ChitChat.apk"
              className="min-h-[48px] w-full sm:w-auto px-8 py-3.5 rounded-xl font-extrabold text-sm bg-gradient-to-r from-indigo-600 to-emerald-500 hover:from-indigo-500 hover:to-emerald-400 text-white shadow-xl shadow-indigo-500/25 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <DownloadIcon className="w-4 h-4" />
              <span>Download Official ChitChat PRO APK</span>
            </a>

            <button
              onClick={() => setShowInstallGuide(true)}
              className="min-h-[48px] w-full sm:w-auto px-5 py-3.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-indigo-300 hover:text-white border border-white/10 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
              <span>Installation Guide</span>
            </button>
          </div>
        </div>
      </section>

      {/* 
        ========================================================================
        6. FOUR CONCISE FAQS
        ========================================================================
      */}
      <section id="faq" className="px-4 sm:px-6 md:px-8 py-12 max-w-5xl mx-auto w-full z-20">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <h2 className="text-2xl sm:text-3xl font-black text-white mb-2">
            Frequently Asked Questions
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Quick answers about Omegle Live and the ChitChat PRO offline messenger
          </p>
        </div>

        <div className="space-y-3">
          {[
            {
              q: "Does Omegle Live require an account or phone number?",
              a: "No. Omegle Live requires zero registration, no account creation, and no phone number. You can open the chat in your browser and connect anonymously in seconds."
            },
            {
              q: "What is the difference between Omegle Live and the Offline App?",
              a: "Omegle Live is an online WebRTC 1-on-1 random video chat running in your browser that requires an internet connection. The ChitChat PRO Android app is a 100% offline mesh messenger that works without any internet or cell service."
            },
            {
              q: "How does the ChitChat PRO Android app communicate without internet?",
              a: "The ChitChat PRO Android app connects directly to nearby smartphones using Bluetooth and Wi-Fi Direct antennas built into your device, forming an ad-hoc local mesh."
            },
            {
              q: "Is ChitChat PRO free to use?",
              a: "Yes. Both the online Omegle Live video chat and the core offline Android mesh messenger are free to use with no mandatory subscriptions."
            }
          ].map((item, idx) => {
            const isOpen = openFaqIndex === idx;
            return (
              <div 
                key={idx} 
                className="rounded-2xl bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 overflow-hidden transition-colors"
              >
                <button
                  onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                  className="w-full p-4 sm:p-5 flex items-center justify-between text-left gap-3 cursor-pointer min-h-[48px]"
                  aria-expanded={isOpen}
                >
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <span className="text-indigo-400 font-mono text-xs">Q{idx + 1}.</span>
                    <span>{item.q}</span>
                  </h3>
                  <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="px-4 sm:px-5 pb-5 text-xs sm:text-sm text-slate-300 leading-relaxed border-t border-white/5 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-6 text-center">
          <a
            href="/faq"
            onClick={(e) => handleLinkClick(e, "/faq")}
            className="text-xs font-bold text-indigo-400 hover:text-indigo-300 transition-colors inline-flex items-center gap-1"
          >
            <span>View all questions in Knowledge Base</span>
            <ArrowRight className="w-3 h-3" />
          </a>
        </div>
      </section>

      {/* 
        ========================================================================
        7. CINEMATIC FOOTER (PRESERVED WITH CRAWLABLE SEO LINKS)
        ========================================================================
      */}
      <CinematicFooter
        brandName="CHITCHAT PRO"
        authorName="Rupesh Verma"
        heading="Ready to connect?"
        androidDownloadUrl={downloadUrl}
        iosDownloadUrl="/ios-pwa/"
        privacyPolicyUrl="/privacy"
        termsUrl="/terms"
        refundUrl="/refund"
        contactUrl="/contact"
        pricingUrl="/pricing"
        showDownloadButtons={false}
      />

      {/* Android Installation Guide Modal */}
      {showInstallGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl">
            <button
              onClick={() => setShowInstallGuide(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-2 rounded-full hover:bg-white/5 transition-colors min-w-[48px] min-h-[48px] flex items-center justify-center"
              aria-label="Close"
            >
              ✕
            </button>
            <h3 className="text-lg font-black mb-4 flex items-center gap-2">
              <span>📱</span>
              <span>How to Install ChitChat PRO APK</span>
            </h3>
            <div className="space-y-3 text-xs text-slate-300">
              <div className="flex gap-2.5 items-start">
                <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">1</span>
                <div>Tap <strong className="text-white">Download Official ChitChat PRO APK</strong> to save the package.</div>
              </div>
              <div className="flex gap-2.5 items-start">
                <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">2</span>
                <div>Open the downloaded <code className="bg-black/40 px-1 py-0.5 rounded text-emerald-300">ChitChat.apk</code> file.</div>
              </div>
              <div className="flex gap-2.5 items-start">
                <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">3</span>
                <div>If prompted by Android, allow install from this browser source.</div>
              </div>
              <div className="flex gap-2.5 items-start">
                <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">4</span>
                <div>Tap Install, open ChitChat PRO, and start chatting offline immediately.</div>
              </div>
            </div>
            <div className="mt-5 pt-3 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setShowInstallGuide(false)}
                className="min-h-[48px] px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
