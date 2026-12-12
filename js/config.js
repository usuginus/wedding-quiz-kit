(() => {
  const settings = window.WeddingSettings || {};
  const source = window.WeddingQuestions;
  const { quizId, title, lead = "", deadline = "", APPS_SCRIPT_ENDPOINT: endpoint = "" } = settings;
  const hasText = value => typeof value === "string" && value.trim().length > 0;

  function validate() {
    if (!hasText(title)) return "タイトル（title）を入力してください。";
    if (typeof lead !== "string" || typeof deadline !== "string") return "紹介文と締切の表示には文字列を指定してください。";
    if (!hasText(quizId) || quizId.length > 100 || /[\u0000-\u001f]/.test(quizId)) {
      return "イベントID（quizId）は1〜100文字で入力してください。";
    }
    if (typeof endpoint !== "string" || (endpoint &&
        !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint))) {
      return "集計先には末尾が /exec のウェブアプリのURLを入力してください。試すだけなら空欄でかまいません。";
    }
    if (!Array.isArray(source) || !source.length || source.length > 100) {
      return "問題は1〜100問にしてください。";
    }
    for (const [index, question] of source.entries()) {
      const label = "第" + (index + 1) + "問の";
      if (!hasText(question?.text)) return label + "問題文を入力してください。";
      const choices = question.choices;
      if (!Array.isArray(choices) || choices.length < 2 || choices.length > 100 ||
          !Array.from(choices).every(hasText)) return label + "選択肢は2〜100個にしてください。空欄の選択肢は使えません。";
    }
    return "";
  }

  const error = validate();
  window.WeddingConfig = Object.freeze({
    error: error && "custom-content.js を確認してください。" + error,
    quizId, title, lead, deadline,
    APPS_SCRIPT_ENDPOINT: error ? "" : endpoint,
    // 送信先の設定後も、直接開いた index.html はプレビューとして扱う。
    collectAnswers: !error && Boolean(endpoint) && globalThis.location?.protocol !== "file:",
    questions: error ? [] : source.map(({ text, choices }) => ({ text, choices: Array.from(choices) })),
  });
})();
