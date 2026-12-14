import { showLogin } from "./auth.js";
import { LOGGED_USER, updateCommentInterface } from "./session.js";
import { escapeHtml, isValidUrl, showQuickWarning, updateScrollLock } from "./ui.js";
import { isCommentClean } from "../credentials.js";
import { waitForMotion } from "../motion.js";

let cardLinks = {};
let currentCardFile = null;
let popupTrigger = null;
let cardDataRequest;
let likesReadVersion = 0;
const popupOverlay = document.getElementById("popup-overlay");
const popupImage = document.getElementById("popup-image");
const popupTitle = document.getElementById("popup-title");
const popupDescription = document.getElementById("popup-description");
const popupClose = document.getElementById("popup-close");
const cards = document.querySelectorAll(".card");

cards.forEach((card) => {
  if (card.dataset.visible !== "true") card.style.display = "none";
});

function loadLikes(fileName) {
  const request = cardDataRequest;
  const version = ++likesReadVersion;
  fetch(`/get_likes/${encodeURIComponent(fileName)}`, {
    credentials: "same-origin",
    signal: request.signal,
  })
    .then((res) => res.json())
    .then((data) => {
      if (request.signal.aborted || version !== likesReadVersion) return;
      const likeCount = document.getElementById("like-count");
      if (likeCount) likeCount.textContent = data.likes;
      const btnLike = document.getElementById("btn-like");
      btnLike?.classList.toggle("liked", Boolean(data.user_liked));
    })
    .catch((err) => {
      if (!request.signal.aborted) console.error("Erro ao carregar likes:", err);
    });
}

function openPopup(cardImgSrc, titleImgSrc, description, cardFileName, trigger) {
  cardDataRequest?.abort();
  cardDataRequest = new AbortController();
  currentCardFile = cardFileName;
  popupTrigger = trigger;
  likeCount.textContent = "–";
  btnLike.disabled = false;
  btnLike.classList.remove("liked");
  commentInput.value = "";
  commentsContainer.textContent = "Carregando comentários…";
  popupImage.src = cardImgSrc;
  popupImage.dataset.cardFile = cardFileName;
  popupImage.classList.add("card-image");

  popupTitle.replaceChildren();
  if (titleImgSrc) {
    const title = document.createElement("img");
    title.src = titleImgSrc;
    title.alt = "Título";
    title.style.width = "100%";
    title.style.height = "auto";
    popupTitle.appendChild(title);
  }

  popupDescription.innerHTML = TextFormatter.formatTextToHtml(description || "");
  popupOverlay.classList.add("show");
  const request = cardDataRequest;
  waitForMotion(popupOverlay).then(() => {
    if (!request.signal.aborted && popupOverlay.classList.contains("show")) popupClose.focus();
  });
  updateScrollLock();
  updateCommentInterface();
  loadComments(cardFileName);
  loadLikes(cardFileName);
  setPopupLinks(cardFileName);
}

cards.forEach((card) => {
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!event.repeat) card.click();
    }
  });
  card.addEventListener("click", () => {
    const img = card.querySelector("img");
    const cardImgSrc = img?.src || "";
    const cardFileName = card.dataset.file;
    const titleImgSrc = card.dataset.titleImage;
    const description = card.dataset.description;

    openPopup(cardImgSrc, titleImgSrc, description, cardFileName, card);
  });
});

function closePopup() {
  cardDataRequest?.abort();
  currentCardFile = null;
  popupOverlay.classList.remove("show");
  updateScrollLock();
  popupTrigger?.focus();
}

popupClose.addEventListener("click", closePopup);
popupClose.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    closePopup();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && popupOverlay.classList.contains("show")) closePopup();
});
popupOverlay.addEventListener("click", (e) => {
  if (e.target === popupOverlay) closePopup();
});
const btnDownloadMap = document.getElementById("btn-download-map");
const btnReadStory = document.getElementById("btn-read-story");

function setPopupLinks(fileName) {
  const links = cardLinks[fileName];

  if (links?.mapa && /^https?:\/\//i.test(links.mapa) && isValidUrl(links.mapa)) {
    btnDownloadMap.onclick = () => window.open(links.mapa, "_blank", "noopener,noreferrer");
    btnDownloadMap.classList.remove("disabled");
  } else {
    btnDownloadMap.onclick = null;
    btnDownloadMap.classList.add("disabled");
  }

  if (links?.story_slug) {
    btnReadStory.onclick = () => window.location.href = `/historia/${links.story_slug}`;
    btnReadStory.classList.remove("disabled");
  } else {
    btnReadStory.onclick = null;
    btnReadStory.classList.add("disabled");
  }
}

if (cards.length) {
  fetch("/api/links.json")
    .then((res) => res.json())
    .then((data) => {
      cardLinks = data;
      if (currentCardFile) setPopupLinks(currentCardFile);
    })
    .catch((err) => console.error("Erro ao carregar links:", err));
}

const commentsContainer = document.getElementById("comments-container");
const commentInput = document.getElementById("comment-input");
const commentBtn = document.getElementById("comment-submit");

