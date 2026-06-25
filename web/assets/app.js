import { api } from "./api.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function isArabic(text) {
  return /[\u0600-\u06FF]/.test(String(text || ""));
}

function setGlobalDir(dir) {
  document.documentElement.setAttribute("dir", dir);
}

function route() {
  const hash = (location.hash || "#/").slice(1);
  const [path] = hash.split("?");
  return path || "/";
}

function navTo(path) {
  location.hash = `#${path.startsWith("/") ? path : `/${path}`}`;
}

function layout(contentHtml, { active = "home" } = {}) {
  return `
  <div class="flex min-h-screen">
    <aside class="w-72 shrink-0 border-r border-line bg-panel/70 backdrop-blur px-4 py-5">
      <div class="flex items-center gap-2 mb-6">
        <div class="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 grid place-items-center">AI</div>
        <div>
          <div class="font-semibold leading-5">EduPath</div>
          <div class="text-xs text-slate-400">Study + Career Coach</div>
        </div>
      </div>

      <nav class="space-y-2">
        ${navItem("home", "Home", "🏠", "/")}
        ${navItem("study", "Study Mode", "📚", "/study")}
        ${navItem("career", "Career Mode", "💼", "/career")}
        ${navItem("dashboard", "Dashboard", "📈", "/dashboard")}
      </nav>

      <div class="mt-6 card p-4">
        <div class="text-xs text-slate-400 mb-2">Quick actions</div>
        <div class="flex flex-col gap-2">
          <button class="btn btn-primary text-sm" id="qa-upload">Upload PDFs (Study)</button>
          <button class="btn text-sm" id="qa-dashboard">Open Dashboard</button>
        </div>
      </div>
    </aside>

    <main class="flex-1 p-6">
      ${contentHtml}
    </main>
  </div>`;

  function navItem(key, label, icon, href) {
    const isActive = active === key;
    return `
      <button
        class="w-full flex items-center gap-3 px-3 py-2 rounded-xl border ${
          isActive ? "border-emerald-400/35 bg-emerald-500/10" : "border-line bg-panel2/40 hover:bg-panel2/70"
        }"
        data-nav="${href}"
      >
        <span class="text-lg">${icon}</span>
        <span class="text-sm font-medium">${label}</span>
      </button>
    `;
  }
}

function mount(html) {
  $("#app").innerHTML = html;
  $$("[data-nav]").forEach((btn) => btn.addEventListener("click", () => navTo(btn.dataset.nav)));
  const qaUpload = $("#qa-upload");
  if (qaUpload) qaUpload.addEventListener("click", () => navTo("/study?upload=1"));
  const qaDash = $("#qa-dashboard");
  if (qaDash) qaDash.addEventListener("click", () => navTo("/dashboard"));
}

