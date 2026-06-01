const API = "http://localhost:5000/api";

function switchTab(tab) {
  document.getElementById("tab-login").classList.toggle("active", tab === "login");
  document.getElementById("tab-register").classList.toggle("active", tab === "register");
  document.getElementById("form-login").classList.toggle("active", tab === "login");
  document.getElementById("form-register").classList.toggle("active", tab === "register");
  document.getElementById("login-error").textContent = "";
  document.getElementById("register-error").textContent = "";
}

async function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById("login-username").value.trim();
  const password = document.getElementById("login-password").value;
  const btn = document.getElementById("btn-login");
  btn.textContent = "Signing in…"; btn.disabled = true;
  try {
    const res = await fetch(`${API}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    localStorage.setItem("user", JSON.stringify(data.user));
    window.location.href = "/chat";
  } catch (err) {
    document.getElementById("login-error").textContent = err.message;
  } finally {
    btn.textContent = "Sign In"; btn.disabled = false;
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const username = document.getElementById("reg-username").value.trim();
  const password = document.getElementById("reg-password").value;
  const btn = document.getElementById("btn-register");
  btn.textContent = "Creating…"; btn.disabled = true;
  try {
    const res = await fetch(`${API}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    localStorage.setItem("user", JSON.stringify(data.user));
    window.location.href = "/chat";
  } catch (err) {
    document.getElementById("register-error").textContent = err.message;
  } finally {
    btn.textContent = "Create Account"; btn.disabled = false;
  }
}

// Redirect to chat if already logged in
if (localStorage.getItem("user")) {
  window.location.href = "/chat";
}
