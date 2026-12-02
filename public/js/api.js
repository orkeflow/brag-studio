export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const isJson = (res.headers.get('content-type') ?? '').includes('application/json');
  const data = isJson ? await res.json() : null;
  if (!res.ok) throw new Error(data?.error ?? `İstek başarısız (${res.status}).`);
  return data;
}

export async function apiBlob(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let message = `İstek başarısız (${res.status}).`;
    try {
      message = (await res.json()).error ?? message;
    } catch {
      // gövde JSON değil
    }
    throw new Error(message);
  }
  return res.blob();
}
