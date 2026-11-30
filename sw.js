// Canaan Schools Reports — service worker.
//
// It exists so browsers will offer "Install app". It deliberately caches
// NOTHING: every page, script and database request always comes live from the
// network, so you never see stale marks, stale code after an update, or a
// stale sign-in state.
//
// The only thing it adds: if the device is offline when a page is opened, it
// shows a short "You're offline" message instead of the browser's error screen.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const OFFLINE_PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Canaan Schools Reports — offline</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
       background:#f6f4ee;color:#14261f;font-family:"Trebuchet MS",Tahoma,sans-serif;text-align:center;padding:24px}
  h1{font-size:1.4rem;margin:0 0 8px}
  p{margin:0 0 18px;color:#3c4a42}
  button{background:#14261f;color:#f6f4ee;border:0;border-radius:4px;padding:10px 18px;font-size:1rem;cursor:pointer}
</style></head>
<body><div>
  <h1>You're offline</h1>
  <p>Canaan Schools Reports needs an internet connection. Check your connection and try again.</p>
  <button onclick="location.reload()">Try again</button>
</div></body></html>`;

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return; // everything else goes straight to the network
  event.respondWith(
    fetch(event.request).catch(
      () => new Response(OFFLINE_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } })
    )
  );
});
