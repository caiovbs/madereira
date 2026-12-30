import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'dotenv';
import { JwtService } from '@nestjs/jwt';
import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../app.module';
import { SESSAO_SEGUNDOS, getAuthConfig } from '../../config/auth';
import { criarAdapter } from '../../config/http';
import { PrismaService } from '../../prisma/prisma.service';

const SENHA = 'senha de teste';
const UUID = '00000000-0000-4000-8000-000000000000';
const ROTAS_PUBLICAS = ['GET /health', 'POST /auth/login'];

// As variáveis saem do próprio script, então o teste também garante que script e API usam o mesmo hash.
const gerarLogin = () =>
  Object.fromEntries(
    execFileSync(process.execPath, [join(__dirname, '../../../scripts/gerar-login.mjs'), 'teste'], {
      input: `${SENHA}\n`,
      encoding: 'utf8',
    })
      .trim()
      .split('\n')
      .map(linha => linha.split(/=(.*)/s).slice(0, 2)),
  ) as Record<string, string>;

describe('Login', () => {
  const ambiente = { ...process.env };
  const login = gerarLogin();
  let app: NestFastifyApplication;
  let rotas: string[];

  beforeEach(async () => {
    Object.assign(process.env, login);
    // Sem banco: nenhuma requisição daqui pode chegar até ele.
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
    const adapter = criarAdapter();
    rotas = [];
    adapter.getInstance().addHook('onRoute', ({ method, url }) => {
      for (const m of [method].flat()) if (m !== 'HEAD') rotas.push(`${m} ${url}`);
    });
    app = modulo.createNestApplication<NestFastifyApplication>(adapter, { bodyParser: false });
    await app.init();
    await adapter.getInstance().ready();
  });
  afterEach(() => app.close());
  afterAll(() => {
    process.env = ambiente;
  });

  const entrar = (usuario: string, senha: string) =>
    app.inject({ method: 'POST', url: '/auth/login', payload: { usuario, senha } });
  const pedirRota = (authorization?: string) =>
    app.inject({
      url: '/entregas/rota?data=invalida',
      headers: authorization ? { authorization } : {},
    });

  it('protege todas as rotas, exceto as públicas', async () => {
    expect(rotas.length).toBeGreaterThan(40);
    const abertas: string[] = [];
    for (const rota of rotas) {
      const [method, url] = rota.split(' ');
      const res = await app.inject({
        method: method as 'GET',
        url: url.replace(/:\w+/g, UUID),
        ...(method === 'GET' ? {} : { payload: {} }),
      });
      if (res.statusCode !== 401) abertas.push(rota);
    }
    expect(abertas.sort()).toEqual(ROTAS_PUBLICAS);
  });

  it('entra com a senha certa e usa o token', async () => {
    const res = await entrar('teste', SENHA);
    expect(res.statusCode).toBe(200);
    const { token, expiraEmSegundos } = res.json<{
      data: { token: string; expiraEmSegundos: number };
    }>().data;
    expect(expiraEmSegundos).toBe(SESSAO_SEGUNDOS);
    // 400 = passou pelo login e parou na validação da data.
    expect((await pedirRota(`Bearer ${token}`)).statusCode).toBe(400);
  });

  it('responde igual para usuário e senha errados', async () => {
    const senhaErrada = await entrar('teste', 'errada');
    const usuarioErrado = await entrar('outro', SENHA);
    expect(senhaErrada.statusCode).toBe(401);
    expect(usuarioErrado.json()).toEqual(senhaErrada.json());
  });

  it('recusa token ausente, expirado, de outro segredo ou sem assinatura', async () => {
    const { jwtSecret: secret } = getAuthConfig();
    const jwt = new JwtService();
    const base64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const casos = {
      ausente: undefined,
      expirado: jwt.sign({ sub: 'teste' }, { secret, expiresIn: -1 }),
      outroSegredo: jwt.sign({ sub: 'teste' }, { secret: 'x'.repeat(64) }),
      semAssinatura: `${base64({ alg: 'none', typ: 'JWT' })}.${base64({ sub: 'teste' })}.`,
      outroAlgoritmo: jwt.sign({ sub: 'teste' }, { secret, algorithm: 'HS512' }),
    };
    for (const [caso, token] of Object.entries(casos)) {
      const res = await pedirRota(token && `Bearer ${token}`);
      expect([caso, res.statusCode]).toEqual([caso, 401]);
    }
  });

  it('limita o login a 5 tentativas por minuto', async () => {
    const status: number[] = [];
    for (let i = 0; i < 6; i++) status.push((await entrar('teste', 'errada')).statusCode);
    expect(status).toEqual([401, 401, 401, 401, 401, 429]);
    expect((await entrar('teste', SENHA)).statusCode).toBe(429);
  });

  it('recusa corpo que não seja JSON', async () => {
    for (const tipo of ['application/x-www-form-urlencoded', 'text/plain', 'multipart/form-data']) {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'content-type': tipo },
        payload: 'usuario=teste&senha=x',
      });
      expect([tipo, res.statusCode]).toEqual([tipo, 415]);
    }
  });
});

describe('getAuthConfig', () => {
  const valido = {
    AUTH_USER: 'a',
    AUTH_PASSWORD_HASH: `scrypt:${'a'.repeat(32)}:${'b'.repeat(64)}`,
    JWT_SECRET: 'c'.repeat(32),
  };

  it('aceita a configuração completa', () => {
    expect(getAuthConfig(valido).usuario).toBe('a');
  });

  // Lê o arquivo de verdade: se o exemplo mudar, a lista em config/auth.ts precisa mudar junto.
  const exemplo = parse(readFileSync(join(__dirname, '../../../.env.example')));

  it('aceita o login do .env.example só fora de produção', () => {
    expect(getAuthConfig(exemplo).usuario).toBe('admin');
    expect(() => getAuthConfig({ ...exemplo, NODE_ENV: 'production' })).toThrow('público');
  });

  it.each(['AUTH_PASSWORD_HASH', 'JWT_SECRET'])('recusa em produção só o %s do exemplo', nome => {
    const env = { ...valido, NODE_ENV: 'production' };
    expect(getAuthConfig(env).usuario).toBe('a');
    expect(() => getAuthConfig({ ...env, [nome]: exemplo[nome] })).toThrow('público');
  });

  it.each([
    ['sem usuário', { AUTH_USER: '' }],
    ['sem hash', { AUTH_PASSWORD_HASH: undefined }],
    ['senha em texto puro no lugar do hash', { AUTH_PASSWORD_HASH: 'minha-senha' }],
    ['sem segredo', { JWT_SECRET: undefined }],
    ['segredo curto', { JWT_SECRET: 'curto' }],
  ])('recusa: %s', (_caso, troca) => {
    expect(() => getAuthConfig({ ...valido, ...troca })).toThrow();
  });
});
