const neuralCanvas = document.getElementById("neural-canvas");

const videoForm = document.getElementById("video-form");
const youtubeUrlInput = document.getElementById("youtube-url");
const loadBtn = document.getElementById("load-btn");
const loadBtnLabel = loadBtn.querySelector(".btn-label");
const loadSpinner = loadBtn.querySelector(".spinner");

const heroForm = document.getElementById("hero-form");
const heroUrlInput = document.getElementById("hero-url-input");
const heroLoadBtn = document.getElementById("hero-load-btn");

const waveform = document.getElementById("waveform");
const globalStatusText = document.getElementById("global-status-text");
const inspectChunksBtn = document.getElementById("inspect-chunks-btn");

const pipelineStatePill = document.getElementById("pipeline-state-pill");
const stageItems = Array.from(document.querySelectorAll(".stage-item"));

const statusBanner = document.getElementById("status-banner");
const videoCard = document.getElementById("video-card");
const cinemaFrame = document.getElementById("cinema-frame");
const scanBeam = document.getElementById("scan-beam");
const videoThumb = document.getElementById("video-thumb");
const playEmbedBtn = document.getElementById("play-embed-btn");
const videoExternalLink = document.getElementById("video-external-link");
const videoIdValue = document.getElementById("video-id-value");
const videoLang = document.getElementById("video-lang");
const videoChunks = document.getElementById("video-chunks");
const videoWords = document.getElementById("video-words");
const copyIdBtn = document.getElementById("copy-id-btn");
const clearChatBtn = document.getElementById("clear-chat-btn");

const headerDot = document.getElementById("header-dot");
const headerTitle = document.getElementById("header-title");
const headerSubtitle = document.getElementById("header-subtitle");
const metricQueries = document.getElementById("metric-queries");
const metricLatency = document.getElementById("metric-latency");

const messagesEl = document.getElementById("messages");
const emptyState = document.getElementById("empty-state");
const demoFillBtn = document.getElementById("demo-fill-btn");
const suggestionsEl = document.getElementById("suggestions");
const chatForm = document.getElementById("chat-form");
const questionInput = document.getElementById("question-input");
const sendBtn = document.getElementById("send-btn");

const drawerBackdrop = document.getElementById("drawer-backdrop");
const chunkDrawer = document.getElementById("chunk-drawer");
const closeDrawerBtn = document.getElementById("close-drawer-btn");
const chunkList = document.getElementById("chunk-list");

let activeVideoId = null;
let cachedChunksPreview = [];
let isBusy = false;
let queryCount = 0;
let stageTimer = null;

