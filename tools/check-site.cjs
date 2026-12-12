const fs = require("node:fs");
const path = require("node:path");
const { tmpdir } = require("node:os");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const qr = "img/qr.png";
const assets = [
  "LICENSE", "styles.css", "invite.css", "js/app.js", "js/config.js", "js/services.js",
  "js/quiz.js", "js/progress.js", "js/invite.js", "bouquet.svg",
  "fonts/OFL.txt", "fonts/great-vibes-latin.woff2",
  "favicon.svg", "apple-touch-icon.png", "og-image.png",
];
const pages = ["index.html", "quiz-invite.html"];
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

function checkPng(name, data) {
  if (data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("Invalid PNG signature");
  for (let offset = 8; offset + 12 <= data.length;) {
    const size = data.readUInt32BE(offset);
    const type = data.toString("latin1", offset + 4, offset + 8);
    if (["eXIf", "tEXt", "zTXt", "iTXt"].includes(type)) {
      throw new Error("Remove EXIF and text metadata from " + name + " before publishing");
    }
    offset += 12 + size;
    if (type === "IEND") {
      if (size || offset !== data.length) throw new Error("Unexpected data after PNG image");
      return;
    }
  }
  throw new Error("Incomplete PNG image");
}

function checkContent(source) {
  const parts = source.match(/^window\.WeddingSettings = ([^\n]*);\nwindow\.WeddingQuestions = ([^\n]*);$/);
  if (!parts) throw new Error("Unexpected public quiz format");
  let settings, questions;
  try {
    settings = JSON.parse(parts[1]);
    questions = JSON.parse(parts[2]);
  } catch {
    throw new Error("Invalid public quiz data");
  }
  const fields = (value, names) => value && Object.keys(value).length === names.length &&
    names.every(key => Object.hasOwn(value, key));
  if (!fields(settings, ["APPS_SCRIPT_ENDPOINT", "deadline", "hasQr", "lead", "quizId", "title"]) ||
      !["deadline", "lead", "quizId", "title", "APPS_SCRIPT_ENDPOINT"].every(key => typeof settings[key] === "string") ||
      typeof settings.hasQr !== "boolean" || !Array.isArray(questions) ||
      !questions.every(q => fields(q, ["choices", "text"]) && typeof q.text === "string" &&
        Array.isArray(q.choices) && q.choices.every(choice => typeof choice === "string"))) {
    throw new Error("Unexpected fields in public quiz data");
  }
  if (settings.APPS_SCRIPT_ENDPOINT && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(settings.APPS_SCRIPT_ENDPOINT)) {
    throw new Error("Unexpected submission endpoint");
  }
  return settings;
}

function checkHtml(name, html, files, endpoint) {
  if (/\sdata-sri\b/i.test(html)) throw new Error("Unexpected or duplicate SRI placeholder in " + name);
  const connect = endpoint ? endpoint + " https://script.googleusercontent.com" : "'none'";
  const quiz = name === "index.html";
  const policy = [
    "default-src 'none'", "script-src 'self'", "style-src 'self'",
    ...(quiz ? ["font-src 'self'"] : []), "img-src 'self'",
    ...(quiz ? ["connect-src " + connect] : []), "base-uri 'none'", "form-action 'none'",
    "object-src 'none'", "require-trusted-types-for 'script'", "trusted-types 'none'",
  ].join("; ");
  const meta = '<meta http-equiv="Content-Security-Policy" content="' + policy + '" />';
  if (!html.includes(meta) || /<(?:script|link|img)\b/i.test(html.split(meta)[0])) {
    throw new Error("Unexpected Content Security Policy in " + name);
  }
  if (/\s(?:src|href|srcset|action|formaction|poster)\s*=\s*["']?(?:[a-z][\w+.-]*:|\/\/)|\son\w+\s*=/i.test(html)) {
    throw new Error("External or inline resource in " + name);
  }
  for (const [, tag, attrs] of html.matchAll(/<(script|link|img)\b([^>]*)>/gi)) {
    const url = attrs.match(/\s(?:src|href)="([^"]+)"/)?.[1];
    if (tag === "img" && !url && attrs.includes('id="qr"')) continue;
    if (!files.has(url)) throw new Error("Unexpected resource in " + name);
    if (tag === "img") continue;
    // アイコンだけを SRI の対象外とし、CSS やスクリプトへの差し替えは許可しない。
    if (tag.toLowerCase() === "link" && (
      attrs === ' rel="icon" type="image/svg+xml" href="favicon.svg"' ||
      attrs === ' rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png"'
    )) continue;
    const hash = createHash("sha384").update(files.get(url)).digest("base64");
    if (attrs.match(/\sintegrity\s*=/gi)?.length !== 1 || !attrs.includes(' integrity="sha384-' + hash + '"')) {
      throw new Error("Invalid SRI in " + name);
    }
  }
}

function checkAsset(name, data) {
  if (name.endsWith(".png")) return checkPng(name, data);
  if (name.endsWith(".woff2")) return;
  const text = data.toString("utf8");
  if (/-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|gh[pousr]_[\w]{36,}|github_pat_[\w]{60,}|AIza[\w-]{35}|GOCSPX-[\w-]{20,}|1\/\/[\w-]{35,}|EMBEDDED_RULES/.test(text)) {
    throw new Error("Possible credential or scoring data in " + name);
  }
  if (name.endsWith(".svg") && /<(?:[\w-]+:)?(?:metadata|script|foreignObject)\b|<!DOCTYPE|\son\w+\s*=|href\s*=\s*["'](?!#)|url\((?!#)/i.test(text)) {
    throw new Error("Unexpected SVG metadata or active content in " + name);
  }
  if (name.endsWith(".css") && /@import|url\s*\(/i.test(text.replace('url("fonts/great-vibes-latin.woff2")', ""))) {
    throw new Error("Unexpected CSS resource in " + name);
  }
  if (name.startsWith("js/") && /https?:\/\/|["']\/\/[\w.-]+|\b(?:WebSocket|EventSource|XMLHttpRequest|sendBeacon)\b/.test(text)) {
    throw new Error("Unexpected network reference in " + name);
  }
}

// 公開対象は生成側とは別に管理する。想定外のファイルやリンクは中身を読む前に拒否する。
function checkSite(directory, { demo = false, pagesOnly = false } = {}) {
  const allowed = new Set([...assets, ...pages, "custom-content.js", "_headers", qr]);
  const files = new Map();
  if (fs.realpathSync(directory) !== directory) throw new Error("Unexpected site path");
  for (const relative of fs.readdirSync(directory, { recursive: true })) {
    const name = relative.split(path.sep).join("/");
    const file = path.join(directory, name);
    const stat = fs.lstatSync(file);
    if (stat.isDirectory() && ["fonts", "js", "img"].includes(name)) continue;
    if (!stat.isFile() || stat.nlink !== 1 || !allowed.delete(name)) throw new Error("Unexpected public file");
    const bytes = fs.readFileSync(file);
    checkAsset(name, bytes);
    files.set(name, bytes);
  }
  allowed.delete(qr);
  if (allowed.size) throw new Error("Missing public file");
  const settings = checkContent(files.get("custom-content.js").toString());
  if (pagesOnly && settings.APPS_SCRIPT_ENDPOINT) {
    throw new Error("A static site must have an empty APPS_SCRIPT_ENDPOINT.");
  }
  if (demo && (settings.APPS_SCRIPT_ENDPOINT || settings.hasQr)) {
    throw new Error("The public demo must not include a submission endpoint or QR code");
  }
  if (settings.hasQr !== files.has(qr)) throw new Error("Unexpected QR configuration");
  for (const name of pages) checkHtml(name, files.get(name).toString(), files, settings.APPS_SCRIPT_ENDPOINT);

  const hash = createHash("sha256");
  for (const [name, bytes] of [...files].sort(([a], [b]) => a < b ? -1 : 1)) {
    hash.update(name + "\0" + digest(bytes) + "\n");
  }
  if (hash.digest("hex") !== path.basename(directory)) throw new Error("Public files changed after build");
  return settings.APPS_SCRIPT_ENDPOINT ? "live" : "static";
}

// 同じ dist/ を再利用せず、ビルドに必要な入力だけを空のディレクトリにコピーする。
function build() {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(tmpdir()), "quiz-build-"));
  try {
    const inputs = [...assets, ...pages, "custom-content.js", "apps-script.js", "tools/release.cjs",
      "tools/check-site.cjs", "tools/sharing.cjs"];
    if (fs.existsSync(path.join(root, qr))) inputs.push(qr);
    for (const name of inputs) {
      const file = path.join(root, name);
      if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw new Error("Invalid build input: " + name);
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(file, path.join(dir, name));
    }
    const run = (...args) => execFileSync(process.execPath, args, { cwd: dir, stdio: ["ignore", "ignore", "inherit"] });
    run("tools/release.cjs", "--apps-script");
    run("--check", "private/apps-script.js");
    run("tools/release.cjs");
    const sites = fs.readdirSync(path.join(dir, "dist"));
    if (sites.length !== 1 || !/^[0-9a-f]{64}$/.test(sites[0])) throw new Error("Expected one public build");
    const target = checkSite(path.join(dir, "dist", sites[0]));
    return { target, site: "dist/" + sites[0], script: digest(fs.readFileSync(path.join(dir, "private/apps-script.js"))) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (require.main === module) {
  const site = process.argv[2];
  if (site) {
    if (!/^dist\/[a-f0-9]{64}$/.test(site)) throw new Error("Invalid site directory");
    const flag = process.argv[3];
    if (process.argv.length > 4 || (flag && !["--demo", "--pages-only"].includes(flag))) throw new Error("Unexpected site check option");
    checkSite(path.join(root, site), { demo: flag === "--demo", pagesOnly: flag === "--pages-only" });
  } else {
    const first = build();
    const second = build();
    if (first.site !== second.site || first.script !== second.script) throw new Error("Builds are not reproducible");
    console.log("site=" + first.site);
    console.log("target=" + first.target);
  }
}

module.exports = { checkSite, checkAsset, checkContent, checkHtml };
