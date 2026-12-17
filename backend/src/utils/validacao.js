const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

export const emailValido = (email) =>
  typeof email === "string" && email.length <= 254 && EMAIL_RE.test(email);

export const idValido = (id) => /^\d{1,18}$/.test(String(id ?? ""));

// Aceita apenas string; devolve null quando vazio/ausente.
export const textoOpcional = (valor, max = 20000) => {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "string") return undefined; // tipo inválido
  const v = valor.trim();
  return v.length > max ? undefined : v || null;
};

export const textoObrigatorio = (valor, max = 20000) => {
  if (typeof valor !== "string") return undefined;
  const v = valor.trim();
  return v && v.length <= max ? v : undefined;
};
