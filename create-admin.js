require('dotenv').config();
const bcrypt = require('bcrypt');
const readline = require('readline');
const db = require('./db');

function ask(question) {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => prompt.question(question, (answer) => {
    prompt.close();
    resolve(answer.trim());
  }));
}

function askHidden(question) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    return ask(question);
  }
  process.stdout.write(question);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve) => {
    let value = '';
    const onData = (chunk) => {
      for (const character of chunk.toString()) {
        if (character === '\u0003') {
          process.stdin.setRawMode(false);
          process.stdout.write('\n');
          process.exit(130);
        }
        if (character === '\r' || character === '\n') {
          process.stdin.removeListener('data', onData);
          process.stdin.setRawMode(false);
          process.stdout.write('\n');
          resolve(value);
        } else if (character === '\u0008' || character === '\u007f') {
          value = value.slice(0, -1);
        } else {
          value += character;
        }
      }
    };
    process.stdin.on('data', onData);
  });
}

async function createAdmin() {
  const email = (await ask('Admin email: ')).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');

  const password = await askHidden('Admin password (minimum 12 characters): ');
  const confirmation = await askHidden('Confirm password: ');
  if (password.length < 12) throw new Error('Admin password must be at least 12 characters.');
  if (password !== confirmation) throw new Error('Passwords do not match.');

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [existingAdmins] = await connection.execute(
      `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
       WHERE r.name = 'admin' LIMIT 1`
    );
    if (existingAdmins.length) throw new Error('An Admin account already exists. This script can only create the first Admin.');

    const roles = [
      ['admin', 'Full system access'],
      ['manager', 'Event operations management'],
      ['employee', 'Assigned operations and tasks'],
      ['customer', 'Customer website and personal bookings']
    ];
    for (const [name, description] of roles) {
      await connection.execute(
        'INSERT IGNORE INTO roles (name, description) VALUES (?, ?)',
        [name, description]
      );
    }

    const [[role]] = await connection.execute('SELECT id FROM roles WHERE name = ?', ['admin']);
    const passwordHash = await bcrypt.hash(password, 12);
    await connection.execute(
      `INSERT INTO users (full_name, email, password_hash, role_id, is_active)
       VALUES ('Administrator', ?, ?, ?, TRUE)`,
      [email, passwordHash, role.id]
    );
    await connection.commit();
    console.log(`Created the Admin account for ${email}.`);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

createAdmin()
  .catch((error) => {
    console.error(`Unable to create Admin: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => db.end());
