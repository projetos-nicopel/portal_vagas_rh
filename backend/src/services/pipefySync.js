import pool from "../config/db.js";
import { createPipefyJobRecord, updatePipefyJobRecord, pipefyConfigurado } from "../config/pipefy.js";

const MAX_TENTATIVAS_AUTOMATICAS = 5;
const emAndamento = new Set(); // evita duas sincronizações simultâneas da mesma vaga

const registrarSucesso = (id, pipefyId) =>
  pool.query(
    `UPDATE vagas SET pipefy_record_id = $2, pipefy_sync_status = 'ok', pipefy_sync_error = NULL,
       pipefy_sync_attempts = 0, pipefy_synced_at = now() WHERE id = $1`,
    [id, pipefyId]
  );

const registrarErro = (id, err) =>
  pool.query(
    `UPDATE vagas SET pipefy_sync_status = 'erro', pipefy_sync_error = $2,
       pipefy_sync_attempts = pipefy_sync_attempts + 1 WHERE id = $1`,
    [id, String(err?.message || err).slice(0, 500)]
  );

/**
 * Garante que a vaga esteja refletida no Pipefy (cria se não existir, senão atualiza)
 * e grava o resultado no banco. Nunca lança: devolve { status, erro? }.
 */
export async function sincronizarVaga(id) {
  if (!pipefyConfigurado()) return { status: "desativado" };
  if (emAndamento.has(String(id))) return { status: "em_andamento" };
  emAndamento.add(String(id));
  try {
    const { rows } = await pool.query(
      "SELECT titulo, setor, pipefy_record_id FROM vagas WHERE id = $1", [id]
    );
    if (rows.length === 0) return { status: "nao_encontrada" };
    const { titulo, setor, pipefy_record_id } = rows[0];

    try {
      let pipefyId = pipefy_record_id;
      if (pipefyId) {
        await updatePipefyJobRecord(pipefyId, { titulo, setor });
      } else {
        pipefyId = await createPipefyJobRecord({ titulo, setor });
        if (!pipefyId) throw new Error("Pipefy não devolveu o ID do registro criado.");
      }
      await registrarSucesso(id, pipefyId);
      return { status: "ok" };
    } catch (err) {
      console.error(`Pipefy: falha ao sincronizar vaga ${id}:`, err.message);
      await registrarErro(id, err).catch((e) => console.error("Falha ao registrar erro de sync:", e.message));
      return { status: "erro", erro: err.message };
    }
  } finally {
    emAndamento.delete(String(id));
  }
}

/** Reenvia vagas pendentes/com erro (até MAX_TENTATIVAS_AUTOMATICAS tentativas automáticas). */
export async function sincronizarPendentes({ limite = 20 } = {}) {
  if (!pipefyConfigurado()) return { total: 0, ok: 0, erro: 0 };
  const { rows } = await pool.query(
    `SELECT id FROM vagas
      WHERE pipefy_sync_status IN ('pendente', 'erro') AND pipefy_sync_attempts < $1
      ORDER BY id LIMIT $2`,
    [MAX_TENTATIVAS_AUTOMATICAS, limite]
  );
  const resultado = { total: rows.length, ok: 0, erro: 0 };
  for (const { id } of rows) {
    const r = await sincronizarVaga(id);
    if (r.status === "ok") resultado.ok++; else if (r.status === "erro") resultado.erro++;
  }
  return resultado;
}

/** Retentativa periódica em segundo plano. PIPEFY_RETRY_MINUTES=0 desliga. */
export function iniciarRetentativaPipefy() {
  const minutos = Number(process.env.PIPEFY_RETRY_MINUTES ?? 10);
  if (!pipefyConfigurado() || !(minutos > 0)) return;
  const timer = setInterval(() => {
    sincronizarPendentes().catch((e) => console.error("Retentativa Pipefy falhou:", e.message));
  }, minutos * 60 * 1000);
  timer.unref();
  console.log(`🔁 Retentativa do Pipefy a cada ${minutos} min.`);
}

/** Marca a vaga para o Pipefy zerando as tentativas (usado ao criar e no botão manual). */
export const marcarPendente = (id) =>
  pool.query("UPDATE vagas SET pipefy_sync_status = 'pendente', pipefy_sync_attempts = 0 WHERE id = $1", [id]);
