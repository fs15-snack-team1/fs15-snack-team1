import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { env } from './env.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    origin: env.WEB_URL,
    credentials: true,
  });
  await app.listen(env.PORT);
}
await bootstrap();
