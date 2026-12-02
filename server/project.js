import fs from 'node:fs';
import path from 'node:path';

const HINT_FILES = ['index.html', 'package.json', 'README.md', 'src', 'app', 'pages', 'public'];

export function inspectProject(projectPath, { exists = fs.existsSync, stat = fs.statSync } = {}) {
  const p = typeof projectPath === 'string' ? projectPath.trim() : '';
  if (!p || !path.isAbsolute(p)) {
    return { ok: false, error: 'Proje klasörü için tam yol gir, ör. C:\\projeler\\uygulamam' };
  }
  if (!exists(p) || !stat(p).isDirectory()) return { ok: false, error: 'Proje klasörü bulunamadı.' };
  const found = HINT_FILES.filter(f => exists(path.join(p, f)));
  return {
    ok: true,
    name: path.basename(p),
    found,
    warning: found.length
      ? null
      : 'Bu klasörde index.html, package.json ya da README yok; brag anlatacak malzeme bulamayabilir.',
  };
}
