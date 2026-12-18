/** Conferência local antes de compilar/publicar a versão paga. Sem acesso à rede. */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const errors = [];
const read = path => {
  try { return readFileSync(resolve(root, path), 'utf8'); }
  catch { errors.push(`Arquivo obrigatório ausente ou ilegível: ${path}`); return ''; }
};
const json = path => {
  const text = read(path);
  try { return JSON.parse(text); }
  catch { errors.push(`JSON inválido: ${path}`); return {}; }
};

const version = json('package.json').version;
if (!version) errors.push('A raiz precisa informar uma versão.');
for (const dir of ['app', 'shared', 'worker']) {
  if (json(`${dir}/package.json`).version !== version) errors.push(`Versão divergente em ${dir}/package.json.`);
}
const lock = json('package-lock.json');
if (lock.version !== version || lock.packages?.['']?.version !== version) errors.push('A versão da raiz diverge do package-lock.json.');
for (const dir of ['app', 'shared', 'worker']) {
  if (lock.packages?.[dir]?.version !== version) errors.push(`Lockfile desatualizado para ${dir}.`);
}
const handler = read('worker/src/handler.ts');
const workerVersion = handler.match(/export const VERSAO_WORKER\s*=\s*['"]([^'"]+)['"]/)?.[1];
if (workerVersion !== version) errors.push('VERSAO_WORKER diverge da versão dos pacotes.');
for (const marker of ["from './licencas'", '/api/kiwify/webhook', '/api/acesso/']) {
  if (!handler.includes(marker)) errors.push(`Integração da venda ausente no Worker: ${marker}`);
}
for (const path of ['worker/src/licencas.ts', 'worker/src/cofre.ts', 'worker/test/venda.test.ts', 'worker/test/cofre.test.ts', 'app/src/io/api.ts', 'shared/src/exportData.ts']) {
  if (!existsSync(resolve(root, path))) errors.push(`Módulo obrigatório da versão paga ausente: ${path}`);
}
const config = read('worker/wrangler.toml');
if (!/^binding\s*=\s*"LICENCAS"\s*$/m.test(config)) errors.push('Binding LICENCAS ausente no wrangler.toml.');
if (!/^VENDA\s*=\s*"1"\s*$/m.test(config)) errors.push('VENDA precisa estar habilitada na configuração da versão paga.');
if (!/^name\s*=\s*"COFRE"\s*$/m.test(config) || !/^class_name\s*=\s*"CofreDO"\s*$/m.test(config)) errors.push('Binding COFRE/CofreDO ausente.');
if (/^ACESSO_SEM_CODIGO\s*=\s*"1"\s*$/m.test(config)) errors.push('A configuração principal não deve habilitar login sem código.');

if (errors.length) {
  console.error('Conferência da versão paga falhou:\n- ' + errors.join('\n- '));
  process.exitCode = 1;
} else {
  console.log(`Versão paga ${version}: pacotes, lockfile, Worker e módulos de venda conferidos.`);
}
