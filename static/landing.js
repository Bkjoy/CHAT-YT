const neuralCanvas = document.getElementById("neural-canvas");
const quickLaunchForm = document.getElementById("quick-launch-form");
const quickLaunchInput = document.getElementById("quick-launch-input");

const stageNodes = Array.from(document.querySelectorAll(".p-node"));
const wfScenes = Array.from(document.querySelectorAll(".wf-scene"));
const wfStageCounter = document.getElementById("wf-stage-counter");
const wfProgressFill = document.getElementById("wf-progress-fill");
const wfPlayBtn = document.getElementById("wf-play-btn");
const wfNextBtn = document.getElementById("wf-next-btn");

const bpBadge = document.getElementById("bp-badge");
const bpSymbol = document.getElementById("bp-symbol");
const bpTitle = document.getElementById("bp-title");
const bpDesc = document.getElementById("bp-desc");
const bpBullets = document.getElementById("bp-bullets");
const bpFile = document.getElementById("bp-file");
const bpCode = document.getElementById("bp-code");

const PIPELINE_STEPS = [
  {
    badge: "STAGE 01 // URL INGESTION",
    symbol: "extract_video_id(url_or_id)",
    title: "Automatic YouTube Video ID Extraction",
    desc: "Users only supply a raw YouTube URL. The parser normalizes standard watch links, shortened youtu.be links, Shorts, Live streams, and embed URLs, validating the exact 11-character video ID.",
    bullets: [
      "Handles <code>youtube.com/watch?v=ID</code>, <code>youtu.be/ID</code>, <code>/shorts/ID</code>, and <code>/live/ID</code>",
      "Strips timestamps &amp; playlist parameters cleanly with <code>urllib.parse</code>",
      "Validates with strict 11-character regex before fetching transcripts",
    ],
    file: "pipeline.py",
    code: `VIDEO_ID_PATTERN = re.compile(r"^[a-zA-Z0-9_-]{11}$")

def extract_video_id(url_or_id: str) -> str:
    parsed = urlparse(value)
    if host == "youtu.be":
        candidate = parsed.path.lstrip("/").split("/")[0]
    elif parsed.path == "/watch":
        candidate = parse_qs(parsed.query).get("v", [None])[0]
    return candidate`,
  },
  {
    badge: "STAGE 02 // TRANSCRIPT API",
    symbol: "YouTubeTranscriptApi().fetch(video_id)",
    title: "Spoken Caption Retrieval & Fallback",
    desc: "Once the video ID is extracted, the backend fetches the English transcript via YouTubeTranscriptApi and joins all timestamped caption snippets into a unified text stream.",
    bullets: [
      "Primary fetch targets <code>languages=['en']</code> matching your original pipeline",
      "Gracefully falls back to regional English or available tracks via <code>api.list(video_id)</code>",
      "Surfaces clear HTTP errors when transcripts are disabled or unavailable",
    ],
    file: "pipeline.py",
    code: `api_instance = YouTubeTranscriptApi()
try:
    transcript_list = api_instance.fetch(video_id, languages=["en"])
except NoTranscriptFound:
    available = list(api_instance.list(video_id))
    selected = next((t for t in available if t.language_code.startswith("en")), available[0])
    transcript_list = selected.fetch()

transcript = " ".join(chunk.text for chunk in transcript_list)`,
  },
  {
    badge: "STAGE 03 // TEXT SPLITTER",
    symbol: "RecursiveCharacterTextSplitter(850, 200)",
    title: "Overlapping Semantic Chunking",
    desc: "Raw transcript text is segmented into 850-character documents with a 200-character sliding overlap so ideas that span boundaries stay intact for vector retrieval.",
    bullets: [
      "Preserves exact <code>chunk_size=850</code> and <code>chunk_overlap=200</code> parameters",
      "Splits recursively along natural boundaries before falling back to characters",
      "Produces LangChain <code>Document</code> objects ready for embedding",
    ],
    file: "pipeline.py",
    code: `splitter = RecursiveCharacterTextSplitter(
    chunk_size=850,
    chunk_overlap=200,
)
chunks = splitter.create_documents([transcript])`,
  },
  {
    badge: "STAGE 04 // DENSE EMBEDDINGS",
    symbol: "GoogleGenerativeAIEmbeddings('gemini-embedding-2')",
    title: "High-Dimensional Semantic Encoding",
    desc: "Each 850-character transcript chunk is projected into dense vector space using Google's gemini-embedding-2 model so questions match by meaning rather than exact keywords.",
    bullets: [
      "Uses <code>GoogleGenerativeAIEmbeddings(model='gemini-embedding-2')</code>",
      "Captures conceptual similarity across paraphrased questions",
      "Authenticated securely via <code>.env</code> loaded from the project root",
    ],
    file: "pipeline.py",
    code: `embeddings = GoogleGenerativeAIEmbeddings(
    model="gemini-embedding-2"
)`,
  },
  {
    badge: "STAGE 05 // VECTOR STORE",
    symbol: "FAISS.from_documents(chunks, embeddings)",
    title: "In-Memory FAISS Similarity Indexing",
    desc: "Embedded transcript chunks are indexed into FAISS and wrapped as a top-4 similarity retriever. FastAPI caches each built index by video_id for instant follow-up queries.",
    bullets: [
      "Configured with <code>search_type='similarity'</code> and <code>search_kwargs={'k': 4}</code>",
      "FastAPI LRU cache retains up to 20 video indices in memory",
      "Prevents redundant re-embedding on multi-turn Q&amp;A",
    ],
    file: "pipeline.py",
    code: `vector_store = FAISS.from_documents(chunks, embeddings)
retriever = vector_store.as_retriever(
    search_type="similarity",
    search_kwargs={"k": 4},
)`,
  },
  {
    badge: "STAGE 06 // LCEL SYNTHESIS",
    symbol: "parallel_chain | prompt | model | parser",
    title: "Transcript-Grounded Gemini 3.6 Flash Chain",
    desc: "Your exact LangChain Expression Language chain retrieves the top 4 chunks in parallel with the question, formats them into the constrained prompt, and streams a grounded answer.",
    bullets: [
      "<code>RunnableParallel</code> pairs formatted context with <code>RunnablePassthrough()</code>",
      "Prompt enforces answering strictly from the transcript or saying you don't know",
      "Powered by <code>ChatGoogleGenerativeAI(model='gemini-3.6-flash')</code> + <code>StrOutputParser()</code>",
    ],
    file: "pipeline.py",
    code: `model = ChatGoogleGenerativeAI(model="gemini-3.6-flash")
parallel_chain = RunnableParallel({
    "context": retriever | RunnableLambda(format_docs),
    "question": RunnablePassthrough(),
})
main_chain = parallel_chain | prompt | model | StrOutputParser()`,
  },
];

