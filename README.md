# VaultCore — Experiment 2.2.3
## Banking Transaction System with ACID Rollback
### Node.js + Express (No MongoDB Required)

---

## Run Locally (3 commands)

```bash
# 1. Install dependencies
npm install

# 2. Start the server
node server.js

# 3. Open in browser
http://localhost:3000
```

**For auto-restart on file changes (dev mode):**
```bash
npm run dev
```

---

## Deploy to Netlify

### Option A — Netlify Drop (Fastest, 30 seconds)
> Note: Netlify serverless functions reset memory on each request.
> For demo/lab purposes this is fine.

```bash
# 1. Install Netlify function dependencies
cd netlify/functions
npm install
cd ../..

# 2. Go to https://app.netlify.com/drop
# 3. Drag and drop the ENTIRE vaultcore/ folder
# 4. Done — your site is live!
```

### Option B — Netlify CLI Deploy
```bash
# 1. Install Netlify CLI globally
npm install -g netlify-cli

# 2. Login to Netlify
netlify login

# 3. Install function dependencies
cd netlify/functions && npm install && cd ../..

# 4. Deploy
netlify deploy --prod

# Enter these when prompted:
#   Publish directory: public
#   Functions directory: netlify/functions
```

### Option C — GitHub + Netlify (Recommended for persistence)
```bash
# 1. Create a GitHub repo and push
git init
git add .
git commit -m "VaultCore Experiment 2.2.3"
git remote add origin https://github.com/YOUR_USERNAME/vaultcore.git
git push -u origin main

# 2. Go to https://app.netlify.com
# 3. New site → Import from Git → Select your repo
# 4. Set:
#    Build command: (leave empty)
#    Publish directory: public
#    Functions directory: netlify/functions
# 5. Deploy!
```

---

## API Endpoints

| Method | URL | Description |
|--------|-----|-------------|
| GET  | /api/health    | Server status |
| GET  | /api/accounts  | All accounts + balances |
| POST | /api/transfer  | Execute ACID transfer |
| GET  | /api/logs      | All transaction logs |
| DELETE | /api/logs    | Clear audit log |
| POST | /api/reset     | Reset all balances to default |

### Transfer Request Body
```json
{
  "fromId": "ACC001",
  "toId": "ACC002",
  "amount": 5000,
  "description": "Rent payment",
  "simulateFailure": false
}
```

---

## File Structure
```
vaultcore/
├── server.js                    ← Express server (run this locally)
├── package.json                 ← Dependencies
├── netlify.toml                 ← Netlify config (routes /api → functions)
├── public/
│   └── index.html               ← Frontend (no external dependencies)
└── netlify/
    └── functions/
        ├── api.js               ← Serverless Express for Netlify
        └── package.json         ← Function dependencies
```

---

## ACID Properties Implemented

| Property | Implementation |
|---|---|
| **Atomicity** | try/catch wraps both debit + credit — if either fails, both are rolled back |
| **Consistency** | Pre-checks: balance >= amount, accounts exist, amount > 0 |
| **Isolation** | `sessionLock` flag blocks concurrent requests mid-transaction |
| **Durability** | Committed state persists in server memory (localStorage on frontend for offline) |

---

## Requirements
- Node.js 18 or higher
- npm (comes with Node.js)
- No database needed
