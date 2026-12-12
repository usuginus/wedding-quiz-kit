/**
 * 主催者専用。非公開のスプレッドシートから Apps Script を開き、貼り付けて setup を実行。
 * 正解表の questions は各問の [選択肢数, 0始まりの正解番号]。
 * J列はサーバー受信時刻、K列はイベントID。
 */
const EMBEDDED_RULES = null;
const SHEET_NAME = "集計結果";
const ID_COLUMN = 9;
const MAX_BODY = 4096;

// 初回にスプレッドシートのエディタで実行する。回答の受信時には登録済みのIDを使う。
function setup() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (!book) throw new Error("集計するスプレッドシートから Apps Script を開いてください。");
  const props = PropertiesService.getScriptProperties();
  const existingId = props.getProperty("SPREADSHEET_ID");
  if (existingId && existingId !== book.getId()) {
    throw new Error("別のスプレッドシートが登録済みです。SPREADSHEET_ID を確認してください。");
  }
  if (!validRules(EMBEDDED_RULES)) {
    throw new Error("正解表を確認してください。生成した private/apps-script.js を貼り付けてください。");
  }
  const sheet = book.getSheetByName(SHEET_NAME) || book.insertSheet(SHEET_NAME);
  if (!sheet.getLastRow()) {
    sheet.appendRow(["完了時刻", "テーブル名", "開始時刻", "満点", "問題数", "得点", "正答率 (%)",
      "回答", "提出ID", "受信時刻", "イベントID"]);
    SpreadsheetApp.flush();
  }
  props.setProperty("SPREADSHEET_ID", book.getId());
}

function doPost(e) {
  const body = e?.postData?.contents;
  if (typeof body !== "string" || body.length > MAX_BODY || e.contentLength > MAX_BODY) {
    return jsonResponse({ status: "rejected" });
  }
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return jsonResponse({ status: "rejected" });
  }
  if (typeof data?.submissionId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(data.submissionId)) {
    return jsonResponse({ status: "rejected" });
  }
  const submissionId = data.submissionId;
  const reply = (status) => jsonResponse({ status, submissionId });
  if (!validSubmission(data)) return reply("rejected");
  let lock;
  let acquired = false;
  try {
    const props = PropertiesService.getScriptProperties();
    const rules = EMBEDDED_RULES;
    const spreadsheetId = props.getProperty("SPREADSHEET_ID");
    if (!spreadsheetId || !validRules(rules)) return reply("error");

    const answers = data.answers.split(",").map(Number);
    if (data.quizId !== rules.quizId || answers.length !== rules.questions.length ||
        answers.some((choice, i) => choice >= rules.questions[i][0])) {
      return reply("rejected");
    }
    const score = answers.filter((choice, i) => choice === rules.questions[i][1]).length;
    const receivedAt = new Date();

    lock = LockService.getScriptLock();
    acquired = lock.tryLock(10000);
    if (!acquired) return reply("error");
    const sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(SHEET_NAME);
    if (!sheet) return reply("error");

    const last = sheet.getLastRow();
    if (last > 0) {
      const prior = sheet.getRange(1, ID_COLUMN, last, 1)
        .createTextFinder(submissionId)
        .matchEntireCell(true)
        .matchCase(true)
        .useRegularExpression(false)
        .findNext();
      if (prior) {
        const previous = sheet.getRange(prior.getRow(), 8).getValue();
        return reply(String(previous).replace(/^'/, "") === data.answers ? "ok" : "rejected");
      }
    }
    // 受付済みの回答は、締切後の再送でも受信済みと伝える。
    if (rules.closesAt && receivedAt.getTime() > Date.parse(rules.closesAt)) return reply("rejected");
    if (rules.maxRows && last >= rules.maxRows) return reply("rejected");

    sheet.appendRow([
      new Date(data.completedAt),
      sheetText(data.name.trim()),
      data.startedAt,
      score === answers.length ? "満点" : "ー",
      answers.length,
      score,
      Math.round(100 * score / answers.length),
      "'" + data.answers,
      submissionId,
      receivedAt,
      sheetText(rules.quizId),
    ]);
    SpreadsheetApp.flush();
    return reply("ok");
  } catch {
    // シートの情報や例外の詳細は返さず、端末側で再送できるようにする。
    return reply("error");
  } finally {
    if (acquired) lock.releaseLock();
  }
}

function validSubmission(data) {
  if (!data || typeof data.name !== "string" || !data.name.trim() ||
      data.name.length > 40 || /[\u0000-\u001f\u007f]/.test(data.name)) return false;
  if (typeof data.answers !== "string" || !/^(0|[1-9]\d?)(,(0|[1-9]\d?)){0,99}$/.test(data.answers)) return false;
  if (data.questionCount !== data.answers.split(",").length) return false;
  const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
  if (typeof data.startedAt !== "string" || typeof data.completedAt !== "string" ||
      !iso.test(data.startedAt) || !iso.test(data.completedAt)) return false;
  return Date.parse(data.startedAt) <= Date.parse(data.completedAt);
}

function validRules(rules) {
  if (typeof rules?.quizId !== "string" || !rules.quizId.trim() || rules.quizId.length > 100) return false;
  if (rules.closesAt !== undefined && (typeof rules.closesAt !== "string" ||
      !Number.isFinite(Date.parse(rules.closesAt)))) return false;
  if (rules.maxRows !== undefined && (!Number.isInteger(rules.maxRows) || rules.maxRows < 1)) return false;
  return Array.isArray(rules.questions) && rules.questions.length > 0 &&
    rules.questions.length <= 100 && rules.questions.every((item) =>
      Array.isArray(item) && item.length === 2 && item.every(Number.isInteger) &&
      item[0] >= 2 && item[0] <= 100 && item[1] >= 0 && item[1] < item[0]);
}

function sheetText(value) {
  return /^[\s\u200b-\u200f\ufeff]*[=+@\-＝＋＠－]/.test(value) ? "'" + value : value;
}

function doGet() {
  return jsonResponse({ status: "ok" });
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