let currentStep = 0;
let autoPlayEnabled = true;
let autoPlayTimer = null;

function renderStep(index) {
  const step = PIPELINE_STEPS[index];
  if (!step) return;
  currentStep = index;

  stageNodes.forEach((node, i) => {
    node.classList.toggle("active", i === index);
  });

  wfScenes.forEach((scene, i) => {
    scene.classList.toggle("active", i === index);
  });

  if (wfStageCounter) {
    wfStageCounter.textContent = `SIMULATION · STAGE 0${index + 1} / 0${PIPELINE_STEPS.length}`;
  }
  if (wfProgressFill) {
    wfProgressFill.style.width = `${((index + 1) / PIPELINE_STEPS.length) * 100}%`;
  }

  bpBadge.textContent = step.badge;
  bpSymbol.textContent = step.symbol;
  bpTitle.textContent = step.title;
  bpDesc.textContent = step.desc;
  bpBullets.innerHTML = step.bullets.map((b) => `<li>${b}</li>`).join("");
  bpFile.textContent = step.file;
  bpCode.textContent = step.code;
}

function startAutoPlay() {
  clearInterval(autoPlayTimer);
  if (!autoPlayEnabled) return;
  autoPlayTimer = setInterval(() => {
    renderStep((currentStep + 1) % PIPELINE_STEPS.length);
  }, 3400);
}

stageNodes.forEach((node) => {
  node.addEventListener("click", () => {
    renderStep(Number(node.dataset.step));
    startAutoPlay();
  });
});

