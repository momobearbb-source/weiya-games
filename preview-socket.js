const demoStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
function io() {
  const listeners = new Map(), callbacks = new Map();
  let currentId = 0;
  const send = (event, value, callback, timed = false) => {
    const request = ++currentId;
    if (callback) callbacks.set(request, timed ? (data) => callback(null,data) : callback);
    parent.postMessage({arcade: true, event, value, request}, '*');
  };
  window.addEventListener('message', (entry) => {
    if (entry.source !== parent || !entry.data?.arcade) return;
    const {event, value} = entry.data;
    if (event === 'reply') {
      const callback = callbacks.get(value.request);
      if (callback) { callbacks.delete(value.request); callback(value.data); }
    } else listeners.get(event)?.(value);
  });
  setTimeout(() => { listeners.get('connect')?.(); send('ready'); }, 0);
  return {connected: true, on: (event, fn) => listeners.set(event,fn), emit: send,
    timeout: () => ({emit: (event, value, fn) => send(event,value,fn,true)})};
}
