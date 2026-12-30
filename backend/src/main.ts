import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { corsOptions } from './config/cors';
import { criarAdapter } from './config/http';

function configurarSwagger(app: NestFastifyApplication) {
  const options = new DocumentBuilder()
    .setTitle('Madeireira API')
    .setDescription('API de gestão da madeireira')
    .setVersion('1.0')
    .addBearerAuth()
    .addSecurityRequirements('bearer')
    .build();

  const document = SwaggerModule.createDocument(app, options);
  SwaggerModule.setup('docs', app, document, { customSiteTitle: 'Madeireira API docs' });
}

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, criarAdapter(), {
    cors: corsOptions(),
    bodyParser: false, // ver criarAdapter
  });

  const port = process.env.PORT ?? 3000;
  const baseUrl = `http://localhost:${port}`;

  // As rotas do Swagger não passam pelo guard de login, então ele não existe em produção.
  const comSwagger = process.env.NODE_ENV !== 'production';
  if (comSwagger) configurarSwagger(app);

  // Só nesta máquina por padrão. No container, o Dockerfile define HOST=0.0.0.0 para o proxy alcançar a API.
  await app.listen(port, process.env.HOST ?? 'localhost', () => {
    Logger.log(`Servidor rodando em: ${baseUrl}`);
    if (comSwagger) Logger.log(`Swagger docs em: ${baseUrl}/docs`);
  });
}

bootstrap();
