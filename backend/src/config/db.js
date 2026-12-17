import pkg from "pg";
// Garante que o banco seja inicializado. As variáveis vêm do entry point.


const { Pool } = pkg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Verifica o certificado do servidor por padrão. Se o seu provedor usar certificado
  // autoassinado, defina PGSSL_REJECT_UNAUTHORIZED=false (ou PGSSL=false para desligar o SSL).
  ssl: process.env.PGSSL === "false"
    ? false
    : { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== "false" }
});

export const initDb = async () => {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS vagas (
        id BIGSERIAL PRIMARY KEY, 
        titulo TEXT NOT NULL, 
        setor TEXT NOT NULL, 
        atividades TEXT NOT NULL, 
        beneficios TEXT NOT NULL, 
        experiencia TEXT,
        funcao TEXT,
        tipo_emprego TEXT,
        setores_vaga TEXT,
        requisitos TEXT,
        competencias TEXT,
        remuneracao TEXT,
        pipefy_record_id TEXT, 
        pipefy_sync_status TEXT,
        pipefy_sync_error TEXT,
        pipefy_sync_attempts INT NOT NULL DEFAULT 0,
        pipefy_synced_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      -- Migração: Adiciona colunas se não existirem
      DO $$ 
      BEGIN 
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='vagas' AND column_name='experiencia') THEN
          ALTER TABLE vagas ADD COLUMN experiencia TEXT;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='vagas' AND column_name='funcao') THEN
          ALTER TABLE vagas ADD COLUMN funcao TEXT;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='vagas' AND column_name='tipo_emprego') THEN
          ALTER TABLE vagas ADD COLUMN tipo_emprego TEXT;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='vagas' AND column_name='setores_vaga') THEN
          ALTER TABLE vagas ADD COLUMN setores_vaga TEXT;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='vagas' AND column_name='requisitos') THEN
          ALTER TABLE vagas ADD COLUMN requisitos TEXT;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='vagas' AND column_name='competencias') THEN
          ALTER TABLE vagas ADD COLUMN competencias TEXT;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='vagas' AND column_name='remuneracao') THEN
          ALTER TABLE vagas ADD COLUMN remuneracao TEXT;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='vagas' AND column_name='pipefy_record_id') THEN
          ALTER TABLE vagas ADD COLUMN pipefy_record_id TEXT;
        END IF;
        -- Controle de sincronização com o Pipefy: status NULL = vaga legada (não sincroniza sozinha)
        ALTER TABLE vagas ADD COLUMN IF NOT EXISTS pipefy_sync_status TEXT;
        ALTER TABLE vagas ADD COLUMN IF NOT EXISTS pipefy_sync_error TEXT;
        ALTER TABLE vagas ADD COLUMN IF NOT EXISTS pipefy_sync_attempts INT NOT NULL DEFAULT 0;
        ALTER TABLE vagas ADD COLUMN IF NOT EXISTS pipefy_synced_at TIMESTAMPTZ;
      END $$;

      -- Fila de avisos de nova vaga (um registro por inscrito), processada em segundo plano
      CREATE TABLE IF NOT EXISTS email_fila (
        id BIGSERIAL PRIMARY KEY,
        email TEXT NOT NULL,
        vaga_titulo TEXT NOT NULL,
        vaga_setor TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pendente', -- pendente | enviado | erro | cancelado
        attempts INT NOT NULL DEFAULT 0,
        last_error TEXT,
        next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        sent_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS email_fila_status_idx ON email_fila (status, next_attempt_at);

      CREATE TABLE IF NOT EXISTS newsletter (
        id BIGSERIAL PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    console.log("✅ Banco Postgres pronto");
  } finally {
    client.release();
  }
};

export default pool;
