// Minimal MCP stdio client: initialize → tools/list → optional tools/call. Prints results; never sends secrets.
import { spawn } from 'node:child_process';
import process from 'node:process';
import { setTimeout } from 'node:timers';
const [cmd, ...rest] = process.argv.slice(2);
const sep = rest.indexOf('--call');
const args = sep >= 0 ? rest.slice(0, sep) : rest;
const call = sep >= 0 ? JSON.parse(rest[sep + 1]) : null;
const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], env: process.env });
let buf = '', id = 0; const waits = new Map();
p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); try { const m = JSON.parse(line); if (waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } } catch { /* not a JSON-RPC line */ } } });
let err = ''; p.stderr.on('data', (d) => { err += d; });
const rpc = (method, params) => new Promise((res, rej) => { const i = ++id; waits.set(i, res); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i, method, params }) + '\n'); setTimeout(() => rej(new Error('timeout ' + method + ' stderr: ' + err.slice(-400))), 90000); });
try {
  const init = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'probe', version: '1' } });
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  console.log('server:', JSON.stringify(init.result?.serverInfo));
  const tools = await rpc('tools/list', {});
  console.log('tools:', (tools.result?.tools ?? []).map((t) => t.name).join(', '));
  if (call) { const r = await rpc('tools/call', call); console.log('call:', JSON.stringify(r.result ?? r.error).slice(0, 700)); }
} catch (e) { console.log('ERROR', e.message); }
p.kill(); process.exit(0);
