const neuralCanvas = document.getElementById("neural-canvas");

const reviewForm = document.getElementById("review-form");
const nameInput = document.getElementById("rev-name");
const gmailInput = document.getElementById("rev-gmail");
const commentInput = document.getElementById("rev-comment");
const submitBtn = document.getElementById("submit-review-btn");
const submitLabel = submitBtn.querySelector(".btn-label");
const submitSpinner = submitBtn.querySelector(".spinner");
const formFeedback = document.getElementById("form-feedback");

const starButtons = Array.from(document.querySelectorAll(".star-btn"));
const ratingText = document.getElementById("rating-text");

const avgRatingEl = document.getElementById("avg-rating");
const avgStarsEl = document.getElementById("avg-stars");
const totalReviewsLabel = document.getElementById("total-reviews-label");
const breakdownRows = Array.from(document.querySelectorAll(".bd-row"));

const reviewsListEl = document.getElementById("reviews-list");
const feedSubtitle = document.getElementById("feed-subtitle");
const ownerModeBadge = document.getElementById("owner-mode-badge");

const ownerUnlockBtn = document.getElementById("owner-unlock-btn");
const ownerBtnLabel = document.getElementById("owner-btn-label");
const ownerModalBackdrop = document.getElementById("owner-modal-backdrop");
const ownerModal = document.getElementById("owner-modal");
const closeModalBtn = document.getElementById("close-modal-btn");
const cancelModalBtn = document.getElementById("cancel-modal-btn");
const ownerAuthForm = document.getElementById("owner-auth-form");
const ownerKeyInput = document.getElementById("owner-key-input");
const ownerAuthError = document.getElementById("owner-auth-error");

const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@(gmail\.com|googlemail\.com)$/i;
const ADMIN_STORAGE_KEY = "chatyt_owner_key";

let selectedRating = 5;
let adminKey = sessionStorage.getItem(ADMIN_STORAGE_KEY) || "";

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function setFormFeedback(type, message) {
  if (!message) {
    formFeedback.className = "feedback hidden";
    formFeedback.textContent = "";
    return;
  }
  formFeedback.className = `feedback ${type}`;
  formFeedback.textContent = message;
}

function setSubmitting(loading) {
  submitBtn.disabled = loading;
  submitLabel.textContent = loading ? "Publishing..." : "Publish Review";
  submitSpinner.classList.toggle("hidden", !loading);
}

function renderStarPicker(val) {
  selectedRating = val;
  starButtons.forEach((btn) => {
    const starVal = Number(btn.dataset.val);
    btn.classList.toggle("active", starVal <= val);
  });
  ratingText.textContent = `${val} / 5`;
}

starButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    renderStarPicker(Number(btn.dataset.val));
  });
});

function formatStars(count) {
  const filled = "★".repeat(count);
  const empty = "☆".repeat(5 - count);
  return `${filled}${empty}`;
}

