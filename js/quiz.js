(() => {
  function start(config, playerName, submissionId) {
    return resume(config, {
      playerName, submissionId,
      quizStartedAt: new Date().toISOString(),
      currentIndex: 0,
      answers: new Array(config.questions.length).fill(null),
      completedAt: null,
    });
  }

  function resume({ questions }, progress) {
    const count = questions.length;
    const answered = () => progress.answers.every(value => value !== null);
    const reviewing = () => progress.currentIndex === count && !progress.completedAt;

    function select(choice) {
      const i = progress.currentIndex;
      if (progress.completedAt || reviewing() || !Number.isInteger(choice) ||
          choice < 0 || choice >= questions[i].choices.length) return;
      progress.answers[i] = choice;
    }

    function next() {
      const i = progress.currentIndex;
      if (progress.completedAt || reviewing() || progress.answers[i] === null) return;
      progress.currentIndex = answered() ? count : i + 1;
    }

    function edit(index) {
      if (!progress.completedAt && Number.isInteger(index) && index >= 0 && index < count &&
          progress.answers[index] !== null) progress.currentIndex = index;
    }

    function submission() {
      if (!progress.completedAt) return;
      return {
        submissionId: progress.submissionId,
        name: progress.playerName,
        questionCount: count,
        answers: progress.answers.join(","),
        startedAt: progress.quizStartedAt,
        completedAt: progress.completedAt,
      };
    }

    // 確認画面で提出を押したときだけ、回答を一度だけ確定する。
    function submit() {
      if (!reviewing() || !answered()) return;
      progress.completedAt = new Date().toISOString();
      return submission();
    }

    return { progress, select, next, edit, reviewing, answered, submit, submission };
  }

  window.WeddingQuiz = { start, resume };
})();
