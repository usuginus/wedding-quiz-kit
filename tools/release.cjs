// 手元で公開用ファイルを作成する。自分で内容を確認したプロジェクトでのみ実行する。
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createHash } = require("node:crypto");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "dist");
const hashes = new Map();

function read(name) {
  const file = path.resolve(root, name);
  if (!fs.existsSync(file)) throw new Error(name + " が見つかりません。ファイルの場所を確認してください。");
  if (!file.startsWith(root + path.sep) || fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) {
    throw new Error("プロジェクト内の通常ファイルを指定してください。対象ファイル　" + name);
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
    const location = line ? name + " の " + line + " 行目" : name;
    throw new Error(location + " を読み込めません。引用符、カンマ、括弧や項目名を確認してください。");
  }
}
const { WeddingConfig: config, WeddingQuestions: originals } = context.window;
if (config.error) throw new Error(config.error);
const { questions, title, lead, deadline, quizId, APPS_SCRIPT_ENDPOINT: endpoint } = config;
const collecting = Boolean(endpoint);

const mode = process.argv[2];
if (process.argv.length > 3 || ![undefined, "--apps-script", "--pages"].includes(mode)) {
  throw new Error("使い方　node tools/release.cjs [--apps-script | --pages]");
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
    throw new Error("closesAt にタイムゾーン付きの日時を指定してください。例 2030-01-01T15:00:00+09:00");
  }
  if (maxRows !== undefined && (!Number.isInteger(maxRows) || maxRows < 1)) {
    throw new Error("maxRows に正の整数を指定してください。");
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
  if (source.split(marker).length !== 2) throw new Error("apps-script.js のひな形にある EMBEDDED_RULES の定義を確認してください。");
  return "// 非公開・自動生成。正解は custom-content.js で編集してください。\n" +
    source.replace(marker, () => "const EMBEDDED_RULES = " + JSON.stringify(rules) + ";");
}

function writeReceiver(rules) {
  const script = receiverSource(rules);
  const directory = path.join(root, "private");
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (fs.realpathSync(directory) !== directory) throw new Error("主催者用の出力先 private/ を確認してください。");
  const target = path.join(directory, "apps-script.js");
  const stage = fs.mkdtempSync(path.join(directory, ".stage-"));
  try {
    const file = path.join(stage, "apps-script.js");
    fs.writeFileSync(file, script, { flag: "wx", mode: 0o600 });
    fs.renameSync(file, target);
  } finally {
    fs.rmSync(stage, { recursive: true });
  }
  console.log("主催者専用（公開禁止）", target);
  console.log("スプレッドシートの Apps Script に全文を貼り付けて setup を実行してください。");
}

function publish() {
  const receiver = "private/apps-script.js";
  if (mode === "--pages") {
    const deployment = process.env.GAS_DEPLOYMENT_ID;
    if (!collecting || !deployment || endpoint !== "https://script.google.com/macros/s/" + deployment + "/exec") {
      throw new Error("GAS_DEPLOYMENT_ID と集計先の /exec URL を確認してください。");
    }
  }
  if (collecting && (mode === "--pages" || fs.existsSync(path.join(root, receiver))) &&
      read(receiver).toString() !== receiverSource(rules)) {
    throw new Error("集計用ファイルが古くなっています。node tools/release.cjs --apps-script で再生成し、再デプロイしてください。");
  }
  const assets = new Map();
  // 配信サービスが _headers に対応している場合に適用される。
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
    "LICENSE", "styles.css", "invite.css", "js/app.js", "js/config.js", "js/quiz.js",
    "js/invite.js", "js/progress.js", "js/services.js",
  ]) assets.set(name, read(name));

  const hasQr = fs.existsSync(path.join(root, "img/qr.png"));
  if (hasQr) {
    const png = read("img/qr.png");
    if (!png.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
      throw new Error("img/qr.png にはPNG形式の参加用QRコードを置いてください。");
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

  for (const [name, bytes] of assets) {
    hashes.set(name, "sha384-" + createHash("sha384").update(bytes).digest("base64"));
  }
  for (const name of ["index.html", "quiz-invite.html"]) {
    let html = read(name).toString().replace(/<(script|link)\b[^>]*>/g, (tag) => {
      const src = tag.match(/(?:src|href)="([^"]+)"/)?.[1];
      if (!hashes.has(src)) throw new Error("未登録のファイルを参照しています。参照元　" + name);
      return tag.replace(/\s*\/?>$/, ' integrity="' + hashes.get(src) + '">');
    });
    if (name === "index.html") {
      const target = collecting ? endpoint + " https://script.googleusercontent.com" : "'none'";
      html = html.replace(/connect-src [^;]+;/, "connect-src " + target + ";");
    }
    assets.set(name, Buffer.from(html));
  }

  const digest = createHash("sha256");
  for (const [name, bytes] of [...assets].sort(([a], [b]) => a < b ? -1 : 1)) {
    digest.update(name + "\0" + createHash("sha256").update(bytes).digest("hex") + "\n");
  }
  const fingerprint = digest.digest("hex");
  fs.mkdirSync(output, { recursive: true });
  if (fs.realpathSync(output) !== output) throw new Error("出力先の dist/ を確認してください。");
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
    else console.log("このフォルダーの中身だけを公開してください。", destination);
  } finally {
    if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true });
  }
}

function verify(directory, assets) {
  if (fs.realpathSync(directory) !== directory) throw new Error("公開用フォルダーの場所を確認してください。");
  const entries = fs.readdirSync(directory, { recursive: true });
  for (const name of entries) {
    const file = path.join(directory, name);
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink() || (!stat.isDirectory() && !assets.has(name))) {
      throw new Error("公開用フォルダーに想定外のファイルがあります。対象　" + name);
    }
  }
  for (const [name, bytes] of assets) {
    if (!read(path.relative(root, path.join(directory, name))).equals(bytes)) {
      throw new Error("公開用ファイルが生成内容と一致しません。対象　" + name);
    }
  }
}
