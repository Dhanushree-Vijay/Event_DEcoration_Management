require('dotenv').config();
const readline = require('readline');
const db = require('./db');

function confirmReset() {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => prompt.question(
    'This permanently deletes all application data except one Admin account. Type RESET to continue: ',
    (answer) => {
      prompt.close();
      resolve(answer.trim() === 'RESET');
    }
  ));
}

async function resetDatabase() {
  if (!(await confirmReset())) {
    console.log('Database reset cancelled.');
    return;
  }

  const connection = await db.getConnection();
  try {
    const [[admin]] = await connection.execute(
      `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
       WHERE r.name = 'admin' ORDER BY u.id LIMIT 1`
    );
    if (!admin) throw new Error('No Admin account exists. Run npm run create-admin first.');

    const [tables] = await connection.execute(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'`
    );
    const preservedTables = new Set(['users', 'roles']);
    await connection.query('SET FOREIGN_KEY_CHECKS = 0');
    try {
      for (const { TABLE_NAME: table } of tables) {
        if (!preservedTables.has(table)) {
          const safeTable = String(table).replace(/`/g, '``');
          await connection.query(`TRUNCATE TABLE \`${safeTable}\``);
        }
      }
      await connection.execute('DELETE FROM users WHERE id <> ?', [admin.id]);
    } finally {
      await connection.query('SET FOREIGN_KEY_CHECKS = 1');
    }
    console.log('Application data was removed. The database schema and one Admin account were preserved.');
  } finally {
    connection.release();
  }
}

resetDatabase()
  .catch((error) => {
    console.error(`Unable to reset database: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => db.end());
