import crypto from "crypto";

// O link de descadastro leva um token HMAC do e-mail, para que só quem recebeu
// o e-mail consiga cancelar aquela inscrição.
const getSecret = () => process.env.UNSUBSCRIBE_SECRET || process.env.JWT_SECRET || "";

export const normalizarEmail = (email) => String(email ?? "").trim().toLowerCase();

export const gerarTokenDescadastro = (email) => {
  const secret = getSecret();
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET/JWT_SECRET não configurado.");
  return crypto.createHmac("sha256", secret).update(normalizarEmail(email)).digest("hex");
};

export const tokenDescadastroValido = (email, token) => {
  try {
    if (typeof token !== "string" || !token) return false;
    const esperado = Buffer.from(gerarTokenDescadastro(email), "hex");
    const recebido = Buffer.from(token, "hex");
    return esperado.length === recebido.length && crypto.timingSafeEqual(esperado, recebido);
  } catch {
    return false;
  }
};
