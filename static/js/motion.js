function waitForMotion(element) {
  // Commit the new styles before checking which transitions are running.
  element.getBoundingClientRect();
  const animations = element.getAnimations();
  return Promise.allSettled(animations.map(animation => animation.finished));
}

async function removeAfterMotion(element) {
  await waitForMotion(element);
  element.remove();
}

function dismissOverlay(overlay) {
  if (overlay.classList.contains("is-closing")) return;
  overlay.inert = true;
  overlay.classList.add("is-closing");
  return removeAfterMotion(overlay);
}

function showToastWithMotion(container, toast) {
  container.appendChild(toast);
  toast.getBoundingClientRect();
  toast.classList.add("show");

  const close = () => {
    clearTimeout(timer);
    toast.inert = true;
    toast.classList.remove("show");
    removeAfterMotion(toast);
  };
  const timer = setTimeout(close, 3500);
  toast.querySelector(".toast-close").addEventListener("click", close, { once: true });
}

export { dismissOverlay, showToastWithMotion, waitForMotion };
