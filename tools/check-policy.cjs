const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { isBuiltin } = require("node:module");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const workflow = ".github/workflows/quiz.yml";
const approved = "664342f97ceb91045596e4f51613f2d01d5746cb0a27d73f37bc3beedda1b1e2";

function files() {
  return execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
}

// YAML を部分的に解釈せず、レビューしたファイル全体を照合する。
// Dependabot が更新する公式 Action の SHA とバージョン注記だけを比較対象から外す。
function checkWorkflow(source) {
  if (/pull_request_target|write-all|persist-credentials:\s*true/.test(source)) {
    throw new Error("Unsafe workflow trigger or permissions");
  }
  const pinned = /^( +uses: actions\/(?:checkout|upload-pages-artifact|deploy-pages))@[0-9a-f]{40}(?: # v[0-9]+(?:\.[0-9]+)*)?$/;
  const normalized = source.split("\n").map(line => {
    if (!/^\s*uses:/.test(line)) return line;
    if (!pinned.test(line)) throw new Error("Use an approved action pinned to a full commit SHA");
    return line.replace(pinned, "$1@PIN");
  }).join("\n");
  const digest = createHash("sha256").update(normalized).digest("hex");
  if (digest !== approved) {
    throw new Error("Workflow changed. Review permissions, secrets and deployment conditions before updating the digest in tools/check-policy.cjs. SHA-256 " + digest);
  }
}

function checkPath(name) {
  if (/^\.github\/workflows\/.*\.ya?ml$/i.test(name) && name !== workflow) {
    throw new Error("Unreviewed workflow: " + name);
  }
  if (/(?:^|\/)(?:node_modules\/|package(?:-lock)?\.json$|npm-shrinkwrap\.json$|yarn\.lock$|pnpm-lock\.yaml$|bun\.lockb?$|\.npmrc$)/i.test(name)) {
    throw new Error("Unexpected package dependency: " + name);
  }
  if (/^(?:private|dist)\//.test(name) || /(?:^|\/)(?:\.env(?:\..*)?|.*\.pem|credentials\.json|client_secret.*\.json)$/i.test(name)) {
    throw new Error("Private or generated file tracked by Git: " + name);
  }
}

// 通常のモジュール読み込みを検査する。動的に組み立てたコードの安全性はレビューでも確認する。
function checkSource(name, source) {
  const fail = () => { throw new Error("Unexpected module reference in " + name); };
  if (/(?<![@\w])import\s*(?:[("'*{]|\/\*|[\w$]+\s*(?:,|from\b))|\bexport\s+(?:\*|\{[^}]*\})\s*from\b/.test(source)) fail();
  for (const match of source.matchAll(/\brequire\s*\(\s*/g)) {
    const specifier = source.slice(match.index + match[0].length).match(/^(['"])([^'"]+)\1\s*\)/)?.[2];
    if (!specifier || !/^(tools|tests)\//.test(name)) fail();
    if (isBuiltin(specifier)) continue;
    if (!/^\.\.?\/[\w./-]+\.cjs$/.test(specifier)) fail();
    const target = path.resolve(root, path.dirname(name), specifier);
    if (!target.startsWith(root + path.sep) || !fs.existsSync(target) || fs.realpathSync(target) !== target) fail();
  }
}

if (require.main === module) {
  const version = fs.readFileSync(path.join(root, ".node-version"), "utf8").trim();
  if (!process.release.lts || process.versions.node !== version) {
    throw new Error("Expected Node.js " + version + " LTS, running " + process.version);
  }
  checkWorkflow(fs.readFileSync(path.join(root, workflow), "utf8"));
  for (const name of files()) {
    checkPath(name);
    const file = path.join(root, name);
    if (!fs.lstatSync(file).isFile()) throw new Error("Expected a regular file: " + name);
    if (/\.[cm]?js$/i.test(name)) checkSource(name, fs.readFileSync(file, "utf8"));
  }
}

module.exports = { checkWorkflow, checkPath, checkSource };