if (wfPlayBtn) {
  wfPlayBtn.addEventListener("click", () => {
    autoPlayEnabled = !autoPlayEnabled;
    wfPlayBtn.textContent = autoPlayEnabled ? "⏸ Pause" : "▶ Auto-Play";
    if (autoPlayEnabled) {
      startAutoPlay();
    } else {
      clearInterval(autoPlayTimer);
    }
  });
}

if (wfNextBtn) {
  wfNextBtn.addEventListener("click", () => {
    renderStep((currentStep + 1) % PIPELINE_STEPS.length);
    startAutoPlay();
  });
}

const pipelineLockCard = document.getElementById("pipeline-lock-card");
const pipelineUnlockForm = document.getElementById("pipeline-unlock-form");
const pipelineEmailInput = document.getElementById("pipeline-email-input");
const pipelineUnlockBtn = document.getElementById("pipeline-unlock-btn");
const pipelineUnlockError = document.getElementById("pipeline-unlock-error");
const workflowShell = document.getElementById("workflow-shell");

const PIPELINE_UNLOCK_KEY = "chatyt_pipeline_unlocked_email";
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function revealWorkflowShell() {
  if (pipelineLockCard) pipelineLockCard.classList.add("hidden");
  if (workflowShell) workflowShell.classList.remove("hidden");
  renderStep(0);
  startAutoPlay();
}

const savedPipelineEmail = sessionStorage.getItem(PIPELINE_UNLOCK_KEY);
if (savedPipelineEmail && EMAIL_REGEX.test(savedPipelineEmail)) {
  revealWorkflowShell();
} else {
  renderStep(0);
}

if (pipelineUnlockForm) {
  pipelineUnlockForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (pipelineUnlockError) {
      pipelineUnlockError.classList.add("hidden");
      pipelineUnlockError.textContent = "";
    }

    const email = (pipelineEmailInput.value || "").trim().toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      pipelineUnlockError.textContent = "Please enter a valid email address (e.g. you@gmail.com).";
      pipelineUnlockError.classList.remove("hidden");
      return;
    }

    pipelineUnlockBtn.disabled = true;
    try {
      const res = await fetch("/api/pipeline-unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Could not unlock pipeline view.");
      }
      sessionStorage.setItem(PIPELINE_UNLOCK_KEY, data.email || email);
      revealWorkflowShell();
    } catch (err) {
      pipelineUnlockError.textContent = err.message || "Could not unlock pipeline view.";
      pipelineUnlockError.classList.remove("hidden");
    } finally {
      pipelineUnlockBtn.disabled = false;
    }
  });
}

/* ---------------- Quick Launch Into Working Studio ---------------- */
if (quickLaunchForm) {
  quickLaunchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const url = quickLaunchInput.value.trim();
    if (!url) {
      window.location.href = "/app";
      return;
    }
    window.location.href = `/app?url=${encodeURIComponent(url)}`;
  });
}

/* ---------------- Spotlight Hover Effect ---------------- */
document.querySelectorAll(".spotlight-card").forEach((card) => {
  card.addEventListener("mousemove", (e) => {
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    card.style.setProperty("--my", `${e.clientY - rect.top}px`);
  });
});

/* ---------------- Scroll Reveal ---------------- */
const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        observer.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.12 }
);

document.querySelectorAll(".reveal").forEach((el) => observer.observe(el));

/* ---------------- Neural Constellation Canvas ---------------- */
function initNeuralCanvas() {
  if (!neuralCanvas) return;
  const ctx = neuralCanvas.getContext("2d");
  let width = 0;
  let height = 0;
  const mouse = { x: -9999, y: -9999 };
  const NODE_COUNT = 48;
  const MAX_DIST = 150;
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
      vx: (Math.random() - 0.5) * 0.34,
      vy: (Math.random() - 0.5) * 0.34,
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
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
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

      const mDist = Math.hypot(a.x - mouse.x, a.y - mouse.y);
      if (mDist < 190) {
        const alpha = (1 - mDist / 190) * 0.25;
        ctx.strokeStyle = `rgba(45, 212, 191, ${alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(mouse.x, mouse.y);
        ctx.stroke();
      }

      ctx.fillStyle = a.accent ? "rgba(255, 46, 76, 0.58)" : "rgba(148, 163, 184, 0.44)";
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      ctx.fill();
    }

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

initNeuralCanvas();
