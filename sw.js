const CACHE_NAME = 'dtek-checklist-v5';
const ASSETS = ['./', './index.html', './manifest.json', './icon.png'];
const API_ID = 'AKfycbwNdN3Wph8VSBwoClyYqRV_tPoX6jXzKmhBIHHm7D36m6xsDCerjX8lnj4SViQBBcwzuA';
const API_URL = ['https:/', 'script.google' + '.com', 'macros', 's', API_ID, 'exec'].join('/');

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.allSettled(ASSETS.map(url => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  if (event.request.url.indexOf('/macros/s/') !== -1) return;

  // Network-First: Τραβάει πάντα το νέο αρχείο όταν υπάρχει δίκτυο, αλλιώς ανοίγει από cache
  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then(cached => cached || caches.match('./index.html')))
  );
});

// Background Sync: Τρέχει ακόμα κι αν η εφαρμογή είναι κλειστή μόλις βρει δίκτυο
self.addEventListener('sync', event => {
  if (event.tag === 'dtek-sync-checks') {
    event.waitUntil(processBackgroundQueue());
  }
});

function openQueueDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('dtek_offline_db', 1);
    req.onupgradeneeded = e => e.target.result.createObjectStore('queue', { autoIncrement: true });
    req.onsuccess = e => resolve(e.target.result);
    req.onerror = e => reject(e.target.error);
  });
}

async function processBackgroundQueue() {
  const db = await openQueueDB();
  const tx = db.transaction('queue', 'readonly');
  const store = tx.objectStore('queue');
  const items = await new Promise(res => { const r = store.getAll(); r.onsuccess = () => res(r.result); });
  const keys = await new Promise(res => { const r = store.getAllKeys(); r.onsuccess = () => res(r.result); });

  if (!items || items.length === 0) return;

  let sentCount = 0;
  for (let i = 0; i < items.length; i++) {
    try {
      await fetch(API_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(items[i])
      });
      const delTx = db.transaction('queue', 'readwrite');
      delTx.objectStore('queue').delete(keys[i]);
      sentCount++;
    } catch (e) {
      throw e;
    }
  }

  if (sentCount > 0 && self.registration && self.registration.showNotification) {
    self.registration.showNotification('D:TEK Checklist ✅', {
      body: 'Βρέθηκε δίκτυο! Στάλθηκαν αυτόματα ' + sentCount + ' εκκρεμείς αναφορές.',
      icon: './icon.png',
      badge: './icon.png'
    });
  }
}
