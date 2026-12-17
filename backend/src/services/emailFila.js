import pool from "../config/db.js";
import { enviarAvisoUmEmail, smtpConfigurado } from "../config/mail.js";

const num = (v, padrao) => (Number.isFinite(Number(v)) && Number(v) >= 0 && v !== "" && v != null ? Number(v) : padrao);

const MAX_TENTATIVAS = 3;
const lote = () => Math.max(1, num(process.env.EMAIL_LOTE, 20));          // e-mails por rodada
const pausaMs = () => num(process.env.EMAIL_PAUSA_MS, 500);                // pausa entre e-mails
const intervaloS = () => num(process.env.EMAIL_INTERVALO_SEGUNDOS, 30);    // frequência do worker
const esperaRetentativaMin = (tentativas) => tentativas * 5;               // 5, 10 min...

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let processando = false;
let avisouSemSmtp = false;

/** Enfileira o aviso da vaga para todos os inscritos atuais. Devolve quantos entraram na fila. */
// Modo de teste: com EMAIL_APENAS_PARA definido (e-mails separados por vírgula),
// o aviso de vaga só é enfileirado para esses endereços. Vazio = todos os inscritos.
function apenasPara() {
  return (process.env.EMAIL_APENAS_PARA || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export async function enfileirarAvisoVaga(titulo, setor) {
  const filtro = apenasPara();
  const { rowCount } = filtro.length
    ? await pool.query(
        `INSERT INTO email_fila (email, vaga_titulo, vaga_setor)
         SELECT email, $1::text, $2::text FROM newsletter
          WHERE lower(email) = ANY($3::text[])`,
        [titulo, setor, filtro]
      )
    : await pool.query(
        `INSERT INTO email_fila (email, vaga_titulo, vaga_setor)
         SELECT email, $1::text, $2::text FROM newsletter`,
        [titulo, setor]
      );
  return rowCount;
}

async function processarLote() {
  const { rows } = await pool.query(
    `SELECT id, email, vaga_titulo, vaga_setor, attempts FROM email_fila
      WHERE status = 'pendente' AND next_attempt_at <= now()
      ORDER BY id LIMIT $1`,
    [lote()]
  );

  for (const item of rows) {
    // Quem cancelou a inscrição depois de entrar na fila não deve receber.
    const { rowCount: aindaInscrito } = await pool.query(
      "SELECT 1 FROM newsletter WHERE lower(email) = lower($1)", [item.email]
    );
    if (aindaInscrito === 0) {
      await pool.query("UPDATE email_fila SET status = 'cancelado' WHERE id = $1", [item.id]);
      continue;
    }

    try {
      await enviarAvisoUmEmail(item.email, item.vaga_titulo, item.vaga_setor);
      await pool.query("UPDATE email_fila SET status = 'enviado', sent_at = now(), last_error = NULL WHERE id = $1", [item.id]);
    } catch (err) {
      const tentativas = item.attempts + 1;
      const definitivo = tentativas >= MAX_TENTATIVAS;
      console.error(`E-mail da fila ${item.id}: falha (${tentativas}/${MAX_TENTATIVAS}): ${err.message}`);
      await pool.query(
        `UPDATE email_fila SET attempts = $2, last_error = $3, status = $4,
           next_attempt_at = $5 WHERE id = $1`,
        [item.id, tentativas, String(err.message).slice(0, 300), definitivo ? "erro" : "pendente",
         new Date(Date.now() + esperaRetentativaMin(tentativas) * 60 * 1000)]
      );
    }
    await dormir(pausaMs());
  }
  return rows.length;
}

/** Processa a fila em lotes até esvaziar. Nunca roda duas vezes ao mesmo tempo. */
export async function processarFila() {
  if (processando) return { ocupado: true };
  if (!smtpConfigurado()) {
    if (!avisouSemSmtp) console.error("Fila de e-mails parada: SMTP não configurado (os avisos continuam pendentes).");
    avisouSemSmtp = true;
    return { semSmtp: true };
  }
  processando = true;
  try {
    let total = 0, n;
    do { n = await processarLote(); total += n; } while (n >= lote());
    return { processados: total };
  } finally {
    processando = false;
  }
}

/** Dispara o processamento sem bloquear quem chamou. */
export const dispararFila = () =>
  setImmediate(() => processarFila().catch((e) => console.error("Fila de e-mails falhou:", e.message)));

/** Worker periódico (pega pendentes novos e retentativas) + limpeza de registros antigos. */
export function iniciarFilaEmails() {
  const segundos = intervaloS();
  if (!(segundos > 0)) return;
  const timer = setInterval(async () => {
    try {
      await processarFila();
      await pool.query("DELETE FROM email_fila WHERE status IN ('enviado','cancelado') AND created_at < now() - interval '30 days'");
    } catch (e) {
      console.error("Fila de e-mails falhou:", e.message);
    }
  }, segundos * 1000);
  timer.unref();
  dispararFila(); // retoma pendências de antes de um reinício
  console.log(`✉️  Fila de e-mails ativa (a cada ${segundos}s, lotes de ${lote()}).`);
}

export async function resumoFila() {
  const { rows } = await pool.query("SELECT status, COUNT(*) AS total FROM email_fila GROUP BY status");
  const resumo = { pendente: 0, enviado: 0, erro: 0, cancelado: 0 };
  for (const r of rows) resumo[r.status] = Number(r.total);
  return resumo;
}
