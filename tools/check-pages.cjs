const { siteUrl } = require("./sharing.cjs");

// Pages が未設定の場合と、権限不足や通信障害で設定を確認できない場合を区別する。
async function getPagesUrl({ GITHUB_REPOSITORY, GITHUB_TOKEN, HAS_PAGES }, request = fetch) {
  if (!GITHUB_REPOSITORY || !GITHUB_TOKEN) throw new Error("Missing GitHub Actions credentials.");
  const response = await request("https://api.github.com/repos/" + GITHUB_REPOSITORY + "/pages", {
    headers: { Authorization: "Bearer " + GITHUB_TOKEN, Accept: "application/vnd.github+json" },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  // Pages 有効時の 404 は権限不足の可能性があるため、未設定として扱わない。
  if (response.status === 404 && HAS_PAGES !== "true") return "";
  if (response.status !== 200) throw new Error("GitHub Pages API returned HTTP " + response.status);
  const { build_type: source, html_url: url } = await response.json();
  if (source === "legacy") return "";
  if (source !== "workflow") throw new Error("Unknown GitHub Pages source.");
  return siteUrl(url);
}

if (require.main === module) {
  getPagesUrl(process.env).then(url => {
    if (!url) console.error("Skipping deployment. Check Settings > Pages > Source and select GitHub Actions to publish.");
    console.log("enabled=" + Boolean(url));
    if (url) console.log("url=" + url);
  }).catch(() => {
    console.error("Could not verify GitHub Pages settings. Check Pages read permissions and retry.");
    process.exitCode = 1;
  });
}

module.exports = { getPagesUrl };