/* ---------------- Neural Constellation Canvas ---------------- */
function initNeuralCanvas() {
  if (!neuralCanvas) return;
  const ctx = neuralCanvas.getContext("2d");
  let width = 0;
  let height = 0;
  const mouse = { x: -9999, y: -9999 };
  const NODE_COUNT = 44;
  const MAX_DIST = 145;
  const nodes = [];

  function resize() {
    width = neuralCanvas.width = window.innerWidth;
    height = neuralCanvas.height = window.innerHeight;
  }

  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("mousemove", (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });

  for (let i = 0; i < NODE_COUNT; i++) {
    nodes.push({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.32,
      vy: (Math.random() - 0.5) * 0.32,
      r: Math.random() * 1.6 + 0.9,
      accent: i % 5 === 0,
    });
  }

  function frame() {
    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      a.x += a.vx;
      a.y += a.vy;
      if (a.x < 0 || a.x > width) a.vx *= -1;
      if (a.y < 0 || a.y > height) a.vy *= -1;

      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dist = Math.hypot(dx, dy);
        if (dist < MAX_DIST) {
          const alpha = (1 - dist / MAX_DIST) * 0.14;
          ctx.strokeStyle = a.accent || b.accent
            ? `rgba(255, 46, 76, ${alpha * 1.15})`
            : `rgba(148, 163, 184, ${alpha})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      const mdx = a.x - mouse.x;
      const mdy = a.y - mouse.y;
      const mDist = Math.hypot(mdx, mdy);
      if (mDist < 180) {
        const alpha = (1 - mDist / 180) * 0.25;
        ctx.strokeStyle = `rgba(45, 212, 191, ${alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(mouse.x, mouse.y);
        ctx.stroke();
      }

      ctx.fillStyle = a.accent ? "rgba(255, 46, 76, 0.55)" : "rgba(148, 163, 184, 0.42)";
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      ctx.fill();
    }

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

/* ---------------- Spotlight Hover Tracking ---------------- */
document.querySelectorAll(".spotlight-card").forEach((card) => {
  card.addEventListener("mousemove", (e) => {
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    card.style.setProperty("--my", `${e.clientY - rect.top}px`);
  });
});

/* ---------------- UI Helpers ---------------- */
function setBanner(type, message) {
  if (!message) {
    statusBanner.className = "status-banner hidden";
    statusBanner.textContent = "";
    return;
  }
  statusBanner.className = `status-banner ${type}`;
  statusBanner.textContent = message;
}

function setGlobalStatus(mode, text) {
  waveform.className = `waveform ${mode}`.trim();
  globalStatusText.textContent = text;
}

function setHeaderState(state, title, subtitle) {
  headerDot.className = `pulse-dot ${state}`;
  headerTitle.textContent = title;
  headerSubtitle.textContent = subtitle;
}

function setPipelineState(pillType, pillText, stageStatuses = {}) {
  pipelineStatePill.className = `state-pill ${pillType}`;
  pipelineStatePill.textContent = pillText;
  for (const item of stageItems) {
    const key = item.dataset.stage;
    item.className = "stage-item";
    if (stageStatuses[key]) {
      item.classList.add(stageStatuses[key]);
    }
  }
}

function startPipelineAnimation() {
  clearInterval(stageTimer);
  const stages = ["extract", "transcript", "index", "ready"];
  let idx = 0;

  const applyStep = (current) => {
    const map = {};
    stages.forEach((s, i) => {
      if (i < current) map[s] = "done";
      else if (i === current) map[s] = "running";
    });
    setPipelineState("active", "RUNNING", map);
  };

  applyStep(idx);
  stageTimer = setInterval(() => {
    if (idx < stages.length - 1) {
      idx += 1;
      applyStep(idx);
    }
  }, 850);
}

function finishPipelineAnimation(success) {
  clearInterval(stageTimer);
  if (success) {
    setPipelineState("done", "ONLINE", {
      extract: "done",
      transcript: "done",
      index: "done",
      ready: "done",
    });
  } else {
    setPipelineState("error", "FAILED", { extract: "error" });
  }
}

function setLoadingVideo(loading) {
  isBusy = loading;
  loadBtn.disabled = loading;
  youtubeUrlInput.disabled = loading;
  if (heroLoadBtn) heroLoadBtn.disabled = loading;
  if (heroUrlInput) heroUrlInput.disabled = loading;
  loadBtnLabel.textContent = loading ? "Indexing..." : "Extract ID & Build Index";
  loadSpinner.classList.toggle("hidden", !loading);
  scanBeam.classList.toggle("hidden", !loading);
}

function setAskingState(asking) {
  isBusy = asking;
  questionInput.disabled = asking || !activeVideoId;
  sendBtn.disabled = asking || !activeVideoId;
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatMessageText(rawText) {
  const escaped = escapeHtml(rawText.trim());
  const codeBlocks = [];

  const withPlaceholders = escaped.replace(/```(?:\w+)?\n([\s\S]*?)```/g, (_, code) => {
    const token = `@@CODEBLOCK_${codeBlocks.length}@@`;
    codeBlocks.push(`<pre><code>${code.trim()}</code></pre>`);
    return token;
  });

  const lines = withPlaceholders.split(/\r?\n/);
  const htmlParts = [];
  let listType = null;

  const formatInline = (line) =>
    line
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

  const closeList = () => {
    if (listType) {
      htmlParts.push(listType === "ul" ? "</ul>" : "</ol>");
      listType = null;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      continue;
    }

    if (trimmed.startsWith("@@CODEBLOCK_")) {
      closeList();
      const idx = Number(trimmed.replace("@@CODEBLOCK_", "").replace("@@", ""));
      htmlParts.push(codeBlocks[idx] || "");
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,4}\s+(.*)$/);
    if (headingMatch) {
      closeList();
      htmlParts.push(`<h4>${formatInline(headingMatch[1])}</h4>`);
      continue;
    }

    const ulMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    if (ulMatch) {
      if (listType !== "ul") {
        closeList();
        htmlParts.push("<ul>");
        listType = "ul";
      }
      htmlParts.push(`<li>${formatInline(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);
    if (olMatch) {
      if (listType !== "ol") {
        closeList();
        htmlParts.push("<ol>");
        listType = "ol";
      }
      htmlParts.push(`<li>${formatInline(olMatch[1])}</li>`);
      continue;
    }

    closeList();
    htmlParts.push(`<p>${formatInline(trimmed)}</p>`);
  }

  closeList();
  return htmlParts.join("") || `<p>${escaped}</p>`;
}

function appendMessage(role, text, latencyMs = null, streamReveal = false) {
  if (emptyState) {
    emptyState.classList.add("hidden");
  }

  const wrapper = document.createElement("div");
  wrapper.className = `msg ${role}`;

  const meta = document.createElement("div");
  meta.className = "msg-meta";
  const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  if (role === "user") {
    meta.innerHTML = `<span>${timeStr}</span><span class="msg-badge">YOU</span>`;
  } else if (role === "assistant") {
    const latTag = latencyMs != null ? `<span>${(latencyMs / 1000).toFixed(2)}s</span>` : "";
    meta.innerHTML = `<span class="msg-badge">GEMINI 3.6 FLASH · RAG</span>${latTag}<span>${timeStr}</span>`;
  } else {
    meta.innerHTML = `<span class="msg-badge">PIPELINE</span><span>${timeStr}</span>`;
  }

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble";

  wrapper.appendChild(meta);
  wrapper.appendChild(bubble);

  if (role === "assistant") {
    const footer = document.createElement("div");
    footer.className = "msg-footer";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "copy-ans-btn";
    copyBtn.textContent = "Copy answer";
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = "Copied";
        setTimeout(() => {
          copyBtn.textContent = "Copy answer";
        }, 1400);
      } catch {
        copyBtn.textContent = "Copy failed";
      }
    });
    footer.appendChild(copyBtn);
    wrapper.appendChild(footer);
  }

  messagesEl.appendChild(wrapper);
  clearChatBtn.disabled = false;

  if (streamReveal && role === "assistant") {
    const words = text.split(/(\s+)/);
    let idx = 0;
    let skipped = false;

    const finishNow = () => {
      skipped = true;
      bubble.innerHTML = formatMessageText(text);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    };

    bubble.addEventListener("click", finishNow, { once: true });

    const step = () => {
      if (skipped) return;
      idx = Math.min(idx + 3, words.length);
      const partial = words.slice(0, idx).join("");
      bubble.innerHTML = formatMessageText(partial) + (idx < words.length ? `<span class="stream-cursor"></span>` : "");
      messagesEl.scrollTop = messagesEl.scrollHeight;
      if (idx < words.length) {
        requestAnimationFrame(() => setTimeout(step, 18));
      }
    };
    step();
  } else {
    bubble.innerHTML = formatMessageText(text);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  return wrapper;
}

function appendTypingIndicator() {
  if (emptyState) {
    emptyState.classList.add("hidden");
  }
  const wrapper = document.createElement("div");
  wrapper.className = "msg assistant";

  const meta = document.createElement("div");
  meta.className = "msg-meta";
  meta.innerHTML = `<span class="msg-badge">SIMILARITY SEARCH · TOP-4 CHUNKS</span>`;

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble";
  bubble.innerHTML = `<div class="typing-dots"><span></span><span></span><span></span></div>`;

  wrapper.appendChild(meta);
  wrapper.appendChild(bubble);
  messagesEl.appendChild(wrapper);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return wrapper;
}

function resetCinemaFrame(videoId) {
  const existingIframe = cinemaFrame.querySelector("iframe");
  if (existingIframe) existingIframe.remove();

  videoThumb.src = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
  videoThumb.classList.remove("hidden");
  playEmbedBtn.classList.remove("hidden");
  videoExternalLink.classList.remove("hidden");
  videoExternalLink.href = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

function renderChunkDrawer(chunks) {
  chunkList.innerHTML = "";
  if (!chunks || !chunks.length) {
    chunkList.innerHTML = `<div class="chunk-item"><p>No chunk preview available.</p></div>`;
    return;
  }
  chunks.forEach((txt, i) => {
    const item = document.createElement("div");
    item.className = "chunk-item";
    item.innerHTML = `
      <div class="chunk-item-head">
        <span>CHUNK #${String(i + 1).padStart(2, "0")}</span>
        <span>${txt.length} chars</span>
      </div>
      <p>${escapeHtml(txt)}</p>
    `;
    chunkList.appendChild(item);
  });
}

function openDrawer() {
  renderChunkDrawer(cachedChunksPreview);
  drawerBackdrop.classList.remove("hidden");
  chunkDrawer.classList.remove("hidden");
}

function closeDrawer() {
  drawerBackdrop.classList.add("hidden");
  chunkDrawer.classList.add("hidden");
}

function clearMessages(keepEmptyState = true) {
  messagesEl.innerHTML = "";
  if (keepEmptyState && emptyState) {
    emptyState.classList.remove("hidden");
    messagesEl.appendChild(emptyState);
  }
  clearChatBtn.disabled = true;
}

/* ---------------- Core API Flows ---------------- */
async function loadYouTubeVideo(rawUrl) {
  if (isBusy) return;
  const url = (rawUrl || "").trim();
  if (!url) {
    setBanner("error", "Please paste a YouTube video link first.");
    return;
  }

  youtubeUrlInput.value = url;
  if (heroUrlInput) heroUrlInput.value = url;

  setLoadingVideo(true);
  startPipelineAnimation();
  setGlobalStatus("busy", "INGESTING · BUILDING FAISS VECTORS");
  setBanner("info", "Extracting Video ID, fetching captions, and vectorizing transcript...");
  setHeaderState("loading", "Indexing Video Stream...", "Chunking (850/200) → gemini-embedding-2 → FAISS");

  const startMs = performance.now();

  try {
    const res = await fetch("/api/load-video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "Failed to load video.");
    }

    const elapsedSec = ((performance.now() - startMs) / 1000).toFixed(2);
    finishPipelineAnimation(true);

    const isNewVideo = activeVideoId !== data.video_id;
    activeVideoId = data.video_id;
    cachedChunksPreview = data.chunks_preview || [];
    inspectChunksBtn.disabled = false;

    videoIdValue.textContent = data.video_id;
    videoLang.textContent = data.language.toUpperCase();
    videoChunks.textContent = String(data.chunk_count);
    videoWords.textContent = data.transcript_words.toLocaleString();
    resetCinemaFrame(data.video_id);
    videoCard.classList.remove("hidden");

    setGlobalStatus("active", `ARMED · VIDEO_ID ${data.video_id}`);
    setBanner(
      "success",
      data.cached
        ? `Restored cached FAISS index for ${data.video_id} (${elapsedSec}s).`
        : `Indexed ${data.chunk_count} vectors in ${elapsedSec}s.`
    );

    setHeaderState(
      "ready",
      `Stream Ready · ${data.video_id}`,
      `${data.transcript_words.toLocaleString()} words · ${data.chunk_count} FAISS vectors · k=4 similarity`
    );

    if (isNewVideo) {
      clearMessages(false);
    }

    appendMessage(
      "system",
      `Extracted Video ID **${data.video_id}** (${data.language} captions, ${data.chunk_count} indexed chunks). RAG pipeline armed and ready.`
    );

    suggestionsEl.classList.remove("hidden");
    questionInput.disabled = false;
    sendBtn.disabled = false;
    questionInput.placeholder = "Ask any question grounded in this video's transcript...";
    questionInput.focus();
  } catch (err) {
    finishPipelineAnimation(false);
    setGlobalStatus("", "ERROR · INGESTION FAILED");
    setBanner("error", err.message || "Could not load video.");
    if (!activeVideoId) {
      setHeaderState("idle", "Neural Stage Ready", "Paste a YouTube link to initialize transcript retrieval and vector search.");
    } else {
      setHeaderState("ready", `Stream Ready · ${activeVideoId}`, "Ready for questions");
    }
  } finally {
    setLoadingVideo(false);
  }
}

async function submitQuestion(questionText) {
  if (isBusy || !activeVideoId) return;
  const question = questionText.trim();
  if (!question) return;

  suggestionsEl.classList.add("hidden");
  appendMessage("user", question);
  questionInput.value = "";
  questionInput.style.height = "auto";

  setAskingState(true);
  setGlobalStatus("busy", "SYNTHESIZING · RETRIEVAL + GEMINI 3.6");
  const typingNode = appendTypingIndicator();
  const startMs = performance.now();

  try {
    const res = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        video_id: activeVideoId,
        question,
      }),
    });

    const data = await res.json();
    const latencyMs = performance.now() - startMs;
    typingNode.remove();

    if (!res.ok) {
      throw new Error(data.detail || "Failed to get an answer.");
    }

    queryCount += 1;
    metricQueries.textContent = String(queryCount);
    metricLatency.textContent = `${(latencyMs / 1000).toFixed(2)}s`;
    setGlobalStatus("active", `ARMED · VIDEO_ID ${activeVideoId}`);

    appendMessage("assistant", data.answer, latencyMs, true);
  } catch (err) {
    typingNode.remove();
    setGlobalStatus("active", `ARMED · VIDEO_ID ${activeVideoId}`);
    appendMessage("system", `Error: ${err.message || "Something went wrong."}`);
  } finally {
    setAskingState(false);
    questionInput.focus();
  }
}

/* ---------------- Event Listeners ---------------- */
videoForm.addEventListener("submit", (event) => {
  event.preventDefault();
  loadYouTubeVideo(youtubeUrlInput.value);
});

if (heroForm) {
  heroForm.addEventListener("submit", (event) => {
    event.preventDefault();
    loadYouTubeVideo(heroUrlInput.value);
  });
}

if (demoFillBtn) {
  demoFillBtn.addEventListener("click", () => {
    loadYouTubeVideo(demoFillBtn.dataset.url);
  });
}

playEmbedBtn.addEventListener("click", () => {
  if (!activeVideoId) return;
  const iframe = document.createElement("iframe");
  iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(activeVideoId)}?autoplay=1`;
  iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
  iframe.allowFullscreen = true;
  videoThumb.classList.add("hidden");
  playEmbedBtn.classList.add("hidden");
  videoExternalLink.classList.add("hidden");
  cinemaFrame.appendChild(iframe);
});

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitQuestion(questionInput.value);
});

questionInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    submitQuestion(questionInput.value);
  }
});

