import { dismissOverlay } from "../motion.js";
import { adminContainer, adminContent, cardsListContainer, fecharSidebar, limparConteudoPrincipal, showDynamicPage, showView } from "./layout.js";
import { showDeletePopup, showQuickWarning } from "./ui.js";

async function editarCards() {

  const isCurrentView = showView("cards");
  fecharSidebar();

  try {
    const res = await fetch("/admin/list_cards");
    const cards = await res.json();
    if (!isCurrentView()) return;

    if (!cards.length) {
      cardsListContainer.innerHTML = "<p>Nenhum card encontrado.</p>";
      return;
    }

    cards.forEach((card, index) => {
      // Wrapper para card + botão de remover
      const cardWrapper = document.createElement("div");
      cardWrapper.className = "card-wrapper";

      // Card principal
      const cardDiv = document.createElement("div");
      cardDiv.classList.add("reorganizar-card");
      cardDiv.dataset.index = index;
      cardDiv.dataset.file = card.file;
      cardDiv.dataset.cardTitle = card.title;

      // Estado de visibilidade
      const isInitiallyVisible = card.hasOwnProperty("visible")
        ? !!card.visible
        : true;
      cardDiv.dataset.visible = isInitiallyVisible ? "true" : "false";
      if (!isInitiallyVisible) cardDiv.classList.add("invisible");

      // Imagem e botões
      cardDiv.innerHTML = `
        <img src="/static/images/cards/${encodeURIComponent(card.file)}?v=${card.image_version || 0}" alt="">
        <button class="btn-left">&lt;</button>
        <button class="btn-right">&gt;</button>
      `;
      cardDiv.querySelector("img").alt = card.title;

      cardDiv.dataset.newSince = card.new_since || "";

      // NÃO sofre interferência do toggle overlay
      const badgeBtn = document.createElement("div");
      badgeBtn.className = "new-badge-toggle" + (card.is_new ? " active" : "");
      badgeBtn.textContent = "Novo!";

      // Listener APENAS para o badge (não para o card inteiro)
      badgeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();

        // Toggle visual local
        badgeBtn.classList.toggle("active");

        showQuickWarning(
          `Card ${card.title} ${badgeBtn.classList.contains("active")
            ? "marcado como 'Novo!'"
            : "removido de 'Novo!'"
          }. Clique em "Salvar Alterações" para confirmar.`,
          "info"
        );
      });

      cardDiv.appendChild(badgeBtn);

      const btnLeft = cardDiv.querySelector(".btn-left");
      btnLeft.addEventListener("click", (e) => {
        e.stopPropagation();
        moverCard(cardDiv, -1);
        atualizarBotoes();
      });

      const btnRight = cardDiv.querySelector(".btn-right");
      btnRight.addEventListener("click", (e) => {
        e.stopPropagation();
        moverCard(cardDiv, 1);
        atualizarBotoes();
      });

      cardDiv.addEventListener("click", () => abrirEditorCard(card, cardDiv));

      const actions = document.createElement("div");
      actions.className = "card-action-buttons";

      const visibilityBtn = document.createElement("button");
      visibilityBtn.className = "btn-toggle-card-visibility";
      visibilityBtn.type = "button";
      visibilityBtn.textContent = "Visibilidade";
      visibilityBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const currentlyVisible = cardDiv.dataset.visible === "true";
        cardDiv.dataset.visible = currentlyVisible ? "false" : "true";
        cardDiv.classList.toggle("invisible", currentlyVisible);
        showQuickWarning(
          `Card ${currentlyVisible ? "marcado para desaparecer" : "marcado para aparecer"}. Clique em "Salvar Alterações" para confirmar.`,
          "info"
        );
      });

      const removeBtn = document.createElement("button");
      removeBtn.className = "btn-remove-card";
      removeBtn.type = "button";
      removeBtn.textContent = "🗑️ Remover";
      removeBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const confirmar = await showDeletePopup(card.title);
        if (confirmar) {
          // Marca para remover (não remove ainda)
          cardWrapper.dataset.markedForDelete = "true";
          cardWrapper.style.opacity = "0.5";
          removeBtn.innerHTML = "✓ Marcado para Remover";
          removeBtn.style.backgroundColor = "#27ae60";
          showQuickWarning(
            `Card ${card.title} marcado para remover. Clique em "Salvar Alterações" para confirmar.`,
            "info"
          );
        }
      });

      // Montar wrapper
      cardWrapper.appendChild(cardDiv);
      actions.appendChild(visibilityBtn);
      actions.appendChild(removeBtn);
      cardWrapper.appendChild(actions);
      cardsListContainer.appendChild(cardWrapper);
    });

    atualizarBotoes();

    const existingSaveBtn = cardsListContainer.querySelector(".btn-save-cards");
    if (existingSaveBtn) existingSaveBtn.remove();

    const saveBtn = document.createElement("button");
    saveBtn.textContent = "Salvar Alterações";
    saveBtn.classList.add("btn-save-cards");
    saveBtn.addEventListener("click", () => salvarAlteracoes(cards));
    cardsListContainer.appendChild(saveBtn);
  } catch (err) {
    console.error("Erro ao listar/editar cards:", err);
    showQuickWarning("Erro ao carregar cards!", "error");
  }

}

