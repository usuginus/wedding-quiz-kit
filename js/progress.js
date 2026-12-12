(() => {
  const { questions, quizId, APPS_SCRIPT_ENDPOINT, collectAnswers } = window.WeddingConfig;
  const directory = new URL(".", location.href).pathname;
  const key = "wedding-quiz:state:" + JSON.stringify([directory, quizId]);
  const version = JSON.stringify([collectAnswers ? APPS_SCRIPT_ENDPOINT : "", questions]);
  const resumeLimit = 24 * 60 * 60 * 1000;

  function validProgress(saved) {
    if (!saved || saved.version !== version) return false;
    if (typeof saved.playerName !== "string" || !saved.playerName.trim() ||
        saved.playerName.length > 40 || /[\u0000-\u001f\u007f]/.test(saved.playerName)) return false;
    if (typeof saved.submissionId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(saved.submissionId)) return false;

    const startedAt = Date.parse(saved.quizStartedAt);
    if (typeof saved.quizStartedAt !== "string" || !Number.isFinite(startedAt) ||
        startedAt > Date.now() + 300000 || Date.now() - startedAt >= resumeLimit) return false;
    if (saved.completedAt !== null && (typeof saved.completedAt !== "string" ||
        !Number.isFinite(Date.parse(saved.completedAt)) || Date.parse(saved.completedAt) < startedAt ||
        Date.parse(saved.completedAt) > Date.now() + 300000 || saved.currentIndex !== questions.length)) {
      return false;
    }

    const { currentIndex, answers } = saved;
    if (!Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex > questions.length) return false;
    if (!Array.isArray(answers) || answers.length !== questions.length) return false;
    return answers.every((choice, i) => {
      if (choice === null) return !saved.completedAt && i >= currentIndex;
      return Number.isInteger(choice) && choice >= 0 && choice < questions[i].choices.length;
    });
  }

  function save(progress) {
    try {
      localStorage.setItem(key, JSON.stringify({ version, ...progress }));
    } catch {
      // 端末への保存が制限されていても、ページを開いている間は回答を続けられる。
    }
  }

  function load() {
    try {
      const raw = localStorage.getItem(key);
      const saved = raw && raw.length <= version.length * 2 + 4096 ? JSON.parse(raw) : null;
      if (!validProgress(saved)) {
        localStorage.removeItem(key);
        return null;
      }
      const { playerName, submissionId, quizStartedAt, currentIndex, answers, completedAt } = saved;
      const restored = { playerName, submissionId, quizStartedAt, currentIndex, answers, completedAt };
      if (completedAt && ["sending", "sent", "pending", "failed", "rejected"].includes(saved.delivery)) {
        restored.delivery = saved.delivery;
      }
      return restored;
    } catch {
      try { localStorage.removeItem(key); } catch { /* 端末の保存領域を利用できない。 */ }
      return null;
    }
  }

  function clearPreview() {
    if (collectAnswers) return;
    try { localStorage.removeItem(key); } catch { /* 未保存のプレビュー */ }
  }

  window.WeddingProgress = { key, load, save, clearPreview };
})();
