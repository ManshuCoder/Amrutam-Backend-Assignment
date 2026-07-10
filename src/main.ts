import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ValidationPipe } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import helmet from 'helmet';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  // Replace default logger with Pino
  app.useLogger(app.get(Logger));

  // Security headers using Helmet
  app.use(helmet());

  // Cross-Origin Resource Sharing (CORS) setup
  app.enableCors({
    origin: '*', // Customize in production to allow only specific domains
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });

  // Global validation pipes to filter parameters & map types
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Strip properties that do not have any decorators
      forbidNonWhitelisted: true, // Throw error on un-whitelisted fields
      transform: true, // Automatically transform payloads to DTO instances
    }),
  );

  // OpenAPI Swagger specs setup
  const config = new DocumentBuilder()
    .setTitle('Amrutam Telemedicine Core APIs')
    .setDescription(
      "API specification for Amrutam's telemedicine system. " +
        'Implements secure RBAC, MFA, transactional slots booking with row locks, ' +
        'and end-to-end PII/PHI encryption protocols.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`\n🚀 Telemedicine backend running on: http://localhost:${port}`);
  console.log(
    `📖 Interactive API specifications available at: http://localhost:${port}/api/docs\n`,
  );
}
bootstrap();
