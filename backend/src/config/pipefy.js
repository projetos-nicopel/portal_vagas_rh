// Usa o fetch nativo do Node (18+). O .env é carregado por ./env.js no ponto de entrada.

const PIPEFY_CLIENT_ID = process.env.PIPEFY_CLIENT_ID || "";
const PIPEFY_CLIENT_SECRET = process.env.PIPEFY_CLIENT_SECRET || "";
const PIPEFY_TOKEN_URL = "https://app.pipefy.com/oauth/token";
const PIPEFY_VAGAS_TABLE_ID = process.env.PIPEFY_VAGAS_TABLE_ID || "";
const PIPEFY_VAGA_FIELD_CARGO = process.env.PIPEFY_VAGA_FIELD_CARGO || "cargo";
const PIPEFY_VAGA_FIELD_DEPARTAMENTO = process.env.PIPEFY_VAGA_FIELD_DEPARTAMENTO || "departamento";

const REQUEST_TIMEOUT_MS = Number(process.env.PIPEFY_TIMEOUT_MS) > 0 ? Number(process.env.PIPEFY_TIMEOUT_MS) : 15000;

// fetch com limite de tempo e mensagem de erro clara.
async function fetchComTimeout(url, opcoes) {
  try {
    return await fetch(url, { ...opcoes, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      throw new Error(`O Pipefy não respondeu em ${Math.round(REQUEST_TIMEOUT_MS / 1000)} s.`);
    }
    throw new Error(`Falha de rede ao falar com o Pipefy: ${err?.cause?.code || err?.message}`);
  }
}

// Só sincroniza quando a integração está configurada.
export const pipefyConfigurado = () =>
  Boolean(PIPEFY_CLIENT_ID && PIPEFY_CLIENT_SECRET && PIPEFY_VAGAS_TABLE_ID);

// Erro de "registro inexistente" no Pipefy (já removido por lá).
export const erroRegistroNaoEncontrado = (err) =>
  /not found|n[aã]o encontrad|record.*(exist|found)/i.test(err?.message || "");

let pipefyAccessTokenCache = null;
let pipefyAccessTokenExpiresAt = 0;

export async function getPipefyAccessToken() {
  const now = Date.now();
  if (pipefyAccessTokenCache && now < pipefyAccessTokenExpiresAt) return pipefyAccessTokenCache;
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: PIPEFY_CLIENT_ID,
    client_secret: PIPEFY_CLIENT_SECRET
  });
  const resp = await fetchComTimeout(PIPEFY_TOKEN_URL, { method: "POST", body });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.access_token) {
    throw new Error(`Falha ao autenticar no Pipefy (HTTP ${resp.status}).`);
  }
  pipefyAccessTokenCache = data.access_token;
  pipefyAccessTokenExpiresAt = now + (data.expires_in - 60) * 1000;
  return pipefyAccessTokenCache;
}

export async function pipefyRequest(query) {
  const token = await getPipefyAccessToken();
  const resp = await fetchComTimeout("https://api.pipefy.com/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query })
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok && !data.errors) throw new Error(`Pipefy respondeu HTTP ${resp.status}.`);
  if (data.errors) throw new Error(data.errors[0].message);
  return data.data;
}

function gqlString(value) {
  if (value === null || value === undefined) return "null";
  return JSON.stringify(String(value));
}

export async function createPipefyJobRecord({ titulo, setor }) {
  if (!PIPEFY_VAGAS_TABLE_ID) return null;
  const mutation = `mutation { createTableRecord(input: { table_id: ${gqlString(PIPEFY_VAGAS_TABLE_ID)}, title: ${gqlString(titulo)}, 
    fields_attributes: [{field_id: ${gqlString(PIPEFY_VAGA_FIELD_CARGO)}, field_value: ${gqlString(titulo)}},
    {field_id: ${gqlString(PIPEFY_VAGA_FIELD_DEPARTAMENTO)}, field_value: ${gqlString(setor)}}] }) { table_record { id } } }`;
  const data = await pipefyRequest(mutation);
  return data?.createTableRecord?.table_record?.id || null;
}

export async function updatePipefyJobRecord(pipefyId, { titulo, setor }) {
  if (!pipefyId) return null;
  const mutation = `mutation { 
    updateTableRecord(input: { id: ${gqlString(pipefyId)}, title: ${gqlString(titulo)} }) { table_record { id } }
    setCargo: setTableRecordFieldValue(input: { table_record_id: ${gqlString(pipefyId)}, field_id: ${gqlString(PIPEFY_VAGA_FIELD_CARGO)}, value: ${gqlString(titulo)} }) { table_record { id } }
    setDepto: setTableRecordFieldValue(input: { table_record_id: ${gqlString(pipefyId)}, field_id: ${gqlString(PIPEFY_VAGA_FIELD_DEPARTAMENTO)}, value: ${gqlString(setor)} }) { table_record { id } }
  }`;
  const data = await pipefyRequest(mutation);
  return data?.updateTableRecord?.table_record?.id || null;
}

export async function deletePipefyJobRecord(pipefyId) {
  if (!pipefyId) return null;
  const mutation = `mutation { deleteTableRecord(input: { id: ${gqlString(pipefyId)} }) { clientMutationId } }`;
  return await pipefyRequest(mutation);
}
