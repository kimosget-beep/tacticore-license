# TACTICORE License Server
Small Node license server (no dependencies). Deploy on Render as a Web Service.
- Start command: `npm start`  (or `node server.js`)
- Env vars: `ADMIN_PASS` (admin panel password), optional `GRACE_DAYS` (default 3), optional `DATA_DIR`.
- Admin panel: `/`  · Test program: `/program` · Public key: `/pubkey`
- The signing private key is generated on first run and stored in DATA_DIR (never in this repo).
