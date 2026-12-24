import React, { useEffect } from "react";
import { X, ShieldCheck, FileText, RotateCcw, Mail, Sparkles, Check, Phone, Clock, MapPin } from "lucide-react";

export type PolicyTab = "pricing" | "terms" | "privacy" | "refund" | "contact";

interface PolicyModalProps {
  isOpen: boolean;
  activeTab: PolicyTab;
  onClose: () => void;
  onSelectTab: (tab: PolicyTab) => void;
}

export const PolicyModal: React.FC<PolicyModalProps> = ({
  isOpen,
  activeTab,
  onClose,
  onSelectTab,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 md:p-10">
      {/* Dark Ambient Backdrop */}
      <div 
        onClick={onClose}
        className="absolute inset-0 bg-black/80 backdrop-blur-xl transition-opacity animate-in fade-in duration-200"
      />

      {/* Modal Card */}
      <div className="relative w-full max-w-4xl max-h-[90vh] bg-[#0d0b18]/95 border border-white/10 rounded-3xl shadow-[0_25px_70px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden z-10 backdrop-blur-2xl animate-in zoom-in-95 duration-200 text-slate-200">
        
        {/* Header with Tabs */}
        <div className="flex flex-col border-b border-white/10 bg-white/[0.02] px-6 pt-5 pb-3">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <img src="/assets/icon.png" alt="ChitChat" className="w-7 h-7 rounded-lg shadow ring-1 ring-white/20" />
              <span className="text-lg font-black tracking-tight text-white">ChitChat</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/30">
                LEGAL & COMPLIANCE
              </span>
            </div>

            <button
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-all transform hover:scale-105"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {[
              { id: "pricing", label: "Pricing & Plans", icon: Sparkles },
              { id: "terms", label: "Terms & Conditions", icon: FileText },
              { id: "privacy", label: "Privacy Policy", icon: ShieldCheck },
              { id: "refund", label: "Refund & Cancellation", icon: RotateCcw },
              { id: "contact", label: "Contact Us", icon: Mail },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onSelectTab(tab.id as PolicyTab)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                    isActive
                      ? "bg-violet-600/30 text-violet-200 border border-violet-500/40 shadow-sm"
                      : "text-slate-400 hover:text-white hover:bg-white/5 border border-transparent"
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? "text-violet-400" : "text-slate-400"}`} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 sm:px-8 space-y-6 text-sm leading-relaxed scrollbar-thin scrollbar-thumb-white/10">
          
          {/* 1. PRICING & PLANS TAB */}
          {activeTab === "pricing" && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="text-center max-w-xl mx-auto mb-8">
                <h2 className="text-2xl sm:text-3xl font-black text-white mb-2 tracking-tight">
                  Transparent & Simple Pricing
                </h2>
                <p className="text-xs sm:text-sm text-slate-400">
                  Zero internet mesh messaging is free forever. Upgrade to ChitChat PRO to unlock limitless speed, voice walkie-talkie, and unlimited messaging.
                </p>
              </div>

              {/* Pricing Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                
                {/* Free Tier */}
                <div className="bg-white/[0.02] border border-white/10 rounded-2xl p-6 flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">Starter</div>
                    <div className="text-3xl font-black text-white mb-1">₹0</div>
                    <div className="text-xs text-slate-500 mb-6">Free forever · No card required</div>
                    
                    <ul className="space-y-3 text-xs text-slate-300">
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Nearby Mesh Room (#mesh)</span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>60 messages per day</span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Standard 7-hop relay range</span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>AES-256 E2E Encryption</span>
                      </li>
                    </ul>
                  </div>

                  <button className="w-full mt-6 py-2.5 rounded-xl border border-white/10 text-xs font-bold text-slate-300 hover:bg-white/5 transition-all">
                    Included with App
                  </button>
                </div>

                {/* Pro Monthly (Recommended) */}
                <div className="bg-gradient-to-b from-violet-600/20 to-indigo-600/10 border-2 border-violet-500/50 rounded-2xl p-6 flex flex-col justify-between relative shadow-[0_0_30px_rgba(124,58,237,0.15)]">
                  <div className="absolute -top-3 right-4 px-3 py-0.5 rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-extrabold text-[10px] tracking-wider uppercase shadow">
                    Most Popular
                  </div>

                  <div>
                    <div className="text-xs font-bold uppercase tracking-widest text-violet-400 mb-2">PRO Monthly</div>
                    <div className="text-3xl font-black text-white mb-1">₹99 <span className="text-xs text-slate-400 font-normal">/ month</span></div>
                    <div className="text-xs text-slate-400 mb-6">Billed monthly · Cancel anytime</div>

                    <ul className="space-y-3 text-xs text-slate-200">
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span><strong>Unlimited</strong> Messages & Chats</span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span><strong>80 MB/s Fast File Transfer</strong></span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span><strong>Push-to-Talk (PTT)</strong> Walkie-Talkie</span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Private 1-on-1 & Custom Groups</span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Ad-Free Clean Experience</span>
                      </li>
                    </ul>
                  </div>

                  <button 
                    onClick={() => onSelectTab("contact")}
                    className="w-full mt-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-extrabold text-xs text-center shadow-md hover:from-violet-500 hover:to-indigo-500 transition-all transform hover:scale-[1.02]"
                  >
                    Upgrade to PRO
                  </button>
                </div>

                {/* Pro Annual */}
                <div className="bg-white/[0.02] border border-white/10 rounded-2xl p-6 flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-2">PRO Annual</div>
                    <div className="text-3xl font-black text-white mb-1">₹499 <span className="text-xs text-slate-400 font-normal">/ year</span></div>
                    <div className="text-xs text-emerald-400 font-bold mb-6">Save 58% vs Monthly</div>

                    <ul className="space-y-3 text-xs text-slate-300">
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>All PRO Monthly features</span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Full 365 Days Unlocked Access</span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Priority P2P Mesh Routing</span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>VIP Gold Supporter Badge</span>
                      </li>
                    </ul>
                  </div>

                  <button 
                    onClick={() => onSelectTab("contact")}
                    className="w-full mt-6 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-extrabold text-xs text-center border border-white/15 transition-all"
                  >
                    Subscribe Annual
                  </button>
                </div>

              </div>

              <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 text-[11px] text-slate-400 text-center">
                * All transactions are processed in Indian Rupees (INR) via PCI-DSS Level 1 compliant secure banking gateway. Digital access is provisioned instantly upon successful payment.
              </div>
            </div>
          )}

          {/* 2. TERMS & CONDITIONS TAB */}
          {activeTab === "terms" && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h2 className="text-xl font-black text-white tracking-tight">Terms and Conditions</h2>
              <p className="text-xs text-slate-400">Last updated: September 02, 2026</p>

              <div className="space-y-3 text-xs text-slate-300">
                <h3 className="text-sm font-bold text-white pt-2">1. Acceptance of Terms</h3>
                <p>
                  By accessing the website at <strong className="text-white">chitchatpro.buzz</strong>, or downloading and using the ChitChat mobile application, you agree to be bound by these Terms and Conditions and all applicable laws and regulations in India.
                </p>

                <h3 className="text-sm font-bold text-white pt-2">2. Description of Service</h3>
                <p>
                  ChitChat is a decentralized, offline peer-to-peer (P2P) wireless communication tool that utilizes Bluetooth Low Energy and Wi-Fi Direct protocols. The software allows local device-to-device chat, file transfer, and walkie-talkie without routing through centralized cloud servers.
                </p>

                <h3 className="text-sm font-bold text-white pt-2">3. Subscription & Digital Delivery</h3>
                <p>
                  ChitChat PRO is a digital software subscription. Upon successful transaction through our authorized banking payment gateway, your subscription entitlement and PRO features are provisioned and activated digitally and immediately on your registered device.
                </p>

                <h3 className="text-sm font-bold text-white pt-2">4. User Responsibilities & Prohibited Uses</h3>
                <p>
                  You agree not to use ChitChat to broadcast or transmit unlawful, defamatory, harassing, or harmful content. Since messages are transmitted directly over wireless radios without server monitoring, users maintain individual responsibility for their transmissions.
                </p>

                <h3 className="text-sm font-bold text-white pt-2">5. Governing Law</h3>
                <p>
                  These Terms and Conditions shall be governed by and construed in accordance with the laws of India, and any disputes shall be subject to the exclusive jurisdiction of the courts of India.
                </p>
              </div>
            </div>
          )}

          {/* 3. PRIVACY POLICY TAB */}
          {activeTab === "privacy" && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h2 className="text-xl font-black text-white tracking-tight">Privacy Policy</h2>
              <p className="text-xs text-slate-400">Last updated: September 02, 2026</p>

              <div className="space-y-3 text-xs text-slate-300">
                <h3 className="text-sm font-bold text-white pt-2">1. Zero-Cloud Data Policy</h3>
                <p>
                  At ChitChat, privacy is not a setting — it is our core architecture. We do not operate centralized message servers, user databases, or cloud tracking systems. Your chats, photos, videos, and voice recordings never pass through any central server.
                </p>

                <h3 className="text-sm font-bold text-white pt-2">2. End-to-End Cryptography</h3>
                <p>
                  Private conversations are secured using AES-256-CBC encryption combined with PBKDF2 key derivation. Cryptographic keys are generated locally on your hardware and never leave your phone.
                </p>

                <h3 className="text-sm font-bold text-white pt-2">3. Payment Information Security</h3>
                <p>
                  We do not collect, store, or process your credit/debit card numbers, UPI PINs, or net banking credentials. All payments for ChitChat PRO are processed directly by <strong className="text-white">Instamojo Technologies Private Limited</strong>, which complies with PCI-DSS standards and Reserve Bank of India (RBI) payment security directives.
                </p>

                <h3 className="text-sm font-bold text-white pt-2">4. Emergency Panic Shredding</h3>
                <p>
                  The app includes an emergency data shredder (`/panic` or triple-tap on the logo) that physically zeroes out and purges all local cryptographic keys and chat databases from your device storage instantly.
                </p>
              </div>
            </div>
          )}

          {/* 4. REFUND & CANCELLATION POLICY TAB */}
          {activeTab === "refund" && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h2 className="text-xl font-black text-white tracking-tight">Refund and Cancellation Policy</h2>
              <p className="text-xs text-slate-400">Last updated: September 02, 2026</p>

              <div className="space-y-3 text-xs text-slate-300">
                <div className="p-4 rounded-xl bg-violet-500/10 border border-violet-500/20 text-violet-300 text-xs leading-relaxed">
                  We stand behind the quality of ChitChat PRO. If our offline mesh messenger does not meet your expectations, we offer a hassle-free refund within 7 days of purchase.
                </div>

                <h3 className="text-sm font-bold text-white pt-2">1. Cancellation Policy</h3>
                <p>
                  You can cancel your ChitChat PRO recurring subscription at any time directly through the app settings or by emailing our support team at <strong className="text-white">support@chitchatpro.buzz</strong>. Upon cancellation, you will retain PRO benefits until the end of your paid billing cycle without any penalty.
                </p>

                <h3 className="text-sm font-bold text-white pt-2">2. 7-Day Money-Back Guarantee</h3>
                <p>
                  If you purchased a ChitChat PRO subscription and are dissatisfied due to technical incompatibility or connectivity issues, you are eligible for a 100% full refund within <strong>7 days</strong> of your initial purchase date.
                </p>

                <h3 className="text-sm font-bold text-white pt-2">3. Refund Processing & Banking Timeline</h3>
                <p>
                  Once your refund request is verified by our billing team:
                </p>
                <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-300">
                  <li>Refunds are approved and initiated within <strong>24 to 48 hours</strong>.</li>
                  <li>The refunded amount will be credited back to your original payment method (Bank Account, UPI, Debit/Credit Card) within <strong>5 to 7 working days</strong>, in strict accordance with standard banking and payment processing guidelines.</li>
                </ul>

                <h3 className="text-sm font-bold text-white pt-2">4. How to Request a Refund</h3>
                <p>
                  To request a refund, simply email us at <strong className="text-white">aashuveo3@gmail.com</strong> with your Transaction / Payment ID and registered email address.
                </p>
              </div>
            </div>
          )}

          {/* 5. CONTACT US TAB */}
          {activeTab === "contact" && (
            <div className="space-y-5 animate-in fade-in duration-150">
              <div>
                <h2 className="text-xl font-black text-white tracking-tight">Contact Us</h2>
                <p className="text-xs text-slate-400">Have questions about ChitChat or need assistance with billing? Reach out to us directly.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                
                {/* Email Support */}
                <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10 flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-violet-600/20 text-violet-400 flex items-center justify-center flex-shrink-0 border border-violet-500/30">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Customer Support</div>
                    <a href="mailto:aashuveo3@gmail.com" className="text-sm font-bold text-white hover:text-violet-300 transition-colors block mt-0.5">
                      aashuveo3@gmail.com
                    </a>
                    <div className="text-xs text-slate-400 mt-0.5">Official support & billing email</div>
                  </div>
                </div>

                {/* Phone Support */}
                <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10 flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600/20 text-emerald-400 flex items-center justify-center flex-shrink-0 border border-emerald-500/30">
                    <Phone className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Phone & WhatsApp</div>
                    <a href="tel:+917610262658" className="text-sm font-bold text-white hover:text-emerald-300 transition-colors block mt-0.5">
                      +91 7610262658
                    </a>
                    <div className="text-xs text-slate-400 mt-0.5">Available for billing & queries</div>
                  </div>
                </div>

                {/* Operating Hours */}
                <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10 flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-600/20 text-amber-400 flex items-center justify-center flex-shrink-0 border border-amber-500/30">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Operating Hours</div>
                    <div className="text-sm font-bold text-white mt-0.5">Monday – Saturday</div>
                    <div className="text-xs text-slate-400 mt-0.5">9:00 AM – 6:00 PM IST (Response within 24h)</div>
                  </div>
                </div>

                {/* Legal Entity & Location */}
                <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10 flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center flex-shrink-0 border border-indigo-500/30">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Merchant Entity</div>
                    <div className="text-sm font-bold text-white mt-0.5">Rupesh Verma / ChitChat</div>
                    <div className="text-xs text-slate-400 mt-0.5">Domain: chitchatpro.buzz · India</div>
                  </div>
                </div>

              </div>

              {/* Instant message box */}
              <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/5 text-xs text-slate-400">
                For urgent escalations regarding payments, failed transactions, or account verification, please specify your <strong className="text-white">Transaction / Payment Reference ID</strong> in your email subject line for priority resolution.
              </div>
            </div>
          )}

        </div>

        {/* Footer info strip */}
        <div className="px-6 py-3.5 border-t border-white/10 bg-black/40 flex items-center justify-between text-[11px] text-slate-400">
          <div>© 2026 ChitChat · Design by Rupesh Verma</div>
          <div className="flex items-center gap-1 text-emerald-400 font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            PCI-DSS Compliant & Verified
          </div>
        </div>

      </div>
    </div>
  );
};
