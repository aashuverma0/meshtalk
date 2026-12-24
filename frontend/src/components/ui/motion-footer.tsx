"use client";

import * as React from "react";
import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { cn } from "@/lib/utils";

// Register ScrollTrigger safely for React
if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

// -------------------------------------------------------------------------
// 1. THEME-ADAPTIVE INLINE STYLES & RICH ANIMATIONS
// -------------------------------------------------------------------------
const STYLES = `
@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800;900&display=swap');

.cinematic-footer-wrapper {
  font-family: 'Plus Jakarta Sans', sans-serif;
  -webkit-font-smoothing: antialiased;
  
  /* Dynamic Variables using standard shadcn/tailwind v4 tokens */
  --pill-bg-1: color-mix(in oklch, var(--foreground) 4%, transparent);
  --pill-bg-2: color-mix(in oklch, var(--foreground) 1.5%, transparent);
  --pill-shadow: color-mix(in oklch, var(--background) 60%, transparent);
  --pill-highlight: color-mix(in oklch, var(--foreground) 14%, transparent);
  --pill-inset-shadow: color-mix(in oklch, var(--background) 85%, transparent);
  --pill-border: color-mix(in oklch, var(--foreground) 10%, transparent);
  
  --pill-bg-1-hover: color-mix(in oklch, var(--foreground) 10%, transparent);
  --pill-bg-2-hover: color-mix(in oklch, var(--foreground) 3%, transparent);
  --pill-border-hover: color-mix(in oklch, var(--primary) 50%, transparent);
  --pill-shadow-hover: color-mix(in oklch, var(--background) 80%, transparent);
  --pill-highlight-hover: color-mix(in oklch, var(--foreground) 25%, transparent);
}

@keyframes footer-breathe {
  0% { transform: translate(-50%, -50%) scale(0.95) rotate(0deg); opacity: 0.5; }
  50% { transform: translate(-48%, -52%) scale(1.15) rotate(180deg); opacity: 0.85; }
  100% { transform: translate(-50%, -50%) scale(0.95) rotate(360deg); opacity: 0.5; }
}

@keyframes footer-drift {
  0% { transform: translate(0, 0) scale(1); }
  50% { transform: translate(30px, -20px) scale(1.1); }
  100% { transform: translate(0, 0) scale(1); }
}

@keyframes footer-scroll-marquee {
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
}

@keyframes footer-heartbeat {
  0%, 100% { transform: scale(1); filter: drop-shadow(0 0 6px rgba(244, 63, 94, 0.4)); }
  15%, 45% { transform: scale(1.25); filter: drop-shadow(0 0 14px rgba(244, 63, 94, 0.85)); }
  30% { transform: scale(1.05); }
}

@keyframes text-glow-shimmer {
  0% { filter: drop-shadow(0px 0px 15px rgba(99, 102, 241, 0.2)); }
  50% { filter: drop-shadow(0px 0px 35px rgba(168, 85, 247, 0.5)); }
  100% { filter: drop-shadow(0px 0px 15px rgba(99, 102, 241, 0.2)); }
}

@keyframes pulse-emerald {
  0%, 100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.4), 0 10px 30px -10px var(--pill-shadow); }
  50% { box-shadow: 0 0 0 10px rgba(16, 185, 129, 0), 0 15px 35px -10px rgba(16, 185, 129, 0.3); }
}

.animate-footer-breathe {
  animation: footer-breathe 14s ease-in-out infinite;
}

.animate-footer-drift {
  animation: footer-drift 9s ease-in-out infinite alternate;
}

.animate-footer-scroll-marquee {
  animation: footer-scroll-marquee 32s linear infinite;
}
.animate-footer-scroll-marquee:hover {
  animation-play-state: paused;
}

.animate-footer-heartbeat {
  animation: footer-heartbeat 1.8s cubic-bezier(0.25, 1, 0.5, 1) infinite;
}

.animate-text-glow {
  animation: text-glow-shimmer 4s ease-in-out infinite;
}

.pulse-emerald-btn {
  animation: pulse-emerald 2.5s infinite;
}

/* Theme-adaptive Grid Background */
.footer-bg-grid {
  background-size: 64px 64px;
  background-image: 
    linear-gradient(to right, color-mix(in oklch, var(--foreground) 4%, transparent) 1px, transparent 1px),
    linear-gradient(to bottom, color-mix(in oklch, var(--foreground) 4%, transparent) 1px, transparent 1px);
  mask-image: radial-gradient(circle at 50% 50%, black 40%, transparent 85%);
  -webkit-mask-image: radial-gradient(circle at 50% 50%, black 40%, transparent 85%);
}

/* Theme-adaptive Aurora Glows */
.footer-aurora {
  background: radial-gradient(
    circle at 50% 50%, 
    color-mix(in oklch, var(--primary) 22%, transparent) 0%, 
    color-mix(in oklch, var(--secondary) 18%, transparent) 45%, 
    transparent 72%
  );
}

.footer-aurora-secondary {
  background: radial-gradient(
    circle at 50% 50%, 
    rgba(16, 185, 129, 0.16) 0%, 
    rgba(99, 102, 241, 0.12) 50%, 
    transparent 75%
  );
}

/* Glass Pill Theming */
.footer-glass-pill {
  background: linear-gradient(145deg, var(--pill-bg-1) 0%, var(--pill-bg-2) 100%);
  box-shadow: 
      0 12px 32px -10px var(--pill-shadow), 
      inset 0 1px 1px var(--pill-highlight), 
      inset 0 -1px 2px var(--pill-inset-shadow);
  border: 1px solid var(--pill-border);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  transition: all 0.35s cubic-bezier(0.16, 1, 0.3, 1);
  will-change: transform, box-shadow;
}

.footer-glass-pill:hover {
  background: linear-gradient(145deg, var(--pill-bg-1-hover) 0%, var(--pill-bg-2-hover) 100%);
  border-color: var(--pill-border-hover);
  box-shadow: 
      0 22px 45px -10px var(--pill-shadow-hover), 
      inset 0 1px 2px var(--pill-highlight-hover);
  color: var(--foreground);
}

/* Giant Background Text Masking */
.footer-giant-bg-text {
  font-size: clamp(80px, 25vw, 360px);
  line-height: 0.72;
  font-weight: 900;
  letter-spacing: -0.05em;
  color: transparent;
  -webkit-text-stroke: 1.2px color-mix(in oklch, var(--foreground) 7%, transparent);
  background: linear-gradient(180deg, color-mix(in oklch, var(--foreground) 14%, transparent) 0%, transparent 65%);
  -webkit-background-clip: text;
  background-clip: text;
  transform-origin: center center;
  will-change: transform, opacity;
}

/* Metallic Text Glow */
.footer-text-glow {
  background: linear-gradient(180deg, var(--foreground) 20%, color-mix(in oklch, var(--foreground) 45%, transparent) 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}
`;

