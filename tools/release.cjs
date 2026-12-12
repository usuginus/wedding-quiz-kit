// 設定ファイルを JavaScript として実行するので、事前に中身を確認しておく。
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createHash } = require("node:crypto");
const { checkHtml } = require("./check-site.cjs");
const { renderMetadata } = require("./sharing.cjs");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "dist");
const pageResources = {
  "index.html": [
    "styles.css", "custom-content.js", "js/config.js", "js/services.js",
    "js/quiz.js", "js/progress.js", "js/app.js",
  ],
  "quiz-invite.html": ["invite.css", "custom-content.js", "js/config.js", "js/invite.js"],
};

function read(name) {
  const file = path.resolve(root, name);
  if (!fs.existsSync(file)) throw new Error("File not found: " + name);
  if (!file.startsWith(root + path.sep) || fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) {
    throw new Error("Expected a regular file inside the project: " + name);
  }
  return fs.readFileSync(file);
}

const context = vm.createContext({}, {
  codeGeneration: { strings: false, wasm: false },
});
vm.runInContext("globalThis.window = globalThis", context);
for (const name of ["custom-content.js", "js/config.js"]) {
  const code = read(name).toString();
  try {
    vm.runInContext(code, context, { filename: name, timeout: 1000 });
  } catch (error) {
    const line = error?.stack?.match?.(/^(?:custom-content|js\/config)\.js:(\d+)/)?.[1];
    const location = line ? name + " の" + line + "行目" : name;
    throw new Error(location + "を読み込めませんでした。引用符やカンマ、かっこ、項目名に間違いがないか確認してください。");
  }
}
const { WeddingConfig: config, WeddingQuestions: originals } = context.window;
if (config.error) throw new Error(config.error);
const { questions, title, lead, deadline, quizId, APPS_SCRIPT_ENDPOINT: endpoint } = config;
const collecting = Boolean(endpoint);

const mode = process.argv[2];
if (process.argv.length > 3 || ![undefined, "--apps-script", "--pages"].includes(mode)) {
  throw new Error("Usage: node tools/release.cjs [--apps-script | --pages]");
}
const rules = scoringRules();
if (mode === "--apps-script") {
  writeReceiver(rules);
} else {
  publish();
}

function scoringRules() {
  const answers = questions.map(({ choices }, i) => {
    const answer = originals[i].correctIndex;
    if (!Number.isInteger(answer) || answer < 0 || answer >= choices.length) {
      throw new Error("第" + (i + 1) + "問の correctIndex は 0〜" + (choices.length - 1) + " の整数にしてください。");
    }
    return [choices.length, answer];
  });
  const { closesAt, maxRows } = context.window.WeddingSettings || {};
  if (closesAt !== undefined && (typeof closesAt !== "string" ||
      !/(Z|[+-]\d\d:\d\d)$/.test(closesAt) || !Number.isFinite(Date.parse(closesAt)))) {
    throw new Error("closesAt にはタイムゾーンを含めて日時を指定してください（例：2030-01-01T15:00:00+09:00）。");
  }
  if (maxRows !== undefined && (!Number.isInteger(maxRows) || maxRows < 1)) {
    throw new Error("maxRows には1以上の整数を指定してください。");
  }
  return {
    quizId,
    questions: answers,
    closesAt,
    maxRows,
  };
}

function receiverSource(rules) {
  const source = read("apps-script.js").toString();
  const marker = "const EMBEDDED_RULES = null;";
  if (source.split(marker).length !== 2) throw new Error("Expected exactly one EMBEDDED_RULES placeholder in apps-script.js.");
  return "// 非公開・自動生成。正解は custom-content.js で編集してください。\n" +
    source.replace(marker, () => "const EMBEDDED_RULES = " + JSON.stringify(rules) + ";");
}

function writeReceiver(rules) {
  const script = receiverSource(rules);
  const directory = path.join(root, "private");
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (fs.realpathSync(directory) !== directory) throw new Error("The private/ directory must not be a symlink.");
  const target = path.join(directory, "apps-script.js");
  const stage = fs.mkdtempSync(path.join(directory, ".stage-"));
  try {
    const file = path.join(stage, "apps-script.js");
    fs.writeFileSync(file, script, { flag: "wx", mode: 0o600 });
    fs.renameSync(file, target);
  } finally {
    fs.rmSync(stage, { recursive: true });
  }
  console.log("Private script (do not publish):", target);
  console.log("Paste the entire file into the Apps Script editor for your spreadsheet. Run setup on the first deployment.");
}

