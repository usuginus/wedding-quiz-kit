const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const window = {
  WeddingSettings: { title: "ふたりのクイズ", quizId: "sample" },
  WeddingQuestions: [
    { text: "問題1", choices: ["A", "B"], correctIndex: 0 },
    { text: "問題2", choices: ["C", "D"], correctIndex: 1 },
  ],
};
const records = new Map();
const context = vm.createContext({
  window, URL, location: { href: "https://quiz.test/" },
  localStorage: {
    getItem: key => records.get(key),
    setItem: (key, value) => records.set(key, value),
    removeItem: key => records.delete(key),
  },
});
for (const file of ["config", "quiz", "progress"]) {
  vm.runInContext(readFileSync(join(__dirname, "../js/" + file + ".js"), "utf8"), context);
}
const { WeddingConfig: config, WeddingQuiz: quiz, WeddingProgress: storage } = window;
const start = () => quiz.start(config, "テーブル5", "demo");

test("画面と端末の保存データに採点情報を含めない", () => {
  const session = start();
  session.select(0);
  storage.save(session.progress);
  assert.doesNotMatch(JSON.stringify(config), /correctIndex/);
  assert.doesNotMatch(records.get(storage.key), /correctIndex/);
});

test("未回答のまま進めず、確認画面で修正後に一度だけ提出できる", () => {
  const session = start();
  session.select(2);
  session.next();
  assert.equal(session.progress.currentIndex, 0);
  session.select(0);
  session.next();
  session.edit(0);
  session.select(1);
  session.next();
  session.select(0);
  assert.equal(session.submit(), undefined);
  session.next();
  assert.ok(session.reviewing());
  assert.equal(session.submission(), undefined);
  session.edit(0);
  session.select(0);
  session.next();
  assert.ok(session.reviewing());
  const submitted = session.submit();
  assert.equal(submitted.answers, "0,0");
  assert.equal(submitted.submissionId, "demo");
  assert.ok(!("score" in submitted));
  assert.equal(session.submit(), undefined);
  session.edit(0);
  session.select(1);
  assert.equal(session.submission().answers, "0,0");
});

test("確認中も提出後も再開でき、壊れた回答や期限切れの記録は使わない", () => {
  const session = start();
  for (const choice of [1, 0]) {
    session.select(choice);
    session.next();
  }
  storage.save(session.progress);
  const review = quiz.resume(config, storage.load());
  assert.ok(review.reviewing());
  review.submit();
  review.progress.delivery = "sent";
  storage.save(review.progress);
  const restored = quiz.resume(config, storage.load());
  assert.equal(restored.progress.delivery, "sent");
  assert.equal(restored.submit(), undefined);
  assert.equal(restored.submission().submissionId, "demo");
  for (const invalid of [
    { submissionId: "" }, { answers: [null, 0] }, { answers: [2, 1] },
    { currentIndex: 1 }, { quizStartedAt: "2000-01-01T00:00:00Z" },
  ]) {
    storage.save({ ...review.progress, ...invalid });
    assert.equal(storage.load(), null);
  }
  storage.save(session.progress);
  storage.clearPreview();
  assert.equal(storage.load(), null);
});