function getInitials(name) {
  const parts = (name || "U").trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatDate(isoStr) {
  try {
    return new Date(isoStr).toLocaleString([], {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return isoStr;
  }
}

function updateSummary(data) {
  const total = data.total_reviews || 0;
  const avg = Number(data.average_rating || 0);
  avgRatingEl.textContent = avg.toFixed(1);
  totalReviewsLabel.textContent = `${total} ${total === 1 ? "review" : "reviews"}`;
  avgStarsEl.textContent = formatStars(Math.round(avg));

  const breakdown = data.breakdown || {};
  breakdownRows.forEach((row) => {
    const star = row.dataset.star;
    const count = Number(breakdown[star] || 0);
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    row.querySelector("i").style.width = `${pct}%`;
    row.querySelector("b").textContent = String(count);
  });
}

function renderReviews(reviews, isOwnerView) {
  reviewsListEl.innerHTML = "";

  if (!reviews || reviews.length === 0) {
    reviewsListEl.innerHTML = `
      <div class="empty-reviews">
        No reviews yet. Be the first to share your thoughts with your Gmail!
      </div>
    `;
    return;
  }

  reviews.forEach((rev) => {
    const card = document.createElement("article");
    card.className = "review-card";

    const gmailHtml = isOwnerView && rev.gmail
      ? `<div class="rc-gmail">✉ ${escapeHtml(rev.gmail)}</div>`
      : "";

    card.innerHTML = `
      <div class="rc-top">
        <div class="rc-author">
          <div class="rc-avatar">${escapeHtml(getInitials(rev.name))}</div>
          <div>
            <div class="rc-name">${escapeHtml(rev.name)}</div>
            <div class="rc-date">${escapeHtml(formatDate(rev.created_at))}</div>
          </div>
        </div>
        <div class="rc-stars" aria-label="${rev.rating} out of 5 stars">${formatStars(rev.rating)}</div>
      </div>
      ${gmailHtml}
      <p class="rc-comment">${escapeHtml(rev.comment)}</p>
    `;
    reviewsListEl.appendChild(card);
  });
}

function setOwnerUiState(unlocked) {
  ownerUnlockBtn.classList.toggle("unlocked", unlocked);
  ownerBtnLabel.textContent = unlocked ? "Lock Emails" : "Owner View";
  ownerModeBadge.classList.toggle("hidden", !unlocked);
  feedSubtitle.textContent = unlocked
    ? "Owner mode active · Reviewer Gmail addresses unlocked"
    : "Publicly visible feedback · Reviewer emails are hidden";
}

async function fetchReviews() {
  if (adminKey) {
    try {
      const res = await fetch("/api/reviews/admin", {
        headers: { "X-Admin-Key": adminKey },
      });
      if (res.ok) {
        const data = await res.json();
        setOwnerUiState(true);
        updateSummary(data);
        renderReviews(data.reviews, true);
        return;
      }
      // Stored key no longer valid
      adminKey = "";
      sessionStorage.removeItem(ADMIN_STORAGE_KEY);
    } catch {
      // Fall through to public view
    }
  }

  setOwnerUiState(false);
  const res = await fetch("/api/reviews");
  const data = await res.json();
  updateSummary(data);
  renderReviews(data.reviews, false);
}

reviewForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  setFormFeedback("", "");

  const name = nameInput.value.trim();
  const gmail = gmailInput.value.trim();
  const comment = commentInput.value.trim();

  if (name.length < 2) {
    setFormFeedback("error", "Please enter your name (at least 2 characters).");
    return;
  }
  if (!GMAIL_REGEX.test(gmail)) {
    setFormFeedback("error", "Please enter a valid Gmail address (e.g. yourname@gmail.com).");
    return;
  }
  if (comment.length < 5) {
    setFormFeedback("error", "Please write at least 5 characters in your review.");
    return;
  }

  setSubmitting(true);
  try {
    const res = await fetch("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        gmail,
        rating: selectedRating,
        comment,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "Could not submit review.");
    }

    reviewForm.reset();
    renderStarPicker(5);
    setFormFeedback("success", "Thank you! Your review is now live (your Gmail stays private).");
    await fetchReviews();
  } catch (err) {
    setFormFeedback("error", err.message || "Failed to publish review.");
  } finally {
    setSubmitting(false);
  }
});

/* ---------------- Owner Modal ---------------- */
function openOwnerModal() {
  ownerAuthError.classList.add("hidden");
  ownerAuthError.textContent = "";
  ownerKeyInput.value = "";
  ownerModalBackdrop.classList.remove("hidden");
  ownerModal.classList.remove("hidden");
  ownerKeyInput.focus();
}

function closeOwnerModal() {
  ownerModalBackdrop.classList.add("hidden");
  ownerModal.classList.add("hidden");
}

ownerUnlockBtn.addEventListener("click", async () => {
  if (adminKey) {
    adminKey = "";
    sessionStorage.removeItem(ADMIN_STORAGE_KEY);
    await fetchReviews();
    return;
  }
  openOwnerModal();
});

closeModalBtn.addEventListener("click", closeOwnerModal);
cancelModalBtn.addEventListener("click", closeOwnerModal);
ownerModalBackdrop.addEventListener("click", closeOwnerModal);

ownerAuthForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const candidate = ownerKeyInput.value.trim();
  if (!candidate) return;

  ownerAuthError.classList.add("hidden");
  try {
    const res = await fetch("/api/reviews/admin", {
      headers: { "X-Admin-Key": candidate },
    });
    if (!res.ok) {
      ownerAuthError.textContent = "Invalid owner key. Check REVIEW_ADMIN_KEY in .env.";
      ownerAuthError.classList.remove("hidden");
      return;
    }

    const data = await res.json();
    adminKey = candidate;
    sessionStorage.setItem(ADMIN_STORAGE_KEY, adminKey);
    closeOwnerModal();
    setOwnerUiState(true);
    updateSummary(data);
    renderReviews(data.reviews, true);
  } catch {
    ownerAuthError.textContent = "Failed to verify owner key.";
    ownerAuthError.classList.remove("hidden");
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeOwnerModal();
});

/* ---------------- Spotlight Hover Effect ---------------- */
document.querySelectorAll(".spotlight-card").forEach((card) => {
  card.addEventListener("mousemove", (e) => {
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    card.style.setProperty("--my", `${e.clientY - rect.top}px`);
  });
});

/* ---------------- Neural Constellation Canvas ---------------- */
function initNeuralCanvas() {
  if (!neuralCanvas) return;
  const ctx = neuralCanvas.getContext("2d");
  let width = 0;
  let height = 0;
  const mouse = { x: -9999, y: -9999 };
  const NODE_COUNT = 42;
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
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < MAX_DIST) {
          const alpha = (1 - dist / MAX_DIST) * 0.13;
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
      if (mDist < 180) {
        const alpha = (1 - mDist / 180) * 0.24;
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

initNeuralCanvas();
fetchReviews();
