import { FastifyAdapter } from '@nestjs/platform-fastify';

/**
 * Só aceita corpo em JSON: formulário e texto puro recebem 415. São os formatos que uma página de
 * outra origem consegue enviar sem passar pelo CORS. Exige `bodyParser: false` ao criar o app,
 * senão o Nest registra o parser de formulário.
 */
export function criarAdapter(): FastifyAdapter {
  const adapter = new FastifyAdapter();
  adapter.getInstance().removeContentTypeParser('text/plain');
  return adapter;
}
