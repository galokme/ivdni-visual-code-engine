import type { Requester, Edit } from './contracts.js';

export function client(request: Requester) {
  return {
    manifest: () => request('manifest', null),
    plan: (edits: Edit[]) => request('plan', edits),
    apply: (id: string) => request('apply', id),
    history: () => request('history', null),
    undo: (id: string) => request('undo', id),
    redo: (id: string) => request('redo', id),
  };
}
export async function connect(url: string) {
  const base = new URL(url);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) || base.protocol !== 'http:')
    throw Error('LOCAL_HTTP_ONLY');
  const origin = base.origin;
  const res = await fetch(origin + '/__ivdni/session', {
    headers: { 'x-ivdni-client': 'sdk' },
    redirect: 'error',
  });
  if (!res.ok) throw Error('SESSION_UNAVAILABLE');
  const key = await res.text();
  return client(async (action, data) => {
    const response = await fetch(origin + '/__ivdni/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-ivdni-session': key },
      body: JSON.stringify({ action, data }),
      redirect: 'error',
    });
    if (!response.ok) throw Error((await response.json()).error);
    return await response.json();
  });
}
