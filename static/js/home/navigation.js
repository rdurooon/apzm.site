import { updateScrollLock } from "./ui.js";

const menuBtn = document.getElementById("menu-btn");
const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebar-overlay");
const sidebarClose = document.getElementById("sidebar-close");

function openSidebar() {
  sidebar.classList.add("open");
  sidebarOverlay.classList.add("show");
  menuBtn.classList.add("open");
}

function closeSidebar() {
  sidebar.classList.remove("open");
  sidebarOverlay.classList.remove("show");
  menuBtn.classList.remove("open");
}

menuBtn.addEventListener("click", () => sidebar.classList.contains("open") ? closeSidebar() : openSidebar());
sidebarClose.addEventListener("click", closeSidebar);
sidebarOverlay.addEventListener("click", closeSidebar);

// Quem Somos
const btnWhoUs = document.getElementById("btn-who-us");
const whoUsOverlay = document.getElementById("who-us-popup-overlay");
const whoUsClose = document.getElementById("who-us-popup-close");

if (btnWhoUs && whoUsOverlay && whoUsClose) {
  btnWhoUs.addEventListener("click", () => {
    closeSidebar();
    whoUsOverlay.classList.add("show");
  });

  whoUsClose.addEventListener("click", () => whoUsOverlay.classList.remove("show"));
  whoUsOverlay.addEventListener("click", (e) => {
    if (e.target === whoUsOverlay) whoUsOverlay.classList.remove("show");
  });
}

const partnerOverlay = document.getElementById("partner-popup-overlay");

document.querySelectorAll(".parceiro").forEach(parceiro => {
  parceiro.addEventListener("click", () => {
    const { logoUrl, nome, descricao, site, instagram, twitter, discord } = parceiro.dataset;

    document.getElementById("partner-logo").src = logoUrl;
    document.getElementById("partner-nome").textContent = nome;
    document.getElementById("partner-descricao").textContent = descricao;

    const links = { site, instagram, twitter, discord };
    let hasLinks = false;
    for (const [name, url] of Object.entries(links)) {
      const link = document.getElementById(`partner-${name}`);
      const value = url.trim();
      const visible = Boolean(value && value !== "None");
      link.style.display = visible ? "flex" : "none";
      if (visible) link.href = value;
      else link.removeAttribute("href");
      hasLinks ||= visible;
    }
    document.getElementById("partner-social").hidden = !hasLinks;
    document.querySelector(".partner-links").style.display = hasLinks ? "" : "none";

    partnerOverlay.classList.add("show");
    updateScrollLock();
  });
});

document.getElementById("partner-popup-close").addEventListener("click", () => {
  partnerOverlay.classList.remove("show");
  updateScrollLock();
});

partnerOverlay.addEventListener("click", (e) => {
  if (e.target === partnerOverlay) {
    partnerOverlay.classList.remove("show");
    updateScrollLock();
  }
});


const faqBtn = document.getElementById("faq-btn");
const faqPopup = document.getElementById("faq-popup");
const closeFaq = document.getElementById("close-faq");

function openFaq() {
  faqPopup.classList.add("show");
  updateScrollLock();
}

function closeFaqPopup() {
  faqPopup.classList.remove("show");
  updateScrollLock();
}

faqBtn.addEventListener("click", (e) => {
  e.preventDefault();
  openFaq();
});

closeFaq.addEventListener("click", () => {
  closeFaqPopup();
});

window.addEventListener("click", (e) => {
  if (e.target === faqPopup) closeFaqPopup();
});

export { closeSidebar };
