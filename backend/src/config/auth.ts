const TAMANHO_MINIMO_SEGREDO = 32;

/** Sem renovação: ao expirar, a pessoa entra de novo. */
export const SESSAO_SEGUNDOS = 8 * 60 * 60;

export interface AuthConfig {
  usuario: string;
  senhaHash: string;
  jwtSecret: string;
}

/** Lê o login do ambiente e falha se algo faltar: a API não pode subir desprotegida. */
export function getAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const { AUTH_USER, AUTH_PASSWORD_HASH, JWT_SECRET } = env;
  if (!AUTH_USER || !AUTH_PASSWORD_HASH || !JWT_SECRET) {
    throw new Error(
      'Defina AUTH_USER, AUTH_PASSWORD_HASH e JWT_SECRET (gere com: node scripts/gerar-login.mjs).',
    );
  }
  if (!/^scrypt:[0-9a-f]{32}:[0-9a-f]{64}$/.test(AUTH_PASSWORD_HASH)) {
    throw new Error('AUTH_PASSWORD_HASH inválido (gere com: node scripts/gerar-login.mjs).');
  }
  if (JWT_SECRET.length < TAMANHO_MINIMO_SEGREDO) {
    throw new Error(`JWT_SECRET precisa ter pelo menos ${TAMANHO_MINIMO_SEGREDO} caracteres.`);
  }
  return { usuario: AUTH_USER, senhaHash: AUTH_PASSWORD_HASH, jwtSecret: JWT_SECRET };
}
