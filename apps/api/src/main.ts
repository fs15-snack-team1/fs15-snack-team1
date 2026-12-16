import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

process.loadEnvFile();

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    origin: process.env.WEB_URL,
    credentials: true,
  });
  await app.listen(process.env.PORT ?? 4000);
}
await bootstrap();
