const GENDER_TR = { female: 'Kadın', male: 'Erkek', neutral: 'Nötr' };

export function voiceTags(v) {
  return [GENDER_TR[v.gender] ?? v.gender, v.age, v.accent, v.useCase].filter(Boolean);
}

export function filterVoices(voices, { query = '', gender = '' } = {}) {
  const q = query.trim().toLocaleLowerCase('tr');
  return voices.filter(v => {
    if (gender && v.gender !== gender) return false;
    if (!q) return true;
    const haystack = [v.name, v.accent, v.description, v.useCase, ...(v.languages ?? [])]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase('tr');
    return haystack.includes(q);
  });
}

function smallButton(text, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ghost small';
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

export function renderVoices(container, voices, { selectedId, emptyText, onSelect, onPreview, onSample }) {
  container.replaceChildren();
  if (!voices.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = emptyText;
    container.append(p);
    return;
  }
  for (const v of voices) {
    const selected = v.voiceId === selectedId;
    const card = document.createElement('div');
    card.className = `voice${selected ? ' selected' : ''}`;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', String(selected));
    card.tabIndex = 0;

    const name = document.createElement('strong');
    name.textContent = v.name;
    const tags = document.createElement('span');
    tags.className = 'tags';
    tags.textContent = voiceTags(v).join(' · ');
    const actions = document.createElement('div');
    actions.className = 'voice-actions';
    if (v.previewUrl) actions.append(smallButton('▶ Örnek', () => onPreview(v)));
    actions.append(smallButton('Seçili dilde dene', () => onSample(v)));

    card.append(name, tags, actions);
    card.addEventListener('click', e => {
      if (!e.target.closest('button')) onSelect(v);
    });
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect(v);
      }
    });
    container.append(card);
  }
}
