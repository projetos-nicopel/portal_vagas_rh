const API_BASE = window.location.hostname === 'localhost' ? 'http://localhost:3000' : '';
const ADMIN_KEY_STORAGE = "portal_vagas_admin_logged";

if (!sessionStorage.getItem(ADMIN_KEY_STORAGE)) {
  window.location.href = "./login_admin.html";
}

const form = document.getElementById("form");
const adminList = document.getElementById("adminList");
const vagaIdInput = document.getElementById("vagaId");
const tituloInput = document.getElementById("titulo");
const setorInput = document.getElementById("setor");
const atividadesInput = document.getElementById("atividades");

// Novos inputs adicionados
const experienciaInput = document.getElementById("experiencia");
const funcaoInput = document.getElementById("funcao");
const tipoEmpregoInput = document.getElementById("tipo_emprego");
const setoresVagaInput = document.getElementById("setores_vaga");

const submitBtn = document.getElementById("submitBtn");

let vagas = [];
// Escapa texto vindo da API antes de inserir em innerHTML (evita XSS armazenado).
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const getToken = () => sessionStorage.getItem(ADMIN_KEY_STORAGE) || "";

function sessaoExpirada() {
  alert("Sua sessão expirou. Faça login novamente.");
  sessionStorage.clear();
  window.location.href = "./login_admin.html";
}

let pipefyAtivo = false;

async function carregarVagas() {
  const r = await fetch(`${API_BASE}/api/admin/vagas`, {
    headers: { "Authorization": `Bearer ${getToken()}` }
  });
  if (r.status === 401) return sessaoExpirada();
  const data = await r.json();
  vagas = data.vagas || [];
  pipefyAtivo = Boolean(data.pipefyAtivo);
  renderAdmin();
}

// Rótulo do estado da integração com o Pipefy para cada vaga.
function badgePipefy(v) {
  if (!pipefyAtivo) return "";
  const s = v.pipefy_sync_status;
  if (s === "ok") return '<span class="pipefy-badge ok">Pipefy: sincronizada</span>';
  if (s === "pendente") return '<span class="pipefy-badge pendente">Pipefy: pendente</span>';
  if (s === "erro") return `<span class="pipefy-badge erro" title="${esc(v.pipefy_sync_error || "")}">Pipefy: erro</span>`;
  return v.pipefy_record_id
    ? '<span class="pipefy-badge ok">Pipefy: sincronizada</span>'
    : '<span class="pipefy-badge legado">Pipefy: não enviada</span>';
}

const precisaSincronizar = (v) => pipefyAtivo && (v.pipefy_sync_status !== "ok") && !(v.pipefy_record_id && !v.pipefy_sync_status);

function renderAdmin() {
  adminList.innerHTML = vagas.map(v => `
    <div class="jobRow">
      <div><h3>${esc(v.titulo)}</h3><small>${esc(v.setor)}</small> ${badgePipefy(v)}</div>
      <div class="job-actions">
        ${precisaSincronizar(v) ? `<button data-acao="sincronizar" data-id="${Number(v.id)}" title="Reenviar ao Pipefy">
          <svg style="width:20px;height:20px" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h5M20 20v-5h-5M5.6 15A8 8 0 0018.4 9M18.4 9L20 9M5.6 15L4 15"/></svg>
        </button>` : ""}
        <button data-acao="editar" data-id="${Number(v.id)}" title="Editar">
          <svg style="width:20px;height:20px" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>
        </button>
        <button data-acao="excluir" data-id="${Number(v.id)}" title="Excluir">
          <svg style="width:20px;height:20px" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
        </button>
      </div>
    </div>
  `).join('');
}

