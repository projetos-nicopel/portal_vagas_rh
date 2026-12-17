import './src/config/env.js'; // precisa ser o primeiro import: carrega o .env
import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import { initDb } from "./src/config/db.js";
import apiRoutes from "./src/routes/api.js";
import { iniciarRetentativaPipefy } from "./src/services/pipefySync.js";
import { iniciarFilaEmails } from "./src/services/emailFila.js";
import { corsMiddleware, helmetMiddleware, apiLimiter, erroHandler } from "./src/middlewares/security.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Atrás do proxy do Render: necessário para o rate limit enxergar o IP real.
app.set("trust proxy", 1);

app.use(helmetMiddleware());
app.use(corsMiddleware());
app.use(express.json({ limit: "100kb" }));

// Servir arquivos estáticos do frontend (mesma pasta superior)
app.use(express.static(path.join(__dirname, "./frontend")));

// Usar rotas da API
app.use("/api", apiLimiter, apiRoutes);

app.use(erroHandler);

// Inicializar banco e servidor
initDb().then(() => {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`🚀 Servidor rodando em http://localhost:${port}`));
  iniciarRetentativaPipefy();
  iniciarFilaEmails();
}).catch((err) => {
  console.error("Falha ao iniciar:", err);
  process.exit(1);
});
