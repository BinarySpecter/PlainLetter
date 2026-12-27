import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const landingDir = join(root, "landing");
const publicDir = join(root, "public");

if (!existsSync(landingDir)) {
  console.error("sync-landing: landing/ directory not found");
  process.exit(1);
}

mkdirSync(publicDir, { recursive: true });

// Copy everything except landing/vercel.json (that file is the standalone
// static deployment config and must not be exposed from public/).
cpSync(landingDir, publicDir, {
  recursive: true,
  filter: (source) => {
    const relative = source.slice(landingDir.length + 1);
    if (relative === "vercel.json") return false;
    if (relative.endsWith(".DS_Store")) return false;
    return true;
  },
});

// Next.js serves / through a rewrite to /home.html, so public/index.html
// becomes public/home.html. Other public files are left untouched.
const indexHtml = join(publicDir, "index.html");
const homeHtml = join(publicDir, "home.html");
if (existsSync(indexHtml)) {
  rmSync(homeHtml, { force: true });
  renameSync(indexHtml, homeHtml);
}

console.log("sync-landing: copied landing/ into public/");
