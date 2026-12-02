import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../server/paths.js';

export const BRAG_REPO = 'https://github.com/latent-spaces/brag.git';
export const BRAG_COMMIT = '06379432a9243c951dfcc051153be18d2d261044';

function git(args) {
  const r = spawnSync('git', args, { stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`HATA: git ${args.join(' ')} başarısız oldu.`);
    process.exit(1);
  }
}

fs.mkdirSync(paths.data, { recursive: true });
fs.mkdirSync(paths.outputs, { recursive: true });

const gitDir = path.join(paths.bragDir, '.git');
const head = fs.existsSync(gitDir)
  ? spawnSync('git', ['-C', paths.bragDir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim()
  : '';

if (head === BRAG_COMMIT) {
  console.log(`brag zaten sabit commit üzerinde (${BRAG_COMMIT.slice(0, 7)}).`);
} else {
  if (!fs.existsSync(gitDir)) git(['init', '--quiet', paths.bragDir]);
  console.log('brag indiriliyor (müzik ve SFX dosyaları yüzünden birkaç dakika sürebilir)…');
  git(['-C', paths.bragDir, 'fetch', '--depth', '1', BRAG_REPO, BRAG_COMMIT]);
  git(['-C', paths.bragDir, 'checkout', '--quiet', '--force', 'FETCH_HEAD']);
}

if (!fs.existsSync(path.join(paths.bragSkill, 'SKILL.md'))) {
  console.error('HATA: vendor/brag/skills/brag/SKILL.md bulunamadı.');
  process.exit(1);
}

console.log('Tamam. Sıradaki adımlar:');
console.log('  1) FFmpeg yoksa:          winget install Gyan.FFmpeg   (sonra terminali yeniden aç)');
console.log('  2) Hyperframes skill’leri: npx hyperframes skills');
console.log('  3) Claude Code girişi:     claude   (bir kez açıp giriş yap)');
console.log('  4) Uygulama:               npm start  →  http://localhost:4317');
