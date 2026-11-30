# Canaan Schools Reports — Installable App

The project now includes a web app manifest, a service worker, and icons made from the supplied Canaan Progressive Schools crest. The app name shown during installation is **Canaan Schools Reports**.

## Deploy and install
1. Copy these updated files into the existing `D:\report-card-system` project, preserving the existing `js/supabase-config.js` and all Supabase settings.
2. Commit and push the changes to the existing GitHub repository.
3. Open the deployed site over HTTPS in Chrome or Edge.
4. Use the browser's **Install app** option (in the address bar or browser menu). On supported Android browsers, use **Install app** or **Add to Home screen**.

The service worker caches only same-origin static assets. It deliberately does not cache Supabase requests, authentication traffic, or HTML pages. A working internet connection is still required for sign-in and live school data.

The app uses relative manifest and service-worker paths so it can run from a GitHub Pages project subdirectory as well as a domain root.
