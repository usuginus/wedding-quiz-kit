const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, realpathSync, readdirSync, mkdirSync, mkdtempSync, cpSync, rmSync, writeFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const vm = require("node:vm");

const root = join(__dirname, "..");
const read = (name) => readFileSync(join(root, name), "utf8");

test("loads local assets and renders content as plain text", () => {
  for (const file of ["index.html", "quiz-invite.html"]) {
    const html = read(file);
    assert.match(html, /default-src 'none'/);
    assert.match(html, /form-action 'none'/);
    assert.match(html, /name="referrer" content="no-referrer"/);
    for (const [, src] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      assert.match(src, /^[\w./-]+$/);
      assert.ok(read(src));
    }
  }
  for (const file of readdirSync(join(root, "js"))) {
    assert.doesNotMatch(read("js/" + file), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(/);
  }
  for (const file of ["styles.css", "invite.css"]) {
    const css = read(file).replace('url("fonts/great-vibes-latin.woff2")', "");
    assert.doesNotMatch(css, /@import|url\s*\(/i);
  }
});

function receiver(script) {
  const rows = [];
  const rules = { quizId: "demo", questions: [[3, 1], [2, 0]] };
  const sheet = {
    getLastRow: () => rows.length,
    appendRow(row) {
      rows.push(row.map((value) => typeof value === "string" ? value.replace(/^'/, "") : value));
    },
    getRange(first, column, count) {
      return {
        getValue: () => rows[first - 1][column - 1],
        createTextFinder(id) {
          assert.equal(first, 1);
          assert.equal(column, 9);
          assert.equal(count, rows.length);
          return {
            matchEntireCell() { return this; },
            matchCase() { return this; },
            useRegularExpression() { return this; },
            findNext() {
              const index = rows.findIndex((row) => row[8] === id);
              return index < 0 ? null : { getRow: () => index + 1 };
            },
          };
        },
      };
    },
  };
  const lock = { busy: false, tryLock() { return !this.busy; }, releaseLock() {} };
  const context = {
    LockService: { getScriptLock: () => lock },
    SpreadsheetApp: { openById: () => ({ getSheetByName: key => key === "集計結果" ? sheet : null }), flush() {} },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key) => key === "SPREADSHEET_ID" ? "sheet" : null,
      }),
    },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text) => ({ setMimeType: () => JSON.parse(text) }),
    },
  };
  context.testRules = rules;
  vm.runInNewContext(script || read("apps-script.js").replace("const EMBEDDED_RULES = null;", "const EMBEDDED_RULES = testRules;"), context);
  const post = (overrides = {}) => {
    const contents = JSON.stringify({
      name: "Sample", quizId: "demo", submissionId: "sample-id", questionCount: 2,
      startedAt: "2026-01-01T00:00:00.000Z", completedAt: "2026-01-01T00:01:00.000Z",
      answers: "1,1", score: 2, percentage: 100, isPerfect: true, ...overrides,
    });
    return context.doPost({ postData: { contents } });
  };
  return { post, rows, lock, rules, sheet, context };
}

test("recalculates scores and detects duplicates more than 300 rows back", () => {
  const { post, rows } = receiver();
  assert.equal(post().status, "ok");
  assert.deepEqual(Array.from(rows[0].slice(3, 7)), ["ー", 2, 1, 50]);
  for (let i = 0; i < 301; i++) rows.push([]);
  assert.equal(post().status, "ok");
  assert.equal(post({ answers: "1,0" }).status, "rejected");
  assert.equal(rows.length, 302);
});

test("rejects invalid answers, invalid scoring rules, and late submissions", () => {
  const { post, rows, rules, context } = receiver();
  for (const invalid of [
    { quizId: "other" }, { submissionId: "" }, { answers: "1,2" },
    { answers: "0,1,2" }, { name: " " }, { name: "x".repeat(5000) },
    { startedAt: "bad date" }, { completedAt: "2025-12-31T23:00:00.000Z" },
  ]) assert.equal(post(invalid).status, "rejected");
  assert.equal(context.doPost({ postData: { contents: "{" } }).status, "rejected");
  rules.closesAt = "2000-01-01T00:00:00Z";
  assert.equal(post().status, "rejected");
  rules.questions = [];
  assert.equal(post().status, "error");
  assert.equal(rows.length, 0);
});

