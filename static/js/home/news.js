import { closeSidebar } from "./navigation.js";
import { escapeHtml, hideAllOverlays, isValidUrl, showQuickWarning, updateScrollLock } from "./ui.js";

const newsBtn = document.getElementById("news-btn");
const newsOverlay = document.getElementById("news-popup-overlay");
const newsClose = document.getElementById("news-popup-close");
const newsList = document.getElementById("news-list");

const NEWS_PAGE_SIZE = 5;
let newsAll = [];
let newsShown = 0;
let newsRequest;

function ensureNewsLoaded() {
  newsRequest ||= loadNews().finally(() => { newsRequest = undefined; });
  return newsRequest;
}

async function loadNews() {
  try {
    const res = await fetch("/api/news.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`Falha ao carregar notícias: ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error("Resposta de notícias inválida.");
    newsAll = sortNewsNewestFirst(data);
    renderNewsPage(true);
    hydrateNewsImages();
  } catch (err) {
    newsList.innerHTML = '<div class="news-item news-empty"><p>Não foi possível carregar as notícias.</p><button type="button" class="news-load-more" id="news-retry">Tentar novamente</button></div>';
    console.error("Erro ao carregar notícias:", err);
  }
}

function hydrateNewsImages() {
  if (!newsOverlay || !newsOverlay.classList.contains("show")) return;

  // promove data-src -> src apenas quando a popup estiver aberta
  newsList.querySelectorAll('img[data-src]').forEach((img) => {
    img.src = img.getAttribute("data-src");
    img.removeAttribute("data-src");
  });
}

function parseDateSafe(s) {
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : 0;
}

function sortNewsNewestFirst(items) {
  return (items || []).slice().sort((a, b) => {
    const ta = parseDateSafe(a.created_at);
    const tb = parseDateSafe(b.created_at);
    return tb - ta;
  });
}

function openNewsPopup() {
  if (!newsOverlay) return;
  newsOverlay.classList.add("show");
  updateScrollLock();
  hydrateNewsImages();
}

function closeNewsPopup() {
  if (!newsOverlay) return;
  newsOverlay.classList.remove("show");
  updateScrollLock();
}

function renderNewsPage(reset = false) {
  if (!newsList) return;

  if (reset) {
    newsShown = 0;
    newsList.innerHTML = "";
  }

  if (!newsAll || newsAll.length === 0) {
    newsList.innerHTML = `<div class="news-item news-empty"><p>Nenhuma notícia no momento.</p></div>`;
    return;
  }

  const nextSlice = newsAll.slice(newsShown, newsShown + NEWS_PAGE_SIZE);
  newsShown += nextSlice.length;

  const html = nextSlice.map((n) => {
    const title = escapeHtml(n.title || "");
    const subtitle = escapeHtml(n.subtitle || "");
    const text = n.text_formatted || escapeHtml(n.text || "");
    const img = (n.image || "").trim();
    const imgHtml = img
      ? `<img
          data-src="/static/images/news/${encodeURIComponent(img)}"
          alt="${title}"
          loading="lazy"
          decoding="async"
        >`
      : "";

    let buttonHtml = "";
    if (n.button && typeof n.button === "object") {
      const bText = escapeHtml(n.button.text || "Abrir");
      const bType = (n.button.type || "url").trim();
      const bTarget = (n.button.target || n.button.url || "").trim();

      if (bTarget) {
        buttonHtml = `
          <button
            class="news-btn-link"
            type="button"
            data-action="${escapeHtml(bType)}"
            data-target="${escapeHtml(bTarget)}"
          >${bText}</button>
        `;
      }
    }

    return `
      <div class="news-item">
        <h3>${title}</h3>
        ${subtitle ? `<h4>${subtitle}</h4>` : ""}
        ${imgHtml}
        ${text ? `<p>${text}</p>` : ""}
        ${buttonHtml}
      </div>
    `;
  }).join("");

  // adiciona os próximos itens (sem re-renderizar tudo)
  newsList.insertAdjacentHTML("beforeend", html);

  // remove “Carregar mais” antigo (se existir) e recria se ainda houver mais
  const oldMore = document.getElementById("news-load-more");
  if (oldMore) oldMore.remove();

  const remaining = newsAll.length - newsShown;
  if (remaining > 0) {
    newsList.insertAdjacentHTML(
      "beforeend",
      `
        <button id="news-load-more" class="news-load-more" type="button" aria-label="Carregar mais notícias">
          Carregar mais ⇊
        </button>
      `
    );
  }
}

function openPartnerByFile(partnerFile) {
  const el = document.querySelector(`.parceiro[data-file="${CSS.escape(partnerFile)}"]`);
  if (!el) {
    showQuickWarning("Parceiro não encontrado.", "error");
    return;
  }
  el.click();
}

function openCardByFile(cardFile) {
  const cardEl = Array.from(document.querySelectorAll(".card")).find((c) => {
    return c.dataset.file === cardFile;
  });

  if (!cardEl) {
    showQuickWarning("Mapa/História não encontrado.", "error");
    return;
  }
  cardEl.click();
}

function getGmailComposeUrl(emailUri) {
  const t = String(emailUri || "").trim();
  if (!t.startsWith("mailto:")) return t;
  const email = t.substring(7);
  return `https://mail.google.com/mail/u/0/?fs=1&to=${encodeURIComponent(email)}&tf=cm`;
}

function handleNewsAction(type, target) {
  const t = String(type || "").toLowerCase();
  const trg = String(target || "").trim();
  if (!trg) return;

  if (t === "url") {
    if (!isValidUrl(trg)) {
      showQuickWarning("Link inválido.", "error");
      return;
    }
    let finalUrl = trg;
    if (trg.startsWith("mailto:")) {
      finalUrl = getGmailComposeUrl(trg);
    }
    window.open(finalUrl, "_blank", "noopener,noreferrer");
    return;
  }

  if (t === "partner") {
    closeNewsPopup();
    openPartnerByFile(trg);
    return;
  }

  if (t === "card") {
    closeNewsPopup();
    openCardByFile(trg);
    return;
  }

  if (t === "news") {
    openNewsPopup();
    return;
  }

  showQuickWarning("Ação do botão desconhecida.", "error");
}

// ✅ UM listener só (evita duplicar evento a cada render)
if (newsList) {
  newsList.addEventListener("click", (e) => {
    if (e.target.closest("#news-retry")) {
      ensureNewsLoaded();
      return;
    }
    const loadMoreBtn = e.target.closest("#news-load-more");
    if (loadMoreBtn) {
      renderNewsPage(false);
      hydrateNewsImages();
      return;
    }

    const btn = e.target.closest(".news-btn-link[data-action][data-target]");
    if (!btn) return;

    const action = btn.getAttribute("data-action");
    const target = btn.getAttribute("data-target");
    handleNewsAction(action, target);
  });
}

if (newsBtn) {
  newsBtn.addEventListener("click", async () => {
    await ensureNewsLoaded();
    openNewsPopup();
  });
}

if (newsClose) newsClose.addEventListener("click", closeNewsPopup);

if (newsOverlay) {
  newsOverlay.addEventListener("click", (e) => {
    if (e.target === newsOverlay) closeNewsPopup();
  });
}

const sidebarNewsBtn = document.getElementById("btn-news");
if (sidebarNewsBtn) {
  sidebarNewsBtn.addEventListener("click", async () => {
    closeSidebar();
    await ensureNewsLoaded();
    openNewsPopup();
  });
}
