"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { CinematicFooter } from "@/components/ui/motion-footer";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

export default function Demo() {
  const introRef = useRef<HTMLDivElement>(null);
  const heroTextRef = useRef<HTMLHeadingElement>(null);
  const scrollCueRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const ctx = gsap.context(() => {
      // Intro Hero Entrance Animation
      gsap.fromTo(
        heroTextRef.current,
        { y: 40, opacity: 0, scale: 0.95 },
        { y: 0, opacity: 1, scale: 1, duration: 1.2, ease: "power3.out" }
      );

      // Scroll-Driven Parallax on Intro Screen
      gsap.to(introRef.current, {
        opacity: 0.2,
        scale: 0.92,
        y: -50,
        ease: "none",
        scrollTrigger: {
          trigger: introRef.current,
          start: "top top",
          end: "bottom top",
          scrub: true,
        },
      });
    });

    return () => ctx.revert();
  }, []);

  const scrollToReveal = () => {
    window.scrollTo({
      top: window.innerHeight * 0.95,
      behavior: "smooth",
    });
  };

  return (
    <div className="relative w-full bg-[#07060d] min-h-screen font-sans selection:bg-indigo-500/30 overflow-x-hidden text-slate-100">

      {/* 
        ========================================================================
        STAGE 1: LUXURIOUS INTRO STAGE (Scroll to reveal the cinematic layer)
        ========================================================================
      */}
      <main 
        ref={introRef}
        className="relative z-10 w-full min-h-[110vh] bg-gradient-to-b from-[#0e0c1b] via-[#090815] to-[#07060d] flex flex-col items-center justify-between text-white border-b border-white/10 shadow-[0_25px_60px_rgba(0,0,0,0.9)] rounded-b-[48px] px-6 py-8"
      >
        {/* Subtle Ambient Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[70vw] max-w-3xl h-[360px] bg-indigo-500/10 rounded-full blur-[130px] pointer-events-none" />

        {/* Minimal Header */}
        <header className="w-full max-w-5xl flex items-center justify-between z-20 pt-2">
          <div className="flex items-center gap-3">
            <img src="/assets/icon.png" alt="ChitChat" className="w-10 h-10 rounded-xl shadow-lg shadow-indigo-500/30 ring-1 ring-white/10" />
            <div>
              <div className="text-xl font-black tracking-tight bg-gradient-to-r from-white via-indigo-100 to-indigo-300 bg-clip-text text-transparent">chitchat</div>
              <div className="text-[11px] text-amber-400 font-semibold italic -mt-1">Design by Rupesh Verma</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button 
              onClick={scrollToReveal}
              className="px-5 py-2 rounded-full text-xs font-bold bg-white/5 hover:bg-white/10 text-white border border-white/10 backdrop-blur-md transition-all flex items-center gap-2"
            >
              <span>Explore</span>
              <span className="text-indigo-400 animate-bounce">↓</span>
            </button>
            <a 
              href="/download/ChitChat.apk" 
              download="ChitChat.apk"
              className="px-5 py-2 rounded-full text-xs font-extrabold bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 text-white shadow-lg shadow-indigo-500/30 transition-all transform hover:scale-105"
            >
              Get APK
            </a>
          </div>
        </header>

        {/* Hero Center Text */}
        <div className="flex flex-col items-center text-center max-w-4xl mx-auto my-auto z-10 pt-12">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-black tracking-widest uppercase mb-8 shadow-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            DIRECT PEER-TO-PEER · ZERO INTERNET
          </div>

          <h1 
            ref={heroTextRef}
            className="text-4xl sm:text-6xl md:text-7xl font-black tracking-tight leading-[1.08] mb-8"
          >
            Communicate Without Bounds.<br />
            <span className="bg-gradient-to-r from-indigo-300 via-violet-300 to-emerald-300 bg-clip-text text-transparent">
              No Servers. Zero Cloud. Pure Mesh.
            </span>
          </h1>

          <p className="text-base sm:text-lg md:text-xl text-slate-400 max-w-2xl leading-relaxed mb-8">
            ChitChat decentralizes communication directly onto your device. Enjoy military-grade AES-256 encrypted chat, turbo 80 MB/s file sharing, and instant push-to-talk walkie-talkie completely offline.
          </p>

          {/* Quick Feature Chips */}
          <div className="flex flex-wrap justify-center gap-3 mb-10">
            <span className="px-4 py-1.5 rounded-full bg-white/[0.03] border border-white/10 text-xs font-semibold text-slate-300 flex items-center gap-2">
              <span>📡</span> 7-Hop Gossip Mesh
            </span>
            <span className="px-4 py-1.5 rounded-full bg-white/[0.03] border border-white/10 text-xs font-semibold text-slate-300 flex items-center gap-2">
              <span>⚡</span> Turbo 80 MB/s Transfer
            </span>
            <span className="px-4 py-1.5 rounded-full bg-white/[0.03] border border-white/10 text-xs font-semibold text-slate-300 flex items-center gap-2">
              <span>🔒</span> AES-256 E2E Encryption
            </span>
            <span className="px-4 py-1.5 rounded-full bg-white/[0.03] border border-white/10 text-xs font-semibold text-slate-300 flex items-center gap-2">
              <span>🎙️</span> Walkie-Talkie (PTT)
            </span>
          </div>
        </div>

        {/* Scroll Indicator Prompt */}
        <div 
          ref={scrollCueRef}
          onClick={scrollToReveal}
          className="flex flex-col items-center gap-2 pb-6 cursor-pointer group z-20"
        >
          <span className="text-xs uppercase tracking-[0.25em] font-extrabold text-slate-400 group-hover:text-white transition-colors">
            Scroll down to reveal
          </span>
          <div className="w-8 h-12 rounded-full border-2 border-slate-500 group-hover:border-indigo-400 flex items-start justify-center p-1.5 transition-colors">
            <div className="w-1.5 h-3 rounded-full bg-indigo-400 animate-bounce" />
          </div>
        </div>
      </main>

      {/* 
        ========================================================================
        STAGE 2: THE CINEMATIC THEATER REVEAL (GSAP ScrollTrigger Curtain)
        ========================================================================
      */}
      <CinematicFooter
        brandName="CHITCHAT"
        authorName="Rupesh Verma"
        heading="Ready to go offline?"
        androidDownloadUrl="/download/ChitChat.apk"
        privacyPolicyUrl="#privacy"
        termsUrl="#terms"
        supportUrl="#support"
      />

    </div>
  );
}
