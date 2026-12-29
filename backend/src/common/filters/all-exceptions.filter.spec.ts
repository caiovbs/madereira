import { Controller, Get, Logger, NotFoundException } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { BusinessRuleError } from '../errors';
import { AllExceptionsFilter } from './all-exceptions.filter';

const DETALHE = 'Invalid `prisma.cliente.create()` invocation';
const GENERICA = 'Algo inesperado aconteceu. Tente novamente.';

@Controller()
class FalhaController {
  @Get('inesperado')
  inesperado() {
    throw new Error(DETALHE);
  }

  @Get('http')
  http() {
    throw new NotFoundException('Não achei');
  }

  @Get('dominio')
  dominio() {
    throw new BusinessRuleError('Estoque insuficiente', { disponivel: 1 });
  }
}

describe('AllExceptionsFilter', () => {
  let app: NestFastifyApplication;
  let log: jest.SpyInstance;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [FalhaController],
      providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
    }).compile();
    app = modulo.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.init();
  });
  beforeEach(() => {
    log = jest.spyOn(Logger, 'error').mockImplementation();
  });
  afterEach(() => log.mockRestore());
  afterAll(() => app.close());

  it('esconde o detalhe do erro inesperado e o registra no log', async () => {
    const res = await app.inject('/inesperado');
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({
      status: false,
      statusCode: 500,
      code: 'unknown',
      message: GENERICA,
      errorMessage: GENERICA,
    });
    expect(log).toHaveBeenCalledWith(
      DETALHE,
      expect.stringContaining(DETALHE),
      'AllExceptionsFilter',
    );
  });

  it('mantém a mensagem de HttpException', async () => {
    const res = await app.inject('/http');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ message: 'Não achei', errorMessage: 'Não achei' });
    expect(log).not.toHaveBeenCalled();
  });

  it('mantém mensagem e metadados de DomainError', async () => {
    const res = await app.inject('/dominio');
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({
      code: 'business_rule',
      message: 'Estoque insuficiente',
      errorMessage: 'Estoque insuficiente',
      metadata: { disponivel: 1 },
    });
  });
});
