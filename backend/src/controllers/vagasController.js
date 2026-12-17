import pool from "../config/db.js";
import { deletePipefyJobRecord, pipefyConfigurado, erroRegistroNaoEncontrado } from "../config/pipefy.js";
import { sincronizarVaga, sincronizarPendentes, marcarPendente } from "../services/pipefySync.js";
import { enfileirarAvisoVaga, dispararFila, resumoFila } from "../services/emailFila.js";
import { idValido, textoObrigatorio, textoOpcional } from "../utils/validacao.js";

// Valida e normaliza o corpo de criação/edição. Retorna { erro } ou { dados }.
const validarVaga = (body = {}) => {
  const titulo = textoObrigatorio(body.titulo, 200);
  const setor = textoObrigatorio(body.setor, 200);
  const atividades = textoObrigatorio(body.atividades, 20000);
  if (!titulo) return { erro: "Título é obrigatório (máx. 200 caracteres)." };
  if (!setor) return { erro: "Setor é obrigatório (máx. 200 caracteres)." };
  if (!atividades) return { erro: "Descrição é obrigatória (máx. 20000 caracteres)." };

  const opcionais = {};
  for (const campo of ["requisitos", "competencias", "remuneracao", "experiencia", "funcao", "tipo_emprego", "setores_vaga"]) {
    const v = textoOpcional(body[campo]);
    if (v === undefined) return { erro: `Campo "${campo}" inválido.` };
    opcionais[campo] = v;
  }
  // beneficios é NOT NULL no banco
  const beneficios = textoOpcional(body.beneficios);
  if (beneficios === undefined) return { erro: 'Campo "beneficios" inválido.' };

  return { dados: { titulo, setor, atividades, beneficios: beneficios ?? "", ...opcionais } };
};

const erroInterno = (res, contexto, e) => {
  console.error(`${contexto}:`, e);
  res.status(500).json({ error: "Erro interno do servidor." });
};

// A listagem pública não expõe dados internos de integração (pipefy_*).
const COLUNAS_PUBLICAS = `id, titulo, setor, atividades, beneficios, experiencia, funcao, tipo_emprego,
  setores_vaga, requisitos, competencias, remuneracao, created_at`;

export const listarVagasAdmin = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${COLUNAS_PUBLICAS}, pipefy_record_id, pipefy_sync_status, pipefy_sync_error,
              pipefy_sync_attempts, pipefy_synced_at
         FROM vagas ORDER BY id DESC`
    );
    res.json({ vagas: rows, pipefyAtivo: pipefyConfigurado() });
  } catch (e) {
    erroInterno(res, "Erro ao listar vagas (admin)", e);
  }
};

export const listarVagas = async (req, res) => {
  try {
    const { rows } = await pool.query(`SELECT ${COLUNAS_PUBLICAS} FROM vagas ORDER BY id DESC`);
    res.json({ vagas: rows });
  } catch (e) {
    erroInterno(res, "Erro ao listar vagas", e);
  }
};

export const criarVaga = async (req, res) => {
  try {
    const { erro, dados } = validarVaga(req.body);
    if (erro) return res.status(400).json({ error: erro });
    const { 
      titulo, setor, atividades, requisitos, 
      competencias, remuneracao, beneficios,
      experiencia, funcao, tipo_emprego, setores_vaga
    } = dados;
    
    // Inserção no banco de dados (Prioridade)
    const { rows } = await pool.query(
      `INSERT INTO vagas (
        titulo, setor, atividades, requisitos, competencias, 
        remuneracao, beneficios, experiencia, funcao, 
        tipo_emprego, setores_vaga, pipefy_sync_status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [
        titulo, setor, atividades, requisitos, competencias, 
        remuneracao, beneficios, experiencia, funcao, 
        tipo_emprego, setores_vaga, pipefyConfigurado() ? "pendente" : null
      ]
    );
    
    const vagaId = rows[0].id;
    res.json({ ok: true, id: vagaId });

    // --- Processos em Segundo Plano (Não bloqueiam a resposta) ---
    
    // 1. Pipefy
    // Em caso de falha a vaga fica com status "erro" e é reenviada pela retentativa automática.
    sincronizarVaga(vagaId).catch((e) => console.error("Pipefy: erro inesperado:", e.message));

    // 2. Email Marketing
    (async () => {
      try {
        const enfileirados = await enfileirarAvisoVaga(titulo, setor);
        if (enfileirados > 0) {
          console.log(`Aviso da vaga ${vagaId} enfileirado para ${enfileirados} inscritos.`);
          dispararFila();
        }
      } catch (emailError) {
        console.error("Erro assíncrono ao disparar avisos de e-mail:", emailError);
      }
    })();
    
  } catch (e) {
    erroInterno(res, "Erro ao criar vaga", e);
  }
};

