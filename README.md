# UKMLA Question Bank

A private, browser-based question bank and exam simulator. No build step and no server.

- `index.html`, `styles.css`, `app.js` are the whole app.
- Papers, questions and attempts are stored in your browser (IndexedDB), not in these files.
- Importing a paper sends it to the Claude API with the key you enter in Settings.

## Run it
Host the three files anywhere static (GitHub Pages works), or locally:

    python3 -m http.server 8000

then open http://localhost:8000. Opening `index.html` directly from disk will not work.

## Move between devices
Settings > Export backup, then Restore backup on the other device.
