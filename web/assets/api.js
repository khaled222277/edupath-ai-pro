// Default to same-origin so the UI works on any port.
// You can override by setting `window.__EDUPATH_API__ = "http://host:port"`.
const API_BASE = window.__EDUPATH_API__ || "";

async function http(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);
  let data = null;
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) data = await res.json();
  else if (ct.includes("application/pdf")) data = await res.blob();
  else data = await res.text();
  if (!res.ok) {
    const msg = (data && data.detail) || (typeof data === "string" ? data : "Request failed");
    throw new Error(msg);
  }
  return data;
}

export const api = {
  health: () => http("/health"),

  study: {
    ingest: async (files) => {
      const fd = new FormData();
      for (const f of files) fd.append("files", f);
      return http("/study/ingest", { method: "POST", body: fd });
    },
    chat: (message, language = "auto") =>
      http("/study/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, language }),
      }),
    quiz: ({ count, language }) =>
      http("/study/quiz", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ count, language }),
      }),
    images: () => http("/study/images"),
    describe: (id) => http(`/study/images/${encodeURIComponent(id)}/describe`, { method: "POST" }),
    exportChatPdf: (messages) =>
      http("/study/export/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages }),
      }),
    exportQuizPdf: ({ quiz, chosenByIndex, scorePct }) =>
      http("/study/export/quiz", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ quiz, chosenByIndex, scorePct }),
      }),
  },

  career: {
    analyze: async ({ job_title, cvFile }) => {
      const fd = new FormData();
      fd.append("job_title", job_title);
      fd.append("cv", cvFile);
      return http("/career/analyze", { method: "POST", body: fd });
    },
    learningPath: (missing_skills) =>
      http("/career/learning-path", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ missing_skills }),
      }),
    interviewQuestion: (payload) =>
      http("/career/interview/question", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }),
    interviewEvaluate: (payload) =>
      http("/career/interview/evaluate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }),
  },

  stats: {
    save: (payload) =>
      http("/stats/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }),
    history: ({ start, end }) => {
      const qs = new URLSearchParams();
      if (start) qs.set("start", start);
      if (end) qs.set("end", end);
      const s = qs.toString();
      return http(`/stats/history${s ? `?${s}` : ""}`);
    },
  },
};

