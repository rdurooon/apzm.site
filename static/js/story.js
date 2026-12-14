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

const reader = document.querySelector("[data-progress-url]");
if (reader) trackReadingProgress(reader);

function trackReadingProgress(reader) {
  const lines = Array.from(reader.querySelectorAll(".historia-chapter h2, .historia-line"));
  if (!lines.length) return;

  const header = document.querySelector(".historia-header-actions");
  const readingPoint = () => header.getBoundingClientRect().bottom + 16;
  let savedPosition = reader.hasAttribute("data-reading-line")
    ? { line: Number(reader.dataset.readingLine), text_offset: Number(reader.dataset.readingOffset) }
    : null;
  let reachedText = savedPosition !== null;
  let pendingPosition = null;
  let timer;

  function findReadingPosition() {
    const point = readingPoint();
    if (lines[0].getBoundingClientRect().top > point && !reachedText) return null;
    reachedText = true;
    if (window.scrollY > 0 && lines.at(-1).getBoundingClientRect().bottom <= window.innerHeight
        && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
      return { line: lines.length - 1, text_offset: lines.at(-1).textContent.length };
    }

    let first = 0;
    let last = lines.length - 1;
    while (first < last) {
      const middle = Math.floor((first + last) / 2);
      if (lines[middle].getBoundingClientRect().bottom <= point) first = middle + 1;
      else last = middle;
    }
    const line = lines[first];
    const bounds = line.getBoundingClientRect();
    let offset = 0;
    if (point > bounds.top && point < bounds.bottom) {
      const x = Math.max(0, bounds.left + 3);
      const caret = document.caretPositionFromPoint
        ? document.caretPositionFromPoint(x, point)
        : document.caretRangeFromPoint?.(x, point);
      const node = caret?.offsetNode ?? caret?.startContainer;
      if (node && line.contains(node)) {
        const preceding = document.createRange();
        preceding.selectNodeContents(line);
        preceding.setEnd(node, caret.offset ?? caret.startOffset);
        offset = preceding.toString().length;
      }
    }
    return { line: first, text_offset: offset };
  }

  function saveReadingPosition(keepalive = false) {
    clearTimeout(timer);
    timer = undefined;
    if (!pendingPosition || (pendingPosition.line === savedPosition?.line
        && pendingPosition.text_offset === savedPosition.text_offset)) return;
    const position = pendingPosition;
    const previous = savedPosition;
    savedPosition = position;

    fetch(reader.dataset.progressUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(position),
      keepalive,
    }).then((response) => {
      if (!response.ok) throw new Error("Falha ao salvar posição da leitura");
    }).catch(() => {
      if (savedPosition === position) savedPosition = previous;
    });
  }

  if (!window.location.hash && savedPosition) {
    const line = lines[Math.min(savedPosition.line, lines.length - 1)];
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    let remaining = Math.min(savedPosition.text_offset, Math.max(0, line.textContent.length - 1));
    let top = line.getBoundingClientRect().top;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (remaining < node.length) {
        const range = document.createRange();
        range.setStart(node, remaining);
        range.setEnd(node, remaining + 1);
        top = range.getBoundingClientRect().top;
        break;
      }
      remaining -= node.length;
    }
    history.scrollRestoration = "manual";
    window.scrollTo({ top: window.scrollY + top - readingPoint() + 1, behavior: "instant" });
  }

  requestAnimationFrame(() => {
    window.addEventListener("scroll", () => {
      pendingPosition = findReadingPosition();
      timer ??= setTimeout(saveReadingPosition, 750);
    }, { passive: true });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) saveReadingPosition(true);
  });
  window.addEventListener("pagehide", () => saveReadingPosition(true));
}