// -------------------------------------------------------------------------
// 2. MAGNETIC BUTTON PRIMITIVE WITH 3D TILT & SHEEN SWEEP
// -------------------------------------------------------------------------
export type MagneticButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & 
  React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    as?: React.ElementType;
  };

const MagneticButton = React.forwardRef<HTMLElement, MagneticButtonProps>(
  ({ className, children, as: Component = "button", ...props }, forwardedRef) => {
    const localRef = useRef<HTMLElement>(null);

    useEffect(() => {
      if (typeof window === "undefined") return;
      const element = localRef.current;
      if (!element) return;

      const ctx = gsap.context(() => {
        const handleMouseMove = (e: MouseEvent) => {
          const rect = element.getBoundingClientRect();
          const h = rect.width / 2;
          const w = rect.height / 2;
          const x = e.clientX - rect.left - h;
          const y = e.clientY - rect.top - w;

          gsap.to(element, {
            x: x * 0.45,
            y: y * 0.45,
            rotationX: -y * 0.18,
            rotationY: x * 0.18,
            scale: 1.06,
            ease: "power2.out",
            duration: 0.3,
          });
        };

        const handleMouseLeave = () => {
          gsap.to(element, {
            x: 0,
            y: 0,
            rotationX: 0,
            rotationY: 0,
            scale: 1,
            ease: "elastic.out(1.1, 0.35)",
            duration: 1.1,
          });
        };

        element.addEventListener("mousemove", handleMouseMove as any);
        element.addEventListener("mouseleave", handleMouseLeave);

        return () => {
          element.removeEventListener("mousemove", handleMouseMove as any);
          element.removeEventListener("mouseleave", handleMouseLeave);
        };
      }, element);

      return () => ctx.revert();
    }, []);

    return (
      <Component
        ref={(node: HTMLElement) => {
          (localRef as any).current = node;
          if (typeof forwardedRef === "function") forwardedRef(node);
          else if (forwardedRef) (forwardedRef as any).current = node;
        }}
        className={cn("cursor-pointer relative overflow-hidden group select-none", className)}
        {...props}
      >
        {children}
        {/* Continuous Sheen Sweep Glow on Hover */}
        <span className="absolute inset-0 -translate-x-[150%] group-hover:translate-x-[150%] transition-transform duration-1000 bg-gradient-to-r from-transparent via-white/20 to-transparent pointer-events-none skew-x-12" />
      </Component>
    );
  }
);
MagneticButton.displayName = "MagneticButton";

