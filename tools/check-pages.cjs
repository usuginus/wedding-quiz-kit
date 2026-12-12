// Pages が未設定の場合と、権限不足や通信障害で設定を確認できない場合を区別する。
async function pagesEnabled({ GITHUB_REPOSITORY, GITHUB_TOKEN, HAS_PAGES }, request = fetch) {
  if (!GITHUB_REPOSITORY || !GITHUB_TOKEN) throw new Error("Missing GitHub Actions credentials.");
  const response = await request("https://api.github.com/repos/" + GITHUB_REPOSITORY + "/pages", {
    headers: { Authorization: "Bearer " + GITHUB_TOKEN, Accept: "application/vnd.github+json" },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  // Pages 有効時の 404 は権限不足の可能性があるため、未設定として扱わない。
  if (response.status === 404 && HAS_PAGES !== "true") return false;
  if (response.status !== 200) throw new Error("GitHub Pages API returned HTTP " + response.status);
  const { build_type: source } = await response.json();
  if (source === "legacy") return false;
  if (source !== "workflow") throw new Error("Unknown GitHub Pages source.");
  return true;
}

if (require.main === module) {
  pagesEnabled(process.env).then(enabled => {
    if (!enabled) console.error("Skipping deployment. Check Settings > Pages > Source and select GitHub Actions to publish.");
    console.log("enabled=" + enabled);
  }).catch(() => {
    console.error("Could not verify GitHub Pages settings. Check Pages read permissions and retry.");
    process.exitCode = 1;
  });
}

module.exports = { pagesEnabled };
