const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync, mkdirSync, mkdtempSync, cpSync, rmSync, writeFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const vm = require("node:vm");

const root = join(__dirname, "..");
const read = (name) => readFileSync(join(root, name), "utf8");

test("ブラウザーは同梱ファイルを使い、表示する文章を文字列として扱う", () => {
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
    assert.doesNotMatch(read(file), /@import|url\s*\(/i);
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
      name: "Table", quizId: "demo", submissionId: "sample-id", questionCount: 2,
      startedAt: "2026-01-01T00:00:00.000Z", completedAt: "2026-01-01T00:01:00.000Z",
      answers: "1,1", score: 2, percentage: 100, isPerfect: true, ...overrides,
    });
    return context.doPost({ postData: { contents } });
  };
  return { post, rows, lock, rules, sheet, context };
}

test("集計側で得点を再計算し、300行以上前の重複も検出する", () => {
  const { post, rows } = receiver();
  assert.equal(post().status, "ok");
  assert.deepEqual(Array.from(rows[0].slice(3, 7)), ["ー", 2, 1, 50]);
  for (let i = 0; i < 301; i++) rows.push([]);
  assert.equal(post().status, "ok");
  assert.equal(post({ answers: "1,0" }).status, "rejected");
  assert.equal(rows.length, 302);
});

test("回答や採点設定に誤りがある場合と締切後は記録しない", () => {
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

test("数式に見える名前を文字列で記録し、一時的な障害でもロックを解除する", () => {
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
  for (const name of ["LICENSE", "apps-script.js", "tools", "js", "styles.css", "index.html", "invite.css", "quiz-invite.html"]) {
    cpSync(join(root, name), join(dir, name), { recursive: true });
  }
  const run = (...args) => execFileSync(process.execPath, ["tools/release.cjs", ...args],
    { cwd: dir, encoding: "utf8", stdio: "pipe", env: { ...process.env, ...env } });
  return { dir, run };
}

test("生成版は初期設定を繰り返しても見出しを複製せず、内蔵の正解表で採点する", (t) => {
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
  assert.deepEqual(post(), { status: "ok", submissionId: "sample-id" });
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

test("設定ファイルの構文エラーは行番号を添えて日本語で知らせる", (t) => {
  const { dir, run } = publisher(t);
  writeFileSync(join(dir, "custom-content.js"), "window.WeddingSettings = {\n  quizId: ,\n};");
  assert.throws(run, /custom-content\.js の 2 行目.*引用符/);
});

test("公開前に送信先と集計用ファイルを照合し、正解はどの配布物にも含めない", (t) => {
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
  assert.throws(() => run("--pages"), /GAS_DEPLOYMENT_ID/);
  configure("https://script.google.com/macros/s/Other/exec", 0);
  assert.throws(() => run("--pages"), /GAS_DEPLOYMENT_ID/);
  const url = "https://script.google.com/macros/s/TestOnly/exec";
  configure(url, 0);
  assert.throws(() => run("--pages"), /見つかりません/);
  run("--apps-script");
  const site = run("--pages").trim();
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

test("案内用のPNGだけを任意で同梱し、別の写真は公開しない", (t) => {
  const { dir, run } = publisher(t);
  writeFileSync(join(dir, "custom-content.js"), `
    window.WeddingSettings = { title: "クイズ", quizId: "demo" };
    window.WeddingQuestions = [{ text: "質問", choices: ["あ", "い"], correctIndex: 0 }];
  `);
  mkdirSync(join(dir, "img"));
  writeFileSync(join(dir, "img", "other.jpg"), "非公開");
  const qr = join(dir, "img", "qr.png");
  writeFileSync(qr, "画像ではないファイル");
  assert.throws(run, /PNG形式/);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
  writeFileSync(qr, png);
  run();
  const site = join(dir, "dist", readdirSync(join(dir, "dist"))[0]);
  assert.deepEqual(readdirSync(join(site, "img")), ["qr.png"]);
  assert.deepEqual(readFileSync(join(site, "img", "qr.png")), png);
  assert.match(readFileSync(join(site, "custom-content.js"), "utf8"), /"hasQr":true/);
});

test("配布物から正解と写真を除外し、ファイルの改変を検知する", (t) => {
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
  assert.throws(run, /再デプロイ/);
  run("--apps-script");
  assert.equal(run(), run());
  const output = join(dir, "dist", readdirSync(join(dir, "dist"))[0]);
  const content = readFileSync(join(output, "custom-content.js"), "utf8");
  assert.doesNotMatch(content, /correctIndex|private|detail/);
  assert.doesNotMatch(readdirSync(output).join(" "), /apps-script|img|tests|tools|private/);
  const html = readFileSync(join(output, "index.html"), "utf8");
  const digest = createHash("sha384").update(content).digest("base64");
  assert.ok(html.includes('integrity="sha384-' + digest + '"'));
  writeFileSync(join(output, "custom-content.js"), "changed");
  assert.throws(run, /生成内容と一致しません/);
});
