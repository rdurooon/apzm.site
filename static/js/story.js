const chaptersToggle = document.getElementById('historia-chapters-toggle');
const modal = document.getElementById('historia-chapters-modal');
const closeBtn = document.getElementById('historia-chapters-close');
const modalLinks = Array.from(document.querySelectorAll('.historia-chapters-list a'));
const chapters = Array.from(document.querySelectorAll('.historia-chapter'));

function openModal() {
  if (!modal) return;
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
}

function closeModal() {
  if (!modal) return;
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('no-scroll');
}

if (chaptersToggle && modal) {
  chaptersToggle.addEventListener('click', openModal);
}

if (closeBtn) {
  closeBtn.addEventListener('click', closeModal);
}

if (modal) {
  modal.addEventListener('click', function (event) {
    if (event.target === modal) {
      closeModal();
    }
  });
}

const summaryLinks = Array.from(document.querySelectorAll('.historia-summary a'));

function scrollToChapter(target) {
  const rect = target.getBoundingClientRect();
  const scrollTop = window.pageYOffset + rect.top - Math.max(window.innerHeight * 0.25, 90);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: scrollTop, behavior: reduceMotion ? "instant" : "smooth" });
}

modalLinks.forEach((link) => {
  link.addEventListener('click', function (event) {
    const targetId = this.getAttribute('href');
    if (!targetId) return;
    const target = document.querySelector(targetId);
    if (target) {
      event.preventDefault();
      scrollToChapter(target);
      closeModal();
    }
  });
});

summaryLinks.forEach((link) => {
  link.addEventListener('click', function (event) {
    const targetId = this.getAttribute('href');
    if (!targetId) return;
    const target = document.querySelector(targetId);
    if (target) {
      event.preventDefault();
      scrollToChapter(target);
    }
  });
});

function updateActiveLink() {
  const activationPoint = window.innerHeight * 0.35;
  let activeId = chapters[0]?.id;

  for (const chapter of chapters) {
    const rect = chapter.getBoundingClientRect();
    if (rect.top <= activationPoint && rect.bottom > activationPoint) {
      activeId = chapter.id;
      break;
    }
  }

  summaryLinks.forEach((link) => {
    link.classList.toggle('active', link.getAttribute('href') === `#${activeId}`);
  });
}

let framePending = false;
function scheduleActiveLinkUpdate() {
  if (framePending) return;
  framePending = true;
  requestAnimationFrame(() => {
    framePending = false;
    updateActiveLink();
  });
}

if (chapters.length && summaryLinks.length) {
  window.addEventListener('scroll', scheduleActiveLinkUpdate, { passive: true });
  window.addEventListener('resize', scheduleActiveLinkUpdate);
  updateActiveLink();
}

document.addEventListener('keydown', function (event) {
  if (event.key === 'Escape') {
    closeModal();
  }
});
