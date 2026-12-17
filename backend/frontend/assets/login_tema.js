// Antes inline em login_admin.html (movido para arquivo por causa da CSP).
const toggle = document.getElementById("theme-toggle");
const body = document.body;
const logo = document.getElementById("site-logo");
const logoLight = "https://i.ibb.co/zWJstk81/logo-nicopel-8.png";
const logoDark = "https://i.ibb.co/nLkLD0f/GRUPO-NICOPEL-1.png";

function updateTheme(theme) {
  const isDark = theme === "dark";
  body.classList.toggle("dark", isDark);
  if (logo) logo.src = isDark ? logoDark : logoLight;
  localStorage.setItem("theme", theme);
}
updateTheme(localStorage.getItem("theme") || "light");
toggle.addEventListener("click", () => {
  updateTheme(body.classList.contains("dark") ? "light" : "dark");
});
