import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

function collectJsFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectJsFiles(full));
    } else if (full.endsWith('.js')) {
      out.push(full);
    }
  }
  return out;
}

const files = ['server.js', ...collectJsFiles('src')];
const importRe = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]/g;

for (const file of files) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  const content = readFileSync(file, 'utf8');
  let match;
  while ((match = importRe.exec(content)) !== null) {
    const rel = match[1];
    const resolved = resolve(dirname(file), rel);
    if (!existsSync(resolved)) {
      throw new Error(`Broken relative import in ${file}: "${rel}" -> ${resolved}`);
    }
  }
}

console.log(`Syntax & import check passed for ${files.length} JS files.`);
