const ALL = ['menu.changed', 'ordering.changed', 'device.changed'];

/**
 * Listen for `menu.changed` (and `ordering.changed`: opened, paused, closed; `device.changed`) on the account's public
 * menu socket and call `onChange` (debounced); `types` narrows which. Also calls it after every reconnect, since
 * changes made while offline were missed. Reconnects with backoff, forever. `also` handles other public events on the
 * same socket, each debounced on its own (e.g. the kiosk's `queue.changed`).
 */
export function watchMenu(onChange: () => void, onState?: (state: 'live' | 'offline') => void, types: string[] = ALL, also: Record<string, () => void> = {}): void {
  let retry = 0;
  let ping: number | undefined;
  let debounce: number | undefined;
  let connectedOnce = false;
  const changed = () => {
    window.clearTimeout(debounce);
    debounce = window.setTimeout(onChange, 250);
  };
  const timers: Record<string, number | undefined> = {};
  const other = (type: string) => {
    window.clearTimeout(timers[type]);
    timers[type] = window.setTimeout(also[type]!, 1000);
  };

  function connect() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/menu/ws`);
    ws.addEventListener('open', () => {
      retry = 0;
      onState?.('live');
      if (connectedOnce) {
        changed();
        Object.keys(also).forEach(other);
      }
      connectedOnce = true;
      ping = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('ping'), 25_000);
    });
    ws.addEventListener('message', (e) => {
      if (e.data === 'pong') return;
      try {
        const { type } = JSON.parse(e.data) as { type?: string };
        if (type && types.includes(type)) changed();
        else if (type && type in also) other(type);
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
