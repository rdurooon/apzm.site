import { waitForMotion } from "../motion.js";

import { showLogin } from "./auth.js";
import { LOGGED_USER, applyTheme } from "./session.js";
import { showQuickWarning } from "./ui.js";

const toggleBtn = document.getElementById("dark-mode-toggle");
toggleBtn.addEventListener("click", async () => {
  if (!LOGGED_USER.logged_in) {
    showLogin();
    showQuickWarning("Entre na sua conta para salvar o tema.", "info");
    return;
  }

  const enabled = !LOGGED_USER.dark_mode;
  toggleBtn.disabled = true;
  try {
    const response = await fetch("/api/account/theme", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dark_mode: enabled }),
    });
    if (!response.ok) throw new Error("Falha ao salvar tema");
    LOGGED_USER.dark_mode = enabled;
    applyTheme(enabled);
  } catch {
    showQuickWarning("N?o foi poss?vel salvar o modo noturno.", "error");
  } finally {
    toggleBtn.disabled = false;
  }
});

const slideshowContainer = document.getElementById("background-slideshow");
const images = JSON.parse(slideshowContainer.dataset.images);

function createSlide() {
  const image = new Image();
  image.className = "bg-slide";
  image.alt = "";
  slideshowContainer.appendChild(image);
  return image;
}

async function startSlideshow() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let queue = [];
  let visibleSource;
  let visibleSlide = createSlide();

  function nextSource() {
    if (!queue.length) {
      queue = [...images];
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
      if (queue.length > 1 && queue.at(-1) === visibleSource) {
        [queue[0], queue[queue.length - 1]] = [queue.at(-1), queue[0]];
      }
    }
    return queue.pop();
  }

  async function prepareSlide(slide) {
    for (let attempt = 0; attempt < images.length; attempt++) {
      const source = nextSource();
      if (source === visibleSource) continue;
      try {
        slide.src = source;
        await slide.decode();
        return source;
      } catch {
        // Keep the current image visible if an asset is unavailable.
      }
    }
    return null;
  }

  visibleSource = await prepareSlide(visibleSlide);
  if (!visibleSource) return;
  visibleSlide.classList.add("is-visible");
  if (images.length < 2 || reduceMotion.matches) return;

  let incomingSlide = createSlide();
  let prepared = prepareSlide(incomingSlide);

  async function advance() {
    if (reduceMotion.matches) return;
    if (!document.hidden) {
      const source = await prepared;
      if (source) {
        incomingSlide.classList.add("is-entering", "is-visible");
        await waitForMotion(incomingSlide);
        visibleSlide.classList.remove("is-visible");
        incomingSlide.classList.remove("is-entering");
        [visibleSlide, incomingSlide] = [incomingSlide, visibleSlide];
        visibleSource = source;
      }
      prepared = prepareSlide(incomingSlide);
    }
    setTimeout(advance, 5000);
  }
  setTimeout(advance, 5000);
}

if (images.length) startSlideshow();
