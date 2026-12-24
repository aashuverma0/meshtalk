import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SEO_ROUTES } from "../src/data/seoRoutes";
import { renderHeadTags, renderStaticBody } from "./renderHtml";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, "../dist");

function prerenderAll() {
  console.log("⚡ Starting ChitChat Static Pre-Rendering (SSG)...");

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

    // Replace <title>...</title> and head meta tags
    let html = templateHtml;

    // Replace title
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${route.title}</title>`);

    // Remove existing meta description if present in template
    html = html.replace(/<meta\s+name=["']description["'][\s\S]*?>/gi, "");

    // Inject rich head tags right before </head>
    html = html.replace("</head>", `  ${headTags}\n  </head>`);

    // Inject pre-rendered body markup into <div id="root"></div>
    html = html.replace(
      '<div id="root"></div>',
      `<div id="root">${bodyContent}</div>`
    );

    // Determine target output filepath
    let outPath: string;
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
