import { dismissOverlay } from "../motion.js";
import { escapeHtml, showQuickWarning, updateScrollLock } from "./ui.js";

const LOGGED_USER = {
  username: window.__INITIAL_USER__?.username || null,
  password_masked: window.__INITIAL_USER__?.password_masked || null,
  is_admin: window.__INITIAL_USER__?.is_admin === true,
  is_over_18: false,
};

function setupPasswordToggle() {
  const passwordToggles = document.querySelectorAll(".password-toggle");

  passwordToggles.forEach(toggle => {
    toggle.addEventListener("click", (e) => {
      e.preventDefault();

      const wrapper = toggle.closest(".password-wrapper");
      const passwordField = wrapper.querySelector(".password-field");
      const eyeOpen = toggle.querySelector(".eye-open");
      const eyeClosed = toggle.querySelector(".eye-closed");

      const isPassword = passwordField.type === "password";

      if (isPassword) {
        passwordField.type = "text";
        eyeOpen.style.display = "none";
        eyeClosed.style.display = "block";
      } else {
        passwordField.type = "password";
        eyeOpen.style.display = "block";
        eyeClosed.style.display = "none";
      }
    });
  });
}

function updateLoggedUser(username, password_masked = "", is_over_18 = false, is_admin = false) {
  LOGGED_USER.username = username;
  LOGGED_USER.password_masked = password_masked;
  LOGGED_USER.is_over_18 = is_over_18 === true || is_over_18 === "true";
  LOGGED_USER.is_admin = is_admin === true || is_admin === "true";
}

function updateAccountPopupFields(username, passwordMasked) {
  const inputUsername = document.getElementById("account-username-popup");
  const inputPassword = document.getElementById("account-password");

  if (inputUsername) inputUsername.value = username;
  if (inputPassword && passwordMasked) inputPassword.value = passwordMasked;
}

function updateAuthButtons() {
  const authButtons = document.querySelector(".auth-buttons");
  if (!authButtons || !LOGGED_USER.username) return;

  let buttonsHTML = `<span class="welcome-message">Olá, ${escapeHtml(LOGGED_USER.username)}!</span><button class="btn-logout" onclick="fetch('/logout',{method:'POST'}).finally(()=>location.reload())">Sair</button>`;
  if (LOGGED_USER.is_admin) buttonsHTML += `<button class="btn-admin" onclick="location.href='/admin'">Admin</button>`;
  authButtons.innerHTML = buttonsHTML;
}

async function refreshLoggedUser() {
  const response = await fetch("/api/current_user", { credentials: "same-origin", cache: "no-store" });
  const data = await response.json();

  if (!data.logged_in) {
    LOGGED_USER.username = null;
    updateCommentInterface();
    return data;
  }

  updateLoggedUser(data.username, data.password_masked || "", data.is_over_18, data.is_admin);
  updateAccountPopupFields(LOGGED_USER.username, LOGGED_USER.password_masked);
  updateAuthButtons();
  updateCommentInterface();
  return data;
}

function updateCommentInterface() {
  const commentInput = document.getElementById("comment-input");
  const commentBtn = document.getElementById("comment-submit");
  const loginWarning = document.querySelector(".login-warning");
  const commentArea = document.querySelector(".comment-input-area");
  if (!commentInput || !commentBtn) return;

  if (LOGGED_USER.username) {
    commentArea?.classList.add("is-authenticated");
    commentArea?.classList.remove("is-guest");
    commentInput.disabled = false;
    commentBtn.disabled = false;
    commentInput.placeholder = "Escreva seu comentário...";
    if (loginWarning) loginWarning.style.display = "none";
  } else {
    commentArea?.classList.add("is-guest");
    commentArea?.classList.remove("is-authenticated");
    commentInput.disabled = true;
    commentBtn.disabled = true;
    commentInput.placeholder = "Faça login para comentar";
    if (loginWarning) loginWarning.style.display = "block";
  }
}

function showAgeVerificationPopup() {
  if (document.getElementById("age-verification-overlay")) {
    return;
  }

  const overlay = document.createElement("div");
  overlay.classList.add("ui-overlay");
  overlay.id = "age-verification-overlay";
  overlay.style.position = "fixed";
  overlay.style.top = "0";
  overlay.style.left = "0";
  overlay.style.width = "100vw";
  overlay.style.height = "100vh";
  overlay.style.background = "rgba(0, 0, 0, 0.6)";
  overlay.style.display = "flex";
  overlay.style.alignItems = "center";
  overlay.style.justifyContent = "center";
  overlay.style.zIndex = "9999";

  const popup = document.createElement("div");
  popup.style.background = "#fff";
  popup.style.borderRadius = "10px";
  popup.style.padding = "24px";
  popup.style.width = "90%";
  popup.style.maxWidth = "420px";
  popup.style.textAlign = "center";
  popup.style.boxShadow = "0 8px 20px rgba(0,0,0,0.35)";

  popup.innerHTML = `
    <h2 style="margin: 0 0 12px; font-size: 22px; color: darkgreen;">Verificação de idade</h2>
    <p style="margin: 0 0 20px; color: #333; font-size: 16px;">Você já tem mais de 18 anos?</p>
    <div style="display: inline-flex; gap: 12px; justify-content: center; width: 100%;">
      <button id="age-yes-btn" style="flex: 1; padding: 10px 14px; background-color: darkgreen; color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: bold;">Sim</button>
      <button id="age-no-btn" style="flex: 1; padding: 10px 14px; background-color: #e74c3c; color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: bold;">Não</button>
    </div>
  `;

  overlay.appendChild(popup);
  document.body.appendChild(overlay);

  const yesBtn = document.getElementById("age-yes-btn");
  const noBtn = document.getElementById("age-no-btn");

  yesBtn.addEventListener("click", async () => {
    try {
      const response = await fetch("/api/set_over18", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({isOver18: true}),
      });
      const data = await response.json();
      if (response.ok && data.status === "success") {
        LOGGED_USER.is_over_18 = true;
        showQuickWarning("Verificação de idade registrada", "success");
        dismissOverlay(overlay);
        updateScrollLock(); // Desbloquear scroll quando o popup é removido
      } else {
        showQuickWarning("Falha ao registrar idade: " + (data.message || ""), "error");
        dismissOverlay(overlay);
        updateScrollLock(); // Desbloquear scroll em caso de erro
      }
    } catch (err) {
      console.error("Erro ao atualizar isOver18:", err);
      showQuickWarning("Erro de rede ao registrar idade", "error");
      dismissOverlay(overlay);
      updateScrollLock(); // Desbloquear scroll em caso de erro
    }
  });

  noBtn.addEventListener("click", () => {
    showQuickWarning("Você tem certeza?", "warning");
  });

  overlay.classList.add("popup-overlay", "show");
  updateScrollLock(); // Bloquear scroll quando o popup aparece
}

function ensureAgeVerified() {
  if (LOGGED_USER.is_over_18 === true) return;
  showAgeVerificationPopup();
}

export { LOGGED_USER, ensureAgeVerified, refreshLoggedUser, setupPasswordToggle, updateAccountPopupFields, updateAuthButtons, updateCommentInterface, updateLoggedUser };
