import pool from "../config/db.js";
import { createPipefyJobRecord, updatePipefyJobRecord, deletePipefyJobRecord } from "../config/pipefy.js";
import { enviarAvisoNovaVaga } from "../config/mail.js";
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

export const listarVagas = async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM vagas ORDER BY id DESC");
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
        tipo_emprego, setores_vaga
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [
        titulo, setor, atividades, requisitos, competencias, 
        remuneracao, beneficios, experiencia, funcao, 
        tipo_emprego, setores_vaga
      ]
    );
    
    const vagaId = rows[0].id;
    res.json({ ok: true, id: vagaId });

    // --- Processos em Segundo Plano (Não bloqueiam a resposta) ---
    
    // 1. Pipefy
    (async () => {
      try {
        const pipefyRecordId = await createPipefyJobRecord({ titulo, setor });
        if (pipefyRecordId) {
          await pool.query("UPDATE vagas SET pipefy_record_id = $1 WHERE id = $2", [pipefyRecordId, vagaId]);
        }
      } catch (err) {
        console.error("Erro assíncrono ao criar record no Pipefy:", err);
      }
    })();

    // 2. Email Marketing
    (async () => {
      try {
        const { rows: inscritos } = await pool.query("SELECT email FROM newsletter");
        if (inscritos && inscritos.length > 0) {
          const listaEmails = inscritos.map(row => row.email);
          console.log(`Disparando email sobre a vaga "${titulo}" para ${listaEmails.length} inscritos.`);
          await enviarAvisoNovaVaga(listaEmails, titulo, setor);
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

    const { rows: current } = await pool.query("SELECT pipefy_record_id FROM vagas WHERE id = $1", [id]);
    if (current.length === 0) return res.status(404).json({ error: "Vaga não encontrada." });
    
    // --- Sincronização Pipefy ---
    try {
      if (current[0]?.pipefy_record_id) {
        await updatePipefyJobRecord(current[0].pipefy_record_id, { titulo, setor });
      }
    } catch (pipefyErr) {
      console.error("Erro ao atualizar no Pipefy:", pipefyErr);
    }

    await pool.query(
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
    res.json({ ok: true });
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
    
    // --- Sincronização Pipefy ---
    try {
      if (current[0]?.pipefy_record_id) {
        await deletePipefyJobRecord(current[0].pipefy_record_id);
      }
    } catch (pipefyErr) {
      console.error("Erro ao excluir no Pipefy:", pipefyErr);
    }

    await pool.query("DELETE FROM vagas WHERE id = $1", [id]);
    res.json({ ok: true });
  } catch (e) {
    erroInterno(res, "Erro ao excluir vaga", e);
  }
};
