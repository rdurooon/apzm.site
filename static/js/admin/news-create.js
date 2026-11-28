import { fecharSidebar, hideExtraContainers, limparConteudoPrincipal, showDynamicPage } from "./layout.js";
import { showQuickWarning } from "./ui.js";
import { readFileAsDataURL, getImageDimensions, isValidHttpUrl, fetchVisibleCardsForNews, fetchPartnersForNews, createTargetSelect } from "./news-fields.js";

async function adicionarNoticia() {

  limparConteudoPrincipal();
  hideExtraContainers();
  fecharSidebar();

  // Remove barra de pesquisa de usuários se estiver aberta
  const existingSearchContainer = document.querySelector("#users-search-container");
  if (existingSearchContainer) existingSearchContainer.remove();

  const container = document.createElement("div");
  container.className = "adicionar-news-page";
  container.style.padding = "40px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  container.style.gap = "16px";
  container.style.height = "100%";

  container.innerHTML = `
    <h2 style="text-align: center; margin-bottom: 10px; margin-top: 10px; color: #333;">Adicionar Notícia</h2>

    <!-- Título -->
    <input id="news-title" type="text" placeholder="Título da notícia..." style="
      padding: 12px;
      border: 2px solid #ddd;
      border-radius: 8px;
      font-family: Arial, sans-serif;
      font-size: 16px;
    ">

    <!-- Subtítulo -->
    <input id="news-subtitle" type="text" placeholder="Subtítulo (opcional)..." style="
      padding: 12px;
      border: 2px solid #ddd;
      border-radius: 8px;
      font-family: Arial, sans-serif;
      font-size: 16px;
    ">

    <!-- Imagem 900x400 -->
    <div style="display:flex; flex-direction:column; gap:8px;">
      <div style="font-size: 14px; color:#666;">
        Imagem (obrigatória): <b>900x400</b> (exatamente)
      </div>

      <div class="news-image-box admin-upload-preview" style="
        width: 100%;
        max-width: 900px;
        aspect-ratio: 9 / 4;
        border-width: 3px; border-style: dashed;
        border-radius: 10px;
        cursor: pointer;

        position: relative;

        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
      ">
        <div class="news-image-placeholder" style="text-align:center;">
          <span style="font-size: 46px; color: #999; display:block;">+</span>
          <div style="font-size: 14px; color: #999; margin-top: 6px;">Inserir imagem 900x400</div>
        </div>
      </div>

      <div id="news-image-hint" style="font-size: 13px; color:#999;"></div>
    </div>

    <!-- Texto -->
    <textarea id="news-text" placeholder="Texto da notícia..." style="
      flex: 1;
      padding: 12px;
      border: 2px solid #ddd;
      border-radius: 8px;
      font-family: Arial, sans-serif;
      resize: none;
      min-height: 170px;
      line-height: 1.5;
    "></textarea>

    <!-- Botão + Toggle -->
    <div style="
      display:flex;
      align-items:center;
      gap: 12px;
      flex-wrap: wrap;
      padding: 12px;
      border: 2px solid #eee;
      border-radius: 10px;
      background: #fafafa;
    ">
      <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
        <input type="checkbox" id="news-btn-enabled">
        <span style="font-weight:600; color:#333;">Adicionar botão?</span>
      </label>

      <input id="news-btn-text" type="text" placeholder="Texto do botão (ex: Saiba mais)" disabled style="
        flex: 1;
        min-width: 220px;
        padding: 10px;
        border: 2px solid #ddd;
        border-radius: 8px;
        font-family: Arial, sans-serif;
      ">

      <select id="news-btn-type" disabled style="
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

      <div id="news-btn-target-wrap" style="flex:1; min-width:260px; display:flex;">
        <input id="news-btn-target" type="text" placeholder="Destino (link / file parceiro / arquivo.png)" disabled style="
          width:100%;
          padding: 10px;
          border: 2px solid #ddd;
          border-radius: 8px;
          font-family: Arial, sans-serif;
        ">
      </div>
    </div>

    <!-- Ações -->
    <div style="display:flex; gap:10px; justify-content:center; margin-top: 8px; margin-bottom: 8px;">
      <button class="ui-action" id="news-save-btn" style="
        padding: 12px 30px;
        background-color: #2ecc71;
        color: white;
        border: none;
        border-radius: 8px;
        cursor: pointer;
        font-weight: bold;
        font-size: 16px;
      ">Adicionar</button>

      <button class="ui-action" id="news-cancel-btn" style="
        padding: 12px 30px;
        background-color: #e74c3c;
        color: white;
        border: none;
        border-radius: 8px;
        cursor: pointer;
        font-weight: bold;
        font-size: 16px;
      ">Limpar</button>
    </div>
  `;

  showDynamicPage(container);

  // Criar toolbar de formatação para o texto da notícia
  TextFormatter.createFormattingToolbar("#news-text");

  // ---------- refs ----------
  const titleEl = container.querySelector("#news-title");
  const subtitleEl = container.querySelector("#news-subtitle");
  const textEl = container.querySelector("#news-text");

  const imageBox = container.querySelector(".news-image-box");
  const imageHint = container.querySelector("#news-image-hint");

  const btnEnabled = container.querySelector("#news-btn-enabled");
  const btnTextEl = container.querySelector("#news-btn-text");
  const btnTypeEl = container.querySelector("#news-btn-type");
  let btnTargetEl = container.querySelector("#news-btn-target");
  const btnTargetWrap = container.querySelector("#news-btn-target-wrap");

  const saveBtn = container.querySelector("#news-save-btn");
  const cancelBtn = container.querySelector("#news-cancel-btn");

  // ---------- upload input escondido ----------
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/*";
  fileInput.style.display = "none";
  document.body.appendChild(fileInput);

  let selectedImageFile = null;
  let selectedImageOk = false;

  function resetImageBox() {
    selectedImageFile = null;
    selectedImageOk = false;
    imageBox.innerHTML = `
      <div class="news-image-placeholder" style="text-align:center;">
        <span style="font-size: 46px; color: #999; display:block;">+</span>
        <div style="font-size: 14px; color: #999; margin-top: 6px;">Inserir imagem 900x400</div>
      </div>
    `;
    imageHint.textContent = "";
  }

  function setImagePreview(dataUrl) {
    const img = document.createElement("img");
    img.src = dataUrl;
    img.style.width = "100%";
    img.style.height = "100%";
    img.style.objectFit = "cover";
    img.style.display = "block";
    imageBox.innerHTML = "";
    imageBox.appendChild(img);
  }


  imageBox.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;

    // validação básica
    if (!file.type.startsWith("image/")) {
      showQuickWarning("Arquivo inválido. Selecione uma imagem!", "warning");
      return;
    }

    // lê dimensões reais
    const dataUrl = await readFileAsDataURL(file);
    const dims = await getImageDimensions(dataUrl);

    // precisa ser exatamente 900x400
    if (dims.width !== 900 || dims.height !== 400) {
      selectedImageFile = null;
      selectedImageOk = false;
      resetImageBox();
      showQuickWarning(`Imagem inválida: ${dims.width}x${dims.height}. Precisa ser 900x400.`, "warning");
      return;
    }

    selectedImageFile = file;
    selectedImageOk = true;
    setImagePreview(dataUrl);
    imageHint.textContent = `OK: ${dims.width}x${dims.height}`;
  });

  // Toggle do botão (padrão desmarcado)
  function applyButtonToggleState() {
    const enabled = btnEnabled.checked;

    btnTextEl.disabled = !enabled;
    btnTypeEl.disabled = !enabled;
    btnTargetEl.disabled = !enabled;

    if (!enabled) {
      btnTextEl.value = "";
      btnTypeEl.value = "url";
      btnTargetEl.value = "";
    }
    rebuildTargetFieldByType();
  }
  btnEnabled.addEventListener("change", applyButtonToggleState);
  btnTypeEl.addEventListener("change", () => {
    // reset destino quando muda tipo
    btnTargetEl.value = "";
    rebuildTargetFieldByType();
  });

  // no final do applyButtonToggleState (quando enabled muda), chame:
  applyButtonToggleState();

  // Botão "Adicionar" (por enquanto só valida + mostra preview no console)
  saveBtn.addEventListener("click", async () => {
    const title = titleEl.value.trim();
    const subtitle = subtitleEl.value.trim();
    const text = textEl.value.trim();

    if (!title) return showQuickWarning("Preencha o título!", "warning");
    if (!selectedImageOk || !selectedImageFile) return showQuickWarning("Selecione uma imagem 900x400!", "warning");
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

    const formData = new FormData();
    formData.append("title", title);
    formData.append("subtitle", subtitle);
    formData.append("text", text);
    formData.append("image", selectedImageFile); // vai com o nome original

    formData.append("btn_enabled", String(btnEnabledVal));
    formData.append("btn_text", btnTextEl.value.trim());
    formData.append("btn_type", btnTypeEl.value);
    formData.append("btn_target", btnTargetEl.value.trim());


    try {
      saveBtn.disabled = true;
      saveBtn.textContent = "Salvando...";

      const res = await fetch("/admin/add_news", {
        method: "POST",
        body: formData,
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data || !data.success) {
        const errMsg = (data && data.error) ? data.error : "Não foi possível salvar a notícia.";
        showQuickWarning(errMsg, "error");
        return;
      }

      showQuickWarning("Notícia adicionada com sucesso!", "success");

      // limpa formulário
      titleEl.value = "";
      subtitleEl.value = "";
      textEl.value = "";
      btnEnabled.checked = false;
      applyButtonToggleState();
      resetImageBox();
    } catch (err) {
      console.error(err);
      showQuickWarning("Erro de rede ao salvar a notícia!", "error");
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "Adicionar";
    }
  });

  async function rebuildTargetFieldByType() {
    const enabled = btnEnabled.checked;
    const type = btnTypeEl.value;
    const currentValue = (btnTargetEl?.value || "").trim();

    btnTargetWrap.innerHTML = "";

    function makeInput(ph) {
      const input = document.createElement("input");
      input.id = "news-btn-target";
      input.type = "text";
      input.placeholder = ph;
      input.disabled = !enabled;
      input.value = currentValue;
      input.style.width = "100%";
      input.style.padding = "10px";
      input.style.border = "2px solid #ddd";
      input.style.borderRadius = "8px";
      input.style.fontFamily = "Arial, sans-serif";
      return input;
    }

    try {
      if (type === "url") {
        const inp = makeInput("Link do botão (https://...)");
        btnTargetWrap.appendChild(inp);
        btnTargetEl = inp;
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
      sel.id = "news-btn-target";
      sel.disabled = !enabled;
      sel.value = currentValue;

      btnTargetWrap.appendChild(sel);
      btnTargetEl = sel;
    } catch (err) {
      console.error("Erro ao montar destino do botão:", err);

      // fallback: volta para input URL para nunca sumir o campo
      const inp = makeInput("Destino (https://...)");
      btnTargetWrap.appendChild(inp);
      btnTargetEl = inp;

      showQuickWarning("Falha ao carregar lista (cards/parceiros). Verifique o backend /admin/list_cards e /admin/list_partners.", "warning");
    }
  }
}

// Helpers (Notícias)

export { adicionarNoticia };
