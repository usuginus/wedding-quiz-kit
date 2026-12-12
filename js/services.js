(() => {
  const { APPS_SCRIPT_ENDPOINT: endpoint, quizId, questions } = window.WeddingConfig;
  const enabled = window.WeddingConfig.collectAnswers;
  const directory = new URL(".", location.href).pathname;
  const prefix = "table-quiz:pending:" + JSON.stringify([directory, quizId, endpoint]) + ":";
  const lifetime = 24 * 60 * 60 * 1000;
  const inFlight = new Set();
  const maxAttempts = 3;
  const requestTimeout = 20000;

  function generateSubmissionId() {
    if (window.crypto.randomUUID) return window.crypto.randomUUID();
    const bytes = window.crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function notify(submissionId, status) {
    window.dispatchEvent(new CustomEvent("wedding-quiz:submission", {
      detail: { submissionId, status },
    }));
  }

  // 読み込むたびに送信可能な項目だけを取り出す。
  function payloadFor(input) {
    if (!input || typeof input.name !== "string" || !input.name.trim() ||
        input.name.length > 40 || /[\u0000-\u001f\u007f]/.test(input.name)) return null;
    if (typeof input.submissionId !== "string" || !/^[\w-]{1,100}$/.test(input.submissionId)) return null;
    if (input.quizId !== undefined && input.quizId !== quizId) return null;
    if (input.questionCount !== questions.length || typeof input.answers !== "string" ||
        input.answers.length > 300) return null;

    const answers = input.answers.split(",");
    if (answers.length !== questions.length || answers.some((value, i) =>
      !/^(0|[1-9]\d?)$/.test(value) || Number(value) >= questions[i].choices.length)) return null;

    if (typeof input.startedAt !== "string" || typeof input.completedAt !== "string") return null;
    const start = Date.parse(input.startedAt);
    const end = Date.parse(input.completedAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start ||
        end > Date.now() + 300000 || Date.now() - end >= lifetime) return null;

    return {
      quizId,
      submissionId: input.submissionId,
      name: input.name.trim(),
      questionCount: questions.length,
      answers: input.answers,
      startedAt: new Date(start).toISOString(),
      completedAt: new Date(end).toISOString(),
    };
  }

  function remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      // 同じ提出IDで再送しても、サーバー側で重複を除外する。
    }
  }

  function read(key) {
    let input;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      if (raw.length <= 4096) input = JSON.parse(raw);
    } catch {
      // 壊れたデータがあっても他の回答の送信を続ける。
    }
    const payload = payloadFor(input);
    if (payload && key === prefix + payload.submissionId) return payload;
    remove(key);
    return null;
  }

  async function sendOnce(payload) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), requestTimeout);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        mode: "cors",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        keepalive: true,
        signal: controller.signal,
      });
      if (!response.ok) return "pending";
      const receipt = await response.json();
      if (receipt.submissionId !== payload.submissionId) return "pending";
      if (receipt.status === "ok") return "sent";
      return receipt.status === "rejected" ? "rejected" : "pending";
    } catch {
      return "pending";
    } finally {
      clearTimeout(timer);
    }
  }

  async function deliver(payload, queued) {
    const id = payload.submissionId;
    if (inFlight.has(id)) return;
    inFlight.add(id);
    notify(id, "sending");
    try {
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (attempt > 0) {
          // 会場全体での通信障害に備え、端末ごとに再送時刻をずらす。
          const delay = (500 + Math.random() * 250) * 2 ** (attempt - 1);
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
        const status = await sendOnce(payload);
        if (status === "pending") continue;
        notify(id, status);
        remove(prefix + id);
        return;
      }
      notify(id, queued ? "pending" : "failed");
    } finally {
      inFlight.delete(id);
    }
  }

  async function submitAnswers(input) {
    if (!enabled || !input) return;
    const id = input.submissionId || generateSubmissionId();
    if (inFlight.has(id)) return;
    const payload = payloadFor({ ...input, submissionId: id });
    if (!payload) {
      notify(id, "rejected");
      return;
    }
    let queued = false;
    try {
      localStorage.setItem(prefix + id, JSON.stringify(payload));
      queued = true;
    } catch {
      // 保存領域を使えない場合や空き容量が足りない場合も初回の送信を試みる。
    }
    if (window.navigator?.onLine === false) {
      notify(id, queued ? "pending" : "failed");
      return;
    }
    await deliver(payload, queued);
  }

  function resumeSubmission(input) {
    if (!enabled) return;
    // 回答完了の保存から再送待ちへの登録までの間にタブが閉じられた場合に復旧する。
    if (!read(prefix + input.submissionId)) submitAnswers(input);
  }

  async function flushQueue() {
    if (!enabled) return;
    let keys;
    try {
      keys = Object.keys(localStorage).filter((key) => key.startsWith(prefix));
    } catch {
      return;
    }
    for (const key of keys) {
      const payload = read(key);
      if (payload) await deliver(payload, true);
    }
  }

  if (enabled) {
    window.addEventListener("online", flushQueue);
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) flushQueue();
    });
    window.addEventListener("pagehide", flushQueue);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") flushQueue();
    });
    setTimeout(flushQueue, 1500);
  }

  window.WeddingServices = {
    enabled,
    submitAnswers,
    generateSubmissionId,
    resumeSubmission,
    flushQueue,
  };
})();
