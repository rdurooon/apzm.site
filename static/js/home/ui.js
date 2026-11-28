import { showToastWithMotion } from "../motion.js";

function isValidUrl(string) {
  // Aceita http, https e mailto
  if (string.startsWith("mailto:")) {
    return true;
  }
  try {
    const url = new URL(string);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch (err) {
    return false;
  }
}

function hideAllOverlays() {
  document.querySelectorAll(".popup-overlay.show").forEach(ov => ov.classList.remove("show"));
}

function blockScroll() {
  document.body.classList.add("no-scroll");
}

function unblockScroll() {
  document.body.classList.remove("no-scroll");
}

function updateScrollLock() {
  const anyOverlayShown = document.querySelectorAll(".popup-overlay.show").length > 0;
  if (anyOverlayShown) {
    blockScroll();
  } else {
    unblockScroll();
  }
}

function showQuickWarning(message, type = "error") {
  const toastContainer = document.getElementById("toast-container");

  const toastEl = document.createElement("div");
  toastEl.className = `toast toast-${type}`;
  toastEl.setAttribute("role", "alert");

  const icons = {
    success: "✓",
    error: "✕",
    warning: "⚠",
    info: "ℹ"
  };

  toastEl.innerHTML = `
    <span class="toast-icon">${icons[type] || icons.info}</span>
    <span class="toast-message">${escapeHtml(message)}</span>
    <button class="toast-close" aria-label="Fechar notificação">×</button>
  `;

  showToastWithMotion(toastContainer, toastEl);
}

function escapeHtml(text) {
  const map = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  };
  return text.replace(/[&<>"']/g, (char) => map[char]);
}

export { blockScroll, escapeHtml, hideAllOverlays, isValidUrl, showQuickWarning, updateScrollLock };
