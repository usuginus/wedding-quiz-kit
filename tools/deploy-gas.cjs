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
  check(Array.isArray(files) && files.length === 2, "Expected one script and one manifest in the Apps Script project.");
  const manifest = files.find(f => f.type === "JSON" && f.name === "appsscript");
  const script = files.find(f => f.type === "SERVER_JS");
  check(manifest?.source && script?.name && normalize(script.source).startsWith(banner),
    "Check the manifest and generated script. For the first deployment, run setup and deploy the web app manually.");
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
    check(env[name]?.trim(), name + " is required.");
  }
  check([id, deployment].every(value => /^[A-Za-z0-9_-]+$/.test(value)), "Invalid GAS_SCRIPT_ID or GAS_DEPLOYMENT_ID.");
  const target = normalize(source);
  check(target.startsWith(banner) && target.includes("const EMBEDDED_RULES = {"),
    "Expected the generated script with embedded scoring rules.");

  // 応答本文、認証トークン、スクリプトの内容はログに出さない。
  async function json(label, url, options) {
    try {
      const response = await request(url, {
        ...options, redirect: "error", signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw new Error();
      return await response.json();
    } catch {
      throw new Error(label + " failed. Check Google credentials, permissions, and network connectivity before retrying.");
    }
  }
  const token = await json("Google OAuth token exchange", "https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token", refresh_token: env.GOOGLE_REFRESH_TOKEN,
      client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
    }),
  });
  check(token?.access_token, "Google did not return an OAuth access token.");
  const operations = {
    "GET content": "Fetching the script",
    "PUT content": "Saving the script",
    "POST versions": "Creating a script version",
    "GET deployments": "Checking the deployment",
    "PUT deployments": "Updating the web app",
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
      "Expected a versioned web app deployment for the specified script and deployment IDs.");
    return config;
  }

  const current = webApp(await api(route));
  const version = number => api("content?versionNumber=" + number).then(project);
  const live = await version(current.versionNumber);
  const head = project(await api("content"));
  const desired = { ...live, source: target };
  const alreadyStaged = sameProject(head, desired);
  check(alreadyStaged || sameProject(head, live), "Refusing to overwrite unpublished changes in Apps Script.");
  if (sameProject(live, desired)) return "The scoring script is up to date.";

  if (!alreadyStaged) {
    const result = await api("content", "PUT", { files: [
      { name: "appsscript", type: "JSON", source: head.manifest },
      { name: head.name, type: "SERVER_JS", source },
    ] });
    check(sameProject(project(result), desired), "The saved Apps Script project does not match the expected content.");
  }
  const { versionNumber } = await api("versions", "POST", { description: "Automated Wedding Quiz Kit deployment" });
  check(Number.isInteger(versionNumber) && versionNumber > current.versionNumber &&
    sameProject(await version(versionNumber), desired), "Could not verify the new Apps Script version.");
  check(isDeepStrictEqual(webApp(await api(route)), current), "The deployment changed during the update.");
  const updated = webApp(await api(route, "PUT", {
    deploymentConfig: { ...current, versionNumber },
  }));
  check(updated.versionNumber === versionNumber, "Could not confirm the deployed Apps Script version.");
  return "Updated the scoring script to version " + versionNumber + ".";
}

module.exports = { deploy };
if (require.main === module) {
  const file = path.join(__dirname, "../private/apps-script.js");
  check(fs.existsSync(file) && fs.realpathSync(file) === file,
    "Expected private/apps-script.js. Run node tools/release.cjs --apps-script to generate it.");
  deploy(process.env, fs.readFileSync(file, "utf8")).then(console.log, error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
