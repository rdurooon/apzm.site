import { setupCredentialTooltips } from "./credentials.js";
import "./home/account.js";
import "./home/appearance.js";
import "./home/cards.js";
import "./home/news.js";
import { LOGGED_USER, ensureAgeVerified, setupPasswordToggle, updateCommentInterface } from "./home/session.js";

setupPasswordToggle();
setupCredentialTooltips();
updateCommentInterface();
if (LOGGED_USER.logged_in) ensureAgeVerified();
