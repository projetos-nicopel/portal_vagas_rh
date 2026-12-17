// Antes inline no index.html (movido para um arquivo para a CSP não precisar de 'unsafe-inline').
document.getElementById('current-year').textContent = new Date().getFullYear();

// Inline Theme Toggle Logic (to prevent flash)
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
document.getElementById("theme-toggle").addEventListener("click", () => {
    updateTheme(body.classList.contains("dark") ? "light" : "dark");
});

// Newsletter Logic
const topForm = document.getElementById("topNewsletterForm");
if(topForm) {
    topForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const emailInput = document.getElementById("topNewsletterEmail");
        const btn = document.getElementById("topNewsletterBtn");
        const feedback = document.getElementById("topNewsletterFeedback");
        const email = emailInput.value.trim();

        try {
            btn.disabled = true; btn.textContent = "Aguarde...";
            const res = await fetch(`${typeof API_BASE !== 'undefined' ? API_BASE : ''}/api/newsletter`, {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email })
            });
            const data = await res.json();
            feedback.style.color = res.ok ? "green" : "red";
            feedback.textContent = data.message || data.error;
            if(res.ok) emailInput.value = "";
        } catch (err) {
            feedback.style.color = "red"; feedback.textContent = "Erro de conexão.";
        } finally {
            btn.disabled = false; btn.textContent = "Inscrever-se";
        }
    });
}
