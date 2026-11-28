import { dismissOverlay } from "../motion.js";
import { adminContent, fecharSidebar, showView, usersListContainer } from "./layout.js";
import { escapeHtmlAdmin, showDeletePopup, showQuickWarning } from "./ui.js";
import { readFileAsDataURL, getImageDimensions, isValidHttpUrl, fetchVisibleCardsForNews, fetchPartnersForNews, createTargetSelect } from "./news-fields.js";

async function editarNoticias() {

  const isCurrentView = showView("users");
  fecharSidebar();

  usersListContainer.classList.add("news-list-view");

  adminContent.insertAdjacentHTML("afterbegin", `
    <div class="dynamic-page news-edit-header">
      <h2>Editar Notícias</h2>
      <p>Clique em uma notícia para editar.</p>
    </div>
  `);


  try {
    const res = await fetch("/admin/list_news");
    const news = await res.json();
    if (!isCurrentView()) return;

    if (!news.length) {
      usersListContainer.innerHTML = "<p style='text-align:center; color:#999; grid-column: 1 / -1; display:flex; align-items:center; justify-content:center; min-height:400px; font-size:18px;'>Nenhuma notícia encontrada.</p>";
      return;
    }

    news.forEach((n) => {
      const card = document.createElement("div");
      card.className = "user-card news-card"; // reutiliza estilo do user-card
      card.style.cursor = "pointer";

      const dateLabel = formatIsoDateBR(n.created_at);

      card.innerHTML = `
        <span class="username" style="margin-bottom:6px;">${escapeHtmlAdmin(n.title || "")}</span>
        <span class="created-at" style="margin-bottom:6px;">${escapeHtmlAdmin(n.subtitle || "")}</span>
        <span class="created-at" style="opacity:0.85;">${escapeHtmlAdmin(dateLabel)}</span>
      `;

      card.addEventListener("click", () => abrirModalEditarNoticia(n.id, isCurrentView));
      usersListContainer.appendChild(card);
    });
  } catch (err) {
    console.error(err);
    showQuickWarning("Erro ao carregar notícias!", "error");
  }
}

