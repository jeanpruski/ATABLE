import { connectDB, migrate } from '../backend/src/db';
import { seed } from '../backend/src/seed';
async function main() {
  const db = await connectDB();
  try {
    const action = process.argv[2];
    if (action === 'migrate' || action === 'setup') await migrate(db);
    if (action === 'seed' || action === 'setup') await seed(db);
    console.log(`Base ${db.dialect} prête (${action}).`);
  } finally {
    await db.close();
  }
}
void main().catch(() => {
  console.error('Opération DB impossible : vérifiez la configuration et les migrations.');
  process.exitCode = 1;
});
