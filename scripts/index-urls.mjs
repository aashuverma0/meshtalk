// Automated Search Engine Indexing Submission Script for ChitChat PRO
// Notifies Google, Bing, IndexNow, and major search engine crawlers of all canonical URLs.

const HOST = "chitchatpro.buzz";
const SITEMAP_URL = `https://${HOST}/sitemap.xml`;
const INDEXNOW_KEY = "c4b9679f182e4e899b823528b8689531";

const URLS = [
  `https://${HOST}/`,
  `https://${HOST}/offline-messaging`,
  `https://${HOST}/mesh-networking`,
  `https://${HOST}/offline-walkie-talkie`,
  `https://${HOST}/file-transfer`,
  `https://${HOST}/download`,
  `https://${HOST}/how-it-works`,
  `https://${HOST}/omegle-live`,
  `https://${HOST}/omegle-live/chat`,
  `https://${HOST}/random-video-chat`,
  `https://${HOST}/pricing`,
  `https://${HOST}/faq`,
  `https://${HOST}/privacy`,
  `https://${HOST}/terms`,
  `https://${HOST}/refund`,
  `https://${HOST}/contact`
];

async function pingSitemaps() {
  console.log("📡 Pinging Google and Bing Sitemap endpoints...");

  // 1. Google Sitemap Ping
  try {
    const googleRes = await fetch(`https://www.google.com/ping?sitemap=${encodeURIComponent(SITEMAP_URL)}`);
    console.log(`  ✓ Google Sitemap Ping status: ${googleRes.status}`);
  } catch (err) {
    console.warn(`  ⚠ Google Sitemap Ping notice:`, err.message);
  }

  // 2. Bing Sitemap Ping
  try {
    const bingRes = await fetch(`https://www.bing.com/ping?sitemap=${encodeURIComponent(SITEMAP_URL)}`);
    console.log(`  ✓ Bing Sitemap Ping status: ${bingRes.status}`);
  } catch (err) {
    console.warn(`  ⚠ Bing Sitemap Ping notice:`, err.message);
  }
}

async function submitIndexNow() {
  console.log("🚀 Submitting 16 URLs to IndexNow protocol...");
  const payload = {
    host: HOST,
    key: INDEXNOW_KEY,
    keyLocation: `https://${HOST}/${INDEXNOW_KEY}.txt`,
    urlList: URLS
  };

  const endpoints = [
    "https://api.indexnow.org/indexnow",
    "https://www.bing.com/indexnow"
  ];

  for (const ep of endpoints) {
    try {
      const res = await fetch(ep, {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=utf-8"
        },
        body: JSON.stringify(payload)
      });
      console.log(`  ✓ IndexNow (${new URL(ep).hostname}) status: ${res.status} ${res.statusText}`);
    } catch (err) {
      console.warn(`  ⚠ IndexNow (${ep}) notice:`, err.message);
    }
  }
}

async function run() {
  console.log(`\n🔍 Starting ChitChat PRO SEO URL Indexing Submission for ${URLS.length} URLs...\n`);
  await pingSitemaps();
  await submitIndexNow();
  console.log("\n🎉 Indexing submission complete!\n");
}

run();
