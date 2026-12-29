import 'dotenv/config';
import './tracing';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { buildOpenApiDocument } from './openapi/build-openapi-document';
import { Logger } from 'nestjs-pino';
import * as bodyParser from 'body-parser';
import { applyGdsChannelMiddleware } from './common/http/gds-channel.middleware';
import { TRUSTED_PROXIES } from './common/http/client-ip';
import { applyRequestCacheMiddleware } from './common/request-cache/request-cache.middleware';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));

  // Sem isto req.ip seria o do ingress, e não o do usuário.
  app.set('trust proxy', TRUSTED_PROXIES);

  // Configurar CORS
  app.enableCors({
    origin: [
      'http://localhost:3000',
      'http://localhost:3000/api',
      'http://localhost:3001',
      'http://localhost:5173', // Vite default
      'http://localhost:4200', // Angular default
      'http://127.0.0.1:3000', // localhost alternativo
      'http://10.0.0.2:3000', // Android Emulator - acesso ao localhost da máquina host
      'http://10.0.0.2:3001', // Android Emulator - porta alternativa
      'exp://localhost:8081', // Expo dev server
      'exp://127.0.0.1:8081', // Expo dev server alternativo
      'https://dev.gds.proepi.org.br',
      'https://devapi.gds.proepi.org.br',
      'https://www.dev.gds.proepi.org.br',
      'https://api.dev.gds.proepi.org.br',
      'https://www.api.dev.gds.proepi.org.br',
      'https://console.gds.proepi.org.br',
      'https://console.gds.proepi.unb.br',
      'https://api.gds.proepi.org.br',
      'https://api.gds.propepi.org.br',
    ],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'x-gds-channel'],
    credentials: true,
  });

  // Configurar prefixo global (opcional)
  app.setGlobalPrefix('v1');

  // Configurar validação global
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const document = buildOpenApiDocument(app);
  SwaggerModule.setup('api', app, document);

  // Primeiro da fila: abre o escopo de memoizacao que guards e services usam.
  app.use(applyRequestCacheMiddleware);
  app.use(bodyParser.json({ limit: '10mb' }));
  app.use(bodyParser.urlencoded({ limit: '10mb', extended: true }));
  app.use(applyGdsChannelMiddleware);

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  console.log(`Application is running on: http://localhost:${port}`);
  console.log(`Swagger documentation: http://localhost:${port}/api`);
}
bootstrap();
