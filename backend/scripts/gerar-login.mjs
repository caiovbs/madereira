// Gera as variáveis do login (AUTH_USER, AUTH_PASSWORD_HASH e JWT_SECRET) para colar no .env.
// Uso: node scripts/gerar-login.mjs [usuario]      (pede a senha no terminal)
//      echo "senha" | node scripts/gerar-login.mjs [usuario]
// Não grava nada e não depende de pacotes.
import { randomBytes, scryptSync } from 'node:crypto';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

const SENHA_MINIMA = 8;
// Os mesmos parâmetros de src/modules/auth/services/senha.ts.
const PARAMETROS = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

async function lerSenha() {
  const { stdin, stderr } = process;
  // O prompt vai para o stderr e a digitação não é ecoada: o stdout fica só com as variáveis.
  if (stdin.isTTY) stderr.write('Senha: ');
  const mudo = new Writable({ write: (_c, _e, ok) => ok() });
  const rl = createInterface({ input: stdin, output: mudo, terminal: Boolean(stdin.isTTY) });
  const linha = await new Promise((ok) => {
    rl.once('line', ok);
    rl.once('close', () => ok(''));
  });
  rl.close();
  if (stdin.isTTY) stderr.write('\n');
  return linha;
}

const usuario = process.argv[2] ?? 'admin';
const senha = await lerSenha();
if (senha.length < SENHA_MINIMA) {
  console.error(`A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`);
  process.exit(1);
}
const sal = randomBytes(16);
const hash = scryptSync(senha, sal, 32, PARAMETROS);
console.log(`AUTH_USER=${usuario}`);
console.log(`AUTH_PASSWORD_HASH=scrypt:${sal.toString('hex')}:${hash.toString('hex')}`);
console.log(`JWT_SECRET=${randomBytes(32).toString('hex')}`);
