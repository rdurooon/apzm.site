import { setupCredentialTooltips } from "./credentials.js";
import "./home/account.js";
import "./home/appearance.js";
import "./home/cards.js";
import "./home/news.js";
import { ensureAgeVerified, refreshLoggedUser, setupPasswordToggle } from "./home/session.js";

setupPasswordToggle();
setupCredentialTooltips();
refreshLoggedUser()
  .then((data) => {
    if (data.logged_in) ensureAgeVerified();
  })
  .catch((err) => console.error("Erro ao carregar usu?rio:", err));
