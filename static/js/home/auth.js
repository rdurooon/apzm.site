import { ensureAgeVerified, refreshLoggedUser } from "./session.js";
import { showQuickWarning, updateScrollLock } from "./ui.js";
import { isCredentialValid } from "../credentials.js";

const authOverlay = document.getElementById("auth-popup-overlay");
const authClose = document.getElementById("auth-popup-close");
const loginPopup = document.getElementById("login-popup");
const registerPopup = document.getElementById("register-popup");
const loginBtn = document.querySelector(".btn-login");
const registerBtn = document.querySelector(".btn-register");

function showLogin() {
  loginPopup.style.display = "flex";
  registerPopup.style.display = "none";
  authOverlay.classList.add("show");
  updateScrollLock();
  document.getElementById("login-email").focus();
}

function showRegister() {
  registerPopup.style.display = "flex";
  loginPopup.style.display = "none";
  authOverlay.classList.add("show");
  updateScrollLock();
}

if (loginBtn) loginBtn.addEventListener("click", showLogin);
if (registerBtn) registerBtn.addEventListener("click", showRegister);

document.getElementById("switch-to-register").addEventListener("click", showRegister);
document.getElementById("switch-to-login").addEventListener("click", showLogin);

authClose.addEventListener("click", () => {
  authOverlay.classList.remove("show");
  updateScrollLock();
});

authOverlay.addEventListener("click", (e) => {
  if (e.target === authOverlay) {
    authOverlay.classList.remove("show");
    updateScrollLock();
  }
});

const usernameInput = document.getElementById("username");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");

const registerBtnSubmit = document.querySelector("#register-popup .auth-btn");
const checkbox = document.querySelector("#register-popup .auth-checkbox input");

function isRegisterFormValid() {
  return checkbox.checked
    && isCredentialValid("username", usernameInput.value)
    && isCredentialValid("email", emailInput.value)
    && isCredentialValid("password", passwordInput.value);
}

registerBtnSubmit.addEventListener("click", (e) => {
  e.preventDefault();

  if (!isRegisterFormValid()) {
    showQuickWarning("Preencha todos os campos corretamente.", "error");
    return;
  }

  const payload = {
    username: usernameInput.value.trim(),
    email: emailInput.value.trim(),
    password: passwordInput.value.trim(),
  };

  fetch("/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
    .then((res) => res.json())
    .then(async (data) => {
      if (data.status === "success") {
        showQuickWarning(data.message, "success");
        document.querySelector('meta[name="csrf-token"]').content = data.csrf_token;
        loginPopup.elements._csrf_token.value = data.csrf_token;

        usernameInput.value = emailInput.value = passwordInput.value = "";
        checkbox.checked = false;

        await refreshLoggedUser();
        authOverlay.classList.remove("show");
        updateScrollLock();
        ensureAgeVerified();
      } else {
        showQuickWarning(data.message, "error");
      }
    })
    .catch((err) => {
      console.error(err);
      showQuickWarning("Erro ao registrar usuário.", "error");
    });
});


if (window.__LOGIN_NOTICE__) {
  const [category, message] = window.__LOGIN_NOTICE__;
  if (category === "login-error") showLogin();
  showQuickWarning(message, category === "login-success" ? "success" : "error");
}

const forgotLink = document.getElementById("forgot-password-link");
const forgotOverlay = document.getElementById("forgot-password-overlay");
const forgotBtn = document.getElementById("forgot-password-btn");
const forgotEmailInput = document.getElementById("forgot-password-email");
const forgotLoading = document.getElementById("forgot-password-loading");
const closeForgot = document.getElementById("close-forgot-password");

if (forgotLink) {
  forgotLink.addEventListener("click", (e) => {
    e.preventDefault();
    authOverlay.classList.remove("show");
    forgotOverlay.classList.add("show");
    updateScrollLock();
  });
}

if (closeForgot) {
  closeForgot.addEventListener("click", () => {
    forgotOverlay.classList.remove("show");
    authOverlay.classList.add("show");
    loginPopup.style.display = "flex";
    registerPopup.style.display = "none";
    updateScrollLock();
  });
}

// Clicando fora do popup de recuperação de senha, volta para login
forgotOverlay.addEventListener("click", (e) => {
  if (e.target === forgotOverlay) {
    forgotOverlay.classList.remove("show");
    authOverlay.classList.add("show");
    loginPopup.style.display = "flex";
    registerPopup.style.display = "none";
    updateScrollLock();
  }
});

if (forgotBtn) {
  forgotBtn.addEventListener("click", async () => {
    const emailVal = forgotEmailInput.value.trim();
    if (!emailVal) {
      showQuickWarning("Digite um email.", "error");
      return;
    }

    forgotLoading.style.display = "flex";
    forgotBtn.disabled = true;

    try {
      const res = await fetch("/forgot_password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailVal }),
      });

      const data = await res.json();
      if (res.ok && data.status === "success") {
        showQuickWarning(data.message, "success");
        forgotOverlay.classList.remove("show");
        authOverlay.classList.add("show");
        loginPopup.style.display = "flex";
        updateScrollLock();
      } else {
        showQuickWarning(data.message || "Erro ao enviar.", "error");
      }
    } catch (err) {
      console.error(err);
      showQuickWarning("Erro de conexão.", "error");
    } finally {
      forgotLoading.style.display = "none";
      forgotBtn.disabled = false;
    }
  });
}

export { showLogin };