test("stores formula-like names as text and releases the lock after transient errors", () => {
  const { context, sheet, lock, post } = receiver();
  for (const value of ["=test", "+test", "-test", "@test", "＝test"]) {
    assert.equal(context.sheetText(value), "'" + value);
  }
  lock.busy = true;
  assert.equal(post().status, "error");
  lock.busy = false;
  let released = false;
  lock.releaseLock = () => { released = true; };
  sheet.appendRow = () => { throw new Error("private sheet detail"); };
  const failure = post();
  assert.equal(failure.status, "error");
  assert.doesNotMatch(JSON.stringify(failure), /private sheet/);
  assert.ok(released);
});

function publisher(t, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), "quiz-release-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ["LICENSE", "apps-script.js", "tools", "js", "fonts", "bouquet.svg", "styles.css",
    "index.html", "invite.css", "quiz-invite.html", "favicon.svg", "apple-touch-icon.png", "og-image.png"]) {
    cpSync(join(root, name), join(dir, name), { recursive: true });
  }
  const run = (...args) => execFileSync(process.execPath, ["tools/release.cjs", ...args],
    { cwd: dir, encoding: "utf8", stdio: "pipe", env: { ...process.env, ...env } });
  return { dir, run };
}

test("creates headers only once and scores with the embedded answer key", (t) => {
  const { dir, run } = publisher(t);
  const source = join(dir, "custom-content.js");
  const target = join(dir, "private", "apps-script.js");
  const configure = (answer, maxRows = 2) => writeFileSync(source, `
    window.WeddingSettings = { title: "クイズ", quizId: "demo", maxRows: ${maxRows} };
    window.WeddingQuestions = [
      { text: "First", choices: ["A", "B"], correctIndex: ${answer} },
      { text: "Second", choices: ["A", "B"], correctIndex: 1 }
    ];`);
  configure(0);
  assert.doesNotMatch(run("--apps-script"), /questions|EMBEDDED_RULES/);
  const script = readFileSync(target, "utf8");
  assert.doesNotMatch(script, /First|Second/);
  const { context, sheet, rows, post } = receiver(script);
  const properties = new Map();
  context.PropertiesService.getScriptProperties = () => ({
    getProperty: key => properties.get(key),
    setProperty: (key, value) => properties.set(key, value),
  });
  let created = false;
  context.SpreadsheetApp.getActiveSpreadsheet = () => ({
    getId: () => "sample-sheet",
    getSheetByName: key => created && key === "集計結果" ? sheet : null,
    insertSheet(name) {
      assert.equal(name, "集計結果");
      assert.equal(created, false);
      created = true;
      return sheet;
    },
  });
  assert.equal(post().status, "error");
  context.setup();
  context.setup();
  assert.deepEqual([...properties], [["SPREADSHEET_ID", "sample-sheet"]]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].length, 11);
  assert.equal(rows[0][1], "名前");
  assert.deepEqual(post(), { status: "ok", submissionId: "sample-id" });
  assert.equal(rows[1][1], "Sample");
  assert.equal(rows[1][3], "ー");
  assert.equal(rows[1][5], 1);
  assert.equal(post().status, "ok");
  assert.equal(post({ submissionId: "other" }).status, "rejected");
  assert.equal(rows.length, 2);
  properties.set("SPREADSHEET_ID", "different");
  assert.throws(() => context.setup(), /SPREADSHEET_ID/);
  configure(1);
  run("--apps-script");
  const updated = receiver(readFileSync(target, "utf8"));
  assert.equal(updated.post().status, "ok");
  assert.equal(updated.rows[0][3], "満点");
  assert.equal(updated.rows[0][5], 2);
  configure(1, 0);
  assert.throws(() => run("--apps-script"), /maxRows/);
  assert.equal(readFileSync(join(dir, "apps-script.js"), "utf8"), read("apps-script.js"));
});

test("reports configuration syntax errors in Japanese with the line number", (t) => {
  const { dir, run } = publisher(t);
  writeFileSync(join(dir, "custom-content.js"), "window.WeddingSettings = {\n  quizId: ,\n};");
  assert.throws(run, /custom-content\.js の2行目.*引用符/);
});

