// 初期設定済みの専用ウェブアプリだけを更新する。認証情報はファイルに保存しない。
const fs = require("node:fs");
const path = require("node:path");
const { isDeepStrictEqual } = require("node:util");

const banner = "// 非公開・自動生成。正解は custom-content.js で編集してください。";
const normalize = (text) => text.replace(/\r\n/g, "\n").trim();

function check(condition, message) {
  if (!condition) throw new Error(message);
}

// updateContent は全ファイルを置換する。別のファイルがあれば停止し、既存のマニフェストは保持する。
function project(content) {
  const files = content?.files;
  check(Array.isArray(files) && files.length === 2, "専用プロジェクトのファイル数を確認してください。");
  const manifest = files.find(f => f.type === "JSON" && f.name === "appsscript");
  const script = files.find(f => f.type === "SERVER_JS");
  check(manifest?.source && script?.name && normalize(script.source).startsWith(banner),
    "初回は生成版で setup とウェブアプリのデプロイを完了してください。");
  return { name: script.name, source: normalize(script.source), manifest: manifest.source };
}

function sameProject(a, b) {
  return a.name === b.name && a.source === b.source &&
    isDeepStrictEqual(JSON.parse(a.manifest), JSON.parse(b.manifest));
}

async function deploy(env, source, request = fetch) {
  const { GAS_SCRIPT_ID: id, GAS_DEPLOYMENT_ID: deployment } = env;
  for (const name of ["GAS_SCRIPT_ID", "GAS_DEPLOYMENT_ID", "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"]) {
    check(env[name]?.trim(), name + " が未設定です。");
  }
  check([id, deployment].every(value => /^[A-Za-z0-9_-]+$/.test(value)), "スクリプトIDとデプロイIDの形式を確認してください。");
  const target = normalize(source);
  check(target.startsWith(banner) && target.includes("const EMBEDDED_RULES = {"),
    "正解表入りのスクリプトが必要です。");

  // 応答本文、認証トークン、スクリプトの内容はログに出さない。
  async function json(label, url, options) {
    try {
      const response = await request(url, {
        ...options, redirect: "error", signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw new Error();
      return await response.json();
    } catch {
      throw new Error(label + "に失敗しました。Google の認証情報、権限、通信状況を確認して再実行してください。");
    }
  }
  const token = await json("Google 認証（OAuth）", "https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token", refresh_token: env.GOOGLE_REFRESH_TOKEN,
      client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
    }),
  });
  check(token?.access_token, "OAuth のアクセストークンを取得できませんでした。");
  const operations = {
    "GET content": "スクリプトの取得",
    "PUT content": "スクリプトの保存",
    "POST versions": "新しいバージョンの作成",
    "GET deployments": "デプロイ先の確認",
    "PUT deployments": "ウェブアプリの更新",
  };
  const api = (route, method = "GET", body) =>
    json(operations[method + " " + route.split(/[/?]/)[0]], "https://script.googleapis.com/v1/projects/" + id + "/" + route, {
      method,
      headers: { Authorization: "Bearer " + token.access_token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const route = "deployments/" + deployment;
  function webApp(data) {
    const config = data?.deploymentConfig;
    check(data?.deploymentId === deployment && config?.scriptId === id &&
      Number.isInteger(config.versionNumber) && config.versionNumber > 0 &&
      data.entryPoints?.some(entry => entry.entryPointType === "WEB_APP"),
      "指定先が既存のバージョン付きウェブアプリと一致しません。");
    return config;
  }

  const current = webApp(await api(route));
  const version = number => api("content?versionNumber=" + number).then(project);
  const live = await version(current.versionNumber);
  const head = project(await api("content"));
  const desired = { ...live, source: target };
  const alreadyStaged = sameProject(head, desired);
  check(alreadyStaged || sameProject(head, live), "GAS に未公開の変更があります。上書きを停止しました。");
  if (sameProject(live, desired)) return "集計用のスクリプトは最新です。";

  if (!alreadyStaged) {
    const result = await api("content", "PUT", { files: [
      { name: "appsscript", type: "JSON", source: head.manifest },
      { name: head.name, type: "SERVER_JS", source },
    ] });
    check(sameProject(project(result), desired), "GAS 保存内容の照合に失敗しました。");
  }
  const { versionNumber } = await api("versions", "POST", { description: "披露宴クイズの自動更新" });
  check(Number.isInteger(versionNumber) && versionNumber > current.versionNumber &&
    sameProject(await version(versionNumber), desired), "GAS バージョンの照合に失敗しました。");
  check(isDeepStrictEqual(webApp(await api(route)), current), "別のデプロイを検出しました。");
  const updated = webApp(await api(route, "PUT", {
    deploymentConfig: { ...current, versionNumber },
  }));
  check(updated.versionNumber === versionNumber, "GAS 更新を確認できませんでした。");
  return "集計用のスクリプトをバージョン " + versionNumber + " に更新しました。";
}

module.exports = { deploy };
if (require.main === module) {
  const file = path.join(__dirname, "../private/apps-script.js");
  check(fs.existsSync(file) && fs.realpathSync(file) === file,
    "主催者用のファイルを確認してください。node tools/release.cjs --apps-script で生成できます。");
  deploy(process.env, fs.readFileSync(file, "utf8")).then(console.log, error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
