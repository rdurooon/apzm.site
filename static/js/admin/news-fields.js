const targetCache = {
  cards: null,
};

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function getImageDimensions(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = reject;
    img.src = dataUrl;
  });
}

function isValidHttpUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

// Notícias: Editar (lista + modal)

function extractArray(payload, possibleKeys = []) {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object") {
    for (const k of possibleKeys) {
      if (Array.isArray(payload[k])) return payload[k];
    }
  }
  return [];
}

async function fetchVisibleCardsForNews() {
  if (targetCache.cards) return targetCache.cards;

  const res = await fetch("/admin/list_cards", {
    method: "GET",
    credentials: "same-origin",
    headers: { "X-Requested-With": "XMLHttpRequest" },
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`list_cards falhou: ${res.status} ${txt.slice(0, 120)}`);
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    const txt = await res.text().catch(() => "");
    throw new Error(`list_cards retornou não-JSON: ${contentType} ${txt.slice(0, 120)}`);
  }

  const payload = await res.json();
  const raw = extractArray(payload, ["cards", "items", "data"]);

  const visible = raw
    .filter(c => c && c.file && (c.visible === undefined || c.visible === true))
    .map(c => ({ title: String(c.title || c.file), file: String(c.file) }))
    .sort((a, b) => a.title.localeCompare(b.title, "pt-BR", { sensitivity: "base" }));

  targetCache.cards = visible;
  return visible;
}

async function fetchPartnersForNews() {
  const res = await fetch("/admin/list_partners", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "X-Requested-With": "XMLHttpRequest" },
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`list_partners falhou: ${res.status} ${txt.slice(0, 120)}`);
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    const txt = await res.text().catch(() => "");
    throw new Error(`list_partners retornou não-JSON: ${contentType} ${txt.slice(0, 120)}`);
  }

  const payload = await res.json();
  const raw = extractArray(payload, ["partners", "items", "data"]);

  const list = raw
    .filter(p => p && (p.nome || p.name || p.title))
    .map(p => ({
      nome: String(p.nome || p.name || p.title),
      file: String(p.file || p.slug || p.id || (p.nome || p.name || p.title)),
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }));

  return list;
}

// Cria um <select> bonito no mesmo estilo do input
function createTargetSelect(options, placeholderText = "Selecione...") {
  const sel = document.createElement("select");
  sel.style.flex = "1";
  sel.style.minWidth = "260px";
  sel.style.padding = "10px";
  sel.style.border = "2px solid #ddd";
  sel.style.borderRadius = "8px";
  sel.style.fontFamily = "Arial, sans-serif";
  sel.style.background = "white";

  const ph = document.createElement("option");
  ph.value = "";
  ph.textContent = placeholderText;
  sel.appendChild(ph);

  for (const opt of options) {
    const o = document.createElement("option");
    o.value = opt.value;
    o.textContent = opt.label;
    sel.appendChild(o);
  }

  return sel;
}

export { readFileAsDataURL, getImageDimensions, isValidHttpUrl, fetchVisibleCardsForNews, fetchPartnersForNews, createTargetSelect };
