// Carrega o .env uma única vez, antes de qualquer outro módulo ler process.env.
// Importe este arquivo PRIMEIRO no ponto de entrada. Variáveis já definidas no ambiente
// (por exemplo, no painel do Render) nunca são sobrescritas.
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

dotenv.config({ quiet: true });                                    // .env da pasta de onde o servidor foi iniciado
dotenv.config({ path: path.join(__dirname, "../../.env"), quiet: true }); // backend/.env, de qualquer pasta
