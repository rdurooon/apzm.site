import { showQuickWarning } from "./admin/ui.js";
import { canChangeSection, toggleMapsSubmenu, toggleNewsSubmenu, togglePartnersSubmenu, toggleSidebar, toggleUsersSubmenu } from "./admin/layout.js";
import { showOverview } from "./admin/overview.js";

const actions = {
  "#hamburger": toggleSidebar,
  "#maps-stories": toggleMapsSubmenu,
  "#users": toggleUsersSubmenu,
  "#news": toggleNewsSubmenu,
  "#partners": togglePartnersSubmenu,
};

const sectionLoaders = {
  "#visao-geral": () => showOverview,
  "#users-submenu #gerenciar-usuarios": async () => (await import("./admin/users.js")).gerenciarUsuarios,
  "#maps-submenu .add-map-story": async () => (await import("./admin/cards.js")).adicionarCards,
  "#maps-submenu .edit-map-story": async () => (await import("./admin/cards.js")).editarCards,
  "#maps-submenu .write-story": async () => (await import("./admin/stories.js")).abrirSubguiaEscrever,
  "#maps-submenu #linkar-map-story": async () => (await import("./admin/links.js")).abrirSubguiaLinkar,
  "#news-submenu .add-news": async () => (await import("./admin/news-create.js")).adicionarNoticia,
  "#news-submenu .edit-news": async () => (await import("./admin/news.js")).editarNoticias,
  "#partners-submenu .add-partner": async () => (await import("./admin/partners.js")).createPartner,
  "#partners-submenu .edit-partner": async () => (await import("./admin/partners.js")).editPartners,
};

for (const [selector, handler] of Object.entries(actions)) {
  document.querySelector(selector)?.addEventListener("click", handler);
}

let sectionVersion = 0;
for (const [selector, load] of Object.entries(sectionLoaders)) {
  document.querySelector(selector)?.addEventListener("click", async () => {
    const version = ++sectionVersion;
    try {
      const show = await load();
      if (version === sectionVersion && canChangeSection()) await show();
    } catch (error) {
      if (version !== sectionVersion) return;
      console.error("Erro ao abrir a seção administrativa:", error);
      showQuickWarning("Não foi possível abrir esta seção.");
    }
  });
}

const sidebar = document.getElementById("sidebar");
const hamburger = document.getElementById("hamburger");
sidebar.classList.add("active");
hamburger.textContent = "✖";
hamburger.style.color = "white";
