import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { CustomOrigin } from '@nestjs/common/interfaces/external/cors-options.interface';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Configuración de CORS
const allowedOrigins = process.env.CLIENT_URL?.split(',').map(o => o.trim()) ?? [];

const corsOrigin: CustomOrigin = (origin, callback) => {
  // Server-to-server
  if (!origin) {
    return callback(null, true);
  }

  // Browser
  if (!allowedOrigins.includes(origin)) {
    return callback(new Error('Not allowed by CORS'), false);
  }

  callback(null, true);
};

app.enableCors({
  origin: corsOrigin,
  methods: ['POST'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Configuración de Swagger
  const config = new DocumentBuilder()
    .setTitle('Mailing API')
    .setDescription('API para el envio de correos desde el formulario de contacto de mi Portafolio Personal')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        name: 'API Key',
        description: 'API Key de acceso a la API',
      },
      'API Key',
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  await app.listen(process.env.PORT || 3000);
}
bootstrap();
