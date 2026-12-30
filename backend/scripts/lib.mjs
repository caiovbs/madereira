// Helpers compartilhados pelos scripts de seed e smoke test. Só usam a API HTTP.
export const API = process.env.API_URL ?? 'http://localhost:3000';
// Padrão: o login de desenvolvimento do .env.example.
export const USUARIO = process.env.API_USER ?? 'admin';
const SENHA = process.env.API_PASSWORD ?? 'madeireira';

/** Uma sessão por execução: o login é limitado a 5 tentativas por minuto. */
let sessao;
async function entrar() {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: USUARIO, senha: SENHA }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const dica = res.status === 401 ? ' Confira API_USER e API_PASSWORD.' : '';
    throw new Error(`login falhou (${res.status}): ${json?.message}${dica}`);
  }
  return json.data.token;
}

export async function call(method, path, body) {
  sessao ??= entrar();
  const headers = { Authorization: `Bearer ${await sessao}` };
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(API + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, body: json, data: json?.data };
}

export const get = (p) => call('GET', p);
export const post = (p, b) => call('POST', p, b);
export const patch = (p, b) => call('PATCH', p, b);

/** Falha alto se a chamada não deu certo. */
export async function must(promise, what) {
  const r = await promise;
  if (!r.ok) {
    throw new Error(`${what} falhou (${r.status}): ${JSON.stringify(r.body)}`);
  }
  return r.data;
}

/** Data local (não UTC) em AAAA-MM-DD, deslocada em dias. */
export function isoDay(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