// -------------------------------------------------------------------------
// 3. MAIN COMPONENT
// -------------------------------------------------------------------------
const MarqueeItem = () => (
  <div className="flex items-center space-x-12 px-6">
    <span>Direct Peer-to-Peer</span> <span className="text-primary/70 animate-pulse">✦</span>
    <span>Zero Internet Required</span> <span className="text-secondary/70 animate-pulse">✦</span>
    <span>AES-256 Military Encryption</span> <span className="text-primary/70 animate-pulse">✦</span>
    <span>Turbo 80 MB/s Fast Transfer</span> <span className="text-emerald-400 animate-pulse">✦</span>
    <span>Push-to-Talk Walkie Talkie</span> <span className="text-primary/70 animate-pulse">✦</span>
    <span>Offline Cashu eCash</span> <span className="text-amber-400 animate-pulse">✦</span>
    <span>Emergency Panic Shredder</span> <span className="text-rose-400 animate-pulse">✦</span>
  </div>
);

export interface CinematicFooterProps {
  brandName?: string;
  authorName?: string;
  heading?: string;
  androidDownloadUrl?: string;
  iosDownloadUrl?: string;
  privacyPolicyUrl?: string;
  termsUrl?: string;
  refundUrl?: string;
  contactUrl?: string;
  pricingUrl?: string;
  showDownloadButtons?: boolean;
  showMarquee?: boolean;
  onOpenPolicy?: (tab: "pricing" | "terms" | "privacy" | "refund" | "contact") => void;
}