export const editarVaga = async (req, res) => {
  try {
    const { id } = req.params;
    if (!idValido(id)) return res.status(400).json({ error: "ID inválido." });
    const { erro, dados } = validarVaga(req.body);
    if (erro) return res.status(400).json({ error: erro });
    const { 
      titulo, setor, atividades, requisitos, 
      competencias, remuneracao, beneficios,
      experiencia, funcao, tipo_emprego, setores_vaga 
    } = dados;

    const { rows: current } = await pool.query(
      "SELECT pipefy_record_id, pipefy_sync_status FROM vagas WHERE id = $1", [id]
    );
    if (current.length === 0) return res.status(404).json({ error: "Vaga não encontrada." });

    // O banco é a fonte da verdade: grava primeiro e depois replica no Pipefy.
    const { rowCount } = await pool.query(
      `UPDATE vagas SET 
        titulo=$1, setor=$2, atividades=$3, requisitos=$4, 
        competencias=$5, remuneracao=$6, beneficios=$7, 
        experiencia=$8, funcao=$9, tipo_emprego=$10, setores_vaga=$11 
      WHERE id=$12`,
      [
        titulo, setor, atividades, requisitos, competencias, 
        remuneracao, beneficios, experiencia, funcao, 
        tipo_emprego, setores_vaga, id
      ]
    );
    if (rowCount === 0) return res.status(404).json({ error: "Vaga não encontrada." });

    // Vagas legadas sem registro no Pipefy só entram na integração pelo botão manual.
    const participaDoPipefy = current[0].pipefy_record_id || ["pendente", "erro"].includes(current[0].pipefy_sync_status);
    if (!participaDoPipefy) return res.json({ ok: true, pipefy: { status: "nao_sincronizada" } });

    const pipefy = await sincronizarVaga(id);
    res.json({ ok: true, pipefy });
  } catch (e) {
    erroInterno(res, "Erro ao editar vaga", e);
  }
};

export const excluirVaga = async (req, res) => {
  try {
    const { id } = req.params;
    if (!idValido(id)) return res.status(400).json({ error: "ID inválido." });

    const { rows: current } = await pool.query("SELECT pipefy_record_id FROM vagas WHERE id = $1", [id]);
    if (current.length === 0) return res.status(404).json({ error: "Vaga não encontrada." });
    
    // Remove no Pipefy primeiro: se falhar, a vaga continua no banco e pode ser tentada de novo,
    // em vez de deixar um registro órfão no Pipefy. "?forcar=true" exclui só localmente.
    const forcar = req.query.forcar === "true";
    if (current[0].pipefy_record_id && !forcar) {
      try {
        await deletePipefyJobRecord(current[0].pipefy_record_id);
      } catch (pipefyErr) {
        if (!erroRegistroNaoEncontrado(pipefyErr)) {
          console.error("Pipefy: falha ao excluir registro:", pipefyErr.message);
          return res.status(502).json({
            error: "Não foi possível remover a vaga no Pipefy. Tente novamente ou exclua apenas no portal.",
            podeForcar: true
          });
        }
      }
    }

    await pool.query("DELETE FROM vagas WHERE id = $1", [id]);
    res.json({ ok: true });
  } catch (e) {
    erroInterno(res, "Erro ao excluir vaga", e);
  }
};

// Reenvio manual de uma vaga para o Pipefy (inclui vagas legadas sem registro).
export const sincronizarVagaManual = async (req, res) => {
  try {
    const { id } = req.params;
    if (!idValido(id)) return res.status(400).json({ error: "ID inválido." });
    if (!pipefyConfigurado()) return res.status(503).json({ error: "Integração com o Pipefy não está configurada." });
    const { rowCount } = await pool.query("SELECT 1 FROM vagas WHERE id = $1", [id]);
    if (rowCount === 0) return res.status(404).json({ error: "Vaga não encontrada." });

    await marcarPendente(id);
    const pipefy = await sincronizarVaga(id);
    res.status(pipefy.status === "ok" ? 200 : 502).json({ ok: pipefy.status === "ok", pipefy });
  } catch (e) {
    erroInterno(res, "Erro ao sincronizar vaga", e);
  }
};

// Reenvio de todas as vagas pendentes/com erro.
export const sincronizarPendentesManual = async (req, res) => {
  try {
    if (!pipefyConfigurado()) return res.status(503).json({ error: "Integração com o Pipefy não está configurada." });
    await pool.query("UPDATE vagas SET pipefy_sync_attempts = 0 WHERE pipefy_sync_status = 'erro'");
    res.json({ ok: true, ...(await sincronizarPendentes({ limite: 50 })) });
  } catch (e) {
    erroInterno(res, "Erro ao sincronizar pendentes", e);
  }
};

// Situação da fila de avisos por e-mail (pendentes, enviados, com erro).
export const resumoEmails = async (req, res) => {
  try {
    res.json(await resumoFila());
  } catch (e) {
    erroInterno(res, "Erro ao resumir fila de e-mails", e);
  }
};