async function abrirEditorCard(card, cardDiv) {
  try {
    const response = await fetch(`/admin/edit_card/${encodeURIComponent(card.file)}`);
    const cardData = await response.json();
    if (!cardDiv.isConnected || document.querySelector(".card-edit-overlay:not(.is-closing)")) return;
    if (!response.ok || !cardData.success) {
      showQuickWarning(cardData.error || "Não foi possível carregar o Card.", "error");
      return;
    }

    const overlay = document.createElement("div");
    overlay.className = "card-edit-overlay ui-overlay";
    overlay.innerHTML = `
      <section class="card-edit-modal" role="dialog" aria-modal="true" aria-label="Editar Card">
        <div class="card-edit-fields">
          <div class="card-edit-image-field">
            <div class="card-edit-image-preview card-edit-main-preview" role="button" aria-label="Selecionar imagem principal" tabindex="0"></div>
          </div>
          <div class="card-edit-details">
            <div class="card-edit-image-field">
              <div class="card-edit-image-preview card-edit-title-preview" role="button" aria-label="Selecionar imagem do título" tabindex="0"></div>
            </div>
            <div class="card-edit-text-field">
              <input class="card-edit-name" type="text" maxlength="255" placeholder="Inserir texto do título aqui..." aria-label="Nome do Card">
            </div>
            <div class="card-edit-text-field card-edit-description-field">
              <textarea class="card-edit-description" placeholder="Inserir descrição aqui..." aria-label="Descrição ou sinopse"></textarea>
            </div>
            <div class="card-edit-actions">
              <button class="card-edit-save" type="button">Salvar</button>
              <button class="card-edit-cancel" type="button">Cancelar</button>
            </div>
          </div>
        </div>
      </section>
    `;
    document.body.appendChild(overlay);
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const mainPreview = overlay.querySelector(".card-edit-main-preview");
    const titlePreview = overlay.querySelector(".card-edit-title-preview");
    const nameInput = overlay.querySelector(".card-edit-name");
    const descriptionInput = overlay.querySelector(".card-edit-description");
    const saveButton = overlay.querySelector(".card-edit-save");
    const cancelButton = overlay.querySelector(".card-edit-cancel");
    nameInput.value = cardData.title;
    descriptionInput.value = cardData.description;

    const imageInputs = [];
    const previewUrls = [];
    function setupEditorImagePicker(preview, initialUrl, label) {
      let selectedFile = null;
      let previewUrl = null;
      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";
      fileInput.hidden = true;
      overlay.appendChild(fileInput);
      imageInputs.push(fileInput);

      function showPreview(source, altText) {
        preview.replaceChildren();
        if (!source) {
          const emptyState = document.createElement("span");
          emptyState.textContent = `Selecionar ${label}`;
          preview.appendChild(emptyState);
          return;
        }
        const image = document.createElement("img");
        image.src = source;
        image.alt = altText;
        preview.appendChild(image);
      }

      showPreview(initialUrl, label);
      preview.addEventListener("click", () => fileInput.click());
      preview.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          fileInput.click();
        }
      });
      fileInput.addEventListener("change", () => {
        selectedFile = fileInput.files[0] || null;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = selectedFile ? URL.createObjectURL(selectedFile) : null;
        if (previewUrl) previewUrls.push(previewUrl);
        showPreview(previewUrl || initialUrl, label);
      });
      return () => selectedFile;
    }

    const getCardImage = setupEditorImagePicker(mainPreview, cardData.card_image_url, "a imagem principal");
    const getTitleImage = setupEditorImagePicker(titlePreview, cardData.title_image_url, "a imagem do título");
    TextFormatter.createFormattingToolbar(".card-edit-description");

    function closeEditor() {
      imageInputs.forEach((input) => input.remove());
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
      dismissOverlay(overlay);
      document.body.style.overflow = previousBodyOverflow;
      document.removeEventListener("keydown", handleEscape);
    }

    function handleEscape(event) {
      if (event.key === "Escape") closeEditor();
    }

    cancelButton.addEventListener("click", closeEditor);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) closeEditor();
    });
    document.addEventListener("keydown", handleEscape);

    saveButton.addEventListener("click", async () => {
      if (!nameInput.value.trim()) {
        showQuickWarning("O nome do Card não pode ficar vazio.", "warning");
        nameInput.focus();
        return;
      }

      const formData = new FormData();
      let hasChanges = false;
      if (nameInput.value !== cardData.title) {
        formData.append("title_text", nameInput.value.trim());
        hasChanges = true;
      }
      if (descriptionInput.value !== cardData.description) {
        formData.append("description", descriptionInput.value);
        hasChanges = true;
      }
      if (getCardImage()) {
        formData.append("card_image", getCardImage());
        hasChanges = true;
      }
      if (getTitleImage()) {
        formData.append("title_image", getTitleImage());
        hasChanges = true;
      }
      if (!hasChanges) {
        showQuickWarning("Nenhuma alteração para salvar.", "info");
        return;
      }
      saveButton.disabled = true;

      try {
        const saveResponse = await fetch(`/admin/edit_card/${encodeURIComponent(card.file)}`, {
          method: "POST",
          body: formData,
        });
        const result = await saveResponse.json();
        if (!saveResponse.ok || !result.success) {
          showQuickWarning(result.error || "Não foi possível salvar o Card.", "error");
          return;
        }

        card.title = result.title;
        card.description = result.description;
        cardDiv.dataset.cardTitle = result.title;
        cardDiv.querySelector("img").src = result.card_image_url;
        cardDiv.querySelector("img").alt = result.title;
        closeEditor();
        showQuickWarning("Card atualizado com sucesso!", "success");
      } catch (error) {
        console.error("Erro ao salvar Card:", error);
        showQuickWarning("Erro de rede ao salvar o Card.", "error");
      } finally {
        saveButton.disabled = false;
      }
    });
  } catch (error) {
    console.error("Erro ao carregar o editor do Card:", error);
    showQuickWarning("Não foi possível carregar o editor do Card.", "error");
  }
}

