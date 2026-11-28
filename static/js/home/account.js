import { showLogin } from "./auth.js";
import { closeSidebar } from "./navigation.js";
import { LOGGED_USER, updateLoggedUser } from "./session.js";
import { showQuickWarning } from "./ui.js";
import { isCredentialValid } from "../credentials.js";

const accountBtn = document.getElementById("btn-user-account");
const accountOverlay = document.getElementById("account-popup-overlay");
const accountPopupClose = document.getElementById("account-popup-close");

accountBtn.addEventListener("click", () => {
  if (!LOGGED_USER.username) {
    closeSidebar();
    showLogin();
    showQuickWarning("Faça login primeiro.", "error");
    return;
  }
  closeSidebar();
  disableEditMode();
  accountOverlay.classList.add("show");
});

accountPopupClose.addEventListener("click", () => {
  accountOverlay.classList.remove("show");
  if (isEditingAccount) disableEditMode();
});
accountOverlay.addEventListener("click", (e) => {
  if (e.target === accountOverlay) {
    accountOverlay.classList.remove("show");
    if (isEditingAccount) disableEditMode();
  }
});


const deleteAccountBtn = document.getElementById("btn-delete-account");
const deleteAccountOverlay = document.getElementById("delete-account-popup-overlay");
const confirmDeleteBtn = document.getElementById("confirm-delete-account");
const cancelDeleteBtn = document.getElementById("cancel-delete-account");

if (deleteAccountBtn) deleteAccountBtn.addEventListener("click", () => deleteAccountOverlay.classList.add("show"));
if (cancelDeleteBtn) cancelDeleteBtn.addEventListener("click", () => deleteAccountOverlay.classList.remove("show"));

if (confirmDeleteBtn) {
  confirmDeleteBtn.addEventListener("click", () => {
    fetch("/delete_account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: LOGGED_USER.username }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.status === "success") {
          showQuickWarning("Conta deletada.", "success");
          setTimeout(() => window.location.href = "/", 1000);
        } else {
          showQuickWarning(data.message, "error");
        }
      })
      .catch((err) => {
        console.error(err);
        showQuickWarning("Erro ao deletar conta.", "error");
      });
  });
}

if (deleteAccountOverlay) {
  deleteAccountOverlay.addEventListener("click", (e) => {
    if (e.target === deleteAccountOverlay) deleteAccountOverlay.classList.remove("show");
  });
}


let isEditingAccount = false;
const editAccountBtn = document.getElementById("btn-edit-account");
const cancelEditBtn = document.getElementById("btn-cancel-edit");
const saveEditBtn = document.getElementById("btn-save-edit");
const accountUsernameInput = document.getElementById("account-username-popup");
const accountPasswordInput = document.getElementById("account-password");
const accountPasswordLabel = document.getElementById("account-password-label");

function enableEditMode() {
  isEditingAccount = true;

  // Ativa input de username
  accountUsernameInput.blur();
  accountUsernameInput.readOnly = false;
  accountUsernameInput.focus();

  document.getElementById("account-popup").classList.add("is-editing");

  // Mostra campo de confirmar senha
  accountPasswordLabel.style.display = "block";
  accountPasswordInput.style.display = "block";
  accountPasswordInput.removeAttribute("readonly");
  accountPasswordInput.value = "";

  // Alterna botões
  editAccountBtn.style.display = "none";
  deleteAccountBtn.style.display = "none";
  cancelEditBtn.style.display = "inline-block";
  saveEditBtn.style.display = "inline-block";
}

function disableEditMode() {
  isEditingAccount = false;

  accountUsernameInput.readOnly = true;
  accountUsernameInput.value = LOGGED_USER.username ?? "";

  document.getElementById("account-popup").classList.remove("is-editing");

  // Oculta campo de confirmar senha
  accountPasswordLabel.style.display = "none";
  accountPasswordInput.style.display = "none";
  accountPasswordInput.setAttribute("readonly", "readonly");
  accountPasswordInput.value = "";

  // Alterna botões
  editAccountBtn.style.display = "inline-block";
  deleteAccountBtn.style.display = "inline-block";
  cancelEditBtn.style.display = "none";
  saveEditBtn.style.display = "none";

  accountUsernameInput.blur();
  accountPasswordInput.blur();
}

if (editAccountBtn) {
  editAccountBtn.addEventListener("click", enableEditMode);
}

if (cancelEditBtn) {
  cancelEditBtn.addEventListener("click", () => {
    disableEditMode();
    editAccountBtn.focus({ preventScroll: true });
  });
}

if (saveEditBtn) {
  saveEditBtn.addEventListener("click", async () => {
    const newUsername = accountUsernameInput.value.trim();
    const password = accountPasswordInput.value.trim();
    const currentUsername = LOGGED_USER.username;

    // Validação básica
    if (!newUsername || !password) {
      showQuickWarning("Preencha todos os campos.", "error");
      return;
    }

    if (newUsername === currentUsername) {
      showQuickWarning("O novo username é igual ao atual.", "error");
      return;
    }

    // Valida o novo username
    if (!isCredentialValid("username", newUsername)) {
      showQuickWarning("Username não atende aos requisitos.", "error");
      return;
    }

    try {
      const response = await fetch("/api/change_username", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          new_username: newUsername,
          password: password
        })
      });

      const data = await response.json();

      if (data.status === "success") {
        showQuickWarning(data.message, "success");

        // Atualiza o usuário logado
        LOGGED_USER.username = data.new_username;

        // Desativa modo de edição
        disableEditMode();

        // Atualiza a interface geral
        const displayUsername = LOGGED_USER.username || "Usuário";
        const authButtons = document.querySelector(".auth-buttons");
        if (authButtons) {
          let buttonsHTML = `<span class="welcome-message">Olá, ${displayUsername}!</span><button class="btn-logout" onclick="fetch('/logout',{method:'POST'}).finally(()=>location.reload())">Sair</button>`;
          if (LOGGED_USER.is_admin) buttonsHTML += `<button class="btn-admin" onclick="location.href='/admin'">Admin</button>`;
          authButtons.innerHTML = buttonsHTML;
        }

        // Atualiza a sessão na página (recarrega dados do usuário)
        fetch("/api/current_user")
          .then((res) => res.json())
          .then((data) => {
            if (data.logged_in) {
              updateLoggedUser(data.username, data.password_masked || "", data.is_over_18, data.is_admin);
            }
          })
          .catch((err) => console.error("Erro ao atualizar usuário:", err));
      } else {
        showQuickWarning(data.message, "error");
      }
    } catch (err) {
      console.error(err);
      showQuickWarning("Erro ao alterar username.", "error");
    }
  });
}
