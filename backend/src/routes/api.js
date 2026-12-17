import { Router } from "express";
import { login } from "../controllers/authController.js";
import {
  listarVagas, listarVagasAdmin, criarVaga, editarVaga, excluirVaga,
  sincronizarVagaManual, sincronizarPendentesManual, resumoEmails
} from "../controllers/vagasController.js";
import { inscrever, desinscrever } from "../controllers/newsletterController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";
import { loginLimiter, newsletterLimiter } from "../middlewares/security.js";

const router = Router();

// Rota Pública
router.post("/login", loginLimiter, login);
router.post("/newsletter", newsletterLimiter, inscrever);
router.get("/newsletter/unsubscribe", newsletterLimiter, desinscrever);
router.get("/vagas", listarVagas);

// Rotas Protegidas (Exigem Token JWT)
router.post("/vagas", authMiddleware, criarVaga);
router.get("/admin/vagas", authMiddleware, listarVagasAdmin);
router.get("/admin/emails", authMiddleware, resumoEmails);
router.post("/vagas/sincronizar-pipefy", authMiddleware, sincronizarPendentesManual);
router.post("/vagas/:id/sincronizar-pipefy", authMiddleware, sincronizarVagaManual);
router.put("/vagas/:id", authMiddleware, editarVaga);
router.delete("/vagas/:id", authMiddleware, excluirVaga);

export default router;
