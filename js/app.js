(() => {
  const byId = id => document.getElementById(id);
  const config = window.WeddingConfig;
  const services = window.WeddingServices;
  const storage = window.WeddingProgress;
  const notice = byId("quiz-unavailable");
  if (!config || !services || !storage || !window.WeddingQuiz || config.error) {
    notice.textContent = config?.error || "クイズを読み込めません。主催者にお知らせください。";
    return;
  }
  const { questions } = config;
  const input = byId("player-name");
  const choices = byId("choices-list");
  const next = byId("next-btn");
  const retry = byId("retry-btn");
  const messages = {
    sent: ["回答を受け付けました", "ご参加ありがとうございました。"],
    sending: ["回答を送信しています…", "この画面を開いたまま、しばらくお待ちください。"],
    pending: ["回答が届いたか確認できませんでした", "通信が復旧したときや、このページを開き直したときに自動で再送します。"],
    failed: ["回答を送信できませんでした", "画面を閉じずにもう一度お試しください。"],
    rejected: ["回答を受け付けられませんでした", "主催者にお問い合わせください。"],
    preview: ["回答が完了しました", "ご参加ありがとうございました。"],
  };
  let quiz;
  document.title = byId("hero-title").textContent = config.title;
  byId("hero-lead").textContent = config.lead;
  // 手元でのプレビューにだけ、集計先の設定方法を表示する。
  const showOrganizerNotice = !config.APPS_SCRIPT_ENDPOINT && location.protocol === "file:";
  byId("organizer-notice").hidden = !showOrganizerNotice;
  if (!services.enabled && !showOrganizerNotice) {
    byId("name-hint").textContent = "お名前と回答はこの端末にのみ保存されます。主催者には送信されません。";
  }
  byId("start-btn").disabled = false;
  notice.hidden = true;

  input.addEventListener("input", () => { byId("name-error").hidden = true; });
  byId("player-form").addEventListener("submit", event => {
    event.preventDefault();
    if (quiz) return;
    const name = input.value.trim();
    if (!name || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) {
      byId("name-error").hidden = false;
      input.focus();
      return;
    }
    quiz = window.WeddingQuiz.start(config, name, services.generateSubmissionId());
    saveAndRender();
  });

  byId("back-btn").onclick = () => edit(quiz.progress.currentIndex - 1);
  next.onclick = () => {
    quiz.next();
    saveAndRender();
  };
  byId("submit-btn").onclick = () => {
    const payload = quiz.submit();
    if (!payload) return;
    quiz.progress.delivery = services.enabled ? "sending" : "preview";
    saveAndRender();
    if (services.enabled) services.submitAnswers(payload);
  };
  retry.onclick = () => services.submitAnswers(quiz.submission());
  byId("restart-btn").onclick = () => {
    if (services.enabled) return;
    storage.clearPreview();
    location.reload();
  };

  window.addEventListener("wedding-quiz:submission", ({ detail }) => {
    if (!quiz?.progress.completedAt || detail.submissionId !== quiz.progress.submissionId) return;
    quiz.progress.delivery = detail.status;
    storage.save(quiz.progress);
    renderStatus();
  });
  window.addEventListener("storage", event => {
    if (event.key !== storage.key || !quiz) return;
    const other = storage.load();
    if (other?.completedAt && other.submissionId === quiz.progress.submissionId) {
      quiz = window.WeddingQuiz.resume(config, other);
      render();
    }
  });

  const saved = storage.load();
  if (saved) {
    quiz = window.WeddingQuiz.resume(config, saved);
    render();
    if (saved.completedAt && ["sending", "pending"].includes(saved.delivery)) {
      services.resumeSubmission(quiz.submission());
    }
  }

  function edit(index) {
    quiz.edit(index);
    saveAndRender();
  }

  function saveAndRender() {
    storage.save(quiz.progress);
    render();
  }

  function render() {
    const finished = Boolean(quiz.progress.completedAt);
    const card = byId(finished ? "result-card" : quiz.reviewing() ? "review-card" : "quiz-card");
    for (const section of document.querySelectorAll(".card")) section.hidden = section !== card;
    byId("hero-lead").hidden = true;
    if (finished && showOrganizerNotice) card.append(byId("organizer-notice"));
    if (finished) renderStatus();
    else if (quiz.reviewing()) renderReview();
    else renderQuestion();
    card.querySelector("h2").focus({ preventScroll: true });
    card.scrollIntoView({ block: "start" });
  }

  function renderQuestion() {
    const i = quiz.progress.currentIndex;
    const question = questions[i];
    byId("progress-index").textContent = "第" + (i + 1) + "問（全" + questions.length + "問）";
    byId("progress-bar").max = questions.length;
    byId("progress-bar").value = i + 1;
    byId("question-text").textContent = question.text;
    byId("back-btn").hidden = i === 0;
    choices.replaceChildren();
    question.choices.forEach((text, index) => {
      const button = document.createElement("button");
      button.className = "choice";
      button.textContent = text;
      button.onclick = () => {
        quiz.select(index);
        storage.save(quiz.progress);
        renderSelection();
      };
      choices.appendChild(button);
    });
    renderSelection();
  }

  function renderSelection() {
    const { currentIndex, answers } = quiz.progress;
    Array.from(choices.children).forEach((button, i) => {
      button.setAttribute("aria-pressed", String(i === answers[currentIndex]));
    });
    next.disabled = answers[currentIndex] === null;
    next.textContent = quiz.answered() || currentIndex === questions.length - 1 ? "回答を確認" : "次へ";
  }

  function renderReview() {
    const { answers, playerName } = quiz.progress;
    byId("review-name").textContent = "お名前　" + playerName;
    const list = byId("answer-review");
    list.replaceChildren();
    questions.forEach((question, i) => {
      const item = document.createElement("li");
      const label = document.createElement("strong");
      label.textContent = "第" + (i + 1) + "問　" + question.text;
      const change = document.createElement("button");
      change.textContent = "変更";
      change.setAttribute("aria-label", "第" + (i + 1) + "問の回答を変更");
      change.onclick = () => edit(i);
      item.append(label, question.choices[answers[i]], change);
      list.appendChild(item);
    });
  }

  function renderStatus() {
    const status = services.enabled ? quiz.progress.delivery : "preview";
    const [title, message] = messages[status] || messages.failed;
    byId("submission-status").textContent = title;
    byId("result-player").textContent = quiz.progress.playerName;
    byId("result-message").textContent = message;
    retry.hidden = status !== "pending" && status !== "failed";
    byId("restart-btn").hidden = services.enabled;
  }
})();