window.fillForm = (id) => {
  const v = vagas.find(x => x.id == id);
  vagaIdInput.value = v.id;
  tituloInput.value = v.titulo;
  setorInput.value = v.setor;
  atividadesInput.value = v.atividades;
  
  // Novos campos
  experienciaInput.value = v.experiencia || "";
  funcaoInput.value = v.funcao || "";
  tipoEmpregoInput.value = v.tipo_emprego || "";
  setoresVagaInput.value = v.setores_vaga || "";

  submitBtn.textContent = "Salvar alterações";
  window.scrollTo(0,0);
};

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = vagaIdInput.value;
  const method = id ? "PUT" : "POST";
  const url = id ? `${API_BASE}/api/vagas/${id}` : `${API_BASE}/api/vagas`;

  const resp = await fetch(url, {
    method,
    headers: { 
      "Content-Type": "application/json", 
      "Authorization": `Bearer ${getToken()}` 
    },
    body: JSON.stringify({
      titulo: tituloInput.value,
      setor: setorInput.value,
      atividades: atividadesInput.value,
      requisitos: "",
      competencias: "",
      remuneracao: "",
      beneficios: "",
      experiencia: experienciaInput.value,
      funcao: funcaoInput.value,
      tipo_emprego: tipoEmpregoInput.value,
      setores_vaga: setoresVagaInput.value
    })
  });

  if (resp.ok) {
    const corpo = await resp.json().catch(() => ({}));
    form.reset();
    vagaIdInput.value = "";
    submitBtn.textContent = "Publicar vaga";
    carregarVagas();
    if (corpo.pipefy?.status === "erro") {
      alert("Vaga salva no portal, mas houve falha ao atualizar o Pipefy. Ela será reenviada automaticamente; você também pode reenviar pelo botão da lista.\n\nDetalhe: " + (corpo.pipefy.erro || ""));
    } else {
      alert("Vaga salva com sucesso!");
    }
  } else {
    // Caso de token vencido/inválido
    if (resp.status === 401) {
       alert("Sua sessão expirou. Faça login novamente.");
       sessionStorage.clear();
       window.location.href = "./login_admin.html";
    } else {
       alert("Erro ao salvar vaga no servidor.");
    }
  }
});

window.deleteVaga = async (id) => {
  const confirmDelete = confirm("Tem certeza que deseja excluir esta vaga?");
  if (!confirmDelete) return;
  
  let resp = await fetch(`${API_BASE}/api/vagas/${id}`, {
    method: "DELETE",
    headers: { 
       "Authorization": `Bearer ${getToken()}` 
    }
  });

  // Pipefy indisponível: oferece excluir só do portal (o registro no Pipefy precisará ser removido à mão).
  if (resp.status === 502) {
    const corpo = await resp.json().catch(() => ({}));
    if (!corpo.podeForcar || !confirm(corpo.error + "\n\nExcluir mesmo assim apenas do portal?")) return;
    resp = await fetch(`${API_BASE}/api/vagas/${id}?forcar=true`, {
      method: "DELETE",
      headers: { "Authorization": `Bearer ${getToken()}` }
    });
  }
  
  if (resp.ok) {
     carregarVagas();
  } else {
     if (resp.status === 401) {
       alert("Sua sessão expirou. Faça login novamente.");
       sessionStorage.clear();
       window.location.href = "./login_admin.html";
    } else {
       alert("Falha ao excluir a vaga.");
    }
  }
};

// Espera o documento carregar para evitar erro de 'elemento não encontrado'
document.addEventListener("DOMContentLoaded", () => {
    const btnSair = document.getElementById("btnLogout");

    if (btnSair) {
        btnSair.addEventListener("click", () => {
            console.log("Botão Sair clicado!"); // Isso TEM que aparecer no console agora
            
            // Limpa as sessões
            localStorage.clear();
            sessionStorage.clear();
            
            // Redireciona
            window.location.href = "login_admin.html";
        });
    } else {
        console.error("Erro: O botão btnLogout não foi encontrado no HTML.");
    }
});

carregarVagas();

window.sincronizarVaga = async (id) => {
  const resp = await fetch(`${API_BASE}/api/vagas/${id}/sincronizar-pipefy`, {
    method: "POST",
    headers: { "Authorization": `Bearer ${getToken()}` }
  });
  if (resp.status === 401) return sessaoExpirada();
  const corpo = await resp.json().catch(() => ({}));
  await carregarVagas();
  if (resp.ok) alert("Vaga sincronizada com o Pipefy.");
  else alert("Não foi possível sincronizar com o Pipefy: " + (corpo.pipefy?.erro || corpo.error || "erro desconhecido"));
};

// Botões da lista (sem handlers inline, exigência da CSP).
adminList.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-acao]");
  if (!btn) return;
  const acoes = { editar: window.fillForm, excluir: window.deleteVaga, sincronizar: window.sincronizarVaga };
  acoes[btn.dataset.acao]?.(btn.dataset.id);
});
