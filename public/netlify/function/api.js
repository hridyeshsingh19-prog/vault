/**
 * Netlify Serverless Function — VaultCore API
 * This wraps the Express server for Netlify deployment.
 * File: netlify/functions/api.js
 */

const express    = require('express');
const serverless = require('serverless-http');
const cors       = require('cors');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(cors());
app.use(express.json());

// ── In-memory store (resets on cold start — normal for serverless) ──
let accounts = [
  { id: 'ACC001', holder: 'Arjun Sharma',  type: 'SAVINGS',  balance: 45000  },
  { id: 'ACC002', holder: 'Priya Mehta',   type: 'CURRENT',  balance: 120000 },
  { id: 'ACC003', holder: 'Rohit Singh',   type: 'SAVINGS',  balance: 18500  },
  { id: 'ACC004', holder: 'Kavya Reddy',   type: 'FIXED',    balance: 250000 },
];
let transactionLogs = [];
let sessionLock = false;

function txId() { return 'TX' + uuidv4().replace(/-/g,'').slice(0,10).toUpperCase(); }
function timestamp() { return new Date().toISOString(); }
function snap() { return JSON.parse(JSON.stringify(accounts)); }
function fmt(n) { return '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 }); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

app.get('/api/accounts', (req, res) => res.json({ success: true, accounts }));
app.get('/api/logs',     (req, res) => res.json({ success: true, logs: transactionLogs }));
app.delete('/api/logs',  (req, res) => { transactionLogs = []; res.json({ success: true }); });

app.post('/api/reset', (req, res) => {
  accounts = [
    { id: 'ACC001', holder: 'Arjun Sharma',  type: 'SAVINGS',  balance: 45000  },
    { id: 'ACC002', holder: 'Priya Mehta',   type: 'CURRENT',  balance: 120000 },
    { id: 'ACC003', holder: 'Rohit Singh',   type: 'SAVINGS',  balance: 18500  },
    { id: 'ACC004', holder: 'Kavya Reddy',   type: 'FIXED',    balance: 250000 },
  ];
  transactionLogs = [];
  sessionLock = false;
  res.json({ success: true });
});

app.post('/api/transfer', async (req, res) => {
  const { fromId, toId, amount, description, simulateFailure } = req.body;
  const id = txId();
  const steps = [];

  if (sessionLock) {
    return res.status(409).json({ success: false, error: 'Concurrent transaction rejected (session locked)', txId: id });
  }

  sessionLock = true;
  steps.push({ text: `Session opened — ${id}` });
  const rollback = snap();
  steps.push({ text: 'Snapshot captured for rollback' });

  try {
    const from = accounts.find(a => a.id === fromId);
    const to   = accounts.find(a => a.id === toId);

    if (!from || !to)   throw new Error('Account not found');
    if (fromId === toId) throw new Error('Source and destination must differ');
    if (!amount || amount <= 0) throw new Error('Amount must be greater than zero');
    if (from.balance < amount)  throw new Error(`Insufficient funds — Available: ${fmt(from.balance)}`);

    steps.push({ text: `Consistency check passed — ${fmt(from.balance)} available` });
    await sleep(200);

    if (simulateFailure) {
      steps.push({ text: `Debit ${fmt(amount)} INITIATED` });
      await sleep(300);
      throw new Error('Simulated crash — network timeout during debit phase');
    }

    from.balance = parseFloat((from.balance - amount).toFixed(2));
    steps.push({ text: `Debit ${fmt(amount)} from ${from.holder} — COMMITTED` });
    await sleep(100);

    to.balance = parseFloat((to.balance + amount).toFixed(2));
    steps.push({ text: `Credit ${fmt(amount)} to ${to.holder} — COMMITTED` });

    steps.push({ text: 'Transaction committed successfully' });

    const log = {
      txId: id, status: 'COMMITTED', amount,
      fromId, toId, fromName: from.holder, toName: to.holder,
      description: description || 'Fund Transfer',
      timestamp: timestamp(), steps,
      fromBalance: from.balance, toBalance: to.balance
    };

    transactionLogs.unshift(log);
    sessionLock = false;
    return res.json({ success: true, txId: id, message: `${fmt(amount)} transferred`, log, accounts: accounts.filter(a => a.id===fromId||a.id===toId) });

  } catch (err) {
    steps.push({ text: `ERROR: ${err.message}` });
    accounts = rollback;
    steps.push({ text: 'Rollback complete — balances restored' });

    const log = {
      txId: id, status: 'ROLLED_BACK', amount,
      fromId, toId,
      fromName: accounts.find(a=>a.id===fromId)?.holder || fromId,
      toName:   accounts.find(a=>a.id===toId)?.holder   || toId,
      description: `FAILED: ${err.message}`,
      timestamp: timestamp(), steps, error: err.message
    };

    transactionLogs.unshift(log);
    sessionLock = false;
    return res.status(422).json({ success: false, txId: id, error: err.message, log });
  }
});

app.get('/api/health', (req, res) => res.json({ status: 'online', accounts: accounts.length, logs: transactionLogs.length }));

module.exports.handler = serverless(app);
