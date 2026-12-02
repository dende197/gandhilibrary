const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require('node:path').join(__dirname, '..', 'sw.js'), 'utf8');

function createWorker({ failAddAll = false } = {}) {
  const handlers = {};
  const deleted = [];
  const added = [];
  const cached = [];
  const cache = {
    async addAll(requests) {
      added.push(...requests.map(request => request.url));
      if (failAddAll) throw new Error('Required app-shell resource unavailable');
    },
    async add(url) {
      cached.push(url);
      throw new Error('Optional CDN unavailable');
    },
    async match() { return null; },
    async put() {}
  };
  const names = [
    'scaffale-v39',
    'gandhilibrary-app-old',
    'scaffale-offline-book',
    'unrelated-cache',
    'gandhilibrary-app-__BUILD_ID__'
  ];
  const caches = {
    async open() { return cache; },
    async delete(name) {
      deleted.push(name);
      return true;
    },
    async keys() { return names; },
    async match() { return null; }
  };
  const self = {
    registration: { scope: 'https://example.test/gandhi/' },
    addEventListener(type, handler) { handlers[type] = handler; },
    skipWaitingCalled: false,
    skipWaiting() { this.skipWaitingCalled = true; },
    clients: { async claim() { self.claimed = true; } }
  };
  vm.runInNewContext(source, {
    self, caches, Request, URL, Headers, Response, fetch
  });
  return { handlers, self, added, cached, deleted };
}

async function dispatchLifecycle(worker, type) {
  let promise;
  worker.handlers[type]({ waitUntil(value) { promise = value; } });
  await promise;
}

(async () => {
  const worker = createWorker();
  await dispatchLifecycle(worker, 'install');
  assert.ok(worker.added.length > 0, 'install precaches required same-origin app files');
  assert.ok(worker.added.every(url => url.startsWith('https://example.test/gandhi/')));
  assert.equal(worker.cached.length, 2, 'external CDN resources are attempted but optional');
  assert.equal(worker.self.skipWaitingCalled, false, 'install waits for explicit activation');

  worker.handlers.message({ data: { type: 'OTHER' } });
  assert.equal(worker.self.skipWaitingCalled, false);
  worker.handlers.message({ data: { type: 'SKIP_WAITING' } });
  assert.equal(worker.self.skipWaitingCalled, true);

  await dispatchLifecycle(worker, 'activate');
  assert.deepEqual(worker.deleted.sort(), ['gandhilibrary-app-old', 'scaffale-v39']);
  assert.equal(worker.self.claimed, true);

  const brokenWorker = createWorker({ failAddAll: true });
  await assert.rejects(dispatchLifecycle(brokenWorker, 'install'), /Required app-shell resource unavailable/);
  assert.deepEqual(brokenWorker.deleted, ['gandhilibrary-app-__BUILD_ID__']);
  console.log('service worker update lifecycle: ok');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