test("checks the endpoint and scoring script and keeps answers out of public builds", (t) => {
  const { dir, run } = publisher(t, { GAS_DEPLOYMENT_ID: "TestOnly" });
  const configure = (url, answer) => writeFileSync(join(dir, "custom-content.js"), `
    window.WeddingSettings = { title: "クイズ", quizId: "demo", APPS_SCRIPT_ENDPOINT: "${url}" };
    window.WeddingQuestions = [{ text: "Q", choices: ["A", "B"], correctIndex: ${answer} }];
  `);
  for (const answer of [-1, 2, "undefined", "true"]) {
    configure("", answer);
    assert.throws(run, /第1問/);
  }
  configure("", 0);
  run();
  const build = () => execFileSync(process.execPath, ["tools/check-site.cjs"], { cwd: dir, encoding: "utf8" });
  assert.match(build(), /^site=dist\/[a-f0-9]{64}\ntarget=static\n$/);
  assert.throws(() => run("--pages"), /GAS_DEPLOYMENT_ID/);
  configure("https://script.google.com/macros/s/Other/exec", 0);
  assert.throws(() => run("--pages"), /GAS_DEPLOYMENT_ID/);
  const url = "https://script.google.com/macros/s/TestOnly/exec";
  configure(url, 0);
  assert.throws(() => run("--pages"), /File not found: private\/apps-script\.js/);
  run("--apps-script");
  const site = run("--pages").trim();
  assert.equal(build(), "site=" + site + "\ntarget=live\n");
  assert.match(site, /^dist\/[a-f0-9]{64}$/);
  configure(url, 1);
  run("--apps-script");
  assert.equal(run("--pages").trim(), site);
  for (const hash of readdirSync(join(dir, "dist"))) {
    const folder = join(dir, "dist", hash);
    for (const file of readdirSync(folder, { recursive: true })) {
      if (/\.(js|html)$/.test(file)) {
        assert.doesNotMatch(readFileSync(join(folder, file), "utf8"), /correctIndex|EMBEDDED_RULES|isPerfect/);
      }
    }
  }
});

test("includes only the optional QR code and excludes other images", (t) => {
  const { dir, run } = publisher(t);
  writeFileSync(join(dir, "custom-content.js"), `
    window.WeddingSettings = { title: "クイズ", quizId: "demo" };
    window.WeddingQuestions = [{ text: "質問", choices: ["あ", "い"], correctIndex: 0 }];
  `);
  mkdirSync(join(dir, "img"));
  writeFileSync(join(dir, "img", "other.jpg"), "非公開");
  const qr = join(dir, "img", "qr.png");
  writeFileSync(qr, "画像ではないファイル");
  assert.throws(run, /Expected a PNG file/);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
  writeFileSync(qr, png);
  run();
  const site = join(dir, "dist", readdirSync(join(dir, "dist"))[0]);
  assert.deepEqual(readdirSync(join(site, "img")), ["qr.png"]);
  assert.deepEqual(readFileSync(join(site, "img", "qr.png")), png);
  assert.match(readFileSync(join(site, "custom-content.js"), "utf8"), /"hasQr":true/);
});

test("excludes answers and photos and detects tampered files", (t) => {
  const { dir, run } = publisher(t);
  writeFileSync(join(dir, "custom-content.js"), `
    window.WeddingSettings = { title: "クイズ", quizId: "demo",
      APPS_SCRIPT_ENDPOINT: "https://script.google.com/macros/s/TestOnly/exec" };
    window.WeddingQuestions = [{ text: "Question", choices: ["A", "B"],
      correctIndex: 0, detail: "private", detailImage: "img/private.jpg" }];
  `);
  run("--apps-script");
  const source = join(dir, "custom-content.js");
  writeFileSync(source, readFileSync(source, "utf8").replace("correctIndex: 0", "correctIndex: 1"));
  assert.throws(run, /scoring script is out of date/);
  run("--apps-script");
  assert.equal(run(), run());
  const output = join(dir, "dist", readdirSync(join(dir, "dist"))[0]);
  const content = readFileSync(join(output, "custom-content.js"), "utf8");
  assert.doesNotMatch(content, /correctIndex|private|detail/);
  assert.doesNotMatch(readdirSync(output).join(" "), /apps-script|img|tests|tools|private/);
  const html = readFileSync(join(output, "index.html"), "utf8");
  assert.match(html, /font-src 'self'; img-src 'self';/);
  for (const file of ["bouquet.svg", "fonts/OFL.txt", "fonts/great-vibes-latin.woff2"]) {
    assert.deepEqual(readFileSync(join(output, file)), readFileSync(join(root, file)));
  }
  const digest = createHash("sha384").update(content).digest("base64");
  assert.ok(html.includes('integrity="sha384-' + digest + '"'));
  writeFileSync(join(output, "custom-content.js"), "changed");
  assert.throws(run, /does not match the generated content/);
});

