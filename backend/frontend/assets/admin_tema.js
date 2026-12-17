// Antes inline em admin.html (movido para arquivo por causa da CSP).
const tBtn = document.getElementById("theme-toggle");
const bEl = document.body;
const logoImg = document.getElementById("site-logo");
const logoLight = "https://i.ibb.co/zWJstk81/logo-nicopel-8.png";
const logoDark = "https://i.ibb.co/nLkLD0f/GRUPO-NICOPEL-1.png";

function updateTheme(theme) {
  const isDark = theme === "dark";
  bEl.classList.toggle("dark", isDark);
  logoImg.src = isDark ? logoDark : logoLight;
  localStorage.setItem("theme", theme);
}

tBtn.onclick = () => {
  const currentTheme = bEl.classList.contains("dark") ? "light" : "dark";
  updateTheme(currentTheme);
};

if (localStorage.getItem("theme") === "dark") {
  updateTheme("dark");
} else {
  updateTheme("light");
}