questionInput.addEventListener("input", () => {
  questionInput.style.height = "auto";
  questionInput.style.height = `${Math.min(questionInput.scrollHeight, 150)}px`;
});

suggestionsEl.addEventListener("click", (event) => {
  const chip = event.target.closest(".suggestion-chip");
  if (!chip || isBusy || !activeVideoId) return;
  submitQuestion(chip.textContent);
});

copyIdBtn.addEventListener("click", async () => {
  if (!activeVideoId) return;
  try {
    await navigator.clipboard.writeText(activeVideoId);
    copyIdBtn.textContent = "Copied";
    setTimeout(() => {
      copyIdBtn.textContent = "Copy";
    }, 1500);
  } catch {
    copyIdBtn.textContent = "Err";
  }
});

clearChatBtn.addEventListener("click", () => {
  clearMessages(!activeVideoId);
  if (activeVideoId) {
    appendMessage("system", `Session reset. Vector index for **${activeVideoId}** remains armed.`);
    suggestionsEl.classList.remove("hidden");
  }
});

inspectChunksBtn.addEventListener("click", openDrawer);
closeDrawerBtn.addEventListener("click", closeDrawer);
drawerBackdrop.addEventListener("click", closeDrawer);

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    youtubeUrlInput.focus();
    youtubeUrlInput.select();
  } else if (event.key === "Escape") {
    closeDrawer();
  }
});

initNeuralCanvas();

const initialParams = new URLSearchParams(window.location.search);
const prefillUrl = initialParams.get("url");
if (prefillUrl && prefillUrl.trim()) {
  loadYouTubeVideo(prefillUrl.trim());
}
