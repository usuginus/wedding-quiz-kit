(() => {
  const { title, deadline, error } = window.WeddingConfig;
  const link = document.getElementById("quiz-link");
  const destination = document.getElementById("destination");
  if (error) {
    link.hidden = true;
    destination.textContent = error;
    return;
  }
  document.title = title + "へのご案内";
  document.querySelector("h1").textContent = title;
  if (deadline) {
    const label = document.getElementById("deadline");
    label.textContent = deadline;
    label.hidden = false;
  }

  const preview = location.protocol === "file:";
  link.href = preview ? "index.html" : "./";
  destination.textContent = preview ? "公開後はここに参加用URLが表示されます。" : link.href;
  const invite = document.getElementById("instructions");
  invite.textContent = "テーブルの皆さまでご参加ください。";
  if (window.WeddingSettings.hasQr) {
    const image = document.getElementById("qr");
    image.onload = () => {
      image.hidden = false;
      invite.textContent = "QRコードを読み取り、テーブルの皆さまでご参加ください。";
    };
    image.src = "img/qr.png";
  }
})();
