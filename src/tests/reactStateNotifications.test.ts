import assert from 'node:assert/strict';

const localStore = new Map<string, string>();
const sessionStore = new Map<string, string>();
const scheduledFrames: Array<() => void> = [];

(globalThis as any).localStorage = {
  getItem: (key: string) => localStore.get(key) ?? null,
  setItem: (key: string, value: string) => localStore.set(key, String(value)),
  removeItem: (key: string) => localStore.delete(key),
  clear: () => localStore.clear(),
};
(globalThis as any).sessionStorage = {
  getItem: (key: string) => sessionStore.get(key) ?? null,
  setItem: (key: string, value: string) => sessionStore.set(key, String(value)),
  removeItem: (key: string) => sessionStore.delete(key),
  clear: () => sessionStore.clear(),
};
(globalThis as any).requestAnimationFrame = (callback: () => void) => {
  scheduledFrames.push(callback);
  return scheduledFrames.length;
};

const { LocalStorageEngine } = await import('../services/storage.js');

async function run() {
  const engine = new LocalStorageEngine();
  await (engine as any).initPromise;

  // Ignore the initialization notification; this test covers subsequent bursts.
  while (scheduledFrames.length) scheduledFrames.shift()!();

  let notifications = 0;
  const unsubscribe = engine.subscribe(() => {
    notifications += 1;
  });

  const notify = (engine as any).notifyListenersOnly.bind(engine);
  notify();
  notify();
  notify();

  assert.equal(scheduledFrames.length, 1, 'a synchronous burst should schedule one animation frame');
  scheduledFrames.shift()!();
  assert.equal(notifications, 1, 'listeners should be notified once for the coalesced frame');

  notify();
  assert.equal(scheduledFrames.length, 1, 'a later burst should schedule a fresh frame');
  scheduledFrames.shift()!();
  assert.equal(notifications, 2, 'listeners should be notified again on the next frame');

  unsubscribe();
  console.log('PASS: database state notifications are coalesced per animation frame.');
}

await run();
