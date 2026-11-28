import { isCredentialValid, setupCredentialTooltips } from "./credentials.js";

const password = document.getElementById("reset-password");
const submit = document.getElementById("submit-btn");

function updateSubmit() {
  submit.disabled = !isCredentialValid("password", password.value);
}

setupCredentialTooltips();
password.addEventListener("input", updateSubmit);
updateSubmit();
