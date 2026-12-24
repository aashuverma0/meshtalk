import React, { useState } from "react";
import { type RouteSeoData } from "../data/seoRoutes";
import { CinematicFooter } from "./ui/motion-footer";
import { getApkDownloadUrl } from "@/config/downloadConfig";
import { ArrowLeft, CheckCircle2, AlertCircle, ChevronDown, Download, Sparkles } from "lucide-react";

interface FeaturePageProps {
  route: RouteSeoData;
  onNavigate?: (path: string) => void;
}

export const FeaturePage: React.FC<FeaturePageProps> = ({ route, onNavigate }) => {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const downloadUrl = getApkDownloadUrl();

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (href.startsWith("/") && onNavigate) {
      e.preventDefault();
      onNavigate(href);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <div className="min-h-screen bg-black text-white relative font-sans selection:bg-indigo-500/30 overflow-x-hidden">
      {/* Ambient Backlight Glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-5xl h-80 bg-gradient-to-b from-indigo-500/15 via-violet-500/5 to-transparent blur-3xl pointer-events-none -z-10" />

      {/* Header */}
      <header className="flex flex-wrap sm:flex-nowrap justify-between items-center gap-3 w-full z-20 py-4 px-4 sm:px-8 max-w-7xl mx-auto border-b border-white/10">
        <a 
          href="/" 
          onClick={(e) => handleLinkClick(e, "/")}
          className="flex items-center gap-2.5 sm:gap-3 group cursor-pointer"
        >
          <div className="w-9 sm:w-10 h-9 sm:h-10 rounded-2xl bg-gradient-to-tr from-indigo-500 via-violet-500 to-emerald-400 p-0.5 shadow-lg shadow-indigo-500/25 shrink-0">
            <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center">
              <span className="text-lg sm:text-xl">💬</span>
            </div>
          </div>
          <span className="font-black tracking-tight text-xl text-white group-hover:text-indigo-300 transition-colors">ChitChat PRO</span>
        </a>

        <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-300" aria-label="Main Navigation">
          <a href="/offline-messaging" onClick={(e) => handleLinkClick(e, "/offline-messaging")} className="hover:text-white transition-colors">Offline Chat</a>
          <a href="/mesh-networking" onClick={(e) => handleLinkClick(e, "/mesh-networking")} className="hover:text-white transition-colors">Mesh Network</a>
          <a href="/offline-walkie-talkie" onClick={(e) => handleLinkClick(e, "/offline-walkie-talkie")} className="hover:text-white transition-colors">Walkie-Talkie</a>
          <a href="/file-transfer" onClick={(e) => handleLinkClick(e, "/file-transfer")} className="hover:text-white transition-colors">File Transfer</a>
          <a href="/how-it-works" onClick={(e) => handleLinkClick(e, "/how-it-works")} className="hover:text-white transition-colors">How It Works</a>
          <a href="/pricing" onClick={(e) => handleLinkClick(e, "/pricing")} className="hover:text-white transition-colors">Pricing</a>
        </nav>

        <div className="flex items-center gap-2.5">
          <a 
            href={downloadUrl}
            download="ChitChat.apk"
            className="px-4 py-2 rounded-full text-xs font-bold bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/20 backdrop-blur-xl transition-all flex items-center gap-1.5 shadow-sm hover:scale-105"
          >
            <Download className="w-3.5 h-3.5 text-indigo-300" />
            <span>Download APK</span>
          </a>
          <a 
            href="/omegle-live" 
            onClick={(e) => handleLinkClick(e, "/omegle-live")}
            className="px-3.5 py-2 rounded-full text-xs font-bold bg-red-600/30 hover:bg-red-600/50 text-red-200 border border-red-500/40 backdrop-blur-xl transition-all flex items-center gap-1.5"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse"></span>
            <span>Omegle Live</span>
          </a>
        </div>
      </header>

      {/* Breadcrumb Navigation */}
      {route.breadcrumbs.length > 1 && (
        <nav className="py-3 px-4 sm:px-8 max-w-5xl mx-auto w-full text-xs text-slate-400 flex items-center gap-2" aria-label="Breadcrumb">
          {route.breadcrumbs.map((bc, i) => {
            const isLast = i === route.breadcrumbs.length - 1;
            const path = bc.url.replace("https://chitchatpro.buzz", "") || "/";
            return isLast ? (
              <span key={i} className="text-indigo-300 font-semibold" aria-current="page">{bc.name}</span>
            ) : (
              <React.Fragment key={i}>
                <a 
                  href={path} 
                  onClick={(e) => handleLinkClick(e, path)} 
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  {bc.name}
                </a>
                <span>/</span>
              </React.Fragment>
            );
          })}
        </nav>
      )}

      {/* Main Content Area */}
      <main className="relative z-10 max-w-4xl mx-auto px-4 sm:px-8 pt-8 pb-16">
        <a 
          href="/" 
          onClick={(e) => handleLinkClick(e, "/")}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-white transition-colors mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </a>

        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-bold tracking-wider uppercase mb-5 backdrop-blur-xl">
          <Sparkles className="w-3 h-3 text-indigo-400" />
          <span>{route.badge}</span>
        </div>

        <h1 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-white mb-5 leading-tight">
          {route.h1}
        </h1>

        <p className="text-base sm:text-lg text-slate-300 leading-relaxed mb-10 pb-6 border-b border-white/10">
          {route.lead}
        </p>

        {/* Dedicated Omegle Live Launch Card */}
        {route.path === "/omegle-live" && (
          <section className="mb-12 p-8 sm:p-10 rounded-3xl bg-gradient-to-r from-red-600/20 via-purple-600/20 to-indigo-600/20 border border-red-500/40 text-center flex flex-col items-center gap-5 shadow-2xl backdrop-blur-2xl">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-red-500/20 border border-red-500/40 text-red-300 text-xs font-bold uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
              <span>Ready for Real Connection</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white">
              Start Omegle Live Video Chat Now
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-lg leading-relaxed">
              Launch your camera and connect with a random stranger worldwide with real-time location radar. 100% direct WebRTC peer connection with zero registration.
            </p>
            <button
              onClick={() => onNavigate?.("/omegle-live/chat")}
              className="px-8 sm:px-10 py-4 rounded-2xl bg-gradient-to-r from-red-500 via-purple-600 to-indigo-600 hover:from-red-600 hover:via-purple-700 hover:to-indigo-700 text-white font-extrabold text-base sm:text-lg shadow-2xl shadow-red-500/40 hover:scale-105 active:scale-95 transition-all cursor-pointer flex items-center gap-2.5"
            >
              <Sparkles className="w-5 h-5 text-amber-300" />
              <span>Start Omegle Live ⚡</span>
            </button>
          </section>
        )}

        {/* Overview Section */}
        <section className="mb-12 p-6 sm:p-8 rounded-3xl bg-white/[0.03] border border-white/10 backdrop-blur-xl">
          <h2 className="text-xl font-black text-white mb-3 flex items-center gap-2">
            <span>📖</span>
            <span>Feature Overview</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            {route.overview}
          </p>
        </section>

        {/* How It Works (Step Cards) */}
        {route.howItWorks.length > 0 && (
          <section className="mb-12">
            <h2 className="text-xl font-black text-white mb-5 flex items-center gap-2">
              <span>⚙️</span>
              <span>How It Works</span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {route.howItWorks.map((step, idx) => (
                <div key={idx} className="p-6 rounded-2xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/10 transition-all">
                  <div className="text-xs font-mono font-bold text-indigo-400 mb-2">{step.step}</div>
                  <h3 className="font-bold text-base text-white mb-2">{step.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{step.desc}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Hardware & Connectivity Specifications */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-12">
          <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10">
            <h3 className="font-bold text-xs uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
              <span>📱</span>
              <span>Supported Devices</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{route.supportedDevices}</p>
          </div>

          <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10">
            <h3 className="font-bold text-xs uppercase tracking-wider mb-2 flex items-center gap-1.5">
              {route.internetRequired ? (
                <>
                  <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-amber-400">Internet Required</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Zero Internet Required</span>
                </>
              )}
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{route.internetNote}</p>
          </div>
        </section>

        {/* Security & Limitations */}
        {route.securityLimitations && (
          <section className="mb-12 p-5 rounded-2xl bg-indigo-950/20 border border-indigo-500/20">
            <h3 className="font-bold text-xs uppercase tracking-wider text-indigo-300 mb-1.5">Privacy & Security Specifications</h3>
            <p className="text-xs text-slate-300 leading-relaxed">{route.securityLimitations}</p>
          </section>
        )}

        {/* Real-World Use Cases */}
        {route.useCases.length > 0 && (
          <section className="mb-12">
            <h2 className="text-xl font-black text-white mb-5 flex items-center gap-2">
              <span>🎯</span>
              <span>Real-World Use Cases</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {route.useCases.map((uc, i) => (
                <div key={i} className="p-5 rounded-2xl bg-white/[0.02] border border-white/10">
                  <h3 className="font-bold text-sm text-white mb-1.5">{uc.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{uc.desc}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Interactive FAQs Accordion */}
        {route.faqs.length > 0 && (
          <section className="mb-12" aria-label="Frequently Asked Questions">
            <h2 className="text-xl font-black text-white mb-5 flex items-center gap-2">
              <span>❓</span>
              <span>Frequently Asked Questions</span>
            </h2>
            <div className="space-y-3">
              {route.faqs.map((faq, index) => {
                const isOpen = openFaqIndex === index;
                return (
                  <div 
                    key={index}
                    className="rounded-2xl bg-white/[0.02] hover:bg-white/[0.04] border border-white/10 overflow-hidden transition-colors"
                  >
                    <button
                      onClick={() => setOpenFaqIndex(isOpen ? null : index)}
                      className="w-full p-4 sm:p-5 flex items-center justify-between text-left gap-3 cursor-pointer"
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
        )}

        {/* Call to Action Banner */}
        <section className="mt-12 p-8 rounded-3xl bg-gradient-to-r from-indigo-900/40 via-purple-900/30 to-slate-900/40 border border-indigo-500/30 flex flex-col sm:flex-row items-center justify-between gap-6 shadow-xl">
          <div>
            <h3 className="font-black text-lg text-white mb-1">Ready to Communicate Without Internet?</h3>
            <p className="text-xs sm:text-sm text-slate-300">Download the official ChitChat PRO APK v1.0.0 or explore PRO subscription plans.</p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <a 
              href={downloadUrl}
              download="ChitChat.apk"
              className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition-all shadow-lg shadow-indigo-600/30 hover:scale-105"
            >
              Download APK
            </a>
            <a 
              href="/pricing"
              onClick={(e) => handleLinkClick(e, "/pricing")}
              className="px-5 py-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/20 font-bold text-xs transition-all"
            >
              View Pricing
            </a>
          </div>
        </section>
      </main>

      {/* Cinematic Footer */}
      <CinematicFooter
        brandName="CHITCHAT PRO"
        authorName="Rupesh Verma"
        heading="Ready to go offline?"
        androidDownloadUrl={downloadUrl}
        iosDownloadUrl="/ios-pwa/"
        privacyPolicyUrl="/privacy"
        termsUrl="/terms"
        refundUrl="/refund"
        contactUrl="/contact"
        pricingUrl="/pricing"
        showDownloadButtons={false}
      />
    </div>
  );
};

export default FeaturePage;
