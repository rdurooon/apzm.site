import { waitForMotion } from "../motion.js";

const toggleBtn = document.getElementById("dark-mode-toggle");
const body = document.body;
toggleBtn.setAttribute("aria-pressed", String(body.classList.contains("dark-mode")));
toggleBtn.addEventListener("click", () => {
  const enabled = body.classList.toggle("dark-mode");
  toggleBtn.setAttribute("aria-pressed", String(enabled));
  try {
    localStorage.setItem("dark-mode", enabled ? "enabled" : "disabled");
  } catch {
    // A mudança permanece ativa para esta página.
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
