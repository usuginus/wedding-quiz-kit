const test = require("node:test");
const assert = require("node:assert/strict");
const { deploy } = require("../tools/deploy-gas.cjs");

const env = {
  GAS_SCRIPT_ID: "project", GAS_DEPLOYMENT_ID: "deployment",
  GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "secret", GOOGLE_REFRESH_TOKEN: "refresh",
};
const old = "// 非公開・自動生成。正解は custom-content.js で編集してください。\n" +
  'const EMBEDDED_RULES = {"quizId":"test","questions":[[2,0]]};';
const next = old.replace("[2,0]", "[2,1]");

function google() {
  const manifest = { type: "JSON", name: "appsscript", source: '{"runtimeVersion":"V8"}' };
  const code = { type: "SERVER_JS", name: "コード", source: old };
  const live = { files: [manifest, code] };
  const state = {
    writes: [], head: structuredClone(live), versions: new Map([[1, live]]),
    config: { scriptId: "project", versionNumber: 1, manifestFileName: "appsscript", description: "keep" },
  };
  state.request = async (url, options) => {
    assert.equal(options.redirect, "error");
    const response = body => ({ ok: true, json: async () => structuredClone(body) });
    if (url === "https://oauth2.googleapis.com/token") {
      assert.equal(options.body.get("refresh_token"), "refresh");
      return response({ access_token: "access" });
    }
    assert.equal(options.headers.Authorization, "Bearer access");
    const base = "https://script.googleapis.com/v1/projects/project/";
    assert.ok(url.startsWith(base));
    const route = url.slice(base.length);
    const method = options.method;
    if (method !== "GET") state.writes.push([method, route]);
    if (route === "deployments/deployment") {
      if (method === "PUT") state.config = JSON.parse(options.body).deploymentConfig;
      return response({ deploymentId: "deployment", deploymentConfig: state.config,
        entryPoints: [{ entryPointType: "WEB_APP" }] });
    }
    if (route === "content") {
      if (method === "PUT") state.head = JSON.parse(options.body);
      return response(state.head);
    }
    if (route.startsWith("content?versionNumber=")) {
      return response(state.versions.get(Number(route.split("=")[1])));
    }
    if (route === "versions" && method === "POST") {
      const snapshot = structuredClone(state.head);
      if (state.race) snapshot.files[1].source += "\n// 別の編集者";
      state.versions.set(2, snapshot);
      return response({ versionNumber: 2 });
    }
    throw new Error("Unexpected request");
  };
  return state;
}

test("verifies the saved version, preserves the deployment, and skips unchanged builds", async () => {
  const googleApi = google();
  const config = { ...googleApi.config, versionNumber: 2 };
  await deploy(env, next, googleApi.request);
  assert.deepEqual(googleApi.config, config);
  assert.deepEqual(googleApi.head.files[0], googleApi.versions.get(1).files[0]);
  assert.deepEqual(googleApi.head.files[1], { name: "コード", type: "SERVER_JS", source: next });
  await deploy(env, next, googleApi.request);
  assert.deepEqual(googleApi.writes, [
    ["PUT", "content"], ["POST", "versions"], ["PUT", "deployments/deployment"],
  ]);
});

test("aborts before writing to an unexpected project or overwriting unpublished edits", async () => {
  for (const change of [
    state => state.head.files.push({ name: "other" }),
    state => state.head.files[1].source = "function anotherApp(){}",
    state => state.config.scriptId = "different",
    state => state.head.files[0].source = "{}",
    state => state.head.files[1].source += "\n// 未公開の変更",
  ]) {
    const state = google();
    change(state);
    await assert.rejects(deploy(env, next, state.request));
    assert.deepEqual(state.writes, []);
  }
});

test("reuses staged changes and blocks deployment after a concurrent edit", async () => {
  const state = google();
  state.head.files[1].source = next;
  state.race = true;
  await assert.rejects(deploy(env, next, state.request), /Could not verify the new Apps Script version/);
  assert.deepEqual(state.writes, [["POST", "versions"]]);
  assert.equal(state.config.versionNumber, 1);
});

test("requires credentials and keeps upstream error details out of logs", async () => {
  await assert.rejects(deploy({}, next, google().request), /GAS_SCRIPT_ID/);
  await assert.rejects(deploy(env, next, async () => { throw new Error("sensitive"); }),
    error => /OAuth/.test(error.message) && !error.message.includes("sensitive"));
});
