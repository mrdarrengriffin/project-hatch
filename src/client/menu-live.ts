/**
 * Listen for `menu.changed` (and `ordering.changed`: opened, paused, closed) on the account's public menu socket and call `onChange` (debounced). Also calls it
 * after every reconnect, since changes made while offline were missed. Reconnects with backoff, forever.
 */
export function watchMenu(onChange: () => void, onState?: (state: 'live' | 'offline') => void): void {
  let retry = 0;
  let ping: number | undefined;
  let debounce: number | undefined;
  let connectedOnce = false;
  const changed = () => {
    window.clearTimeout(debounce);
    debounce = window.setTimeout(onChange, 250);
  };

  function connect() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/menu/ws`);
    ws.addEventListener('open', () => {
      retry = 0;
      onState?.('live');
      if (connectedOnce) changed();
      connectedOnce = true;
      ping = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('ping'), 25_000);
    });
    ws.addEventListener('message', (e) => {
      if (e.data === 'pong') return;
      try {
        const { type } = JSON.parse(e.data) as { type?: string };
        if (type === 'menu.changed' || type === 'ordering.changed' || type === 'device.changed') changed();
      } catch {
        // Not ours; ignore.
      }
    });
    ws.addEventListener('close', () => {
      window.clearInterval(ping);
      onState?.('offline');
      const delay = Math.min(30_000, 1000 * 2 ** retry++) + Math.random() * 500;
      window.setTimeout(connect, delay);
    });
  }
  connect();
}
