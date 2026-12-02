export const STAGES = [
  { id: 'inspect', label: 'Proje inceleniyor' },
  { id: 'plan', label: 'Plan ve storyboard' },
  { id: 'voice', label: 'Seslendirme (ElevenLabs)' },
  { id: 'compose', label: 'Kompozisyon' },
  { id: 'check', label: 'Kontrol' },
  { id: 'render', label: 'Render' },
  { id: 'verify', label: 'Doğrulama' },
  { id: 'done', label: 'Tamamlandı' },
];

export function stageIndex(id) {
  return STAGES.findIndex(s => s.id === id);
}

export function advance(current, next) {
  if (!next || stageIndex(next) === -1) return current;
  return stageIndex(next) > stageIndex(current) ? next : current;
}
