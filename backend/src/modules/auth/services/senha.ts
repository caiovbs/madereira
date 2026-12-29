import { scrypt, timingSafeEqual } from 'node:crypto';

// Os mesmos parâmetros de scripts/gerar-login.mjs. Cerca de 32 MB de memória por tentativa.
const PARAMETROS = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

/** Confere a senha contra `scrypt:<sal>:<hash>`, ambos em hexadecimal. */
export async function conferirSenha(senha: string, senhaHash: string): Promise<boolean> {
  const [, sal, hash] = senhaHash.split(':');
  const esperado = Buffer.from(hash, 'hex');
  const calculado = await new Promise<Buffer>((resolve, reject) =>
    scrypt(senha, Buffer.from(sal, 'hex'), esperado.length, PARAMETROS, (err, chave) =>
      err ? reject(err) : resolve(chave),
    ),
  );
  return timingSafeEqual(calculado, esperado);
}
