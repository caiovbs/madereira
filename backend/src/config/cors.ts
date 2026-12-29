const ORIGEM_DEV = 'http://localhost:5173';

/** `CORS_ORIGINS`: origens do front separadas por vírgula. Vazio não libera nenhuma. */
export function corsOptions(origins = process.env.CORS_ORIGINS ?? ORIGEM_DEV) {
  return {
    // Sempre uma lista: com uma string, o cabeçalho iria em toda resposta, sem conferir a origem.
    origin: origins
      .split(',')
      .map(o => o.trim())
      .filter(Boolean),
    // Fastify só libera GET/HEAD/POST por padrão; o front usa PATCH nas edições.
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  };
}