async function abrirModalEditarNoticia(newsId, isCurrentView) {
  // busca a notícia completa

  let editTargetSelectEl = null;
  let item = null;
  try {
    const res = await fetch(`/admin/get_news/${newsId}`);
    const data = await res.json();
    if (!isCurrentView() || document.querySelector(".news-modal-overlay:not(.is-closing)")) return;
    if (!data.success) {
      showQuickWarning(data.error || "Não foi possível carregar a notícia.", "error");
      return;
    }
    item = data.item;
  } catch (err) {
    console.error(err);
    showQuickWarning("Erro de rede ao carregar a notícia.", "error");
    return;
  }

  // overlay
  const overlay = document.createElement("div");
  overlay.className = "news-modal-overlay ui-overlay";
  overlay.style.position = "fixed";
  overlay.style.top = "0";
  overlay.style.left = "0";
  overlay.style.width = "100vw";
  overlay.style.height = "100vh";
  overlay.style.background = "rgba(0,0,0,0.55)";
  overlay.style.display = "flex";
  overlay.style.justifyContent = "center";
  overlay.style.alignItems = "center";
  overlay.style.zIndex = "20000";
  overlay.style.padding = "20px";
  overlay.style.boxSizing = "border-box";

  // modal
  const modal = document.createElement("div");
  modal.className = "news-modal";
  modal.style.width = "100%";
  modal.style.maxWidth = "980px";
  modal.style.maxHeight = "90vh";
  modal.style.overflow = "auto";
  modal.style.background = "white";
  modal.style.borderRadius = "12px";
  modal.style.boxShadow = "0 10px 30px rgba(0,0,0,0.25)";
  modal.style.padding = "24px";
  modal.style.boxSizing = "border-box";

  // layout igual adicionar (com botões Alterar/Cancelar/Excluir)
  modal.innerHTML = `
    <h2 style="text-align:center; margin: 0 0 14px; color:#333;">Editar Notícia</h2>

    <input id="edit-news-title" type="text" placeholder="Título da notícia..." style="
      padding: 12px; border: 2px solid #ddd; border-radius: 8px;
      font-family: Arial, sans-serif; font-size: 16px; width:100%;
      box-sizing:border-box;
    ">

    <input id="edit-news-subtitle" type="text" placeholder="Subtítulo (opcional)..." style="
      padding: 12px; border: 2px solid #ddd; border-radius: 8px;
      font-family: Arial, sans-serif; font-size: 16px; width:100%;
      box-sizing:border-box; margin-top: 12px;
    ">

    <div style="display:flex; flex-direction:column; gap:8px; margin-top: 14px;">
      <div style="font-size: 14px; color:#666;">
        Imagem: <b>900x400</b> (clique para trocar)
      </div>

      <div class="edit-news-image-box admin-upload-preview" style="
        width: 100%;
        max-width: 900px;
        aspect-ratio: 9 / 4;
        border-width: 3px; border-style: dashed;  /* tracejado no editar */
        border-radius: 10px;
        cursor: pointer;

        position: relative;

        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
      ">
        <img id="edit-news-image-preview" alt="Imagem da notícia" style="
          width:100%; height:100%; object-fit:cover; display:block;
        ">
      </div>

      <div id="edit-news-image-hint" style="font-size: 13px; color:#999;"></div>
    </div>

    <textarea id="edit-news-text" placeholder="Texto da notícia..." style="
      margin-top: 14px;
      width: 100%;
      box-sizing:border-box;
      min-height: 220px;
      padding: 12px;
      border: 2px solid #ddd;
      border-radius: 8px;
      font-family: Arial, sans-serif;
      resize: none;
      line-height: 1.5;
    "></textarea>

    <div style="
      display:flex; align-items:center; gap:12px; flex-wrap:wrap;
      padding: 12px; border: 2px solid #eee; border-radius: 10px;
      background: #fafafa; margin-top: 14px;
    ">
      <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
        <input type="checkbox" id="edit-news-btn-enabled">
        <span style="font-weight:600; color:#333;">Adicionar botão?</span>
      </label>

      <input id="edit-news-btn-text" type="text" placeholder="Texto do botão (ex: Saiba mais)" disabled style="
        flex: 1; min-width: 220px;
        padding: 10px; border: 2px solid #ddd; border-radius: 8px;
        font-family: Arial, sans-serif;
      ">

      <select id="edit-news-btn-type" disabled style="
        flex: 1;
        min-width: 220px;
        padding: 10px;
        border: 2px solid #ddd;
        border-radius: 8px;
        font-family: Arial, sans-serif;
      ">
        <option value="url">Abrir link</option>
        <option value="partner">Abrir parceiro</option>
        <option value="card">Abrir mapa/história</option>
      </select>

      <div id="edit-news-btn-target-wrap" style="flex:1; min-width:260px; display:flex;">
        <input id="edit-news-btn-target" type="text" placeholder="Destino (link / file parceiro / arquivo.png)" disabled style="
          width:100%;
          padding: 10px;
          border: 2px solid #ddd;
          border-radius: 8px;
          font-family: Arial, sans-serif;
        ">
      </div>
    </div>

    <div style="display:flex; gap:10px; justify-content:center; margin-top: 16px; flex-wrap:wrap;">
      <button class="ui-action" id="edit-news-save-btn" style="
        padding: 12px 30px; background-color: #2ecc71; color: white;
        border: none; border-radius: 8px; cursor: pointer;
        font-weight: bold; font-size: 16px;
      ">Alterar</button>

      <button class="ui-action" id="edit-news-cancel-btn" style="
        padding: 12px 30px; background-color: #7f8c8d; color: white;
        border: none; border-radius: 8px; cursor: pointer;
        font-weight: bold; font-size: 16px;
      ">Cancelar</button>

      <button class="ui-action" id="edit-news-delete-btn" style="
        padding: 12px 30px; background-color: #e74c3c; color: white;
        border: none; border-radius: 8px; cursor: pointer;
        font-weight: bold; font-size: 16px;
      ">Excluir</button>
    </div>
  `;

  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  // Criar toolbar de formatação para o texto da notícia
  TextFormatter.createFormattingToolbar("#edit-news-text");

  // refs
  const titleEl = modal.querySelector("#edit-news-title");
  const subtitleEl = modal.querySelector("#edit-news-subtitle");
  const textEl = modal.querySelector("#edit-news-text");

  const imgBox = modal.querySelector(".edit-news-image-box");
  const imgPreview = modal.querySelector("#edit-news-image-preview");
  const imgHint = modal.querySelector("#edit-news-image-hint");

  const btnEnabled = modal.querySelector("#edit-news-btn-enabled");
  const btnTextEl = modal.querySelector("#edit-news-btn-text");
  const btnTypeEl = modal.querySelector("#edit-news-btn-type");
  let btnTargetEl = modal.querySelector("#edit-news-btn-target");
  const btnTargetWrap = modal.querySelector("#edit-news-btn-target-wrap");

  const saveBtn = modal.querySelector("#edit-news-save-btn");
  const cancelBtn = modal.querySelector("#edit-news-cancel-btn");
  const deleteBtn = modal.querySelector("#edit-news-delete-btn");

  async function rebuildEditTargetFieldByType() {
    const enabled = btnEnabled.checked;
    const type = btnTypeEl.value;
    const currentValue = (btnTargetEl.value || "").trim();

    btnTargetWrap.innerHTML = "";

    function makeInput() {
      const input = document.createElement("input");
      input.id = "edit-news-btn-target";
      input.type = "text";
      input.placeholder = "Link do botão (https://...)";
      input.disabled = !enabled;
      input.value = currentValue;
      input.style.width = "100%";
      input.style.padding = "10px";
      input.style.border = "2px solid #ddd";
      input.style.borderRadius = "8px";
      input.style.fontFamily = "Arial, sans-serif";
      return input;
    }

    // URL = input
    if (type === "url") {
      const inp = makeInput();
      btnTargetWrap.appendChild(inp);
      btnTargetEl = inp; // atualiza referência
      return;
    }

    // partner/card = select
    let options = [];
    if (type === "card") {
      const cards = await fetchVisibleCardsForNews();
      options = cards.map(c => ({ value: c.file, label: c.title }));
    } else if (type === "partner") {
      const partners = await fetchPartnersForNews();
      options = partners.map(p => ({ value: p.file, label: p.nome }));
    }

    const sel = createTargetSelect(
      options,
      type === "card" ? "Selecione um mapa/história..." : "Selecione um parceiro..."
    );

    sel.id = "edit-news-btn-target";
    sel.disabled = !enabled;
    sel.value = currentValue;

    btnTargetWrap.appendChild(sel);
    btnTargetEl = sel; // atualiza referência
  }

  // preencher valores
  titleEl.value = item.title || "";
  subtitleEl.value = item.subtitle || "";
  textEl.value = item.text || "";

  const hasButton = !!(item.button && item.button.text && (item.button.target || item.button.url));
  btnEnabled.checked = hasButton;

  btnTextEl.value = hasButton ? (item.button.text || "") : "";

  // prioridade: novo modelo -> fallback no legado
  const initialType = hasButton ? (item.button.type || (item.button.url ? "url" : "url")) : "url";
  const initialTarget = hasButton ? (item.button.target || item.button.url || "") : "";

  btnTypeEl.value = initialType;
  btnTargetEl.value = initialTarget;

  function applyBtnToggle() {
    const enabled = btnEnabled.checked;

    btnTextEl.disabled = !enabled;
    btnTypeEl.disabled = !enabled;
    btnTargetEl.disabled = !enabled;

    if (!enabled) {
      btnTextEl.value = "";
      btnTypeEl.value = "url";
      btnTargetEl.value = "";
    }

    rebuildEditTargetFieldByType();
  }
  btnTypeEl.addEventListener("change", () => {
    btnTargetEl.value = "";
    rebuildEditTargetFieldByType();
  });

  btnEnabled.addEventListener("change", () => {
    applyBtnToggle();
    rebuildEditTargetFieldByType();
  });

  // após preencher initialType/initialTarget:
  applyBtnToggle();

  // imagem atual
  const currentImageName = item.image || "";
  if (currentImageName) {
    imgPreview.src = `/static/images/news/${encodeURIComponent(currentImageName)}`;
    imgHint.textContent = `Atual: ${currentImageName}`;
  } else {
    imgPreview.style.display = "none";
    imgHint.textContent = "Sem imagem (isso não deveria acontecer).";
  }

  // input file escondido (troca de imagem)
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/*";
  fileInput.style.display = "none";
  document.body.appendChild(fileInput);

  let newImageFile = null; // opcional
  let newImageOk = false;


  imgBox.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      showQuickWarning("Arquivo inválido. Selecione uma imagem!", "warning");
      return;
    }

    const dataUrl = await readFileAsDataURL(file);
    const dims = await getImageDimensions(dataUrl);

    if (dims.width !== 900 || dims.height !== 400) {
      newImageFile = null;
      newImageOk = false;
      showQuickWarning(`Imagem inválida: ${dims.width}x${dims.height}. Precisa ser 900x400.`, "warning");
      return;
    }

    newImageFile = file;
    newImageOk = true;
    imgPreview.style.display = "block";
    imgPreview.src = dataUrl;
    imgHint.textContent = `Nova imagem OK: ${dims.width}x${dims.height} (${file.name})`;
  });

  // fechar modal
  function closeModal() {
    dismissOverlay(overlay);
    fileInput.remove();
  }

  // cancel
  cancelBtn.addEventListener("click", closeModal);

  // clicar fora fecha
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeModal();
  });

  // alterar
  saveBtn.addEventListener("click", async () => {
    const title = titleEl.value.trim();
    const subtitle = subtitleEl.value.trim();
    const text = textEl.value.trim();

    if (!title) return showQuickWarning("Preencha o título!", "warning");
    if (!text) return showQuickWarning("Preencha o texto da notícia!", "warning");

    const btnEnabledVal = btnEnabled.checked;
    if (btnEnabledVal) {
      const bText = btnTextEl.value.trim();
      const bType = btnTypeEl.value;
      const bTarget = btnTargetEl.value.trim();

      if (!bText) return showQuickWarning("Preencha o texto do botão!", "warning");
      if (!bTarget) return showQuickWarning("Preencha o destino do botão!", "warning");

      if (bType === "url" && !isValidHttpUrl(bTarget)) {
        return showQuickWarning("O link precisa começar com http:// ou https://", "warning");
      }
    }

    // se escolheu uma nova imagem, ela já está validada
    if (newImageFile && !newImageOk) {
      return showQuickWarning("A nova imagem ainda não está válida.", "warning");
    }

    const formData = new FormData();
    formData.append("title", title);
    formData.append("subtitle", subtitle);
    formData.append("text", text);

    formData.append("btn_enabled", String(btnEnabledVal));
    formData.append("btn_text", btnTextEl.value.trim());
    formData.append("btn_type", btnTypeEl.value);
    formData.append("btn_target", btnTargetEl.value.trim());

    // compat: se for url, manda também btn_url (se algum pedaço antigo ainda depender)
    if (btnEnabledVal && btnTypeEl.value === "url") {
      formData.append("btn_url", btnTargetEl.value.trim());
    }

    // imagem só vai se tiver troca
    if (newImageFile) formData.append("image", newImageFile);

    try {
      saveBtn.disabled = true;
      saveBtn.textContent = "Salvando...";

      const res = await fetch(`/admin/update_news/${newsId}`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data || !data.success) {
        const errMsg = (data && data.error) ? data.error : "Não foi possível alterar a notícia.";
        showQuickWarning(errMsg, "error");
        return;
      }

      showQuickWarning("Notícia alterada com sucesso!", "success");
      closeModal();
      editarNoticias(); // recarrega lista
    } catch (err) {
      console.error(err);
      showQuickWarning("Erro de rede ao salvar alterações!", "error");
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "Alterar";
    }
  });

  // excluir
  deleteBtn.addEventListener("click", async () => {
    const confirmDelete = await showDeletePopup(titleEl.value.trim() || "esta notícia");
    if (!confirmDelete) return;

    try {
      deleteBtn.disabled = true;
      deleteBtn.textContent = "Excluindo...";

      const res = await fetch(`/admin/delete_news/${newsId}`, { method: "DELETE" });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data || !data.success) {
        const errMsg = (data && data.error) ? data.error : "Não foi possível excluir a notícia.";
        showQuickWarning(errMsg, "error");
        return;
      }

      showQuickWarning("Notícia excluída!", "success");
      closeModal();
      editarNoticias();
    } catch (err) {
      console.error(err);
      showQuickWarning("Erro de rede ao excluir!", "error");
    } finally {
      deleteBtn.disabled = false;
      deleteBtn.textContent = "Excluir";
    }
  });
}

// helper: formatar ISO -> BR
function formatIsoDateBR(iso) {
  if (!iso) return "Sem data";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// QoL: Cache de targets (cards/parceiros)

export { editarNoticias };