function toast(msg, type = "info") {
  const el = document.createElement("div");
  el.className =
    "fixed bottom-4 right-4 z-50 card px-4 py-3 text-sm shadow-lg border " +
    (type === "error" ? "border-rose-400/35" : "border-emerald-400/25");
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function modal({ title, bodyHtml, onClose }) {
  const wrap = document.createElement("div");
  wrap.className = "fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4";
  wrap.innerHTML = `
    <div class="card w-full max-w-4xl overflow-hidden">
      <div class="flex items-center justify-between px-4 py-3 border-b border-line bg-panel2/60">
        <div class="font-semibold">${escapeHtml(title || "")}</div>
        <button class="btn text-sm" data-close>Close</button>
      </div>
      <div class="p-4 max-h-[80vh] overflow-auto scrollbar">${bodyHtml}</div>
    </div>
  `;
  wrap.addEventListener("click", (e) => {
    if (e.target === wrap) close();
  });
  $("[data-close]", wrap).addEventListener("click", close);
  document.body.appendChild(wrap);
  function close() {
    wrap.remove();
    onClose?.();
  }
  return { close };
}

async function renderHome() {
  let ok = false;
  try {
    await api.health();
    ok = true;
  } catch {
    ok = false;
  }

  setGlobalDir("ltr");
  mount(
    layout(
      `
      <div class="max-w-5xl mx-auto">
        <div class="card p-6">
          <div class="flex items-start justify-between gap-4">
            <div>
              <div class="text-xs text-slate-400 mb-2">Homepage</div>
              <h1 class="text-2xl font-semibold">Access your AI features</h1>
              <p class="text-slate-300 mt-2">
                Study with your PDFs (chat + quiz + visuals), and prepare for your career (CV gap analysis + mock interviews).
              </p>
              <div class="mt-4 flex flex-wrap gap-2">
                <button class="btn btn-primary" id="go-study">Open Study Mode</button>
                <button class="btn" id="go-career">Open Career Mode</button>
                <button class="btn" id="go-dashboard">Open Dashboard</button>
              </div>
            </div>
            <div class="text-right">
              <div class="badge">${ok ? "API Connected" : "API Not reachable"}</div>
              <div class="text-xs text-slate-400 mt-2">Run the backend on port 8000</div>
            </div>
          </div>
        </div>

        <div class="grid md:grid-cols-3 gap-4 mt-5">
          ${featureCard("📚", "Study Mode", "Upload PDFs, chat in Arabic/English, generate 3–10 MCQ quiz, and explain extracted visuals.", "/study")}
          ${featureCard("💼", "Career Mode", "Upload CV, compare to job title, get missing skills + learning roadmap + mock interview.", "/career")}
          ${featureCard("📈", "Dashboard", "Analytics with date filter: quiz score trend, readiness score, sessions, and mood.", "/dashboard")}
        </div>
      </div>
    `,
      { active: "home" }
    )
  );

  $("#go-study").addEventListener("click", () => navTo("/study"));
  $("#go-career").addEventListener("click", () => navTo("/career"));
  $("#go-dashboard").addEventListener("click", () => navTo("/dashboard"));

  function featureCard(icon, title, desc, href) {
    return `
      <div class="card p-5">
        <div class="flex items-center gap-3">
          <div class="h-10 w-10 rounded-xl bg-slate-900/60 border border-line grid place-items-center">${icon}</div>
          <div class="font-semibold">${escapeHtml(title)}</div>
        </div>
        <p class="text-sm text-slate-300 mt-3">${escapeHtml(desc)}</p>
        <button class="btn mt-4 w-full" data-nav="${href}">Open</button>
      </div>
    `;
  }
}

async function renderStudy() {
  setGlobalDir("ltr");
  mount(
    layout(
      `
    <div class="max-w-6xl mx-auto">
      <div class="flex items-start justify-between gap-3 mb-4">
        <div>
          <div class="text-xs text-slate-400">Study Mode</div>
          <h2 class="text-xl font-semibold">Chat • Quiz • Visuals</h2>
          <p class="text-sm text-slate-400 mt-1">Upload PDFs once, then use the tabs.</p>
        </div>
        <div class="flex gap-2">
          <label class="btn text-sm cursor-pointer">
            <input id="pdf-input" type="file" accept="application/pdf" multiple class="hidden" />
            Upload PDFs
          </label>
        </div>
      </div>

      <div class="card p-4">
        <div class="flex flex-wrap gap-2 border-b border-line pb-3 mb-3">
          ${tabBtn("chat", "Chat")}
          ${tabBtn("quiz", "Quiz")}
          ${tabBtn("visuals", "Visuals")}
          <span class="ml-auto badge" id="ingest-status">No upload yet</span>
        </div>

        <div id="tab-chat" class="hidden">
          <div class="grid lg:grid-cols-3 gap-3">
            <div class="lg:col-span-2 card p-4">
              <div class="flex items-center justify-between mb-2">
                <div class="font-semibold">Tutor Chat</div>
                <div class="flex items-center gap-2">
                  <select id="chat-lang" class="input !py-2 !w-36">
                    <option value="auto">Default</option>
                    <option value="en">English</option>
                    <option value="ar">Arabic (only if you choose)</option>
                  </select>
                  <button class="btn text-sm" id="chat-export">Export PDF</button>
                  <span class="text-xs text-slate-400">Direction</span>
                  <select id="chat-dir" class="input !py-2 !w-28">
                    <option value="auto">Auto</option>
                    <option value="ltr">LTR</option>
                    <option value="rtl">RTL</option>
                  </select>
                </div>
              </div>
              <div id="chat-log" class="h-[380px] overflow-auto scrollbar space-y-2 pr-1"></div>
              <div class="mt-3 flex gap-2">
                <input id="chat-input" class="input" placeholder="Ask anything… (Arabic/English)" />
                <button id="chat-send" class="btn btn-primary shrink-0">Send</button>
              </div>
            </div>
            <div class="card p-4">
              <div class="font-semibold mb-2">Tips</div>
              <ul class="text-sm text-slate-300 space-y-2">
                <li><span class="badge">Arabic</span> Ask in Arabic and the tutor will answer in Arabic.</li>
                <li><span class="badge">Sources</span> Answers cite PDF filename like <code>[File.pdf]</code>.</li>
                <li><span class="badge">Visuals</span> Open “Visuals” tab to explain extracted images.</li>
              </ul>
            </div>
          </div>
        </div>

        <div id="tab-quiz" class="hidden">
          <div class="grid lg:grid-cols-3 gap-3">
            <div class="lg:col-span-2 card p-4">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="font-semibold">Quiz Generator</div>
                <div class="flex gap-2 items-center">
                  <button id="quiz-export" class="btn">Export PDF</button>
                  <label class="text-xs text-slate-400">Questions</label>
                  <select id="quiz-count" class="input !py-2 !w-28">
                    ${Array.from({ length: 8 }, (_, i) => 3 + i)
                      .map((n) => `<option value="${n}">${n}</option>`)
                      .join("")}
                  </select>
                  <label class="text-xs text-slate-400 ml-2">Language</label>
                  <select id="quiz-lang" class="input !py-2 !w-28">
                    <option value="auto">Auto</option>
                    <option value="en">English</option>
                    <option value="ar">Arabic</option>
                  </select>
                  <button id="quiz-generate" class="btn btn-primary">Generate</button>
                </div>
              </div>
              <div id="quiz-area" class="mt-4 space-y-4"></div>
              <div id="quiz-actions" class="mt-4 hidden">
                <button class="btn btn-primary" id="quiz-submit">Submit</button>
                <span class="ml-2 text-sm text-slate-300" id="quiz-result"></span>
              </div>
            </div>
            <div class="card p-4">
              <div class="font-semibold mb-2">How scoring works</div>
              <p class="text-sm text-slate-300">
                We compare your selected option to the AI-provided correct answer (exact match), then save your score to the dashboard.
              </p>
            </div>
          </div>
        </div>

        <div id="tab-visuals" class="hidden">
          <div class="card p-4">
            <div class="flex items-center justify-between">
              <div class="font-semibold">Extracted Visuals</div>
              <button id="visuals-refresh" class="btn">Refresh</button>
            </div>
            <div id="visuals-grid" class="mt-4 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3"></div>
            <div class="text-xs text-slate-400 mt-3">Click an image to open an overlay explanation.</div>
          </div>
        </div>
      </div>
    </div>
  `,
      { active: "study" }
    )
  );

  const tabButtons = $$("[data-tab]");
  const tabs = ["chat", "quiz", "visuals"];
  const url = new URL(location.href);
  const wantUpload = url.searchParams.get("upload") === "1";
  let ingestMsg = "No upload yet";
  let quizData = null;
  let quizRtl = false;
  const chatHistory = [];
  let quizLastSubmission = null; // { chosenByIndex: string[], scorePct: number, correct: number }

  function setTab(name) {
    for (const t of tabs) {
      $(`#tab-${t}`).classList.toggle("hidden", t !== name);
      $(`[data-tab="${t}"]`).classList.toggle("btn-primary", t === name);
    }
  }

  tabButtons.forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
  setTab("chat");

  $("#ingest-status").textContent = ingestMsg;

  const pdfInput = $("#pdf-input");
  pdfInput.addEventListener("change", async () => {
    if (!pdfInput.files?.length) return;
    try {
      $("#ingest-status").textContent = "Uploading…";
      const res = await api.study.ingest(Array.from(pdfInput.files));
      ingestMsg = res.message || "Uploaded";
      $("#ingest-status").textContent = ingestMsg;
      toast(ingestMsg);
    } catch (e) {
      $("#ingest-status").textContent = "Upload failed";
      toast(e.message, "error");
    } finally {
      pdfInput.value = "";
    }
  });

  if (wantUpload) {
    setTimeout(() => pdfInput.click(), 100);
  }

  // Chat
  const chatLog = $("#chat-log");
  const chatDirSel = $("#chat-dir");
  const chatLangSel = $("#chat-lang");
  let lastAutoDir = "ltr";

  function pushChatBubble(role, text) {
    chatHistory.push({ role, text: String(text ?? "") });
    const rtl = isArabic(text);
    const autoDir = rtl ? "rtl" : "ltr";
    lastAutoDir = autoDir;

    const forced = chatDirSel.value;
    const dir = forced === "auto" ? autoDir : forced;

    const wrap = document.createElement("div");
    wrap.className = `flex ${role === "user" ? "justify-end" : "justify-start"}`;
    wrap.innerHTML = `
      <div class="max-w-[92%] px-3 py-2 rounded-2xl border ${
        role === "user" ? "bg-emerald-500/10 border-emerald-400/25" : "bg-slate-900/40 border-line"
      } ${dir === "rtl" ? "rtl" : ""}">
        <div class="text-xs text-slate-400 mb-1">${role === "user" ? "You" : "Tutor"}</div>
        <div class="text-sm whitespace-pre-wrap">${escapeHtml(text)}</div>
      </div>
    `;
    chatLog.appendChild(wrap);
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  $("#chat-send").addEventListener("click", sendChat);
  $("#chat-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") sendChat();
  });

  async function sendChat() {
    const input = $("#chat-input");
    const msg = input.value.trim();
    if (!msg) return;
    input.value = "";
    pushChatBubble("user", msg);
    try {
      const res = await api.study.chat(msg, chatLangSel.value);
      pushChatBubble("ai", res.answer || "");
    } catch (e) {
      pushChatBubble("ai", `Error: ${e.message}`);
    }
  }

  $("#chat-export").addEventListener("click", async () => {
    try {
      if (!chatHistory.length) {
        toast("No chat messages to export.", "error");
        return;
      }
      const blob = await api.study.exportChatPdf(chatHistory);
      downloadBlob(blob, "edupath-chat.pdf");
    } catch (e) {
      toast(e.message || "Export failed", "error");
    }
  });

  chatDirSel.addEventListener("change", () => {
    if (chatDirSel.value !== "auto") setGlobalDir(chatDirSel.value);
    else setGlobalDir(lastAutoDir);
  });

  // Quiz
  $("#quiz-generate").addEventListener("click", async () => {
    const count = Number($("#quiz-count").value);
    const language = $("#quiz-lang").value;
    $("#quiz-area").innerHTML = `<div class="text-sm text-slate-400">Generating…</div>`;
    $("#quiz-actions").classList.add("hidden");
    $("#quiz-result").textContent = "";
    quizData = null;
    try {
      const res = await api.study.quiz({ count, language });
      quizData = res.quiz || [];
      quizRtl = !!res.rtl;
      renderQuiz(quizData, quizRtl);
    } catch (e) {
      $("#quiz-area").innerHTML = `<div class="text-sm text-rose-300">Error: ${escapeHtml(e.message)}</div>`;
    }
  });

  function renderQuiz(items, rtl) {
    if (!items?.length) {
      $("#quiz-area").innerHTML = `<div class="text-sm text-slate-400">No questions returned.</div>`;
      return;
    }
    quizLastSubmission = null;
    $("#quiz-result").textContent = "";
    const dirClass = rtl ? "rtl" : "";
    $("#quiz-area").innerHTML = items
      .map((q, idx) => {
        const opts = (q.options || q.choices || []).map(String);
        const question = q.question ?? q.q ?? `Question ${idx + 1}`;
        const name = `q_${idx}`;
        return `
          <div class="card p-4 ${dirClass}">
            <div class="font-semibold mb-2">${idx + 1}. ${escapeHtml(question)}</div>
            <div class="space-y-2">
              ${opts
                .map(
                  (o) => `
                <label class="flex gap-2 items-start">
                  <input type="radio" name="${name}" value="${escapeHtml(o)}" class="mt-1" />
                  <span class="text-sm text-slate-200">${escapeHtml(o)}</span>
                </label>
              `
                )
                .join("")}
            </div>
            <div class="mt-3 hidden text-sm" data-answers-for="${idx}"></div>
          </div>
        `;
      })
      .join("");
    $("#quiz-actions").classList.remove("hidden");
  }

  $("#quiz-submit").addEventListener("click", async () => {
    if (!quizData?.length) return;
    let correct = 0;
    const chosenByIndex = [];
    for (let i = 0; i < quizData.length; i++) {
      const q = quizData[i];
      const ans = String(q.answer ?? "").trim();
      const chosen = $(`input[name="q_${i}"]:checked`)?.value;
      chosenByIndex[i] = chosen ?? "";
      if (chosen && ans && chosen.trim() === ans) correct++;
    }
    const scorePct = Math.round((correct / quizData.length) * 100);
    $("#quiz-result").textContent = `Score: ${correct}/${quizData.length} (${scorePct}%)`;
    quizLastSubmission = { chosenByIndex, scorePct, correct };

    // If not perfect score, reveal correct answers inline
    if (scorePct < 100) {
      for (let i = 0; i < quizData.length; i++) {
        const q = quizData[i];
        const correctAns = String(q.answer ?? "").trim();
        const chosen = String(chosenByIndex[i] ?? "").trim();
        const el = $(`[data-answers-for="${i}"]`);
        if (!el) continue;
        el.classList.remove("hidden");
        const ok = chosen && correctAns && chosen === correctAns;
        el.classList.toggle("rtl", quizRtl || isArabic(correctAns) || isArabic(chosen));
        el.innerHTML = `
          <div class="${ok ? "text-emerald-300" : "text-rose-300"} font-medium">
            ${ok ? "Correct" : "Incorrect"}
          </div>
          <div class="text-slate-300 mt-1">Your answer: <span class="text-slate-100">${escapeHtml(chosen || "—")}</span></div>
          <div class="text-slate-300 mt-1">Correct answer: <span class="text-slate-100">${escapeHtml(correctAns || "—")}</span></div>
        `;
      }
    }
    try {
      await api.stats.save({ quiz_score: scorePct });
    } catch {}
  });

  $("#quiz-export").addEventListener("click", async () => {
    try {
      if (!quizData?.length) {
        toast("Generate a quiz first.", "error");
        return;
      }
      const chosenByIndex = quizLastSubmission?.chosenByIndex || [];
      const scorePct = quizLastSubmission?.scorePct ?? null;
      const blob = await api.study.exportQuizPdf({ quiz: quizData, chosenByIndex, scorePct });
      downloadBlob(blob, "edupath-quiz.pdf");
    } catch (e) {
      toast(e.message || "Export failed", "error");
    }
  });

  // Visuals
  $("#visuals-refresh").addEventListener("click", loadVisuals);
  async function loadVisuals() {
    $("#visuals-grid").innerHTML = `<div class="text-sm text-slate-400">Loading…</div>`;
    try {
      const res = await api.study.images();
      const images = res.images || [];
      if (!images.length) {
        $("#visuals-grid").innerHTML =
          `<div class="text-sm text-slate-400 col-span-full">No images found yet. Upload PDFs first.</div>`;
        return;
      }
      $("#visuals-grid").innerHTML = images
        .map(
          (im) => `
          <button class="card p-2 hover:bg-slate-900/40" data-img="${escapeHtml(im.id)}" title="Explain image">
            <img src="${escapeHtml(im.url)}" class="w-full h-24 object-cover rounded-lg" />
          </button>
        `
        )
        .join("");
      $$("[data-img]").forEach((b) => b.addEventListener("click", () => explainImage(b.dataset.img)));
    } catch (e) {
      $("#visuals-grid").innerHTML = `<div class="text-sm text-rose-300">${escapeHtml(e.message)}</div>`;
    }
  }

  async function explainImage(id) {
    const body = `
      <div class="grid lg:grid-cols-2 gap-4">
        <div class="card p-2">
          <img src="/study/images/${encodeURIComponent(id)}" class="w-full rounded-xl" />
        </div>
        <div class="card p-4">
          <div class="text-sm text-slate-400">Explanation</div>
          <div id="desc" class="mt-2 text-sm text-slate-100 whitespace-pre-wrap">Loading…</div>
        </div>
      </div>
    `;
    const m = modal({ title: "Visual Explanation", bodyHtml: body });
    try {
      const res = await api.study.describe(id);
      const desc = res.description || "";
      const rtl = !!res.rtl || isArabic(desc);
      $("#desc").classList.toggle("rtl", rtl);
      $("#desc").textContent = desc;
    } catch (e) {
      $("#desc").textContent = `Error: ${e.message}`;
    }
  }

  function tabBtn(key, label) {
    return `<button class="btn text-sm" data-tab="${key}">${label}</button>`;
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename || "export.pdf";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function renderCareer() {
  setGlobalDir("ltr");
  mount(
    layout(
      `
    <div class="max-w-6xl mx-auto">
      <div class="text-xs text-slate-400">Career Mode</div>
      <h2 class="text-xl font-semibold mt-1">CV Gap Analysis • Learning Path • Mock Interview</h2>

      <div class="grid lg:grid-cols-3 gap-4 mt-4">
        <div class="lg:col-span-2 card p-4">
          <div class="font-semibold">1) Analyze your CV vs Job Title</div>
          <div class="grid md:grid-cols-2 gap-2 mt-3">
            <input id="job-title" class="input" placeholder="Job title (e.g., Data Analyst)" />
            <input id="cv-file" type="file" accept="application/pdf" class="input !p-2" />
          </div>
          <button id="career-analyze" class="btn btn-primary mt-3">Analyze</button>
          <div id="career-out" class="mt-4 space-y-3"></div>
        </div>

        <div class="card p-4">
          <div class="font-semibold">2) Mock Interview</div>
          <div class="text-sm text-slate-400 mt-1">Based on matched/missing skills</div>
          <button id="ask-question" class="btn mt-3 w-full">Ask a question</button>
          <div class="mt-3">
            <div class="text-xs text-slate-400 mb-1">Question</div>
            <div id="iv-q" class="card p-3 text-sm whitespace-pre-wrap"></div>
          </div>
          <div class="mt-3">
            <div class="text-xs text-slate-400 mb-1">Your answer</div>
            <textarea id="iv-a" class="input h-24"></textarea>
            <button id="iv-eval" class="btn btn-primary mt-2 w-full">Evaluate</button>
            <div id="iv-res" class="text-sm text-slate-200 mt-2 whitespace-pre-wrap"></div>
          </div>
        </div>
      </div>
    </div>
  `,
      { active: "career" }
    )
  );

  let lastAnalyze = null;

  $("#career-analyze").addEventListener("click", async () => {
    const job_title = $("#job-title").value.trim();
    const cvFile = $("#cv-file").files?.[0];
    if (!job_title || !cvFile) {
      toast("Please provide job title and CV PDF.", "error");
      return;
    }
    $("#career-out").innerHTML = `<div class="text-sm text-slate-400">Analyzing…</div>`;
    try {
      const res = await api.career.analyze({ job_title, cvFile });
      lastAnalyze = res;
      renderAnalyze(res);
    } catch (e) {
      $("#career-out").innerHTML = `<div class="text-sm text-rose-300">Error: ${escapeHtml(e.message)}</div>`;
    }
  });

  async function renderAnalyze(res) {
    const matched = res.matched || [];
    const missing = res.missing || [];
    const score = res.readiness_score ?? 0;
    const live = res.live_jobs || [];

    let lp = null;
    try {
      lp = await api.career.learningPath(missing);
    } catch {}

    const roadmapHtml = formatRoadmap(lp?.roadmap || "");

    $("#career-out").innerHTML = `
      <div class="grid md:grid-cols-2 gap-3">
        <div class="card p-4">
          <div class="text-xs text-slate-400">Market Readiness</div>
          <div class="text-4xl font-semibold mt-1">${escapeHtml(String(score))}</div>
          <div class="text-sm text-slate-300 mt-2">Matched skills: ${matched.length} • Missing skills: ${missing.length}</div>
        </div>
        <div class="card p-4">
          <div class="text-xs text-slate-400">Missing skills</div>
          <div class="mt-2 flex flex-wrap gap-2">
            ${missing.slice(0, 12).map((s) => `<span class="badge">${escapeHtml(String(s))}</span>`).join("") || `<span class="text-sm text-slate-400">None</span>`}
          </div>
        </div>
      </div>

      <div class="grid md:grid-cols-2 gap-3">
        <div class="card p-4">
          <div class="font-semibold">Learning path</div>
          <div class="text-xs text-slate-400 mt-1">Recommended courses (top 3)</div>
          <div class="mt-3 space-y-2">
            ${(lp?.recommendations || [])
              .map(
                (c) => `
                <a href="${escapeHtml(c.url || "#")}" target="_blank" rel="noreferrer" class="card p-3 block hover:bg-slate-900/40">
                  <div class="text-sm font-medium">${escapeHtml(c.title)}</div>
                  <div class="text-xs text-slate-400">${escapeHtml(c.skill)}</div>
                  <div class="text-xs text-sky-300 mt-1 break-all">${escapeHtml(c.url)}</div>
                </a>
              `
              )
              .join("") || `<div class="text-sm text-slate-400">No course matches found.</div>`}
          </div>
        </div>
        <div class="card p-4">
          <div class="font-semibold">4-week roadmap</div>
          <div class="mt-3">${roadmapHtml}</div>
        </div>
      </div>

      <div class="card p-4">
        <div class="font-semibold">Live market examples</div>
        <div class="mt-3 grid md:grid-cols-3 gap-2">
          ${live
            .map(
              (j) => `
              <div class="card p-3">
                <div class="text-sm font-medium">${escapeHtml(j.title || "")}</div>
                <div class="text-xs text-slate-400 mt-1">${escapeHtml(j.company || "")}</div>
                <div class="text-xs text-slate-500 mt-2 break-all">${escapeHtml(j.url || "")}</div>
              </div>
            `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function formatRoadmap(raw) {
    const text = String(raw || "").trim();
    if (!text) return `<div class="text-sm text-slate-400">No roadmap generated yet.</div>`;

    const cleaned = text
      .replaceAll("**", "")
      .replace(/\r/g, "")
      .trim();

    const blocks = cleaned.match(/(?:Week\s*\d+[\s\S]*?)(?=(?:\n\s*Week\s*\d+)|$)/gi) || [];
    const weekCards = blocks
      .map((block) => {
        const lines = block
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean);
        if (!lines.length) return "";

        const title = lines[0].replace(/^[-*]\s*/, "");
        const bodyLines = lines.slice(1);
        const points = bodyLines
          .map((line) =>
            line
              .replace(/^[-*]\s*/, "")
              .replace(/^\d+[\).\s-]+/, "")
              .trim()
          )
          .filter(Boolean);

        const pointsHtml = points.length
          ? points.map((p) => `<li class="text-sm text-slate-200">${escapeHtml(p)}</li>`).join("")
          : `<li class="text-sm text-slate-300">${escapeHtml(lines.slice(1).join(" "))}</li>`;

        return `
          <div class="card p-3">
            <div class="text-sm font-semibold text-emerald-300">${escapeHtml(title)}</div>
            <ul class="mt-2 space-y-1 list-disc pl-5">
              ${pointsHtml}
            </ul>
          </div>
        `;
      })
      .join("");

    if (weekCards) {
      return `<div class="grid gap-2">${weekCards}</div>`;
    }

    // Fallback: show line-by-line bullets if week parsing fails.
    const lines = cleaned
      .split("\n")
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => x.replace(/^[-*]\s*/, "").replace(/^\d+[\).\s-]+/, "").trim())
      .filter(Boolean);

    if (!lines.length) return `<div class="text-sm text-slate-300">${escapeHtml(cleaned)}</div>`;
    return `
      <ul class="space-y-1 list-disc pl-5">
        ${lines.map((l) => `<li class="text-sm text-slate-200">${escapeHtml(l)}</li>`).join("")}
      </ul>
    `;
  }

  $("#ask-question").addEventListener("click", async () => {
    if (!lastAnalyze) {
      toast("Run CV analysis first.", "error");
      return;
    }
    const job_title = $("#job-title").value.trim();
    const payload = {
      job_title,
      matched_skills: lastAnalyze.matched || [],
      missing_skills: lastAnalyze.missing || [],
    };
    $("#iv-q").textContent = "Loading…";
    try {
      const res = await api.career.interviewQuestion(payload);
      const q = res.question || "";
      $("#iv-q").textContent = q;
      $("#iv-q").classList.toggle("rtl", !!res.rtl || isArabic(q));
    } catch (e) {
      $("#iv-q").textContent = `Error: ${e.message}`;
    }
  });

  $("#iv-eval").addEventListener("click", async () => {
    const question = $("#iv-q").textContent.trim();
    const answer = $("#iv-a").value.trim();
    if (!question || question === "Loading…" || !answer) {
      toast("Provide a question and your answer.", "error");
      return;
    }
    $("#iv-res").textContent = "Evaluating…";
    try {
      const res = await api.career.interviewEvaluate({ question, answer });
      $("#iv-res").textContent = `Score: ${res.score}\n\n${res.feedback || ""}`;
    } catch (e) {
      $("#iv-res").textContent = `Error: ${e.message}`;
    }
  });
}

async function renderDashboard() {
  setGlobalDir("ltr");
  mount(
    layout(
      `
    <div class="max-w-6xl mx-auto">
      <div class="flex items-start justify-between gap-3">
        <div>
          <div class="text-xs text-slate-400">Dashboard</div>
          <h2 class="text-xl font-semibold mt-1">Analytics</h2>
        </div>
        <div class="badge">Date Filter</div>
      </div>

      <div class="grid lg:grid-cols-[320px_1fr] gap-4 mt-4">
        <div class="card p-4">
          <div class="font-semibold">Analytics Filter</div>
          <div class="text-xs text-slate-400 mt-1">Select Time Period</div>
          <input id="date-range" class="input mt-3" placeholder="YYYY-MM-DD to YYYY-MM-DD" />
          <button id="apply-filter" class="btn btn-primary mt-3 w-full">Apply</button>
        </div>

        <div class="space-y-4">
          <div class="grid md:grid-cols-3 gap-4">
            <div class="card p-4">
              <div class="text-xs text-slate-400">Avg Quiz Score</div>
              <div class="mt-2 flex items-center gap-4">
                <canvas id="gauge-quiz" width="120" height="60"></canvas>
                <div class="text-4xl font-semibold" id="avg-quiz">—</div>
              </div>
            </div>
            <div class="card p-4">
              <div class="text-xs text-slate-400">Market Readiness</div>
              <div class="mt-2 flex items-center gap-4">
                <canvas id="gauge-ready" width="120" height="60"></canvas>
                <div class="text-4xl font-semibold" id="avg-ready">—</div>
              </div>
            </div>
            <div class="card p-4">
              <div class="text-xs text-slate-400">Total Learning Sessions</div>
              <div class="text-4xl font-semibold mt-2" id="total-sessions">—</div>
              <div class="text-xs text-slate-400 mt-3">Top Mood Detected</div>
              <div class="text-xl font-semibold mt-1" id="top-mood">Neutral</div>
              <div class="text-xs text-slate-500 mt-2" id="mood-tip">Keep going! Consistency is the key to mastering your lectures.</div>
            </div>
          </div>

          <div class="grid lg:grid-cols-2 gap-4">
            <div class="card p-4">
              <div class="font-semibold mb-2">Progress Timeline</div>
              <div class="text-xs text-slate-400 mb-2">Academic Performance Trend</div>
              <div class="h-[260px]" id="timeline-container">
                <canvas id="timeline"></canvas>
              </div>
            </div>
            <div class="card p-4">
              <div class="font-semibold mb-2">Skill Radar</div>
              <div class="h-[260px]" id="radar-container">
                <canvas id="radar"></canvas>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
      { active: "dashboard" }
    )
  );

  // Wait for Chart.js to be available
  let chartLib = null;
  let chartCheckInterval = null;
  
  function waitForChartJS() {
    return new Promise((resolve) => {
      if (window.Chart) {
        chartLib = window.Chart;
        resolve(window.Chart);
      } else {
        chartCheckInterval = setInterval(() => {
          if (window.Chart) {
            chartLib = window.Chart;
            clearInterval(chartCheckInterval);
            resolve(window.Chart);
          }
        }, 100);
      }
    });
  }
  
  const flatpickrLib = window.flatpickr;

  let fp = null;
  if (flatpickrLib) {
    try {
      fp = flatpickrLib("#date-range", { 
        mode: "range", 
        dateFormat: "Y-m-d",
        onChange: (selectedDates) => {
          console.log("Date range changed:", selectedDates);
          load(selectedDates);
        },
        onError: (error) => {
          console.error("Flatpickr error:", error);
          toast("Date picker error. Please try again.", "error");
        }
      });
    } catch (error) {
      console.error("Failed to initialize date picker:", error);
      toast("Date picker failed to initialize.", "error");
      fp = { selectedDates: [] };
    }
  } else {
    toast("Date picker library not loaded. Refresh page.", "error");
    fp = { selectedDates: [] };
  }
  
  const applyBtn = $("#apply-filter");
  if (applyBtn) {
    applyBtn.addEventListener("click", () => {
      console.log("Apply filter clicked", fp.selectedDates);
      load(fp.selectedDates || []);
    });
  }

  // Wait for Chart.js and DOM to be ready
  setTimeout(async () => {
    await waitForChartJS();
    console.log("Chart.js loaded, starting dashboard load");
    await load([]);
  }, 200);

  async function load(selectedDates) {
    const start = selectedDates?.[0] ? new Date(selectedDates[0]).toISOString() : null;
    const end = selectedDates?.[1] ? new Date(selectedDates[1]).toISOString() : null;
    console.log("Loading dashboard data:", { start, end });
    let rows = [];
    try {
      const res = await api.stats.history({ start, end });
      rows = res.rows || [];
      console.log("Loaded rows:", rows.length);
    } catch (e) {
      console.error("Failed to load dashboard data:", e);
      toast(`Failed to load data: ${e.message}`, "error");
      return;
    }

    const sessions = rows.length;
    const quizVals = rows.map((r) => r.quiz_score).filter((v) => typeof v === "number");
    const readyVals = rows.map((r) => r.readiness_score).filter((v) => typeof v === "number");
    const avgQuiz = quizVals.length ? quizVals.reduce((a, b) => a + b, 0) / quizVals.length : 0;
    const avgReady = readyVals.length ? readyVals.reduce((a, b) => a + b, 0) / readyVals.length : 0;

    $("#avg-quiz").textContent = avgQuiz ? avgQuiz.toFixed(1) : "—";
    $("#avg-ready").textContent = avgReady ? avgReady.toFixed(0) : "—";
    $("#total-sessions").textContent = String(sessions || 0);

    const mood = topMood(rows.map((r) => r.mood).filter(Boolean));
    $("#top-mood").textContent = mood || "Neutral";

    drawGauge("gauge-quiz", avgQuiz, 100, "rgba(16,185,129,.9)");
    drawGauge("gauge-ready", avgReady, 100, "rgba(251,146,60,.9)");

    console.log("Drawing charts with data:", { sessions, avgQuiz, avgReady });
    drawTimeline(rows);
    drawRadar({ sessions, avgQuiz, avgReady });
  }

  function topMood(moods) {
    if (!moods?.length) return null;
    const m = new Map();
    for (const x of moods) m.set(x, (m.get(x) || 0) + 1);
    let best = null;
    let bestN = -1;
    for (const [k, v] of m.entries()) if (v > bestN) (best = k), (bestN = v);
    return best;
  }

  function drawGauge(canvasId, value, max, color) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    const c = ctx.getContext("2d");
    c.clearRect(0, 0, ctx.width, ctx.height);
    const w = ctx.width;
    const h = ctx.height;
    const r = Math.min(w / 2, h) - 6;
    const cx = w / 2;
    const cy = h;
    const start = Math.PI;
    const end = 2 * Math.PI;

    c.lineWidth = 10;
    c.strokeStyle = "rgba(148,163,184,.18)";
    c.beginPath();
    c.arc(cx, cy, r, start, end);
    c.stroke();

    const pct = Math.max(0, Math.min(1, (value || 0) / max));
    c.strokeStyle = color;
    c.beginPath();
    c.arc(cx, cy, r, start, start + pct * Math.PI);
    c.stroke();
  }

  let timelineChart = null;
  function drawTimeline(rows) {
    console.log("drawTimeline called with rows:", rows.length, rows);
    const container = document.getElementById("timeline-container");
    if (!container) {
      console.error("Timeline container not found");
      return;
    }
    container.innerHTML = "";
    if (!rows.length) {
      container.innerHTML = '<div class="flex items-center justify-center h-full text-slate-400">No quiz data yet. Take a quiz to see your progress trend.</div>';
      return;
    }
    container.innerHTML = '<canvas id="timeline-chart"></canvas>';
    const el = document.getElementById("timeline-chart");
    if (!el) {
      console.error("Timeline canvas element not found");
      return;
    }
    if (!chartLib) {
      console.error("Chart library not available");
      return;
    }
    const labels = rows.map((r) => (r.timestamp || "").slice(0, 10));
    const data = rows.map((r) => (typeof r.quiz_score === "number" ? r.quiz_score : null));
    console.log("Timeline data:", { labels, data });
    if (timelineChart) timelineChart.destroy();
    // Set explicit canvas dimensions
    el.width = el.offsetWidth;
    el.height = el.offsetHeight;
    
    console.log("Creating timeline chart with canvas:", { width: el.width, height: el.height });
    
    timelineChart = new chartLib(el, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "Quiz score",
            data,
            fill: true,
            borderColor: "rgba(16,185,129,.9)",
            backgroundColor: "rgba(16,185,129,.15)",
            tension: 0.25,
            spanGaps: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: "rgba(148,163,184,.7)" }, grid: { color: "rgba(148,163,184,.08)" } },
          y: { ticks: { color: "rgba(148,163,184,.7)" }, grid: { color: "rgba(148,163,184,.08)" }, min: 0, max: 100 },
        },
        animation: {
          onComplete: () => console.log("Timeline chart animation complete")
        }
      },
    });
    
    console.log("Timeline chart created successfully");
  }

  let radarChart = null;
  function drawRadar({ sessions, avgQuiz, avgReady }) {
    console.log("drawRadar called with:", { sessions, avgQuiz, avgReady });
    const container = document.getElementById("radar-container");
    if (!container) {
      console.error("Radar container not found");
      return;
    }
    container.innerHTML = "";
    if (sessions === 0) {
      container.innerHTML = '<div class="flex items-center justify-center h-full text-slate-400">No activity yet. Take a quiz or analyze your CV to see your skill radar.</div>';
      return;
    }
    container.innerHTML = '<canvas id="radar-chart"></canvas>';
    const el = document.getElementById("radar-chart");
    if (!el) {
      console.error("Radar canvas element not found");
      return;
    }
    if (!chartLib) {
      console.error("Chart library not available for radar");
      return;
    }
    const studyVolume = Math.min(100, (sessions || 0) * 10);
    const gaps = Math.max(0, 100 - (avgReady || 0));
    const matched = Math.min(100, avgReady || 0);
    const interviews = Math.min(100, Math.round((sessions || 0) * 6));
    const mastery = Math.min(100, Math.round((avgQuiz || 0) * 0.9));
    const vals = [studyVolume, gaps, matched, interviews, mastery];
    console.log("Radar values:", { studyVolume, gaps, matched, interviews, mastery, vals });
    if (radarChart) radarChart.destroy();
    // Set explicit canvas dimensions
    el.width = el.offsetWidth;
    el.height = el.offsetHeight;
    
    console.log("Creating radar chart with canvas:", { width: el.width, height: el.height });
    
    radarChart = new chartLib(el, {
      type: "radar",
      data: {
        labels: ["Study Volume", "Gaps", "Matched Skills", "Interviews", "Mastery"],
        datasets: [
          {
            data: vals,
            borderColor: "rgba(251,146,60,.95)",
            backgroundColor: "rgba(251,146,60,.12)",
            pointBackgroundColor: "rgba(251,146,60,.95)",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          r: {
            suggestedMin: 0,
            suggestedMax: 100,
            grid: { color: "rgba(148,163,184,.10)" },
            angleLines: { color: "rgba(148,163,184,.10)" },
            pointLabels: { color: "rgba(148,163,184,.85)", font: { size: 12 } },
            ticks: { display: false },
          },
        },
        animation: {
          onComplete: () => console.log("Radar chart animation complete")
        }
      },
    });
    
    console.log("Radar chart created successfully");
  }
}

function tabBtn(key, label) {
  return `<button class="btn text-sm" data-tab="${key}">${label}</button>`;
}

async function render() {
  const p = route();
  if (p === "/" || p === "") return renderHome();
  if (p.startsWith("/study")) return renderStudy();
  if (p.startsWith("/career")) return renderCareer();
  if (p.startsWith("/dashboard")) return renderDashboard();
  return renderHome();
}

window.addEventListener("hashchange", render);
render();

