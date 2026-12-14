import { showLogin } from "./auth.js";
import { closeSidebar } from "./navigation.js";
import { LOGGED_USER, updateAuthButtons } from "./session.js";
import { showQuickWarning, updateScrollLock } from "./ui.js";
import { isCredentialValid } from "../credentials.js";

const accountOverlay = document.getElementById("account-popup-overlay");
const profile = document.getElementById("account-profile");
const editForm = document.getElementById("account-edit-form");
const editButton = document.getElementById("btn-edit-account");
const usernameInput = document.getElementById("account-username-popup");
const editPassword = document.getElementById("account-password");
const deleteOverlay = document.getElementById("delete-account-popup-overlay");
const deleteButton = document.getElementById("btn-delete-account");
const deletePassword = document.getElementById("delete-account-password");
const deleteForm = document.getElementById("delete-account-form");

function showProfile() {
  editForm.hidden = true;
  editPassword.value = "";
  profile.hidden = false;
  document.getElementById("account-display-name").textContent = LOGGED_USER.username;
  document.getElementById("account-joined").textContent = LOGGED_USER.joined;
}

document.getElementById("btn-user-account").addEventListener("click", () => {
  closeSidebar();
  if (!LOGGED_USER.logged_in) {
    showLogin();
    showQuickWarning("Fa?a login primeiro.", "error");
    return;
  }

  showProfile();
  accountOverlay.classList.add("show");
  updateScrollLock();
  document.getElementById("account-popup-close").focus();
});

function closeAccount() {
  accountOverlay.classList.remove("show");
  editPassword.value = "";
  updateScrollLock();
}

document.getElementById("account-popup-close").addEventListener("click", closeAccount);
accountOverlay.addEventListener("click", (event) => {
  if (event.target === accountOverlay) closeAccount();
});

editButton.addEventListener("click", () => {
  profile.hidden = true;
  editForm.hidden = false;
  usernameInput.value = LOGGED_USER.username;
  usernameInput.focus();
});

document.getElementById("btn-cancel-edit").addEventListener("click", () => {
  showProfile();
  editButton.focus();
});

editForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const username = usernameInput.value.trim();
  if (username === LOGGED_USER.username) {
    showQuickWarning("O novo nome ? igual ao atual.", "error");
    return;
  }
  if (!isCredentialValid("username", username)) {
    showQuickWarning("Username n?o atende aos requisitos.", "error");
    return;
  }

  const saveButton = document.getElementById("btn-save-edit");
  saveButton.disabled = true;
  try {
    const response = await fetch("/api/change_username", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ new_username: username, password: editPassword.value }),
    });
    const data = await response.json();
    if (!response.ok) {
      showQuickWarning(data.message, "error");
      return;
    }

    LOGGED_USER.username = data.new_username;
    showProfile();
    updateAuthButtons();
    if (accountOverlay.classList.contains("show")) editButton.focus();
    showQuickWarning(data.message, "success");
  } catch {
    showQuickWarning("Erro ao alterar o nome de usu?rio.", "error");
  } finally {
    saveButton.disabled = false;
  }
});

deleteButton.addEventListener("click", () => {
  accountOverlay.inert = true;
  deleteOverlay.classList.add("show");
  deletePassword.focus();
});

function closeDelete() {
  deletePassword.value = "";
  deleteOverlay.classList.remove("show");
  accountOverlay.inert = false;
  deleteButton.focus();
}

document.getElementById("cancel-delete-account").addEventListener("click", closeDelete);
deleteOverlay.addEventListener("click", (event) => {
  if (event.target === deleteOverlay) closeDelete();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (deleteOverlay.classList.contains("show")) closeDelete();
  else if (accountOverlay.classList.contains("show")) closeAccount();
});

deleteForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const confirmButton = document.getElementById("confirm-delete-account");
  confirmButton.disabled = true;
  try {
    const response = await fetch("/delete_account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: deletePassword.value }),
    });
    deletePassword.value = "";
    const data = await response.json();
    if (response.ok && data.status === "success") {
      showQuickWarning(data.message, "success");
      window.setTimeout(() => window.location.replace("/"), 800);
      return;
    }
    showQuickWarning(data.message, "error");
    if (deleteOverlay.classList.contains("show")) deletePassword.focus();
  } catch {
    showQuickWarning("Erro ao deletar a conta.", "error");
  }
  confirmButton.disabled = false;
});
