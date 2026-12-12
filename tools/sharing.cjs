// Pages API と手動ビルドで同じ形式の公開 URL を使う。サイトはサブディレクトリにも置ける。
function siteUrl(value) {
  if (typeof value !== "string" || !/^https:\/\/[a-z0-9.-]+(?:\/[a-z0-9._~/-]*)?$/i.test(value)) {
    throw new Error("Expected an HTTPS site URL without credentials, query or fragment.");
  }
  return new URL(value.endsWith("/") ? value : value + "/").href;
}

function escapeHtml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function renderMetadata(name, title, baseUrl) {
  const invite = name === "quiz-invite.html";
  const label = escapeHtml(invite ? title + "へのご案内" : title);
  const tags = [
    `<title>${label}</title>`,
    `<meta property="og:title" content="${label}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:description" content="新郎新婦にまつわるクイズです。スマートフォンからご参加ください。" />',
  ];
  // 公開先が未定のときは、別のサイトを参照する URL を埋め込まない。
  if (baseUrl) {
    const site = siteUrl(baseUrl);
    tags.push(
      `<meta property="og:url" content="${invite ? site + name : site}" />`,
      `<meta property="og:image" content="${site}og-image.png" />`,
      '<meta property="og:image:width" content="1200" />',
      '<meta property="og:image:height" content="630" />',
      '<meta property="og:image:alt" content="ふたつの指輪をあしらった封蝋と花で飾った招待状" />',
      '<meta name="twitter:card" content="summary_large_image" />',
    );
  }
  return tags.join("\n    ");
}

module.exports = { siteUrl, renderMetadata };
