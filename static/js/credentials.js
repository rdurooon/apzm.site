const BADWORDS = [
  "burro", "idiota", "otario", "palhaco", "lixo", "puta", "caralho", "porra", "merda", "bosta", "cu",
  "0tario", "1diota", "1ixo", "arrombada", "arrombado", "b0sta", "babaca", "babacas", "bicha", "bo5ta",
  "bost4", "bostas", "bostinha", "bostinhas", "buceta", "burr0", "burra", "burras", "burrinho",
  "burrinhos", "burros", "c4ralho", "cacete", "canalha", "canalhas", "cara1ho", "caralh0", "caralha",
  "caralhas", "caralhinho", "caralhinhos", "caralho", "caralhos", "caralo", "cretina", "cretino", "cus",
  "foda", "foder", "fodido", "fudido", "grelo", "idi0ta", "idiot4", "idiota", "idiotas", "idiotinha",
  "idiotinhas", "imbecil", "imbecis", "kct", "l1xo", "lix0", "lixa", "lixas", "lixinho", "lixinhos",
  "lixo", "lixos", "m3rda", "merd4", "merda", "merdas", "merdinha", "merdinhas", "ot4rio", "otar1o",
  "otaria", "otarias", "otariinho", "otariinhos", "otario", "otarios", "p0rra", "p4lhaço", "pa1haço",
  "palaço", "palhaç0", "palhaça", "palhaças", "palhaçinho", "palhaçinhos", "palhaço", "palhaços", "pau",
  "pinto", "piroca", "porr4", "porra", "porras", "porrinha", "porrinhas", "pqp", "put4", "puta", "putas",
  "putinha", "putinhas", "rola", "vadia", "vagabunda", "vagabundo", "veado", "viado", "vsf", "vtnc", "xereca"
];

function isCommentClean(comment) {
  return !BADWORDS.some(word => comment.toLowerCase().includes(word));
}

const credentialRules = {
  username: {
    length: value => value.length >= 5 && value.length <= 20,
    special: value => /^[A-Za-z0-9_]*$/.test(value),
    "first-upper": value => /^[A-Z]/.test(value),
    "no-number-start": value => !/^[0-9]/.test(value),
    badwords: isCommentClean,
  },
  email: {
    format: value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
  },
  password: {
    length: value => value.length >= 8,
    upper: value => /[A-Z]/.test(value),
    lower: value => /[a-z]/.test(value),
    number: value => /[0-9]/.test(value),
    special: value => /[!@#$%^&*]/.test(value),
  },
};

function isCredentialValid(kind, value) {
  const trimmed = value.trim();
  return Boolean(trimmed && Object.values(credentialRules[kind]).every(check => check(trimmed)));
}

function setupCredentialTooltips() {
  for (const tooltip of document.querySelectorAll("[data-credential-kind]")) {
    const input = document.getElementById(tooltip.dataset.field);
    const rules = credentialRules[tooltip.dataset.credentialKind];
    const ruleLines = tooltip.querySelectorAll("[data-rule]");

    function updateRules() {
      const value = input.value.trim();
      for (const line of ruleLines) {
        line.classList.toggle("valid", Boolean(value && rules[line.dataset.rule](value)));
      }
    }

    input.addEventListener("focus", () => {
      if (input.readOnly || input.disabled) return;
      updateRules();
      tooltip.classList.remove("is-below");
      tooltip.hidden = false;
      const viewportTop = window.visualViewport?.offsetTop ?? 0;
      tooltip.classList.toggle("is-below", tooltip.getBoundingClientRect().top < viewportTop + 8);
    });
    input.addEventListener("input", updateRules);
    input.addEventListener("blur", () => {
      tooltip.hidden = true;
    });
  }
}

export { isCommentClean, isCredentialValid, setupCredentialTooltips };
