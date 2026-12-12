const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { checkWorkflow, checkPath, checkSource } = require("../tools/check-policy.cjs");
const { checkContent, checkAsset } = require("../tools/check-site.cjs");
const { getPagesUrl } = require("../tools/check-pages.cjs");

const workflow = readFileSync(join(__dirname, "../.github/workflows/quiz.yml"), "utf8");

test("allows pinned version updates but rejects changes to workflow trust boundaries", () => {
  checkWorkflow(workflow);
  checkWorkflow(workflow.replace(/@[a-f0-9]{40} # v[\d.]+/, "@" + "b".repeat(40) + " # v10.1.2"));
  for (const [before, after] of [
    ["pull_request:", "pull_request_target:"],
    ["contents: read", "contents: write"],
    ["permissions:", "permissions: write-all"],
    ["actions/checkout", "other/checkout"],
    [/@[a-f0-9]{40}/, "@main"],
    ["persist-credentials: false", "persist-credentials: true"],
    ["github.event.repository.private", "true"],
    ["github.repository_id == '1493574508'", "true"],
    ["needs.receiver.result == 'success'", "true"],
    ["needs.pages.result == 'success'", "true"],
    ["pages: read", "pages: write"],
    ["github.event.pull_request.head.repo.id == github.event.repository.id", "true"],
    ["github.event_name != 'pull_request' && github.ref == 'refs/heads/main'", "true"],
    ["steps.upload.outcome == 'success'", "true"],
    ["steps.source.outputs.enabled == 'true'", "true"],
    ["steps.build.outputs.target == 'static'", "true"],
    ["vars.GAS_DEPLOYMENT_ID", "'unverified'"],
    ["pull-requests: write", "contents: write"],
    ["needs.verify.outputs.target == 'live'", "true"],
    ["run: node --test", "run: echo secrets.GOOGLE_CLIENT_SECRET"],
  ]) {
    const changed = workflow.replace(before, after);
    assert.notEqual(changed, workflow);
    assert.throws(() => checkWorkflow(changed));
  }
});

test("publishes only when the Pages source is GitHub Actions", async () => {
  const env = { GITHUB_REPOSITORY: "example/quiz", GITHUB_TOKEN: "sample" };
  const check = (status, source) => getPagesUrl(env, async (url, options) => {
    assert.equal(url, "https://api.github.com/repos/example/quiz/pages");
    assert.equal(options.headers.Authorization, "Bearer sample");
    assert.equal(options.redirect, "error");
    return { status, json: async () => ({ build_type: source, html_url: "https://example.org/quiz" }) };
  });
  assert.equal(await check(200, "workflow"), "https://example.org/quiz/");
  assert.equal(await check(200, "legacy"), "");
  assert.equal(await check(404), "");
  await assert.rejects(getPagesUrl({ ...env, HAS_PAGES: "true" }, async () => ({ status: 404 })), /HTTP 404/);
  for (const status of [401, 403, 429, 500]) await assert.rejects(check(status, "workflow"), /HTTP/);
  for (const source of [undefined, "other"]) await assert.rejects(check(200, source), /Unknown/);
  await assert.rejects(getPagesUrl({}, () => assert.fail()), /credentials/);
  await assert.rejects(getPagesUrl(env, async () => { throw new Error("offline"); }), /offline/);
});

test("blocks package manifests, additional workflows, private files and external modules", () => {
  for (const name of ["package.json", "js/package-lock.json", "node_modules/a/index.js",
    "private/apps-script.js", "dist/site.js", "auth/.env.local", ".github/workflows/other.yaml"]) {
    assert.throws(() => checkPath(name));
  }
  const script = "tools/example.cjs";
  checkSource(script, "require" + "('node:fs')");
  for (const code of ["require" + "('example')", "require" + "(name)", "im" + "port('example')",
    "im" + "port { foo } from 'example'", "ex" + "port * from 'example'"]) {
    assert.throws(() => checkSource(script, code), /module reference/);
  }
});

test("rejects scoring data and credentials without printing their contents", () => {
  const settings = { title: "Q", lead: "", deadline: "", quizId: "sample", hasQr: false, APPS_SCRIPT_ENDPOINT: "" };
  const question = { text: "Q", choices: ["A", "B"] };
  const render = () => "window.WeddingSettings = " + JSON.stringify(settings) +
    ";\nwindow.WeddingQuestions = " + JSON.stringify([question]) + ";";
  checkContent(render());
  settings.APPS_SCRIPT_ENDPOINT = "https://example.org/";
  assert.throws(() => checkContent(render()), /endpoint/);
  settings.APPS_SCRIPT_ENDPOINT = "";
  question.correctIndex = 1;
  assert.throws(() => checkContent(render()), /fields/);
  const value = "ghp_" + "x".repeat(36);
  assert.throws(() => checkAsset("index.html", Buffer.from(value)),
    error => /credential/.test(error.message) && !error.message.includes(value));
});

test("rejects image metadata, external resources and unexpected network references", () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
  checkAsset("img/qr.png", png);
  for (const type of ["eXIf", "iTXt", "tEXt", "zTXt"]) {
    const chunk = Buffer.alloc(12);
    chunk.write(type, 4);
    const changed = Buffer.concat([png.subarray(0, -12), chunk, png.subarray(-12)]);
    for (const name of ["img/qr.png", "apple-touch-icon.png", "og-image.png"]) {
      assert.throws(() => checkAsset(name, changed), /metadata/);
    }
  }
  assert.throws(() => checkAsset("img/qr.png", Buffer.concat([png, Buffer.of(0)])), /after PNG/);
  assert.throws(() => checkAsset("bouquet.svg", Buffer.from("<svg><metadata/></svg>")), /metadata/);
  assert.throws(() => checkAsset("styles.css", Buffer.from("@import 'external.css'")), /CSS/);
  assert.throws(() => checkAsset("js/foo.js", Buffer.from("fetch('https://example.org')")), /network/);
});

test("requires a safe public base URL for Pages metadata", () => {
  const { siteUrl } = require("../tools/sharing.cjs");
  assert.equal(siteUrl("https://quiz.example.org/"), "https://quiz.example.org/");
  for (const value of [undefined, "", "//example.org", "https://user@example.org/",
    "https://example.org/?private=1", "https://example.org/#fragment", 'https://example.org/"',
    "https://example.org/\nother=value"]) {
    assert.throws(() => siteUrl(value));
  }
});