const templateQuiz = `
  window.WeddingSettings = { title: "Q", quizId: "sample" };
  window.WeddingQuestions = [{ text: "Q", choices: ["A", "B"], correctIndex: 0 }];
`;

test("renders explicit SRI placeholders on both pages regardless of tag case", (t) => {
  const { dir, run } = publisher(t);
  writeFileSync(join(dir, "custom-content.js"), templateQuiz);
  const pages = [["index.html", 7], ["quiz-invite.html", 4]];
  for (const [name] of pages) {
    const template = read(name).replaceAll("<script ", "<SCRIPT ").replaceAll("</script>", "</SCRIPT>")
      .replaceAll("<link ", "<LiNk ");
    assert.ok(!template.includes(" integrity="));
    writeFileSync(join(dir, name), template);
  }
  run();
  const site = join(realpathSync(dir), "dist", readdirSync(join(dir, "dist"))[0]);
  for (const [name, count] of pages) {
    const html = readFileSync(join(site, name), "utf8");
    assert.doesNotMatch(html, /data-sri/i);
    assert.equal(html.split(' integrity="sha384-').length - 1, count);
  }
  require("../tools/check-site.cjs").checkSite(site);
});

test("stops the build on missing, duplicate or unlisted SRI references", (t) => {
  const { dir, run } = publisher(t);
  writeFileSync(join(dir, "custom-content.js"), templateQuiz);
  const marker = 'src="js/app.js" data-sri>';
  const source = read("index.html");
  for (const [replacement, expected] of [
    ['src="js/app.js">', /Missing SRI placeholder/],
    ['src="js/quiz.js" data-sri>', /Missing SRI placeholder/],
    ['integrity="stale" ' + marker, /Invalid SRI/],
    [marker + '</script><script ' + marker, /duplicate SRI placeholder/],
    [marker + '</script><script src="other.js" data-sri>', /Unexpected or duplicate SRI/],
    [marker + '</script><script src="other.js">', /Unexpected resource/],
    [marker + '</script><script src="js/app.js">', /Invalid SRI/],
  ]) {
    writeFileSync(join(dir, "index.html"), source.replace(marker, replacement));
    assert.throws(run, expected);
  }
});

test("checks the actual Pages directory before upload and rejects modified resources", (t) => {
  const { checkSite } = require("../tools/check-site.cjs");
  const { dir, run } = publisher(t, { GAS_DEPLOYMENT_ID: "TestOnly" });
  writeFileSync(join(dir, "custom-content.js"), `
    window.WeddingSettings = { title: "Q", quizId: "sample",
      APPS_SCRIPT_ENDPOINT: "https://script.google.com/macros/s/TestOnly/exec" };
    window.WeddingQuestions = [{ text: "Q", choices: ["A", "B"], correctIndex: 0 }];
  `);
  run("--apps-script");
  const site = join(realpathSync(dir), run("--pages").trim());
  assert.equal(checkSite(site), "live");
  assert.throws(() => checkSite(site, { demo: true }), /public demo/);
  assert.throws(() => checkSite(site, { pagesOnly: true }), /empty APPS_SCRIPT_ENDPOINT/);
  const index = join(site, "index.html");
  const html = readFileSync(index, "utf8");
  for (const [from, to, message] of [
    ["default-src 'none'", "default-src *", /Content Security Policy/],
    ["integrity=", "data-integrity=", /SRI/],
    ['src="js/app.js"', 'src="https://example.org/app.js"', /resource/],
    ["<title>", "<title>changed", /changed after build/],
  ]) {
    writeFileSync(index, html.replace(from, to));
    assert.throws(() => checkSite(site), message);
  }
  writeFileSync(index, html);
  writeFileSync(join(site, ".env"), "private");
  assert.throws(() => checkSite(site), /Unexpected public file/);
});

test("fails when the private script depends on the build directory", (t) => {
  const { dir } = publisher(t);
  writeFileSync(join(dir, "custom-content.js"), `
    window.WeddingSettings = { title: "Q", quizId: "sample" };
    window.WeddingQuestions = [{ text: "Q", choices: ["A", "B"], correctIndex: 0 }];
  `);
  const file = join(dir, "tools/release.cjs");
  writeFileSync(file, read("tools/release.cjs").replace("const script = receiverSource(rules);",
    'const script = receiverSource(rules) + "\\n// " + root;'));
  assert.throws(() => execFileSync(process.execPath, ["tools/check-site.cjs"],
    { cwd: dir, stdio: "pipe" }), /Builds are not reproducible/);
});

