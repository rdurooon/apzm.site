import { adminContent, fecharSidebar, showView } from "./layout.js";
import { escapeHtmlAdmin, formatarDataBR, showQuickWarning } from "./ui.js";

const siteToggleContainer = document.createElement("div");
siteToggleContainer.style.position = "absolute";
siteToggleContainer.style.top = "20px";
siteToggleContainer.style.right = "20px";
siteToggleContainer.className = "admin-site-toggle-container";
siteToggleContainer.style.alignItems = "center";
siteToggleContainer.style.gap = "10px";

const siteToggleLabel = document.createElement("span");
siteToggleLabel.textContent = "Site Online:";
siteToggleContainer.appendChild(siteToggleLabel);

const siteToggleWrapper = document.createElement("label");
siteToggleWrapper.className = "site-toggle";

const siteToggle = document.createElement("input");
siteToggle.type = "checkbox";
siteToggle.className = "site-toggle-checkbox";

const siteToggleSlider = document.createElement("span");
siteToggleSlider.className = "site-toggle-slider";

siteToggleWrapper.appendChild(siteToggle);
siteToggleWrapper.appendChild(siteToggleSlider);
siteToggleContainer.appendChild(siteToggleWrapper);

document.body.appendChild(siteToggleContainer);

// Inicializa estado
fetch("/api/site_status.json")
  .then((res) => res.json())
  .then((data) => {
    siteToggle.checked = data.online;
  })
  .catch((err) => console.error(err));

// Evento de mudança
siteToggle.addEventListener("change", async () => {
  const online = siteToggle.checked;
  try {
    const res = await fetch("/admin/toggle_site", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ online }),
    });
    const data = await res.json();
    if (data.success) {
      showQuickWarning(
        `Site ${online ? "online" : "offline"}!`,
        online ? "green" : "red"
      );
    } else {
      showQuickWarning("Erro ao alterar status do site!", "red");
    }
  } catch (err) {
    console.error(err);
    showQuickWarning("Erro de rede!", "red");
  }
});

async function fetchOverviewStats() {
  try {
    const res = await fetch("/admin/overview_stats");
    if (!res.ok) throw new Error("Falha ao carregar estatísticas do admin");
    return await res.json();
  } catch (err) {
    console.error(err);
    showQuickWarning("Não foi possível carregar o painel geral.", "red");
    return null;
  }
}

function formatLargeNumber(value) {
  if (typeof value !== "number") return value ?? "0";
  return value.toLocaleString("pt-BR");
}

function createDashboardCard(title, value, subtitle, extraClass = "") {
  const card = document.createElement("div");
  card.className = `dashboard-card ${extraClass}`.trim();
  card.innerHTML = `
    <h2>${escapeHtmlAdmin(title)}</h2>
    <div class="card-value">${escapeHtmlAdmin(value)}</div>
    ${subtitle ? `<div class="card-meta">${escapeHtmlAdmin(subtitle)}</div>` : ""}
  `;
  return card;
}

function createRecentCommentCard(commentData) {
  const card = document.createElement("div");
  card.className = "dashboard-card note-card";
  const commentText = commentData.comment || "Nenhum comentário encontrado.";
  const username = commentData.username || "—";
  const createdAt = commentData.created_at ? formatarDataBR(commentData.created_at) : "";
  const cardId = commentData.card_id || "Não informado";

  card.innerHTML = `
    <h2>Último comentário</h2>
    <div class="card-value">"${escapeHtmlAdmin(commentText)}"</div>
    <div class="card-meta">Por ${escapeHtmlAdmin(username)}${createdAt ? ` em ${escapeHtmlAdmin(createdAt)}` : ""}</div>
    <div class="card-meta">Card: ${escapeHtmlAdmin(cardId)}</div>
  `;
  return card;
}

function renderOverviewPage(data) {
  const dashboardGrid = document.createElement("div");
  dashboardGrid.className = "dashboard-grid";

  dashboardGrid.appendChild(createDashboardCard(
    "Status do site",
    data.online ? "Online" : "Offline",
    data.online ? "O site está disponível para visitantes" : "Apenas admins podem acessar enquanto estiver offline",
    "status-card"
  ));

  dashboardGrid.appendChild(createDashboardCard(
    "Visitas",
    formatLargeNumber(data.site_visits),
    "Contagem de acessos à home",
  ));

  dashboardGrid.appendChild(createDashboardCard(
    "Usuários",
    formatLargeNumber(data.total_users),
    "Total de usuários cadastrados",
  ));

  dashboardGrid.appendChild(createDashboardCard(
    "Administradores",
    formatLargeNumber(data.total_admins),
    "Contagem de admins ativos",
  ));

  dashboardGrid.appendChild(createDashboardCard(
    "Cards",
    formatLargeNumber(data.total_cards),
    "Cards no sistema",
  ));

  dashboardGrid.appendChild(createDashboardCard(
    "Comentários",
    formatLargeNumber(data.total_comments),
    "Total de comentários postados",
  ));

  dashboardGrid.appendChild(createRecentCommentCard(data.latest_comment || {}));
  return dashboardGrid;
}

async function showOverview() {
  showView("visao-geral");
  fecharSidebar();

  const page = document.createElement("div");
  page.className = "dynamic-page";
  adminContent.appendChild(page);
  const stats = await fetchOverviewStats();
  if (!stats || !page.isConnected) return;
  page.appendChild(renderOverviewPage(stats));
}

export { showOverview };
