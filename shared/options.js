export const LANGUAGES = [
  { code: 'tr', label: 'Türkçe', sample: 'Merhaba! Tanıtım videonu bu ses anlatacak.' },
  { code: 'en', label: 'English', sample: 'Hi! This is the voice that will narrate your launch video.' },
  { code: 'de', label: 'Deutsch', sample: 'Hallo! Diese Stimme spricht dein Launch-Video.' },
  { code: 'fr', label: 'Français', sample: 'Bonjour ! Cette voix va raconter votre vidéo de lancement.' },
  { code: 'es', label: 'Español', sample: '¡Hola! Esta voz narrará tu video de lanzamiento.' },
  { code: 'it', label: 'Italiano', sample: 'Ciao! Questa voce racconterà il tuo video di lancio.' },
  { code: 'pt', label: 'Português', sample: 'Olá! Esta voz vai narrar o seu vídeo de lançamento.' },
  { code: 'ar', label: 'العربية', sample: 'مرحبًا! هذا هو الصوت الذي سيروي فيديو الإطلاق الخاص بك.' },
  { code: 'ru', label: 'Русский', sample: 'Привет! Этот голос озвучит ваше промо-видео.' },
  { code: 'ja', label: '日本語', sample: 'こんにちは！この声があなたのローンチ動画をナレーションします。' },
];

export const TONES = [
  { id: 'auto', label: 'Otomatik — brag seçsin' },
  { id: 'default', label: 'Varsayılan — eğlenceli, temiz' },
  { id: 'polished', label: 'Şık — ciddi, zarif' },
  { id: 'yc-parody', label: 'YC parodisi — ciddiyetle absürt' },
  { id: 'chaotic', label: 'Kaotik — hızlı, gürültülü' },
  { id: 'deadpan', label: 'Deadpan — sakin, kuru' },
  { id: 'cinematic', label: 'Sinematik — fragman havası' },
  { id: 'app-store', label: 'App Store — temiz özellik kartları' },
  { id: 'custom', label: 'Özel — kendi tarifim' },
];

export const DURATION = { min: 15, max: 25 };
export const DURATION_CHOICES = [15, 18, 20, 22, 25];

export function findLanguage(code) {
  return LANGUAGES.find(l => l.code === code) ?? null;
}
