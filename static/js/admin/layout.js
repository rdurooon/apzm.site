const hamburger = document.getElementById("hamburger");
const sidebar = document.getElementById("sidebar");
const mapsItem = document.getElementById("maps-stories");
const usersItem = document.getElementById("users");

const adminContainer = document.querySelector(".admin-container"); // logo + título
const usersListContainer = document.getElementById("users-list-container");
const adminContent = document.getElementById("admin-content");
const cardsListContainer = document.getElementById("cards-list-container");
const linkarContainer = document.getElementById("linkarContainer");
const adminHeader = document.getElementById("admin-header");
let viewVersion = 0;
let sectionGuard;
let shouldWarnBeforeUnload;

function setSectionGuard(guard, warnBeforeUnload) {
  sectionGuard = guard;
  shouldWarnBeforeUnload = warnBeforeUnload;
}

function canChangeSection() {
  return !sectionGuard || sectionGuard();
}

window.addEventListener("beforeunload", (event) => {
  if (shouldWarnBeforeUnload?.()) {
    event.preventDefault();
    event.returnValue = true;
  }
});
function setHeaderVisible(visible) {
  if (!adminHeader) return;
  adminHeader.style.display = visible ? "block" : "none";
}

function clearAdminContent() {
  viewVersion += 1;
  setSectionGuard(undefined, undefined);
  document.body.classList.remove("admin-overview-active");
  if (!adminContent) return;

  // remove qualquer tela “full page” que você tiver inserido no admin-content
  const dynamic = adminContent.querySelector(".dynamic-page");
  if (dynamic) dynamic.remove();

  // limpa listas (views fixas)
  if (usersListContainer) {
    usersListContainer.innerHTML = "";
    usersListContainer.classList.remove("news-list-view");
  }
  if (cardsListContainer) cardsListContainer.innerHTML = "";
  if (linkarContainer) linkarContainer.innerHTML = "";

  // esconde views fixas
  if (usersListContainer) usersListContainer.style.display = "none";
  if (cardsListContainer) cardsListContainer.style.display = "none";
  if (linkarContainer) linkarContainer.style.display = "none";

  // remove search
  const existingSearchContainer = document.querySelector("#users-search-container");
  if (existingSearchContainer) existingSearchContainer.remove();
}

function showView(viewName) {
  clearAdminContent();
  const version = viewVersion;
  setHeaderVisible(false);
  document.body.classList.toggle("admin-overview-active", viewName === "visao-geral");

  if (viewName === "users") usersListContainer.style.display = "grid";
  if (viewName === "cards") cardsListContainer.style.display = "grid";
  if (viewName === "linkar") linkarContainer.style.display = "grid";
  return () => version === viewVersion;
}

function showDynamicPage(el) {
  clearAdminContent();
  setHeaderVisible(false);
  document.body.classList.remove("admin-overview-active");

  el.classList.add("dynamic-page");
  adminContent.appendChild(el);
}

// Função: Abrir/Fechar Sidebar

function toggleSidebar() {
  sidebar.classList.toggle("active");

  if (sidebar.classList.contains("active")) {
    hamburger.innerHTML = "✖";
    hamburger.style.color = "white";
  } else {
    hamburger.innerHTML = "&#9776;";
    hamburger.style.color = "darkgreen";
  }
}

// Fechar sidebar automaticamente

function fecharSidebar() {
  if (sidebar.classList.contains("active")) {
    sidebar.classList.remove("active");
    hamburger.innerHTML = "&#9776;";
    hamburger.style.color = "darkgreen";
  }
}

const newsItem = document.getElementById("news");

// Função: Toggle Submenu Notícias

function toggleNewsSubmenu() {
  newsItem.classList.toggle("open");
}

// Função: Toggle Submenu Mapas/Historias

function toggleMapsSubmenu() {
  mapsItem.classList.toggle("open");
}

// Função: Toggle Submenu Usuários

function toggleUsersSubmenu() {
  usersItem.classList.toggle("open");
}

function togglePartnersSubmenu() {
  const item = document.getElementById("partners");
  item.classList.toggle("open");
}

function limparConteudoPrincipal() {
  clearAdminContent();
  setHeaderVisible(false);
  if (usersListContainer) {
    usersListContainer.classList.remove("news-list-view");
  }
}


function hideExtraContainers() {
  const u = document.getElementById("users-list-container");
  const c = document.getElementById("cards-list-container");
  const l = document.getElementById("linkarContainer");

  if (u) u.style.display = "none";
  if (c) c.style.display = "none";
  if (l) l.style.display = "none";
}

export { adminContainer, adminContent, cardsListContainer, linkarContainer, usersListContainer, fecharSidebar, hideExtraContainers, limparConteudoPrincipal, showDynamicPage, showView, toggleMapsSubmenu, toggleNewsSubmenu, togglePartnersSubmenu, toggleSidebar, toggleUsersSubmenu };
export { canChangeSection, setSectionGuard };
