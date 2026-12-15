const stateUrl = () => new URL(location.href);
const queryState = url => url.searchParams.get('state');
const fragmentState = url => new URLSearchParams(url.hash.slice(1)).get('state');
const stateLimit = 4096;
const stateCheckpointMs = 60_000;

export async function readState() {
  const url = stateUrl();
  const encoded = (url.protocol === 'file:' && fragmentState(url)) || queryState(url);
  if (!encoded || encoded.length > stateLimit || !/^[A-Za-z0-9_-]+$/.test(encoded)) return {};
  try {
    const bytes = Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let json = '', size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > stateLimit) {
        await reader.cancel();
        return {};
      }
      json += decoder.decode(value, { stream: true });
    }
    const restored = JSON.parse(json + decoder.decode());
    if (restored?.v === 1 || restored?.v === 2) return restored;
  } catch { /* Missing support or a malformed link should not prevent startup. */ }
  return {};
}

window.addEventListener('hashchange', event => {
  const url = new URL(event.newURL);
  if (url.protocol === 'file:' && fragmentState(url) !== fragmentState(new URL(event.oldURL))) location.reload();
});

export function createSession(snapshot) {
  let lastSnapshot;
  let lastStateSave = -Infinity;
  let saving = false;
  let saveAgain = false;
  let urlStateUnavailable = false;
  async function saveState() {
    if (urlStateUnavailable) return;
    if (saving) {
      saveAgain = true;
      return;
    }
    const json = JSON.stringify(snapshot());
    if (json === lastSnapshot) return;
    lastStateSave = Date.now();
    saving = true;
    try {
      const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      const encoded = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const url = stateUrl();
      url.searchParams.set('state', encoded);
      if (url.protocol === 'file:' && fragmentState(url)) url.hash = '';
      try {
        history.replaceState(history.state, '', url);
      } catch (error) {
        if (url.protocol !== 'file:' || error.name !== 'SecurityError') throw error;
        // Some browsers only allow fragment updates for local files.
        const localUrl = stateUrl();
        localUrl.hash = new URLSearchParams({ state: encoded }).toString();
        history.replaceState(history.state, '', localUrl);
      }
      lastSnapshot = json;
    } catch {
      urlStateUnavailable = true;
    } finally {
      saving = false;
      if (saveAgain) {
        saveAgain = false;
        void saveState();
      }
    }
  }

  function checkpointDue(now) {
    return now - lastStateSave >= stateCheckpointMs;
  }
  return { saveState, checkpointDue };
}
