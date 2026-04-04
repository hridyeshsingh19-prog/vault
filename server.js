/**
 * VaultCore — Banking Transaction Server
 * Experiment 2.2.3
 * No MongoDB needed — in-memory store with ACID simulation
 */

const express = require('express');
const cors    = require('cors');
const { v4: uuidv4 } = require('uuid');
const path    = require('path');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ──────────────────────────────────────────
// IN-MEMORY DATABASE
// ──────────────────────────────────────────

let accounts = [
  { id: 'ACC001', holder: 'Arjun Sharma',  type: 'SAVINGS',  balance: 45000  },
  { id: 'ACC002', holder: 'Priya Mehta',   type: 'CURRENT',  balance: 120000 },
  { id: 'ACC003', holder: 'Rohit Singh',   type: 'SAVINGS',  balance: 18500  },
  { id: 'ACC004', holder: 'Kavya Reddy',   type: 'FIXED',    balance: 250000 },
];

let transactionLogs = [];
let sessionLock     = false; // Simulates MongoDB session isolation

// ──────────────────────────────────────────
// HELPERS
// ──────────────────────────────────────────

function txId() {
  return 'TX' + uuidv4().replace(/-/g,'').slice(0,10).toUpperCase();
}

function timestamp() {
  return new Date().toISOString();
}

function snapshot() {
  return JSON.parse(JSON.stringify(accounts));
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function fmt(n) {
  return '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 });
}

// ──────────────────────────────────────────
// ROUTES
// ──────────────────────────────────────────

// GET /api/accounts
app.get('/api/accounts', (req, res) => {
  res.json({ success: true, accounts });
});

// GET /api/logs
app.get('/api/logs', (req, res) => {
  res.json({ success: true, logs: transactionLogs });
});

// DELETE /api/logs
app.delete('/api/logs', (req, res) => {
  transactionLogs = [];
  res.json({ success: true, message: 'Audit log cleared' });
});

// POST /api/reset
app.post('/api/reset', (req, res) => {
  accounts = [
    { id: 'ACC001', holder: 'Arjun Sharma',  type: 'SAVINGS',  balance: 45000  },
    { id: 'ACC002', holder: 'Priya Mehta',   type: 'CURRENT',  balance: 120000 },
    { id: 'ACC003', holder: 'Rohit Singh',   type: 'SAVINGS',  balance: 18500  },
    { id: 'ACC004', holder: 'Kavya Reddy',   type: 'FIXED',    balance: 250000 },
  ];
  transactionLogs = [];
  sessionLock = false;
  res.json({ success: true, message: 'Database reset to defaults' });
});

// POST /api/transfer  — ACID-compliant transfer
app.post('/api/transfer', async (req, res) => {
  const { fromId, toId, amount, description, simulateFailure } = req.body;
  const id    = txId();
  const steps = [];

  // ── ISOLATION: session lock check ──────────────
  if (sessionLock) {
    const log = {
      txId: id, status: 'REJECTED', amount,
      fromId, toId,
      fromName: accounts.find(a => a.id === fromId)?.holder || fromId,
      toName:   accounts.find(a => a.id === toId)?.holder   || toId,
      description: 'Concurrent transaction rejected — session locked',
      timestamp: timestamp(),
      steps: [{ text: 'Session locked — Isolation property prevents concurrent writes' }],
      error: 'Concurrent transaction rejected (Isolation)'
    };
    transactionLogs.unshift(log);
    return res.status(409).json({ success: false, txId: id, error: log.error, log });
  }

  // ── Acquire lock ────────────────────────────────
  sessionLock = true;
  steps.push({ text: `Session opened — Transaction ID: ${id}` });

  // ── Snapshot for rollback ───────────────────────
  const rollbackSnapshot = snapshot();
  steps.push({ text: 'Pre-transaction snapshot captured for rollback' });

  try {
    // ── CONSISTENCY checks ──────────────────────────
    const from = accounts.find(a => a.id === fromId);
    const to   = accounts.find(a => a.id === toId);

    if (!from)          throw new Error('Source account not found');
    if (!to)            throw new Error('Destination account not found');
    if (fromId === toId) throw new Error('Source and destination must be different accounts');
    if (!amount || amount <= 0) throw new Error('Transfer amount must be greater than zero');
    if (from.balance < amount)  throw new Error(
      `Insufficient funds — Available: ${fmt(from.balance)}, Required: ${fmt(amount)}`
    );

    steps.push({ text: `Consistency check passed — Balance ${fmt(from.balance)} is sufficient` });

    await sleep(300);

    // ── Simulate crash mid-transfer ─────────────────
    if (simulateFailure) {
      steps.push({ text: `Debit ${fmt(amount)} from ${from.holder} — INITIATED` });
      await sleep(400);
      throw new Error('Simulated system crash — network timeout during debit phase');
    }

    // ── ATOMICITY: Phase 1 — Debit ──────────────────
    from.balance = parseFloat((from.balance - amount).toFixed(2));
    steps.push({ text: `Debit ${fmt(amount)} from ${from.holder} [${from.id}] — COMMITTED` });

    await sleep(200);

    // ── ATOMICITY: Phase 2 — Credit ─────────────────
    to.balance = parseFloat((to.balance + amount).toFixed(2));
    steps.push({ text: `Credit ${fmt(amount)} to ${to.holder} [${to.id}] — COMMITTED` });

    await sleep(100);

    // ── DURABILITY: persist (in-memory) ─────────────
    steps.push({ text: 'Transaction committed — Durability guaranteed (in-memory store updated)' });

    const log = {
      txId: id, status: 'COMMITTED', amount,
      fromId, toId,
      fromName: from.holder, toName: to.holder,
      description: description || 'Fund Transfer',
      timestamp: timestamp(),
      steps,
      fromBalance: from.balance,
      toBalance: to.balance
    };

    transactionLogs.unshift(log);
    sessionLock = false;

    return res.json({
      success: true, txId: id,
      message: `${fmt(amount)} transferred successfully`,
      log,
      accounts: accounts.filter(a => a.id === fromId || a.id === toId)
    });

  } catch (err) {
    // ── ROLLBACK ────────────────────────────────────
    steps.push({ text: `ERROR: ${err.message}` });
    steps.push({ text: 'Rollback initiated — restoring pre-transaction snapshot' });

    accounts = rollbackSnapshot;

    steps.push({ text: 'All account balances restored to pre-transaction state' });

    const log = {
      txId: id, status: 'ROLLED_BACK', amount,
      fromId, toId,
      fromName: accounts.find(a => a.id === fromId)?.holder || fromId,
      toName:   accounts.find(a => a.id === toId)?.holder   || toId,
      description: `FAILED: ${err.message}`,
      timestamp: timestamp(),
      steps,
      error: err.message
    };

    transactionLogs.unshift(log);
    sessionLock = false;

    return res.status(422).json({
      success: false, txId: id,
      error: err.message,
      message: 'Transaction rolled back — no balances were changed',
      log
    });
  }
});

// ── Health check ────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    accounts: accounts.length,
    transactions: transactionLogs.length,
    sessionLocked: sessionLock,
    uptime: Math.floor(process.uptime()) + 's'
  });
});

// ── Catch-all: serve index.html ─────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log('');
  console.log('  ⬡  VaultCore — Banking Transaction System');
  console.log('  ─────────────────────────────────────────');
  console.log(`  ✓  Server running at  http://localhost:${PORT}`);
  console.log(`  ✓  API ready at       http://localhost:${PORT}/api`);
  console.log('  ✓  No MongoDB needed  (in-memory store)');
  console.log('');
});
