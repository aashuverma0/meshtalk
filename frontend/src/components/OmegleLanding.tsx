import React, { useState, useEffect } from "react";
import { Sparkles, Shield, Video, ChevronDown, ArrowRight } from "lucide-react";

interface OmegleLandingProps {
  onNavigate?: (path: string) => void;
}

export const OmegleLanding: React.FC<OmegleLandingProps> = ({ onNavigate }) => {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [totalVisitors, setTotalVisitors] = useState<number>(1);
  const [liveUsers, setLiveUsers] = useState<number>(0);

  useEffect(() => {
    let active = true;
    const fetchStats = async () => {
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

    fetchStats();
    const interval = setInterval(fetchStats, 4500);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (href.startsWith("/") && onNavigate) {
      e.preventDefault();
      onNavigate(href);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <div className="min-h-screen bg-black text-white relative font-sans selection:bg-indigo-500/30 overflow-x-hidden flex flex-col">
      {/* Ambient Backlight Glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-5xl h-80 bg-gradient-to-b from-red-600/15 via-purple-600/10 to-transparent blur-3xl pointer-events-none -z-10" />

      {/* Header (Mobile height <= 56px) */}
      <header className="h-14 max-h-[56px] flex items-center justify-between px-4 sm:px-8 max-w-7xl mx-auto w-full border-b border-white/10 z-20 shrink-0">
        <a 
          href="/" 
          onClick={(e) => handleLinkClick(e, "/")}
          className="flex items-center gap-2.5 group cursor-pointer"
        >
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-500 via-violet-500 to-emerald-400 p-0.5 shadow-md shadow-indigo-500/25 shrink-0">
            <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
              <span className="text-sm">💬</span>
            </div>
          </div>
          <span className="font-black tracking-tight text-lg text-white group-hover:text-indigo-300 transition-colors">ChitChat PRO</span>
        </a>

        <div className="flex items-center gap-3">
          <a
            href="/download"
            onClick={(e) => handleLinkClick(e, "/download")}
            className="hidden sm:inline-flex text-xs font-semibold text-slate-300 hover:text-white transition-colors"
          >
            Offline App
          </a>
          <button
            onClick={() => onNavigate?.("/omegle-live/chat")}
            className="min-w-[48px] min-h-[48px] px-4 py-2 rounded-xl text-xs font-black bg-gradient-to-r from-red-500 to-indigo-600 hover:from-red-600 hover:to-indigo-700 text-white shadow-md shadow-red-500/30 active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Video className="w-4 h-4" />
            <span>Go Live</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-4xl mx-auto px-4 sm:px-8 pt-8 pb-16 w-full">
        {/* Hero Section */}
        <div className="text-center flex flex-col items-center mb-12">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-bold uppercase tracking-wider mb-4 backdrop-blur-md">
            <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
            <span>18+ Random Video Chat</span>
          </div>

          <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight text-white mb-4 leading-tight">
            Meet Someone New, <br className="hidden sm:inline" />
            <span className="bg-gradient-to-r from-red-400 via-purple-300 to-indigo-400 bg-clip-text text-transparent">
              Instantly
            </span>
          </h1>

          <p className="text-sm sm:text-lg text-slate-300 max-w-xl mx-auto mb-8 leading-relaxed">
            Private random video, voice and text chat. Connect with online peers worldwide directly in your browser. No account required.
          </p>

          <div className="flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto">
            <button
              onClick={() => onNavigate?.("/omegle-live/chat")}
              className="w-full sm:w-auto min-h-[48px] px-8 py-4 rounded-2xl bg-gradient-to-r from-red-500 via-purple-600 to-indigo-600 hover:from-red-600 hover:via-purple-700 hover:to-indigo-700 text-white font-extrabold text-base sm:text-lg shadow-2xl shadow-red-500/40 hover:scale-105 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2.5"
            >
              <Sparkles className="w-5 h-5 text-amber-300" />
              <span>Start Omegle Live</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>

          <div className="mt-5 text-xs text-slate-400 flex items-center justify-center gap-2 font-medium">
            <Shield className="w-3.5 h-3.5 text-emerald-400" />
            <span>18+ Only • No Registration • Skip Anytime</span>
          </div>

          {/* Real-time Stats: Visitors & Live Users */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5">
            {/* Visitors Counter */}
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
              title="Users currently active on Omegle Live"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#10B981]" />
              <span className="text-emerald-300/80 font-semibold">Live Now:</span>
              <span className="font-extrabold tracking-tight text-emerald-300">
                {liveUsers.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        {/* 18+ and Safety Notice Card */}
        <div className="mb-12 p-4 sm:p-5 rounded-2xl bg-red-950/20 border border-red-500/25 flex items-start gap-3.5 text-left">
          <div className="p-2 rounded-xl bg-red-500/10 text-red-400 shrink-0 mt-0.5">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-red-200 mb-1">18+ and Community Safety Policy</h2>
            <p className="text-xs text-red-200/80 leading-relaxed">
              Omegle Live is strictly for adults aged 18 and older. Harassment, nudity, hate speech, and unlawful behavior are strictly prohibited. Streams connect directly between peer browsers via WebRTC. Never share personal passwords, financial details, or sensitive credentials.
            </p>
          </div>
        </div>

        {/* 3 How It Works Steps */}
        <section className="mb-14">
          <div className="text-center mb-8">
            <h2 className="text-xl sm:text-2xl font-black text-white mb-2">How It Works</h2>
            <p className="text-xs sm:text-sm text-slate-400">Start talking with someone new in three simple steps</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 font-mono font-bold text-xs flex items-center justify-center mb-3">
                01
              </div>
              <h3 className="font-bold text-base text-white mb-1.5">Grant Permissions</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Allow camera and microphone access, or select text-only mode if you prefer not to use video.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col">
              <div className="w-8 h-8 rounded-xl bg-purple-500/10 border border-purple-500/30 text-purple-400 font-mono font-bold text-xs flex items-center justify-center mb-3">
                02
              </div>
              <h3 className="font-bold text-base text-white mb-1.5">Instant Matchmaking</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Our global matchmaking engine pairs you in real-time with an active peer looking to chat.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-mono font-bold text-xs flex items-center justify-center mb-3">
                03
              </div>
              <h3 className="font-bold text-base text-white mb-1.5">Chat & Skip Anytime</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Enjoy your video and text conversation, or tap Next anytime to immediately meet someone new.
              </p>
            </div>
          </div>
        </section>

        {/* 3 FAQs */}
        <section className="mb-14">
          <div className="text-center mb-8">
            <h2 className="text-xl sm:text-2xl font-black text-white mb-2">Frequently Asked Questions</h2>
            <p className="text-xs sm:text-sm text-slate-400">Common questions about Omegle Live</p>
          </div>

          <div className="space-y-3">
            {[
              {
                q: "Is account registration or a phone number required?",
                a: "No. Omegle Live requires zero registration, no account creation, no phone number, and no email address. You can join and chat anonymously in seconds."
              },
              {
                q: "Can I use Omegle Live in text-only mode without a camera?",
                a: "Yes. If your device has no camera or you prefer not to stream video, you can choose text-only chat mode and exchange messages securely."
              },
              {
                q: "Are video calls recorded or stored on any server?",
                a: "Never. Video, audio, and text streams flow directly between browsers using encrypted WebRTC peer-to-peer technology. Our servers only coordinate the initial match."
              }
            ].map((faq, index) => {
              const isOpen = openFaqIndex === index;
              return (
                <div 
                  key={index}
                  className="rounded-2xl bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 overflow-hidden transition-colors"
                >
                  <button
                    onClick={() => setOpenFaqIndex(isOpen ? null : index)}
                    className="w-full p-4 sm:p-5 flex items-center justify-between text-left gap-3 cursor-pointer min-h-[48px]"
                    aria-expanded={isOpen}
                  >
                    <h3 className="font-bold text-sm text-white">{faq.q}</h3>
                    <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${isOpen ? "rotate-180" : ""}`} />
                  </button>
                  {isOpen && (
                    <div className="px-4 sm:px-5 pb-5 text-xs text-slate-300 leading-relaxed border-t border-white/5 pt-3">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Compact Legal Disclaimer */}
        <div className="p-4 rounded-xl bg-white/[0.02] border border-white/10 text-center text-xs text-slate-400">
          ChitChat PRO is an independent platform and is not affiliated with the former Omegle service.
        </div>
      </main>

      {/* Compact Footer */}
      <footer className="border-t border-white/10 py-6 px-4 text-center text-xs text-slate-400 bg-black/60">
        <div className="flex flex-wrap justify-center gap-6 mb-3">
          <a href="/" onClick={(e) => handleLinkClick(e, "/")} className="hover:text-white transition-colors">Home</a>
          <a href="/download" onClick={(e) => handleLinkClick(e, "/download")} className="hover:text-white transition-colors">Offline App</a>
          <a href="/pricing" onClick={(e) => handleLinkClick(e, "/pricing")} className="hover:text-white transition-colors">Pricing</a>
          <a href="/privacy" onClick={(e) => handleLinkClick(e, "/privacy")} className="hover:text-white transition-colors">Privacy</a>
          <a href="/terms" onClick={(e) => handleLinkClick(e, "/terms")} className="hover:text-white transition-colors">Terms</a>
        </div>
        <div>&copy; {new Date().getFullYear()} ChitChat PRO. All rights reserved.</div>
      </footer>
    </div>
  );
};

export default OmegleLanding;
