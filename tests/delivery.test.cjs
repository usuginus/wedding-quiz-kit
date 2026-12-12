const test = require("node:test");
const assert = require("node:assert/strict");
const { webcrypto } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "../js/services.js"), "utf8");
const endpoint = "https://script.google.com/macros/s/TestOnly/exec";
const submission = {
  submissionId: "example",
  name: "Table",
  answers: "1",
  questionCount: 1,
  startedAt: new Date().toISOString(),
  completedAt: new Date().toISOString(),
};

function setup({ disabled = false, blocked = false } = {}) {
  const events = [];
  const requests = [];
  const records = Object.create(null);
  const localStorage = Object.create({
    setItem(key, value) {
      if (blocked) throw new Error("端末に保存できません");
      records[key] = value;
      this[key] = value;
    },
    getItem(key) { return records[key] ?? null; },
    removeItem(key) { delete records[key]; delete this[key]; },
  });
  const window = {
    WeddingConfig: {
      APPS_SCRIPT_ENDPOINT: disabled ? "" : endpoint,
      quizId: "event",
      questions: [{ choices: ["A", "B"] }],
    },
    crypto: webcrypto,
    dispatchEvent: (event) => events.push(event.detail.status),
    addEventListener() {},
  };
  let receipt = { status: "ok", submissionId: "example" };
  const context = {
    window, URL, localStorage, AbortController, location: { href: "https://example.org/" },
    document: { addEventListener() {} },
    CustomEvent: class { constructor(type, options) { this.detail = options.detail; } },
    setTimeout(callback, delay) {
      if (delay < 1500) queueMicrotask(callback);
    },
    clearTimeout() {},
    async fetch(url, options) {
      requests.push({ url, options });
      if (!receipt) throw new Error("通信できません");
      return { ok: true, json: async () => receipt };
    },
  };
  vm.runInNewContext(script, context);
  return {
    service: window.WeddingServices, records, localStorage, events, requests,
    respond(value) { receipt = value; },
  };
}

test("通信断時は回答を1件だけ保持し、送信項目を絞って提出IDが一致する受領応答を待つ", async () => {
  const { service, records, localStorage, requests, events, respond } = setup();
  respond(null);
  await service.submitAnswers({ ...submission, extra: "unused", score: 0 });
  assert.equal(requests.length, 3);
  assert.equal(events.at(-1), "pending");
  const [key] = Object.keys(records);
  const wire = JSON.parse(records[key]);
  assert.equal(wire.extra, undefined);
  assert.equal(wire.score, undefined);
  assert.equal(wire.answers, submission.answers);
  assert.ok(requests.every(({ url, options }) =>
    url === endpoint && options.credentials === "omit" && options.keepalive));
  const prefix = key.slice(0, -submission.submissionId.length);
  localStorage.setItem(prefix + "broken", "{");
  localStorage.setItem(prefix + "old", JSON.stringify({
    ...wire, submissionId: "old", startedAt: "2000-01-01", completedAt: "2000-01-02",
  }));
  localStorage.setItem("unrelated", "keep");
  respond({ status: "ok", submissionId: "other" });
  await service.flushQueue();
  assert.deepEqual(Object.keys(records), [key, "unrelated"]);
  assert.equal(events.at(-1), "pending");
  respond({ status: "ok", submissionId: "example" });
  await service.flushQueue();
  assert.deepEqual(Object.keys(records), ["unrelated"]);
  assert.equal(events.at(-1), "sent");
});

test("同時に再送しても処理は重複せず、受付を拒否された回答は再送しない", async () => {
  const { service, records, requests, events, respond } = setup();
  respond({ status: "rejected", submissionId: "example" });
  await Promise.all([
    service.submitAnswers(submission),
    service.flushQueue(),
    service.submitAnswers(submission),
  ]);
  assert.equal(requests.length, 1);
  assert.deepEqual(Object.keys(records), []);
  assert.equal(events.at(-1), "rejected");
});

test("端末に保存できないときも直接送信し、通信断による失敗を表示する", async () => {
  const { service, events, respond } = setup({ blocked: true });
  await service.submitAnswers(submission);
  assert.equal(events.at(-1), "sent");
  respond(null);
  await service.submitAnswers(submission);
  assert.equal(events.at(-1), "failed");
});

test("集計が無効なときは再開時も回答を送信せず再送待ちにも登録しない", async () => {
  const { service, records, requests } = setup({ disabled: true });
  await service.submitAnswers(submission);
  service.resumeSubmission(submission);
  await service.flushQueue();
  assert.equal(requests.length, 0);
  assert.deepEqual(Object.keys(records), []);
});
