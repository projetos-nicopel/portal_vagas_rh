import crypto from 'crypto';
import jwt from 'jsonwebtoken';

// Compara em tempo constante (hash antes para igualar os tamanhos).
const igual = (a, b) => {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};

export const login = (req, res) => {
  const { usuario, senha } = req.body || {};

  const ADMIN_USER = process.env.ADMIN_USER;
  const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
  const secret = process.env.JWT_SECRET;

  if (!secret || !ADMIN_USER || !ADMIN_PASSWORD) {
    console.error("Login indisponível: defina ADMIN_USER, ADMIN_PASSWORD e JWT_SECRET no ambiente.");
    return res.status(500).json({ error: "Erro de configuração no servidor." });
  }

  if (typeof usuario !== 'string' || typeof senha !== 'string') {
    return res.status(400).json({ error: "Usuário e senha são obrigatórios." });
  }

  const okUsuario = igual(usuario, ADMIN_USER);
  const okSenha = igual(senha, ADMIN_PASSWORD);

  if (okUsuario && okSenha) {
    const token = jwt.sign({ username: usuario }, secret, { expiresIn: '12h' });
    return res.json({ ok: true, token });
  }

  console.warn(`Tentativa de login falhou (IP ${req.ip}).`);
  res.status(401).json({ error: "Credenciais inválidas" });
};
