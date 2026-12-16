import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const template = await readFile(new URL('./mocksap/.env.example', import.meta.url), 'utf8');
const config = template
  .replace('REEMPLAZAR_PASSWORD_DB', randomBytes(24).toString('hex'))
  .replace('REEMPLAZAR_CON_UN_SECRETO_BASE64', randomBytes(64).toString('base64'));

try {
  await writeFile(new URL('./mocksap/.env', import.meta.url), config, { flag: 'wx', mode: 0o600 });
  console.log('Se creó mocksap/.env con credenciales locales de PostgreSQL y JWT.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('Se conservó el archivo mocksap/.env existente.');
}