test("only accepts a demo with no endpoint, QR code or outbound connections", (t) => {
  const { dir, run } = publisher(t);
  writeFileSync(join(dir, "custom-content.js"), `
    window.WeddingSettings = { title: "Q", quizId: "sample" };
    window.WeddingQuestions = [{ text: "Q", choices: ["A", "B"], correctIndex: 0 }];
  `);
  const check = (site, flag = "--demo") => execFileSync(process.execPath, ["tools/check-site.cjs", site, flag],
    { cwd: dir, stdio: "pipe" });
  run();
  const site = "dist/" + readdirSync(join(dir, "dist"))[0];
  check(site);
  assert.equal(require("../tools/check-site.cjs").checkSite(join(realpathSync(dir), site)), "static");
  assert.match(readFileSync(join(dir, site, "index.html"), "utf8"), /connect-src 'none';/);
  assert.throws(() => check("../private"), /Invalid site directory/);
  mkdirSync(join(dir, "img"));
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
  writeFileSync(join(dir, "img/qr.png"), png);
  run();
  const withQr = readdirSync(join(dir, "dist")).find(hash => "dist/" + hash !== site);
  assert.throws(() => check("dist/" + withQr), /public demo/);
  check("dist/" + withQr, "--pages-only");
});

test("builds escaped link previews and local icons for both pages under a project URL", (t) => {
  const base = "https://sample.github.io/my-quiz";
  const { dir, run } = publisher(t, { QUIZ_SITE_URL: base });
  const title = 'ふたりの "Quiz" & </title> $&';
  const escaped = 'ふたりの &quot;Quiz&quot; &amp; &lt;/title&gt; $&amp;';
  const settings = { title, quizId: "sample", lead: "Only shown in the quiz" };
  writeFileSync(join(dir, "custom-content.js"),
    "window.WeddingSettings = " + JSON.stringify(settings) + ";\n" +
    'window.WeddingQuestions = [{ text: "Question", choices: ["A", "B"], correctIndex: 0 }];');
  run();
  const site = join(dir, "dist", readdirSync(join(dir, "dist"))[0]);
  for (const [name, suffix, path] of [["index.html", "", ""], ["quiz-invite.html", "へのご案内", "quiz-invite.html"]]) {
    const html = readFileSync(join(site, name), "utf8");
    assert.ok(html.includes("<title>" + escaped + suffix + "</title>"));
    assert.ok(html.includes('property="og:title" content="' + escaped + suffix + '"'));
    assert.ok(html.includes('property="og:url" content="' + base + "/" + path + '"'));
    assert.ok(html.includes('property="og:image" content="' + base + '/og-image.png"'));
    assert.match(html, /name="twitter:card" content="summary_large_image"/);
    assert.match(html, /rel="icon" [^>]*href="favicon.svg"/);
    assert.match(html, /rel="apple-touch-icon" [^>]*href="apple-touch-icon.png"/);
    assert.match(html, /name="theme-color" content="#823c4d"/);
    assert.doesNotMatch(html, /Only shown in the quiz|correctIndex/);
  }
  for (const [name, width, height] of [["og-image.png", 1200, 630], ["apple-touch-icon.png", 180, 180]]) {
    const data = readFileSync(join(site, name));
    assert.equal(data.readUInt32BE(16), width);
    assert.equal(data.readUInt32BE(20), height);
  }
});

test("keeps manual builds portable when the public URL is unknown", (t) => {
  const { dir, run } = publisher(t, { QUIZ_SITE_URL: "" });
  writeFileSync(join(dir, "custom-content.js"), templateQuiz);
  run();
  const site = join(dir, "dist", readdirSync(join(dir, "dist"))[0]);
  const html = readFileSync(join(site, "index.html"), "utf8");
  assert.match(html, /property="og:title" content="Q"/);
  assert.doesNotMatch(html, /og:url|og:image|twitter:card/);
});

test("does not exempt other resources from SRI via icon links", (t) => {
  const { dir, run } = publisher(t);
  writeFileSync(join(dir, "custom-content.js"), templateQuiz);
  for (const target of ['href="styles.css"', 'href="https://example.org/icon.svg"']) {
    writeFileSync(join(dir, "index.html"), read("index.html").replace('href="favicon.svg"', target));
    assert.throws(run, /Invalid SRI|External or inline resource/);
  }
});