// data-sri は直接開いたときには何もしない。公開時は許可した参照ごとに一度だけ置換する。
function renderPage(name, resources, assets) {
  let html = read(name).toString();
  for (const file of resources) {
    const attribute = file.endsWith(".css") ? "href" : "src";
    const reference = `${attribute}="${file}"`;
    const marker = ` ${reference} data-sri>`;
    if (!html.includes(marker)) throw new Error(`Missing SRI placeholder for ${file} in ${name}`);
    const hash = createHash("sha384").update(assets.get(file)).digest("base64");
    html = html.replace(marker, ` ${reference} integrity="sha384-${hash}">`);
  }
  if (name === "index.html") {
    const target = collecting ? endpoint + " https://script.googleusercontent.com" : "'none'";
    const preview = "connect-src https://script.google.com/macros/s/ https://script.googleusercontent.com;";
    html = html.replace(preview, "connect-src " + target + ";");
  }
  const marker = name === "index.html" ? "<title>Wedding Table Quiz</title>" : "<title>Wedding Table Quizへのご案内</title>";
  if (html.split(marker).length !== 2) throw new Error("Expected one title in " + name);
  html = html.replace(marker, () => renderMetadata(name, title, process.env.QUIZ_SITE_URL));
  // 手動で公開する場合も、目印のない参照やハッシュの不一致を見逃さない。
  checkHtml(name, html, assets, endpoint);
  return Buffer.from(html);
}

function publish() {
  const receiver = "private/apps-script.js";
  if (mode === "--pages") {
    const deployment = process.env.GAS_DEPLOYMENT_ID;
    if (!collecting || !deployment || endpoint !== "https://script.google.com/macros/s/" + deployment + "/exec") {
      throw new Error("APPS_SCRIPT_ENDPOINT must match the /exec URL for GAS_DEPLOYMENT_ID.");
    }
  }
  if (collecting && (mode === "--pages" || fs.existsSync(path.join(root, receiver))) &&
      read(receiver).toString() !== receiverSource(rules)) {
    throw new Error("The scoring script is out of date. Run node tools/release.cjs --apps-script and redeploy it.");
  }
  const assets = new Map();
  // _headers に対応した配信サービスでのみ有効。
  assets.set("_headers", Buffer.from([
    "/*",
    "  Content-Security-Policy: frame-ancestors 'none'",
    "  X-Frame-Options: DENY",
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: no-referrer",
    "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "  Cache-Control: no-cache",
    "",
  ].join("\n")));
  for (const name of [
    "LICENSE", "bouquet.svg", "fonts/great-vibes-latin.woff2", "fonts/OFL.txt",
    "favicon.svg", "apple-touch-icon.png", "og-image.png",
  ]) assets.set(name, read(name));

  const hasQr = fs.existsSync(path.join(root, "img/qr.png"));
  if (hasQr) {
    const png = read("img/qr.png");
    if (!png.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
      throw new Error("Expected a PNG file at img/qr.png.");
    }
    assets.set("img/qr.png", png);
  }
  // 公開用データには表示項目と送信先だけを含める。正解は集計側だけで使う。
  const publicSettings = { title, lead, deadline, quizId, APPS_SCRIPT_ENDPOINT: endpoint, hasQr };
  const content = [
    "window.WeddingSettings = " + JSON.stringify(publicSettings) + ";",
    "window.WeddingQuestions = " + JSON.stringify(questions) + ";",
  ].join("\n");
  assets.set("custom-content.js", Buffer.from(content));

  for (const [name, resources] of Object.entries(pageResources)) {
    for (const file of resources) {
      if (!assets.has(file)) assets.set(file, read(file));
    }
    assets.set(name, renderPage(name, resources, assets));
  }

  const digest = createHash("sha256");
  for (const [name, bytes] of [...assets].sort(([a], [b]) => a < b ? -1 : 1)) {
    digest.update(name + "\0" + createHash("sha256").update(bytes).digest("hex") + "\n");
  }
  const fingerprint = digest.digest("hex");
  fs.mkdirSync(output, { recursive: true });
  if (fs.realpathSync(output) !== output) throw new Error("The dist/ directory must not be a symlink.");
  const stage = fs.mkdtempSync(path.join(output, ".stage-"));
  try {
    for (const [name, bytes] of assets) {
      const file = path.join(stage, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes, { flag: "wx" });
    }
    const destination = path.join(output, fingerprint);
    if (fs.existsSync(destination)) {
      verify(destination, assets);
    } else {
      fs.renameSync(stage, destination);
    }
    if (mode === "--pages") console.log("dist/" + fingerprint);
    else console.log("Publish only the contents of this directory:", destination);
  } finally {
    if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true });
  }
}

function verify(directory, assets) {
  if (fs.realpathSync(directory) !== directory) throw new Error("The site directory must not be a symlink.");
  const entries = fs.readdirSync(directory, { recursive: true });
  for (const name of entries) {
    const file = path.join(directory, name);
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink() || (!stat.isDirectory() && !assets.has(name))) {
      throw new Error("Unexpected file in the site directory: " + name);
    }
  }
  for (const [name, bytes] of assets) {
    if (!read(path.relative(root, path.join(directory, name))).equals(bytes)) {
      throw new Error("File does not match the generated content: " + name);
    }
  }
}
