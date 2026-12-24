import { type RouteSeoData } from "./seoRoutes";

export function generateJsonLd(route: RouteSeoData): string[] {
  const schemas: any[] = [];

  // 1. WebSite Schema (Every page)
  schemas.push({
    "@context": "https://schema.org",
    "@type": "WebSite",
    "name": "ChitChat PRO",
    "url": "https://chitchatpro.buzz/",
    "description": "Zero-internet decentralized mesh messenger for Android. ChitChat PRO enables encrypted offline chat, push-to-talk walkie-talkie, high-speed Wi-Fi Direct file transfers, and anonymous WebRTC Omegle Live video chat.",
    "potentialAction": {
      "@type": "SearchAction",
      "target": "https://chitchatpro.buzz/faq?q={search_term_string}",
      "query-input": "required name=search_term_string"
    }
  });

  // 2. Organization Schema (Every page)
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

  // 3. MobileApplication Schema with Pricing Offers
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

  // 4. BreadcrumbList Schema (Subpages)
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

  // 5. FAQPage Schema (Only where visible FAQs exist)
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
