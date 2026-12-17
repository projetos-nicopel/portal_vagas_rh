import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";

const isProd = process.env.NODE_ENV === "production";

// Origens liberadas para CORS. O frontend é servido pelo próprio Express (mesma origem),
// então normalmente nenhuma origem extra é necessária. Use CORS_ORIGINS (separado por vírgula) se precisar.
const origensPermitidas = () => {
  const lista = [
    process.env.FRONTEND_URL,
    "https://portal-vagas.onrender.com",
    ...(process.env.CORS_ORIGINS || "").split(","),
  ];
  if (!isProd) lista.push("http://localhost:3000", "http://127.0.0.1:3000");
  return new Set(lista.map((o) => (o || "").trim().replace(/\/$/, "")).filter(Boolean));
};

export const corsMiddleware = () => {
  const permitidas = origensPermitidas();
  return cors({
    origin: (origin, cb) => cb(null, !origin || permitidas.has(origin)),
  });
};

export const helmetMiddleware = () =>
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // Sem scripts nem handlers inline: só arquivos do próprio site.
        scriptSrc: ["'self'"],
        scriptSrcAttr: ["'none'"],
        // Estilos inline continuam liberados (atributos style="..." são usados nas páginas).
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:", "https://i.ibb.co"],
        frameSrc: ["https://www.google.com"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: isProd ? [] : null,
      },
    },
  });

const limiter = (windowMs, limit, message) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: message },
  });

export const loginLimiter = limiter(15 * 60 * 1000, 10, "Muitas tentativas de login. Tente novamente em alguns minutos.");
export const newsletterLimiter = limiter(60 * 60 * 1000, 20, "Muitas solicitações. Tente novamente mais tarde.");
export const apiLimiter = limiter(60 * 1000, 120, "Muitas requisições. Tente novamente em instantes.");

// Tratamento central de erros: detalhes só no log do servidor.
export const erroHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.type === "entity.too.large") return res.status(413).json({ error: "Requisição muito grande." });
  if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "JSON inválido." });
  console.error("Erro não tratado:", err);
  res.status(500).json({ error: "Erro interno do servidor." });
};
