import pool from "../config/db.js";
import { escapeHtml } from "../utils/escapeHtml.js";
import { emailValido, } from "../utils/validacao.js";
import { normalizarEmail, tokenDescadastroValido } from "../utils/unsubscribeToken.js";

export const inscrever = async (req, res) => {
  try {
    const email = normalizarEmail(req.body?.email);
    if (!email) return res.status(400).json({ error: "E-mail é obrigatório" });
    if (!emailValido(email)) return res.status(400).json({ error: "E-mail inválido" });

    await pool.query(
      "INSERT INTO newsletter (email) VALUES ($1) ON CONFLICT (email) DO NOTHING",
      [email]
    );
    res.json({ message: "Inscrito com sucesso!" });
  } catch (e) {
    console.error("Erro ao inscrever na newsletter:", e);
    res.status(500).json({ error: "Erro ao processar a inscrição." });
  }
};

const paginaDescadastro = (titulo, corpo) => `<!doctype html>
<html lang="pt-br"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(titulo)}</title></head>
<body style="font-family: sans-serif; text-align: center; padding: 50px;">
  <h1>${escapeHtml(titulo)}</h1>
  ${corpo}
  <a href="/">Voltar ao Portal</a>
</body></html>`;

export const desinscrever = async (req, res) => {
  try {
    const email = normalizarEmail(req.query?.email);
    const token = req.query?.token;

    if (!email || !token) {
      return res.status(400).send(paginaDescadastro("Link inválido", "<p>O link de cancelamento está incompleto.</p>"));
    }
    if (!tokenDescadastroValido(email, token)) {
      return res.status(403).send(paginaDescadastro("Link inválido", "<p>O link de cancelamento é inválido ou expirou.</p>"));
    }

    await pool.query("DELETE FROM newsletter WHERE lower(email) = $1", [email]);

    res.send(paginaDescadastro(
      "Inscrição Cancelada",
      `<p>O e-mail <strong>${escapeHtml(email)}</strong> foi removido da nossa lista de novidades.</p>`
    ));
  } catch (e) {
    console.error("Erro ao processar descadastro:", e);
    res.status(500).send(paginaDescadastro("Erro", "<p>Erro ao processar descadastro.</p>"));
  }
};
