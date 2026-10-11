// Page opened from the "reset your password" email.
// Supabase signs the person in with a temporary recovery session;
// all they can do here is choose a new password.

const alertBox = document.getElementById("alertBox");
const checking = document.getElementById("checking");
const formEl = document.getElementById("newPasswordForm");
const backRow = document.getElementById("backRow");
const saveBtn = document.getElementById("saveBtn");

let formShown = false;

function showForm() {
  if (formShown) return;
  formShown = true;
  checking.style.display = "none";
  formEl.style.display = "block";
  document.getElementById("newPassword").focus();
}

function showInvalid() {
  if (formShown) return;
  checking.style.display = "none";
  backRow.style.display = "block";
  alertBox.innerHTML = `<div class="alert error">This reset link is invalid or has expired. Go back to the sign-in page and choose "Forgot password?" to get a new one.</div>`;
}

supabaseClient.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") showForm();
});

// If the link was bad/expired, or nothing happens, say so after a moment.
setTimeout(async () => {
  if (formShown) return;
  if (window.__linkError) return showInvalid();
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (session && window.__recoveryLink) showForm();
  else showInvalid();
}, 2500);

formEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  alertBox.innerHTML = "";

  const pw = document.getElementById("newPassword").value;
  const confirmPw = document.getElementById("confirmPassword").value;

  if (pw.length < 8) {
    alertBox.innerHTML = `<div class="alert error">Your password must be at least 8 characters.</div>`;
    return;
  }
  if (pw !== confirmPw) {
    alertBox.innerHTML = `<div class="alert error">The two passwords don't match.</div>`;
    return;
  }

  saveBtn.disabled = true;
  saveBtn.textContent = "Saving…";

  const { error } = await supabaseClient.auth.updateUser({ password: pw });

  if (error) {
    saveBtn.disabled = false;
    saveBtn.textContent = "Save new password";
    alertBox.innerHTML = `<div class="alert error">${
      /different from the old password/i.test(error.message)
        ? "Please choose a password you haven't used before."
        : "Couldn't save the new password. The link may have expired — request a new one from the sign-in page."
    }</div>`;
    return;
  }

  formEl.style.display = "none";
  alertBox.innerHTML = `<div class="alert success">Password changed. Taking you to the sign-in page…</div>`;
  await supabaseClient.auth.signOut();
  setTimeout(() => { window.location.href = "login.html?reset=1"; }, 1500);
});