export function CinematicFooter({
  brandName = "CHITCHAT PRO",
  authorName = "Rupesh Verma",
  heading = "Ready to go offline?",
  androidDownloadUrl = "/download/ChitChat.apk",
  iosDownloadUrl = "/ios-pwa/",
  privacyPolicyUrl = "/privacy",
  termsUrl = "/terms",
  refundUrl = "/refund",
  contactUrl = "/contact",
  pricingUrl = "/pricing",
  showDownloadButtons = false,
  showMarquee = false,
  onOpenPolicy,
}: CinematicFooterProps = {}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const giantTextRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const linksRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!wrapperRef.current) return;

    // React strict mode compatible GSAP context cleanup
    const ctx = gsap.context(() => {
      // 1. Scroll-Driven Parallax on Giant 3D Background Text
      gsap.fromTo(
        giantTextRef.current,
        { y: "18vh", scale: 0.72, opacity: 0 },
        {
          y: "0vh",
          scale: 1,
          opacity: 1,
          ease: "power2.out",
          scrollTrigger: {
            trigger: wrapperRef.current,
            start: "top 95%",
            end: "bottom bottom",
            scrub: 1.2,
          },
        }
      );

      // 2. Staggered Content Reveal on Scroll
      gsap.fromTo(
        [headingRef.current, linksRef.current],
        { y: 60, opacity: 0, scale: 0.96 },
        {
          y: 0,
          opacity: 1,
          scale: 1,
          stagger: 0.18,
          ease: "power3.out",
          scrollTrigger: {
            trigger: wrapperRef.current,
            start: "top 70%",
            end: "bottom 95%",
            scrub: 1,
          },
        }
      );
    }, wrapperRef);

    // 3. Interactive Floating Cosmic Particle Mesh Canvas
    const canvas = canvasRef.current;
    if (canvas) {
      const c = canvas.getContext("2d");
      if (c) {
        let w = (canvas.width = canvas.offsetWidth);
        let h = (canvas.height = canvas.offsetHeight);

        const handleResize = () => {
          if (!canvas) return;
          w = canvas.width = canvas.offsetWidth;
          h = canvas.height = canvas.offsetHeight;
        };
        window.addEventListener("resize", handleResize);

        const particles: Array<{ x: number; y: number; vx: number; vy: number; radius: number }> = [];
        const count = Math.min(45, Math.floor((w * h) / 22000));

        for (let i = 0; i < count; i++) {
          particles.push({
            x: Math.random() * w,
            y: Math.random() * h,
            vx: (Math.random() - 0.5) * 0.7,
            vy: (Math.random() - 0.5) * 0.7,
            radius: Math.random() * 2 + 1.2,
          });
        }

        let animId: number;
        const renderMesh = () => {
          c.clearRect(0, 0, w, h);
          for (let i = 0; i < count; i++) {
            const p1 = particles[i];
            p1.x += p1.vx;
            p1.y += p1.vy;
            if (p1.x < 0 || p1.x > w) p1.vx *= -1;
            if (p1.y < 0 || p1.y > h) p1.vy *= -1;

            c.beginPath();
            c.arc(p1.x, p1.y, p1.radius, 0, Math.PI * 2);
            c.fillStyle = "rgba(165, 180, 252, 0.4)";
            c.fill();

            for (let j = i + 1; j < count; j++) {
              const p2 = particles[j];
              const dx = p1.x - p2.x;
              const dy = p1.y - p2.y;
              const d = Math.sqrt(dx * dx + dy * dy);
              if (d < 120) {
                c.beginPath();
                c.moveTo(p1.x, p1.y);
                c.lineTo(p2.x, p2.y);
                c.strokeStyle = `rgba(99, 102, 241, ${0.22 * (1 - d / 120)})`;
                c.lineWidth = 0.8;
                c.stroke();
              }
            }
          }
          animId = requestAnimationFrame(renderMesh);
        };
        renderMesh();

        return () => {
          cancelAnimationFrame(animId);
          window.removeEventListener("resize", handleResize);
          ctx.revert();
        };
      }
    }

    return () => ctx.revert();
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: STYLES }} />
      
      {/* 
        The "Curtain Reveal" Wrapper:
        It sits in standard flow with clip-path so it reveals seamlessly on scroll.
      */}
      <div
        ref={wrapperRef}
        className="relative h-screen w-full"
        style={{ clipPath: "polygon(0% 0, 100% 0%, 100% 100%, 0 100%)" }}
      >
        {/* The actual footer stays fixed underneath to create the theatrical depth reveal */}
        <footer className="fixed bottom-0 left-0 flex h-screen w-full flex-col justify-between overflow-hidden bg-background text-foreground cinematic-footer-wrapper select-none">
          
          {/* Dual Layer Breathing Aurora Glows */}
          <div className="footer-aurora absolute left-1/2 top-1/2 h-[75vh] w-[90vw] -translate-x-1/2 -translate-y-1/2 animate-footer-breathe rounded-[50%] blur-[100px] pointer-events-none z-0" />
          <div className="footer-aurora-secondary absolute left-1/3 top-2/3 h-[50vh] w-[60vw] -translate-x-1/2 -translate-y-1/2 animate-footer-drift rounded-[50%] blur-[90px] pointer-events-none z-0" />
          
          {/* Theme-Adaptive Perspective Grid */}
          <div className="footer-bg-grid absolute inset-0 z-0 pointer-events-none" />

          {/* Dynamic Floating Mesh Particles Canvas */}
          <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none z-0 opacity-60" />

          {/* Giant 3D Background Text with Scroll-Parallax */}
          <div
            ref={giantTextRef}
            className="footer-giant-bg-text absolute -bottom-[6vh] left-1/2 -translate-x-1/2 whitespace-nowrap z-0 pointer-events-none select-none tracking-tighter"
          >
            {brandName}
          </div>

          {/* 1. Diagonal Sleek Rotating Marquee with Hover Pause (Hidden by default to avoid overflow and repetition) */}
          {showMarquee && (
            <div className="absolute top-10 left-0 w-full overflow-hidden border-y border-border/50 bg-background/70 backdrop-blur-xl py-3.5 z-10 -rotate-2 scale-110 shadow-2xl">
              <div className="flex w-max animate-footer-scroll-marquee text-xs md:text-sm font-black tracking-[0.3em] text-muted-foreground uppercase">
                <MarqueeItem />
                <MarqueeItem />
              </div>
            </div>
          )}

          {/* 2. Main Center Content Area */}
          <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 mt-20 w-full max-w-5xl mx-auto">
            <h2
              ref={headingRef}
              className="text-5xl md:text-8xl font-black footer-text-glow animate-text-glow tracking-tighter mb-12 text-center"
            >
              {heading}
            </h2>

            {/* Interactive Magnetic Pills Layout */}
            <div ref={linksRef} className="flex flex-col items-center gap-6 w-full">
              {/* Primary App Store & APK Download Links (Hidden until enabled) */}
              {showDownloadButtons && (
                <div className="flex flex-wrap justify-center gap-4 w-full">
                  <MagneticButton 
                    as="a" 
                    href={androidDownloadUrl} 
                    download="ChitChat.apk" 
                    className="footer-glass-pill pulse-emerald-btn px-10 py-5 rounded-full text-foreground font-extrabold text-sm md:text-base flex items-center gap-3 group border-emerald-500/30"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                    <svg className="w-6 h-6 text-emerald-400 group-hover:scale-110 transition-transform" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17.523 15.3414c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9993.9993-.9993c.5511 0 .9993.4482.9993.9993.0004.5511-.4482.9997-.9993.9997m-11.046 0c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9993.9993-.9993c.5511 0 .9993.4482.9993.9993.0004.5511-.4482.9997-.9993.9997m11.4045-6.02l1.9973-3.4592a.416.416 0 00-.1521-.5676.416.416 0 00-.5676.1521l-2.0222 3.503C15.5902 8.242 13.8533 7.85 12 7.85c-1.8533 0-3.5902.392-5.1369 1.1004L4.841 5.4475a.416.416 0 00-.5676-.1521.416.416 0 00-.1521.5676l1.9973 3.4592C2.6889 11.1867.3432 14.6589 0 18.761h24c-.3436-4.1021-2.6893-7.5743-6.1185-9.4396" />
                    </svg>
                    Download Android (APK)
                  </MagneticButton>

                  <MagneticButton 
                    as="a" 
                    href={iosDownloadUrl} 
                    className="footer-glass-pill px-10 py-5 rounded-full text-foreground font-bold text-sm md:text-base flex items-center gap-3 group"
                  >
                    <svg className="w-6 h-6 text-muted-foreground group-hover:text-foreground group-hover:scale-110 transition-all" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.04 2.26-.79 3.59-.76 1.56.04 2.87.67 3.55 1.76-3.13 1.77-2.62 5.92.35 7.14-.65 1.58-1.57 3.1-2.57 4.03zm-3.21-14.7c-.55 1.4-1.89 2.37-3.25 2.28.09-1.5 1.05-2.82 2.38-3.4 1.25-.57 2.66-.41 3.25.04-.15.35-.26.72-.38 1.08z" />
                    </svg>
                    Download iOS (PWA)
                  </MagneticButton>
                </div>
              )}

              {/* Feature Quick Links for Crawlability */}
              <div className="flex flex-wrap justify-center gap-2 md:gap-3 w-full mt-1 text-xs text-slate-300 font-medium">
                <a href="/offline-messaging" className="hover:text-white transition-colors px-3 py-1 rounded-full bg-white/[0.05] border border-white/10">Offline Messaging</a>
                <a href="/mesh-networking" className="hover:text-white transition-colors px-3 py-1 rounded-full bg-white/[0.05] border border-white/10">Mesh Networking</a>
                <a href="/offline-walkie-talkie" className="hover:text-white transition-colors px-3 py-1 rounded-full bg-white/[0.05] border border-white/10">Offline Walkie-Talkie</a>
                <a href="/file-transfer" className="hover:text-white transition-colors px-3 py-1 rounded-full bg-white/[0.05] border border-white/10">File Transfer</a>
                <a href="/how-it-works" className="hover:text-white transition-colors px-3 py-1 rounded-full bg-white/[0.05] border border-white/10">How It Works</a>
                <a href="/download" className="hover:text-white transition-colors px-3 py-1 rounded-full bg-white/[0.05] border border-white/10">Download APK</a>
                <a href="/pricing" className="hover:text-white transition-colors px-3 py-1 rounded-full bg-white/[0.05] border border-white/10">Pricing</a>
                <a href="/faq" className="hover:text-white transition-colors px-3 py-1 rounded-full bg-white/[0.05] border border-white/10">FAQ</a>
                <a href="/omegle-live" className="text-red-300 hover:text-red-200 transition-colors px-3 py-1 rounded-full bg-red-500/10 border border-red-500/30">Omegle Live</a>
              </div>

              {/* Secondary Supporting Policy & Legal Links */}
              <div className="flex flex-wrap justify-center gap-2.5 md:gap-4 w-full mt-2">
                <MagneticButton 
                  as="a" 
                  href={pricingUrl}
                  onClick={(e: any) => {
                    if (onOpenPolicy) {
                      e.preventDefault();
                      onOpenPolicy("pricing");
                    }
                  }}
                  className="footer-glass-pill px-5 py-2.5 rounded-full text-violet-300 font-semibold text-xs md:text-sm hover:text-white hover:border-violet-500/50"
                >
                  ✦ Pricing & Plans
                </MagneticButton>
                <MagneticButton 
                  as="a" 
                  href={termsUrl}
                  onClick={(e: any) => {
                    if (onOpenPolicy) {
                      e.preventDefault();
                      onOpenPolicy("terms");
                    }
                  }}
                  className="footer-glass-pill px-5 py-2.5 rounded-full text-muted-foreground font-medium text-xs md:text-sm hover:text-foreground"
                >
                  Terms & Conditions
                </MagneticButton>
                <MagneticButton 
                  as="a" 
                  href={privacyPolicyUrl}
                  onClick={(e: any) => {
                    if (onOpenPolicy) {
                      e.preventDefault();
                      onOpenPolicy("privacy");
                    }
                  }}
                  className="footer-glass-pill px-5 py-2.5 rounded-full text-muted-foreground font-medium text-xs md:text-sm hover:text-foreground"
                >
                  Privacy Policy
                </MagneticButton>
                <MagneticButton 
                  as="a" 
                  href={refundUrl}
                  onClick={(e: any) => {
                    if (onOpenPolicy) {
                      e.preventDefault();
                      onOpenPolicy("refund");
                    }
                  }}
                  className="footer-glass-pill px-5 py-2.5 rounded-full text-muted-foreground font-medium text-xs md:text-sm hover:text-foreground"
                >
                  Refund & Cancellation Policy
                </MagneticButton>
                <MagneticButton 
                  as="a" 
                  href={contactUrl}
                  onClick={(e: any) => {
                    if (onOpenPolicy) {
                      e.preventDefault();
                      onOpenPolicy("contact");
                    }
                  }}
                  className="footer-glass-pill px-5 py-2.5 rounded-full text-muted-foreground font-medium text-xs md:text-sm hover:text-foreground"
                >
                  Contact Us
                </MagneticButton>
              </div>
            </div>
          </div>

          {/* 3. Bottom Bar / Credits with Heartbeat Badge */}
          <div className="relative z-20 w-full pb-8 px-6 md:px-12 flex flex-col md:flex-row items-center justify-between gap-6">
            
            {/* Copyright */}
            <div className="text-muted-foreground text-[10px] md:text-xs font-semibold tracking-widest uppercase order-2 md:order-1">
              © 2026 ChitChat PRO. All rights reserved.
            </div>

            {/* "Design by Rupesh Verma" Badge with Heartbeat */}
            <div className="footer-glass-pill px-6 py-3 rounded-full flex items-center gap-2 order-1 md:order-2 cursor-default border-border/50">
              <span className="text-muted-foreground text-[10px] md:text-xs font-bold uppercase tracking-widest">Design by</span>
              <span className="animate-footer-heartbeat text-sm md:text-base text-rose-500">❤</span>
              <span className="text-foreground font-black text-xs md:text-sm tracking-normal ml-1">{authorName}</span>
            </div>

            {/* Back to Top Smooth Scroll Button */}
            <MagneticButton
              as="button"
              onClick={scrollToTop}
              className="w-12 h-12 rounded-full footer-glass-pill flex items-center justify-center text-muted-foreground hover:text-foreground group order-3"
              title="Back to top"
            >
              <svg className="w-5 h-5 transform group-hover:-translate-y-1.5 transition-transform duration-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 10l7-7m0 0l7 7m-7-7v18"></path>
              </svg>
            </MagneticButton>

          </div>
        </footer>
      </div>
    </>
  );
}