function loadComments(cardFileName) {
  if (!cardFileName || currentCardFile !== cardFileName) return;

  const request = cardDataRequest;
  fetch(`/api/comments/${encodeURIComponent(cardFileName)}`, {
    credentials: "same-origin",
    cache: "no-store",
    signal: request.signal,
  })
    .then((res) => res.json())
    .then((data) => {
      if (request.signal.aborted) return;
      commentsContainer.innerHTML = "";

      if (!data || Object.keys(data).length === 0) {
        commentsContainer.innerHTML = `<p style="color:gray; padding-top:8px;">Nenhum comentário ainda.</p>`;
        return;
      }

      for (const [user, comment] of Object.entries(data)) {
        const div = document.createElement("div");
        div.classList.add("comment");
        const safeUser = escapeHtml(user || "");
        const safeComment = escapeHtml(comment || "");
        div.innerHTML = `<strong>${safeUser}:</strong> ${safeComment}`;

        if (LOGGED_USER.username === user || LOGGED_USER.is_admin) {
          const delBtn = document.createElement("button");
          delBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="red" viewBox="0 0 16 16"><path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0z"/><path d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1zM4.118 4 4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4zM2.5 3h11V2h-11z"/></svg>`;
          delBtn.style.cssText = "margin-left:10px; cursor:pointer; background:none; border:none; padding:4px; outline:none; border-radius:4px;";

          delBtn.addEventListener("click", () => {
            fetch(`/api/delete_comment`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ card: cardFileName, user: user }),
            })
              .then((res) => res.json())
              .then((resp) => {
                if (resp.status === "success") {
                  div.remove();
                  showQuickWarning("Deletado.", "success");
                } else {
                  showQuickWarning(resp.message, "error");
                }
              })
              .catch((err) => console.error(err));
          });

          div.appendChild(delBtn);
        }

        commentsContainer.appendChild(div);
      }
    })
    .catch((err) => {
      if (request.signal.aborted) return;
      commentsContainer.textContent = "Não foi possível carregar os comentários.";
      console.error("Erro ao carregar comentários:", err);
    });
}

if (commentBtn) {
  commentBtn.addEventListener("click", () => {
    if (!LOGGED_USER.username) return showQuickWarning("Faça login.", "error");

    const commentText = commentInput.value.trim();
    if (!commentText) return showQuickWarning("Digite algo.", "error");
    if (!isCommentClean(commentText)) return showQuickWarning("Palavras proibidas.", "error");

    const cardFileName = currentCardFile;
    if (!cardFileName) return;

    const request = cardDataRequest;
    fetch(`/api/comments/${encodeURIComponent(cardFileName)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comment: commentText }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.status === "success") {
          if (!request.signal.aborted) {
            commentInput.value = "";
            loadComments(cardFileName);
          }
          showQuickWarning("Enviado!", "success");
        } else {
          showQuickWarning(data.message, "error");
        }
      })
      .catch((err) => {
        console.error(err);
        showQuickWarning("Erro ao enviar.", "error");
      });
  });
}

const loginLink = document.getElementById("login-link");
if (loginLink) {
  loginLink.addEventListener("click", () => {
    closePopup();
    showLogin();
  });
}

updateCommentInterface();
const btnLike = document.getElementById("btn-like");
const likeCount = document.getElementById("like-count");

btnLike.addEventListener("click", () => {
  if (!LOGGED_USER.username) {
    showQuickWarning("Faça login.", "error");
    return;
  }

  const cardFileName = currentCardFile;
  if (!cardFileName || btnLike.disabled) return;

  const request = cardDataRequest;
  likesReadVersion++;
  btnLike.disabled = true;
  fetch(`/like/${encodeURIComponent(cardFileName)}`, { method: "POST" })
    .then((res) => res.json())
    .then((data) => {
      if (data.status === "success") {
        if (request.signal.aborted) return;
        likeCount.textContent = data.likes;
        data.action === "liked" ? btnLike.classList.add("liked") : btnLike.classList.remove("liked");
      } else {
        showQuickWarning(data.message, "error");
        if (!request.signal.aborted) loadLikes(cardFileName);
      }
    })
    .catch((err) => {
      if (!request.signal.aborted) loadLikes(cardFileName);
      console.error("Erro likes:", err);
    })
    .finally(() => {
      if (!request.signal.aborted) btnLike.disabled = false;
    });
});

const sortSelect = document.getElementById("sort-select");
const cardsContainer = document.querySelector(".cards-container");
const sortedCardsOrder = Array.from(cardsContainer.children);

sortSelect.addEventListener("change", () => {
  const value = sortSelect.value;
  let cards = Array.from(sortedCardsOrder);

  if (value === "az") {
    cards.sort((a, b) => a.dataset.title.localeCompare(b.dataset.title, "pt-BR"));
  } else if (value === "za") {
    cards.sort((a, b) => b.dataset.title.localeCompare(a.dataset.title, "pt-BR"));
  } else if (value === "recent") {
    cards.reverse();
  } else if (value === "default") {
    cards = [...sortedCardsOrder];
  }

  cardsContainer.innerHTML = "";
  cards.forEach((card) => cardsContainer.appendChild(card));
});
