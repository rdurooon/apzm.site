import { waitForMotion } from "../motion.js";
import { fecharSidebar, showDynamicPage } from "./layout.js";
import { showQuickWarning } from "./ui.js";

const fields = ["nome", "descricao", "instagram", "twitter", "discord", "site"];

function setPreview(image, source) {
  image.hidden = !source;
  if (source) image.src = source;
  else image.removeAttribute("src");
}

function configureUpload(form, name, initialSource) {
  const input = form.elements[name];
  const upload = input.closest("label");
  const image = upload.querySelector("img");
  input.required = !initialSource;

  function preview(source) {
    setPreview(image, source);
    upload.classList.toggle("has-preview", Boolean(source));
  }

  preview(initialSource);
  input.addEventListener("change", () => {
    const file = input.files[0];
    if (!file) {
      preview(initialSource);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      input.value = "";
      preview(initialSource);
      showQuickWarning("Selecione uma imagem de até 10 MB.");
      return;
    }
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (input.files[0] === file) preview(reader.result);
    });
    reader.readAsDataURL(file);
  });
}

function partnerForm({ partner, onSave, onCancel }) {
  const template = document.getElementById("admin-partner-form");
  const form = template.content.firstElementChild.cloneNode(true);
  form.querySelector("h2").textContent = partner ? "Editar parceiro" : "Criar parceiro";

  for (const field of fields) {
    form.elements[field].value = partner?.[field] ?? "";
  }
  configureUpload(form, "logo", partner?.logo_url);
  configureUpload(form, "background", partner?.background_url);

  const errorMessage = form.querySelector(".partner-editor-error");
  const save = form.querySelector(".partner-editor-save");
  const remove = form.querySelector(".partner-editor-delete");
  const cancel = form.querySelector(".partner-editor-cancel");
  const close = form.querySelector(".partner-editor-close");
  const buttons = [save, remove, cancel, close];
  close.hidden = !partner;
  remove.hidden = !partner;
  close.addEventListener("click", onCancel);
  cancel.addEventListener("click", onCancel);

  async function submitChange(url, options, errorText, successText) {
    if (save.disabled) return;
    errorMessage.hidden = true;
    buttons.forEach(button => { button.disabled = true; });
    try {
      const response = await fetch(url, options);
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        errorMessage.textContent = result?.error || errorText;
        errorMessage.hidden = false;
        return;
      }
      showQuickWarning(successText, "success");
      if (form.isConnected) onSave();
    } catch (error) {
      console.error(errorText, error);
      errorMessage.textContent = "Falha de conexão. Tente novamente.";
      errorMessage.hidden = false;
    } finally {
      buttons.forEach(button => { button.disabled = false; });
    }
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    const url = partner
      ? `/admin/update_partner/${encodeURIComponent(partner.file)}`
      : "/admin/add_partner";
    submitChange(
      url, { method: "POST", body: new FormData(form) },
      "Não foi possível salvar o parceiro.", partner ? "Parceiro atualizado." : "Parceiro criado.",
    );
  });
  if (partner) {
    remove.addEventListener("click", () => {
      if (!window.confirm(`Deletar ${partner.nome} e suas imagens? Os links para este parceiro serão removidos.`)) return;
      submitChange(
        `/admin/delete_partner/${encodeURIComponent(partner.file)}`, { method: "DELETE" },
        "Não foi possível deletar o parceiro.", "Parceiro deletado.",
      );
    });
  }

  return form;
}

function createPartner() {
  fecharSidebar();
  showDynamicPage(partnerForm({
    onSave: editPartners,
    onCancel: editPartners,
  }));
}

function openEditor(page, partner, refreshPartners) {
  const dialog = document.createElement("dialog");
  dialog.className = "partner-editor-dialog";
  dialog.setAttribute("aria-labelledby", "partner-editor-title");
  async function closeEditor() {
    if (dialog.classList.contains("is-closing")) return;
    dialog.inert = true;
    dialog.classList.add("is-closing");
    await waitForMotion(dialog);
    dialog.close();
    dialog.remove();
  }
  const form = partnerForm({
    partner,
    onSave: () => refreshPartners(closeEditor()),
    onCancel: closeEditor,
  });
  const isSaving = () => form.querySelector(".partner-editor-save").disabled;
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (!isSaving()) closeEditor();
  });
  dialog.addEventListener("click", event => {
    if (event.target === dialog && !isSaving()) closeEditor();
  });
  dialog.appendChild(form);
  page.appendChild(dialog);
  dialog.showModal();
}

function partnerCard(page, partner, refreshPartners) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "partner-admin-card";
  card.setAttribute("aria-label", `Editar ${partner.nome}`);

  const background = document.createElement("img");
  background.className = "partner-admin-card-background";
  background.alt = "";
  background.src = partner.background_url;
  background.loading = "lazy";

  const logo = document.createElement("img");
  logo.className = "partner-admin-card-logo";
  logo.alt = "";
  logo.src = partner.logo_url;
  logo.loading = "lazy";

  card.append(background, logo);
  card.addEventListener("click", () => openEditor(page, partner, refreshPartners));
  return card;
}

async function editPartners() {
  fecharSidebar();
  const page = document.createElement("section");
  page.className = "partner-admin-page";
  const heading = document.createElement("h2");
  heading.textContent = "Editar parceiros";
  const list = document.createElement("div");
  list.className = "partner-admin-list";
  list.textContent = "Carregando parceiros…";
  page.append(heading, list);
  showDynamicPage(page);

  async function refreshPartners(afterClose) {
    try {
      const response = await fetch("/admin/list_partners", { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const partners = await response.json();
      await afterClose;
      if (!page.isConnected) return;
      list.replaceChildren(...partners.map(partner => partnerCard(page, partner, refreshPartners)));
      if (!partners.length) list.textContent = "Nenhum parceiro cadastrado.";
    } catch (error) {
      if (!page.isConnected) return;
      console.error("Erro ao carregar parceiros:", error);
      if (afterClose) showQuickWarning("Não foi possível atualizar a lista de parceiros.");
      else list.textContent = "Não foi possível carregar os parceiros.";
    }
  }

  await refreshPartners();
}

export { createPartner, editPartners };
