import 'dotenv/config';
import { createApp } from './app';
import { connectDB } from './db';
async function start() {
  if (
    process.env.NODE_ENV === 'production' &&
    (!process.env.APP_ORIGIN || !process.env.APP_ORIGIN.startsWith('https://'))
  )
    throw new Error('APP_ORIGIN doit être l’origine HTTPS de production.');
  const db = await connectDB();
  const app = createApp(db);
  // Passenger peut intercepter listen et fournir son socket. PORT reste utilisable hors Passenger.
  const port = Number(process.env.PORT ?? 3001);
  const server = app.listen(
    port,
    process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1',
    () => console.log(`À Table : http://localhost:${port}`),
  );
  const shutdown = () => {
    server.close(() => {
      void db.close().then(() => process.exit(0));
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
void start().catch(() => {
  console.error('Démarrage impossible : vérifiez la configuration et les migrations.');
  process.exitCode = 1;
});
