import { adminContent, fecharSidebar, showView, usersListContainer } from "./layout.js";
import { createTooltip, formatarDataBR, showDeletePopup, showQuickWarning } from "./ui.js";

async function gerenciarUsuarios() {

  const isCurrentView = showView("users");
  fecharSidebar();

  try {
    const res = await fetch("/admin/list_users");
    const allUsers = await res.json();
    if (!isCurrentView()) return;

    // Remover barra de pesquisa anterior se existir
    const existingSearchContainer = document.querySelector("#users-search-container");
    if (existingSearchContainer) {
      existingSearchContainer.remove();
    }

    // Criar container com barra de pesquisa
    const searchContainer = document.createElement("div");
    searchContainer.id = "users-search-container";
    searchContainer.style.width = "100%";
    searchContainer.style.padding = "20px";
    searchContainer.style.boxSizing = "border-box";
    searchContainer.style.display = "flex";
    searchContainer.style.justifyContent = "center";
    searchContainer.style.marginBottom = "20px";

    const searchBar = document.createElement("div");
    searchBar.style.width = "100%";
    searchBar.style.maxWidth = "500px";
    searchBar.style.position = "relative";
    searchBar.style.display = "flex";
    searchBar.style.alignItems = "center";

    const searchIcon = document.createElement("span");
    searchIcon.textContent = "🔍";
    searchIcon.style.position = "absolute";
    searchIcon.style.left = "12px";
    searchIcon.style.fontSize = "18px";
    searchIcon.style.color = "#999";
    searchIcon.style.pointerEvents = "none";

    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.placeholder = "Pesquisar usuário...";
    searchInput.style.width = "100%";
    searchInput.style.padding = "12px 12px 12px 45px";
    searchInput.style.border = "2px solid #ddd";
    searchInput.style.borderRadius = "8px";
    searchInput.style.fontSize = "16px";
    searchInput.style.boxSizing = "border-box";

    searchInput.addEventListener("focus", () => {
      searchInput.style.borderColor = "darkgreen";
    });
    searchInput.addEventListener("blur", () => {
      searchInput.style.borderColor = "#ddd";
    });

    searchBar.appendChild(searchIcon);
    searchBar.appendChild(searchInput);
    searchContainer.appendChild(searchBar);
    adminContent.insertBefore(searchContainer, usersListContainer);

    // Função para renderizar cards com base na pesquisa
    function renderUsers(usersToRender) {
      usersListContainer.innerHTML = "";

      if (usersToRender.length === 0) {
        usersListContainer.innerHTML = "<p style='text-align: center; color: #999;'>Nenhum usuário encontrado</p>";
        return;
      }

      usersToRender.forEach((user) => {
        const card = document.createElement("div");
        card.classList.add("user-card");

        card.innerHTML = `
                  <span class="username">${user.username}</span>
                  <span class="created-at">${formatarDataBR(user.created_at)}</span>
                  <div class="user-actions">
                      <button class="admin-toggle">Promover Admin</button>
                      <button class="delete">&#128465;</button>
                  </div>
              `;

        const btnAdminToggle = card.querySelector(".admin-toggle");
        const btnDelete = card.querySelector(".delete");

        // Atualizar estado do botão

        function updateAdminButton() {
          if (user.is_admin) {
            btnAdminToggle.textContent = "Remover Admin";
            btnAdminToggle.style.background = "#e74c3c";
            createTooltip(btnAdminToggle, "Remover Admin", "#e74c3c");
          } else {
            btnAdminToggle.textContent = "Promover Admin";
            btnAdminToggle.style.background = "#3498db";
            createTooltip(btnAdminToggle, "Promover para Admin", "#3498db");
          }
        }

        updateAdminButton();

        // Toggle Admin

        btnAdminToggle.addEventListener("click", async () => {
          if (user.username === document.body.dataset.username) {
            return showQuickWarning(
              "Você não pode mudar seu próprio status de admin!",
              "error"
            );
          }

          try {
            if (user.is_admin) {
              // Remover admin
              await fetch(`/admin/demote/${user.id}`, { method: "POST" });
              user.is_admin = false;
              showQuickWarning(`${user.username} removido de admin!`, "success");
            } else {
              // Promover admin
              await fetch(`/admin/promote/${user.id}`, { method: "POST" });
              user.is_admin = true;
              showQuickWarning(`${user.username} promovido a admin!`, "success");
            }
            updateAdminButton();
          } catch (err) {
            console.error(err);
            showQuickWarning("Erro ao alterar status de admin!", "error");
          }
        });

        // Deletar usuário

        btnDelete.addEventListener("click", async () => {
          if (user.username === document.body.dataset.username) {
            return showQuickWarning(
              "Você não pode deletar sua própria conta!",
              "error"
            );
          }
          const confirmDelete = await showDeletePopup(user.username);
          if (confirmDelete) {
            await fetch(`/admin/delete/${user.id}`, { method: "DELETE" });
            card.remove();
            showQuickWarning(`${user.username} deletado!`, "success");
          }
        });

        createTooltip(btnDelete, "Deletar Usuário", "#e74c3c");

        usersListContainer.appendChild(card);
      });
    }

    // Renderizar todos inicialmente
    renderUsers(allUsers);

    // Filtro em tempo real

    searchInput.addEventListener("input", (e) => {
      const searchTerm = e.target.value.toLowerCase();
      const filteredUsers = allUsers.filter((user) =>
        user.username.toLowerCase().startsWith(searchTerm)
      );
      renderUsers(filteredUsers);
    });
  } catch (err) {
    console.error("Erro ao gerenciar usuários:", err);
  }
}

export { gerenciarUsuarios };
