# Install as an app: "Canaan Schools Reports"

This makes the site installable on computers, Android phones and iPhones,
with its own icon and name. Nothing about how the system works changes.

## What is in this folder

    manifest.webmanifest   -> your PROJECT ROOT (next to login.html)
    sw.js                  -> your PROJECT ROOT
    icons/                 -> whole folder into your PROJECT ROOT
    js/pwa.js              -> into your existing js/ folder
    tools/make-icons.html  -> optional: only needed if you change the logo

## Step 1 — Icons (already done)
The five icons in `icons/` are already made from your school badge
(CANAAN_BADGE.jpeg), so there is nothing to do here.

If you ever change the logo, open `tools/make-icons.html` in your browser,
choose the new logo, click "Download all 5 icons" and put the files into the
`icons` folder (keep the same file names). The tool runs only in your browser.

## Step 2 — Copy the files
Copy `manifest.webmanifest`, `sw.js`, the `icons` folder and `js/pwa.js` into
your project as shown above.

## Step 3 — Add ONE line to every page (two Replace-All operations)
In VS Code press Ctrl+Shift+H ("Replace in Files").

**Operation A — pages in the main folder**
* Find:      `</head>`
* Replace:   `<script src="js/pwa.js"></script></head>`
* files to include:  `login.html, index.html, reset-password.html`
* Click "Replace All".

**Operation B — pages inside folders**
* Find:      `</head>`
* Replace:   `<script src="../js/pwa.js"></script></head>`
* files to include:  `./admin, ./teacher, ./reports`
* Click "Replace All".

Do not run B on the main-folder pages, or A on the folders.
To check: search for `pwa.js`; every .html page should show up once.

## Step 4 — Publish and install
    git add .
    git commit -m "Make the site installable as Canaan Schools Reports"
    git push origin main

Wait 1-3 minutes, open the live site and press Ctrl+F5, then:
* **Computer (Chrome/Edge):** click the install icon at the right end of the
  address bar (or menu -> "Install Canaan Schools Reports").
* **Android (Chrome):** menu (three dots) -> "Install app" / "Add to Home screen".
* **iPhone / iPad:** must be Safari. Share button -> "Add to Home Screen".

## Good to know
* Nothing is cached: pages and data always load live, so marks are never stale
  and your updates appear straight away. With no internet the app shows a short
  "You're offline" message.
* Installing needs the https:// GitHub Pages address (it will not offer
  installation from a file on your computer).
* The name on the home screen is "Canaan Reports" (short) and
  "Canaan Schools Reports" (full). Page titles inside the system are unchanged.
* If an old icon still shows after you change it: uninstall the app and install
  it again.
* If no Install option appears: reload with Ctrl+F5; in Chrome press F12 ->
  Application -> Manifest to see what it is complaining about.
