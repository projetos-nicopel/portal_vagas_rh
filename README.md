# Portal de Vagas RH – Nicopel

Portal público de vagas com painel para o RH. Quem publica uma vaga no painel dispara três coisas:

1. grava a vaga no Postgres;
2. cria/atualiza o registro correspondente numa tabela do Pipefy (onde o candidato se candidata);
3. enfileira o aviso por e-mail para os inscritos na newsletter de carreiras.

## Stack

- Backend: Node.js 18+ (ESM), Express 4, Postgres (`pg`), JWT, Nodemailer, `helmet` e `express-rate-limit`.
- Frontend: HTML/CSS/JS puro, servido pelo próprio Express (`backend/frontend/`).
- Deploy: Render.

## Rodando localmente

```bash
cd backend
cp .env.example .env     # preencha DATABASE_URL, ADMIN_USER, ADMIN_PASSWORD, JWT_SECRET
npm install
npm start                # http://localhost:3000
```

As tabelas são criadas e migradas automaticamente na inicialização. Para Postgres local sem SSL use `PGSSL=false`.
Todas as variáveis estão documentadas em [`backend/.env.example`](backend/.env.example).

## Páginas

| Rota | O que é |
| --- | --- |
| `/` | Lista pública de vagas, busca e newsletter |
| `/login_admin.html` | Login do recrutador |
| `/admin.html` | Cadastro, edição, exclusão e estado da sincronização com o Pipefy |

## API

Públicas:

- `GET /api/vagas` – lista as vagas
- `POST /api/login` – `{ usuario, senha }` → `{ token }` (JWT de 12 h, limite de 10 tentativas/15 min)
- `POST /api/newsletter` – `{ email }`
- `GET /api/newsletter/unsubscribe?email=&token=` – cancelamento (o link vem no e-mail, com token assinado)

Exigem `Authorization: Bearer <token>`:

- `GET /api/admin/vagas` – lista com estado da sincronização Pipefy
- `GET /api/admin/emails` – situação da fila de avisos (`pendente`, `enviado`, `erro`, `cancelado`)
- `POST /api/vagas`, `PUT /api/vagas/:id`, `DELETE /api/vagas/:id`
- `POST /api/vagas/:id/sincronizar-pipefy` – reenvia uma vaga ao Pipefy
- `POST /api/vagas/sincronizar-pipefy` – reenvia todas as pendentes/com erro

## Integração com o Pipefy

O banco é a fonte da verdade e o Pipefy é uma réplica. Cada vaga guarda `pipefy_sync_status`:

| Status | Significado |
| --- | --- |
| `ok` | Refletida no Pipefy |
| `pendente` | Criada, ainda não enviada |
| `erro` | Última tentativa falhou (mensagem em `pipefy_sync_error`) |
| vazio | Vaga antiga, anterior ao controle: só sincroniza pelo botão manual |

- **Criar/editar:** grava no banco e depois replica. Se o Pipefy falhar, a vaga fica com `erro`, o painel avisa, e uma retentativa automática reenvia a cada `PIPEFY_RETRY_MINUTES` (até 5 tentativas; o botão manual reinicia a contagem).
- **Excluir:** remove no Pipefy primeiro. Se falhar, a vaga **não** é apagada do banco e o painel oferece "excluir mesmo assim só do portal" (o registro no Pipefy precisa então ser removido manualmente).
- Sem `PIPEFY_CLIENT_ID`, `PIPEFY_CLIENT_SECRET` e `PIPEFY_VAGAS_TABLE_ID` a integração fica desligada.

## Fila de avisos por e-mail

Ao publicar uma vaga, um registro por inscrito entra na tabela `email_fila` e a requisição responde na hora. Um worker em segundo plano envia **um e-mail por vez**, em lotes de `EMAIL_LOTE` (padrão 20) com pausa de `EMAIL_PAUSA_MS` (padrão 500 ms), para respeitar o limite do SMTP.

- Falhas são tentadas de novo depois de 5 e de 10 minutos; na 3ª falha o item vira `erro` (motivo em `last_error`).
- Quem cancela a inscrição depois de entrar na fila é marcado como `cancelado` e não recebe.
- A fila é gravada no banco: se o servidor reiniciar, os envios pendentes continuam de onde pararam.
- Sem SMTP configurado nada é enviado e os avisos ficam `pendente` até a configuração ser corrigida.
- Itens `enviado`/`cancelado` são apagados após 30 dias.
- **Modo de teste:** com `EMAIL_APENAS_PARA=voce@exemplo.com` (vários, separados por vírgula) o aviso só entra na fila para esses endereços, e eles precisam estar inscritos na newsletter. Remova a variável para voltar a avisar todos.
- O worker assume **uma única instância** do servidor. Com várias instâncias seria preciso travar os lotes (por exemplo, `FOR UPDATE SKIP LOCKED`).

## Segurança (resumo)

- Dados da API são escapados antes de ir para o HTML (site e e-mails).
- CSP/headers via `helmet` (scripts só do próprio site, sem JS inline nem `onclick`; estilos inline ainda liberados), CORS restrito, rate limit e corpo JSON limitado a 100 KB. Ao criar uma página nova, ponha o JS em `frontend/assets/` e use `addEventListener`, senão a CSP bloqueia.
- Verificação de certificado ligada para Postgres e SMTP (há variáveis para desligar só se o provedor exigir).
- Descadastro da newsletter exige token HMAC.

## Estrutura

```
backend/
  index.js                 entrada do servidor
  src/config/              db, pipefy, mail
  src/controllers/         auth, vagas, newsletter
  src/middlewares/         auth (JWT), security (helmet, CORS, rate limit, erros)
  src/services/            sincronização com o Pipefy e fila de e-mails
  src/utils/               escape de HTML, token de descadastro, validação
  frontend/                páginas e assets
```

## Contribuindo

- Trabalhe em uma branch e abra um Pull Request para a `main`.
- Mensagens de commit: uma primeira linha curta no imperativo dizendo **o que mudou e onde** (por exemplo `Corrige exclusão de vaga sem registro no Pipefy` ou `Adiciona filtro por setor`), e, se precisar, um corpo explicando o porquê. Evite mensagens como "Atualizado" ou "Correção".
- Toda variável de ambiente nova entra em `backend/.env.example` e na seção correspondente deste README.
