import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const destination = new URL('../.env', import.meta.url);
const templateCandidates = [
  new URL('../env.example', import.meta.url),
  new URL('../.env.example', import.meta.url),
];
const fallbackTemplate = `# Local backend configuration. APP_SECRET is generated automatically by npm run setup.
NODE_ENV=development
PORT=4000
MONGODB_URI=mongodb://127.0.0.1:27017/cashbook
APP_ORIGIN=http://localhost:5173
APP_SECRET=generate-automatically
TRUST_PROXY_HOPS=0
AUTO_CREATE_INDEXES=true
LOG_LEVEL=info
`;

let template = fallbackTemplate;
for (const candidate of templateCandidates) {
  try {
    template = await readFile(candidate, 'utf8');
    break;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

let content;
let existed = true;
try {
  content = await readFile(destination, 'utf8');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  content = template;
  existed = false;
}

function readEnvValue(source, key) {
  const match = source.match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)\\s*$`, 'm'));
  return match?.[1]?.trim() ?? null;
}

function setEnvValue(source, key, value) {
  const pattern = new RegExp(`^\\s*${key}\\s*=.*$`, 'm');
  if (pattern.test(source)) return source.replace(pattern, `${key}=${value}`);
  return `${source.trimEnd()}${source.trimEnd() ? '\n' : ''}${key}=${value}\n`;
}

// Add missing/blank defaults without replacing values the user has already configured.
for (const line of template.split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!match) continue;
  const [, key, defaultValue] = match;
  const currentValue = readEnvValue(content, key);
  if (currentValue === null || currentValue === '') {
    content = setEnvValue(content, key, defaultValue);
  }
}

// Generate a secure secret if it is missing, blank, too short, or still a template placeholder.
const currentSecret = readEnvValue(content, 'APP_SECRET') ?? '';
if (currentSecret.length < 48 || /replace-with|generate-automatically|paste_/i.test(currentSecret)) {
  content = setEnvValue(content, 'APP_SECRET', randomBytes(48).toString('hex'));
}

await writeFile(destination, content.endsWith('\n') ? content : `${content}\n`, {
  mode: 0o600,
});

console.log(
  existed
    ? 'Checked backend/.env, filled missing defaults, and generated APP_SECRET if needed.'
    : 'Created backend/.env and generated a secure APP_SECRET.',
);
console.log('Keep backend/.env private. Start the backend with: npm run dev');