// Função: Salvar alterações (visibilidade, ordem e badges)

async function salvarAlteracoes(originalCards) {
  try {

    const cardWrappersMarkedForDelete = Array.from(cardsListContainer.querySelectorAll(".card-wrapper[data-marked-for-delete='true']"));

    for (const wrapper of cardWrappersMarkedForDelete) {
      const cardDiv = wrapper.querySelector(".reorganizar-card");
      const file = cardDiv.dataset.file;

      try {
        const resp = await fetch(`/admin/delete_map_story/${file}`, {
          method: "DELETE",
          headers: { "X-Card-Delete-Confirmed": "true" },
        });
        const data = await resp.json();
        if (data.success) {
          wrapper.remove();
          showQuickWarning(`Card ${data.card_name} removido!`, "success");
        } else {
          showQuickWarning(`Erro ao remover card: ${data.error}`, "error");
        }
      } catch (err) {
        console.error("Erro ao remover card:", err);
        showQuickWarning("Erro ao remover card!", "error");
      }
    }

    const cardDivs = Array.from(cardsListContainer.querySelectorAll(".reorganizar-card:not([data-marked-for-delete])"));

    const cardsData = cardDivs.map((cardDiv) => {
      const file = cardDiv.dataset.file;
      const originalCard = originalCards.find(c => c.file === file);
      const badgeBtn = cardDiv.querySelector(".new-badge-toggle");

      return {
        file: file,
        visible: cardDiv.dataset.visible === "true",
        is_new: badgeBtn ? badgeBtn.classList.contains("active") : (originalCard?.is_new || false),
        description: originalCard?.description || ""
      };
    });

    // Salvar ordem e visibilidade
    const resOrder = await fetch("/admin/save_cards_order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cardsData.map(c => ({ file: c.file, visible: c.visible }))),
    });

    const dataOrder = await resOrder.json();
    if (!dataOrder.success) {
      showQuickWarning("Erro ao salvar ordem e visibilidade!", "error");
      return;
    }

    for (const card of cardsData) {
      const originalCard = originalCards.find(c => c.file === card.file);
      if (card.is_new !== (originalCard?.is_new || false)) {
        try {
          await fetch(`/admin/toggle_card_new/${card.file}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_new: card.is_new }),
          });
        } catch (err) {
          console.error(`Erro ao salvar badge para ${card.file}:`, err);
        }
      }
    }

    showQuickWarning("Alterações salvas com sucesso!", "success");
  } catch (err) {
    console.error("Erro ao salvar alterações:", err);
    showQuickWarning("Erro de rede ao salvar!", "error");
  }
}

// Função: Adicionar Mapa/História

async function adicionarCards() {

  limparConteudoPrincipal();
  fecharSidebar();

  const container = document.createElement("div");
  container.className = "adicionar-card-page";
  container.style.padding = "40px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  container.style.height = "100%";
  container.style.maxWidth = "1120px";
  container.style.margin = "0 auto";

  container.innerHTML = `
    <h2 style="text-align: center; margin-bottom: 30px; color: #333;">Adicionar Mapa/História</h2>

    <div style="display: flex; gap: 40px; flex: 1; align-items: stretch; justify-content: center; flex-wrap: wrap;">
      <!-- Card Image - Left Column (Full Height) -->
      <div class="add-card-image admin-upload-preview" style="
        flex: 0 0 350px;
        border-width: 3px; border-style: dashed;
        border-radius: 8px;
        cursor: pointer;

        position: relative;

        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
      ">
        <div style="text-align: center;">
          <span style="font-size: 60px; color: #999; display: block;">+</span>
          <div style="font-size: 14px; color: #999; margin-top: 10px;">Inserir card</div>
        </div>
      </div>

      <!-- Right Column -->
      <div style="display: flex; flex-direction: column; gap: 20px; flex: 1 1 560px; min-width: 320px; max-width: 680px;">
        <!-- Title Image -->
        <div class="add-title-image admin-upload-preview" style="
          width: 100%;
          height: 150px;
          border-width: 3px; border-style: dashed;
          border-radius: 8px;
          cursor: pointer;

          position: relative;

          overflow: hidden;
          display: flex;
          align-items: center;
          justify-content: center;
        ">
          <div style="text-align: center;">
            <span style="font-size: 40px; color: #999; display: block;">+</span>
            <div style="font-size: 14px; color: #999; margin-top: 5px;">Inserir título</div>
          </div>
        </div>

        <!-- Texto do Título -->
        <input id="add-title-text" type="text" placeholder="Inserir texto do título aqui..." style="
          padding: 12px;
          border: 2px solid #ddd;
          border-radius: 8px;
          font-family: Arial, sans-serif;
          font-size: 16px;
        ">

        <!-- Description -->
        <textarea id="add-description" placeholder="Inserir descrição aqui..." style="
          flex: 1;
          padding: 12px;
          border: 2px solid #ddd;
          border-radius: 8px;
          font-family: Arial, sans-serif;
          resize: none;
          min-height: 250px;
        "></textarea>

        <!-- Buttons -->
        <div style="display: flex; gap: 10px; justify-content: center;">
          <button class="ui-action" id="add-save-btn" style="
            padding: 12px 30px;
            background-color: #2ecc71;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-weight: bold;
            font-size: 16px;
            ">Salvar</button>
          <button class="ui-action" id="add-cancel-btn" style="
            padding: 12px 30px;
            background-color: #e74c3c;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-weight: bold;
            font-size: 16px;
            ">Cancelar</button>
        </div>
      </div>
    </div>
  `;

  showDynamicPage(container);
  adminContent.style.overflowY = "auto";
  adminContent.style.maxHeight = "100vh";
  adminContent.scrollTop = 0;
  window.scrollTo(0, 0);
  adminContainer.style.overflowY = "auto";
  adminContainer.style.maxHeight = "100vh";
  adminContainer.scrollTop = 0;
  window.scrollTo(0, 0);

  // Criar toolbar de formatação
  TextFormatter.createFormattingToolbar("#add-description");

  // Setup image uploads
  const cardImageEl = container.querySelector(".add-card-image");
  const titleImageEl = container.querySelector(".add-title-image");
  const titleTextEl = container.querySelector("#add-title-text");
  const saveBtn = container.querySelector("#add-save-btn");
  const cancelBtn = container.querySelector("#add-cancel-btn");

  function setupImageUploadPage(el) {
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/*";
    fileInput.style.display = "none";
    document.body.appendChild(fileInput);

    el.addEventListener("click", () => fileInput.click());

    fileInput.addEventListener("change", () => {
      const file = fileInput.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (e) => {
        const img = document.createElement("img");
        img.src = e.target.result;
        img.style.width = "100%";
        img.style.height = "100%";
        img.style.objectFit = "cover";
        img.style.borderRadius = "8px";
        img.file = file; // save file reference
        el.innerHTML = "";
        el.appendChild(img);
      };
      reader.readAsDataURL(file);
    });

    return fileInput;
  }

  const cardFileInput = setupImageUploadPage(cardImageEl);
  const titleFileInput = setupImageUploadPage(titleImageEl);

  // Handle buttons
  saveBtn.addEventListener("click", async () => {
    const cardImg = cardImageEl.querySelector("img");
    const titleImg = titleImageEl.querySelector("img");
    const titleText = titleTextEl.value.trim();
    const description = container.querySelector("#add-description").value.trim();

    if (!cardImg) {
      showQuickWarning("Selecione a imagem do card!", "warning");
      return;
    }

    if (!titleText) {
      showQuickWarning("Preencha o texto do título!", "warning");
      return;
    }

    if (!description) {
      showQuickWarning("Preencha a descrição!", "warning");
      return;
    }

    // If no title image, use card image as fallback
    let titleImageFile = titleImg ? titleImg.file : cardImg.file;

    const formData = new FormData();
    formData.append("title_text", titleText);
    formData.append("description", description);
    formData.append("card_image", cardImg.file);
    formData.append("title_image", titleImageFile);

    try {
      saveBtn.disabled = true;
      const res = await fetch("/admin/add_map_story", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (data.success) {
        showQuickWarning("Mapa/História salvo com sucesso!", "success");

        // Clear form
        cardImageEl.innerHTML = '<div style="text-align: center;"><span style="font-size: 60px; color: #999; display: block;">+</span><div style="font-size: 14px; color: #999; margin-top: 10px;">Inserir card</div></div>';
        titleImageEl.innerHTML = '<div style="text-align: center;"><span style="font-size: 40px; color: #999; display: block;">+</span><div style="font-size: 14px; color: #999; margin-top: 5px;">Inserir título</div></div>';
        titleTextEl.value = "";
        container.querySelector("#add-description").value = "";
      } else {
        showQuickWarning(`Erro: ${data.error || "Não foi possível salvar"}`, "error");
      }
    } catch (err) {
      console.error(err);
      showQuickWarning("Erro ao salvar!", "error");
    } finally {
      saveBtn.disabled = false;
    }
  });

  cancelBtn.addEventListener("click", () => {
    // Clear only the form content, keep the page open
    cardImageEl.innerHTML = '<div style="text-align: center;"><span style="font-size: 60px; color: #999; display: block;">+</span><div style="font-size: 14px; color: #999; margin-top: 10px;">Inserir card</div></div>';
    titleImageEl.innerHTML = '<div style="text-align: center;"><span style="font-size: 40px; color: #999; display: block;">+</span><div style="font-size: 14px; color: #999; margin-top: 5px;">Inserir título</div></div>';
    titleTextEl.value = "";
    container.querySelector("#add-description").value = "";
  });
}

function moverCard(cardEl, direction) {
  // cardEl é .reorganizar-card, seu parent é .card-wrapper
  const cardWrapper = cardEl.parentElement;
  const allWrappers = Array.from(cardsListContainer.querySelectorAll(".card-wrapper"));
  const currentIndex = allWrappers.indexOf(cardWrapper);
  const newIndex = currentIndex + direction;

  if (newIndex < 0 || newIndex >= allWrappers.length) return;

  if (direction === -1) {
    cardsListContainer.insertBefore(cardWrapper, allWrappers[newIndex]);
  } else {
    cardsListContainer.insertBefore(cardWrapper, allWrappers[newIndex].nextSibling);
  }
}

// Função: Atualizar visibilidade dos botões

function atualizarBotoes() {
  const cardWrappers = Array.from(cardsListContainer.querySelectorAll(".card-wrapper"));

  cardWrappers.forEach((wrapper, idx) => {
    const cardDiv = wrapper.querySelector(".reorganizar-card");
    const btnLeft = cardDiv.querySelector(".btn-left");
    const btnRight = cardDiv.querySelector(".btn-right");

    // Se for o primeiro, não tem esquerda
    if (idx === 0) {
      btnLeft.style.display = "none";
    } else {
      btnLeft.style.display = "block";
    }

    // Se for o último, não tem direita
    if (idx === cardWrappers.length - 1) {
      btnRight.style.display = "none";
    } else {
      btnRight.style.display = "block";
    }
  });
}

export { adicionarCards, editarCards };
