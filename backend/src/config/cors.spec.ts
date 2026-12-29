import { Controller, Get } from '@nestjs/common';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { corsOptions } from './cors';

@Controller()
class PingController {
  @Get()
  ping() {
    return 'ok';
  }
}

describe('corsOptions', () => {
  let app: NestFastifyApplication;

  const subir = async (origins?: string) => {
    const modulo = await Test.createTestingModule({ controllers: [PingController] }).compile();
    app = modulo.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.enableCors(corsOptions(origins));
    await app.init();
  };
  const origemLiberada = async (origin: string) => {
    const res = await app.inject({ method: 'GET', url: '/', headers: { origin } });
    return res.headers['access-control-allow-origin'];
  };

  const original = process.env.CORS_ORIGINS;
  beforeEach(() => delete process.env.CORS_ORIGINS);
  afterEach(() => app.close());
  afterAll(() => {
    if (original !== undefined) process.env.CORS_ORIGINS = original;
  });

  it('libera só o front de dev por padrão', async () => {
    await subir();
    expect(await origemLiberada('http://localhost:5173')).toBe('http://localhost:5173');
    expect(await origemLiberada('http://malicioso.example')).toBeUndefined();
  });

  it('troca o padrão pelas origens configuradas', async () => {
    await subir('https://a.example, https://b.example');
    expect(await origemLiberada('https://a.example')).toBe('https://a.example');
    expect(await origemLiberada('https://b.example')).toBe('https://b.example');
    expect(await origemLiberada('http://localhost:5173')).toBeUndefined();
  });

  it('vazio não libera nenhuma origem', async () => {
    await subir('');
    expect(await origemLiberada('http://localhost:5173')).toBeUndefined();
  });

  it('aceita o preflight de PATCH do front', async () => {
    await subir();
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/',
      headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'PATCH' },
    });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-methods']).toContain('PATCH');
  });
});
