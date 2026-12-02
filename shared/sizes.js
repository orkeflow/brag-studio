export const SIZE_PRESETS = [
  { id: 'landscape-16-9', label: 'Yatay 16:9', width: 1920, height: 1080 },
  { id: 'vertical-9-16', label: 'Dikey 9:16', width: 1080, height: 1920 },
  { id: 'square-1-1', label: 'Kare 1:1', width: 1080, height: 1080 },
  { id: 'portrait-4-5', label: 'Portre 4:5', width: 1080, height: 1350 },
  { id: 'portrait-2-3', label: 'Portre 2:3', width: 720, height: 1080 },
];

export const SIZE_LIMITS = { min: 240, max: 3840, maxPixels: 3840 * 2160 };

export function validateSize(width, height) {
  const errors = [];
  for (const [name, value] of [['Genişlik', width], ['Yükseklik', height]]) {
    if (!Number.isInteger(value)) {
      errors.push(`${name} tam sayı olmalı.`);
      continue;
    }
    if (value < SIZE_LIMITS.min || value > SIZE_LIMITS.max) {
      errors.push(`${name} ${SIZE_LIMITS.min}–${SIZE_LIMITS.max} piksel arasında olmalı.`);
    }
    if (value % 2 !== 0) errors.push(`${name} çift sayı olmalı (H.264 gereği).`);
  }
  if (errors.length === 0 && width * height > SIZE_LIMITS.maxPixels) {
    errors.push('Toplam piksel sayısı 4K (3840×2160) sınırını aşıyor.');
  }
  return { ok: errors.length === 0, errors };
}

export function formatFor(width, height) {
  if (width > height) return 'landscape';
  if (height > width) return 'vertical';
  return 'square';
}

function gcd(a, b) {
  return b === 0 ? a : gcd(b, a % b);
}

export function aspectLabel(width, height) {
  const g = gcd(width, height);
  return `${width / g}:${height / g}`;
}
