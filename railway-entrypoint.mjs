// Railway entrypoint for WeKan. The upstream image has no shell, so this is Node.
//  - checks the variables; a wrong one gives a notice page (and a deploy that settles)
//    instead of a crash loop, with the same text in the deploy logs;
//  - makes the volume at WRITABLE_PATH (/data) writable for WeKan's user (Railway mounts
//    volumes owned by root), then drops from root to that user;
//  - waits for MongoDB and turns a wrong MONGO_URL or password into a readable message;
//  - on the first boot (no users yet) starts WeKan on 127.0.0.1 only and creates the
//    administrator through WeKan's own createUser (WeKan makes the first account admin), so
//    nobody on the public address can register first and take the instance;
//  - on every boot sets WeKan's "disable self-registration" to match ALLOW_SIGNUP, then
//    starts WeKan with the upstream entrypoint.
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'

const WEKAN_UID = 999
const WEKAN_GID = 999
const env = process.env
const log = (m) => console.error(`railway: ${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
env.PORT = env.PORT || '8080'

class Notice extends Error {}
const fail = (m) => { throw new Notice(m) }

function notice(msg) {
  log(msg)
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>WeKan needs a fix</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:40em;margin:4em auto;padding:0 1em">
<h1>WeKan needs a fix before it can start</h1><p>${esc(msg)}</p>
<p>Change the variable on the WeKan service in Railway; it redeploys by itself.</p>`
  http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    res.end(page)
  }).listen(Number(env.PORT) || 8080, '::')
}

function chownTree(dir) {
  const walk = (p) => {
    try { fs.lchownSync(p, WEKAN_UID, WEKAN_GID) } catch {}
    let st
    try { st = fs.lstatSync(p) } catch { return }
    if (st.isDirectory()) for (const name of fs.readdirSync(p)) walk(path.join(p, name))
  }
  walk(dir)
}

async function connectMongo() {
  const require = createRequire('/build/programs/server/npm/node_modules/meteor/npm-mongo/node_modules/')
  const { MongoClient } = require('mongodb')
  for (let i = 0; ; i++) {
    const client = new MongoClient(env.MONGO_URL, { serverSelectionTimeoutMS: 5000 })
    try {
      await client.connect()
      await client.db().command({ ping: 1 })
      return client
    } catch (e) {
      const m = String(e.message || e).split('\n')[0].replace(/\.+$/, '')
      await client.close().catch(() => {})
      if (/auth|Authentication|Invalid scheme|URI|malformed|password|Invalid connection string/i.test(m) || i >= 40) {
        fail(`WeKan can't reach MongoDB: ${m}. Check MONGO_URL and that the MongoDB service is running.`)
      }
      if (i % 5 === 0) log(`waiting for MongoDB (${m})`)
      await sleep(3000)
    }
  }
}

function ddpCall(port, method, params) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/websocket`)
    const timer = setTimeout(() => { try { ws.close() } catch {} ; resolve({ error: 'timed out' }) }, 60000)
    ws.onopen = () => ws.send(JSON.stringify({ msg: 'connect', version: '1', support: ['1'] }))
    ws.onerror = (e) => { clearTimeout(timer); resolve({ error: String(e.message || 'websocket error') }) }
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data)
      if (m.msg === 'ping') ws.send(JSON.stringify({ msg: 'pong', id: m.id }))
      if (m.msg === 'connected') ws.send(JSON.stringify({ msg: 'method', method, id: '1', params }))
      if (m.msg === 'result' && m.id === '1') { clearTimeout(timer); ws.close(); resolve(m) }
    }
  })
}

async function createAdmin(db, cmd) {
  const username = String(env.ADMIN_USERNAME || '').trim()
  const email = String(env.ADMIN_EMAIL || '').trim().toLowerCase()
  const password = String(env.ADMIN_PASSWORD || '')
  if (!/^[A-Za-z0-9._-]{2,}$/.test(username)) fail(`ADMIN_USERNAME must be at least 2 letters, digits, dots, dashes or underscores; it is "${username}". The administrator is created once it is fixed.`)
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(`ADMIN_EMAIL must be an email address; it is "${email}". The administrator is created once it is fixed.`)
  if (password.length < 12) fail('ADMIN_PASSWORD must be at least 12 characters. Set it back to a long random value, for example ${{secret(24)}}.')

  // WeKan on localhost only: nobody outside can reach it while the administrator is created.
  const port = 3999
  const child = spawn(cmd[0], cmd.slice(1), {
    cwd: '/build',
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...env, PORT: String(port), BIND_IP: '127.0.0.1', WEKAN_DB_WAIT_PAGE: 'false' },
  })
  let exited = false
  child.on('exit', () => { exited = true })
  const stop = async () => {
    if (exited) return
    child.kill('SIGTERM')
    for (let i = 0; i < 40 && !exited; i++) await sleep(500)
    if (!exited) child.kill('SIGKILL')
  }
  log('first boot: creating the administrator with WeKan on localhost only')
  let up = false
  for (let i = 0; i < 180 && !exited; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) { up = true; break } } catch {}
    await sleep(2000)
  }
  if (!up) { await stop(); fail('WeKan did not start for its first-boot setup; the deploy logs show why.') }

  const result = await ddpCall(port, 'createUser', [{
    username,
    email,
    password: { digest: createHash('sha256').update(password).digest('hex'), algorithm: 'sha-256' },
    profile: { fullname: String(env.ADMIN_FULLNAME || username).trim() || username },
  }])
  // WeKan inserts its settings document on start; wait for it before stopping.
  for (let i = 0; i < 60 && !(await db.collection('settings').findOne({})); i++) await sleep(1000)
  await stop()
  if (result.error) {
    log(`creating the administrator failed: ${JSON.stringify(result.error)}`)
    fail(`Creating the administrator failed (${result.error.reason || result.error.message || result.error}). The deploy logs show why.`)
  }
  const admin = await db.collection('users').findOne({ username })
  if (!admin?.isAdmin) fail('The administrator was created but is not marked admin; the deploy logs show why.')
  log(`first boot: created administrator ${username} (${email}); sign in at ${env.ROOT_URL} with ADMIN_USERNAME and ADMIN_PASSWORD`)
}

async function main() {
  const cmd = process.argv.slice(2)
  if (!cmd.length) cmd.push('/usr/local/bin/node', '/build/wekan-entrypoint.mjs')

  const root = String(env.ROOT_URL || '')
  if (!/^https?:\/\/[^/\s]+/.test(root)) fail(`ROOT_URL must be the address people open WeKan at, starting with https://, for example https://\${{RAILWAY_PUBLIC_DOMAIN}}. It is "${root}".`)
  env.ROOT_URL = root.replace(/\/+$/, '')
  if (!env.MONGO_URL) fail('MONGO_URL is empty. It should point at the MongoDB service: mongodb://USER:PASSWORD@HOST:27017/wekan?authSource=admin.')
  const allow = /^(true|1|yes)$/i.test(String(env.ALLOW_SIGNUP || 'false').trim())

  const data = env.WRITABLE_PATH || '/data'
  if (process.getuid && process.getuid() === 0) {
    fs.mkdirSync(data, { recursive: true })
    if (fs.statSync(data).uid !== WEKAN_UID) {
      log(`giving ${data} to WeKan's user`)
      chownTree(data)
    }
    process.setgroups([WEKAN_GID])
    process.setgid(WEKAN_GID)
    process.setuid(WEKAN_UID)
  }
  try { fs.accessSync(data, fs.constants.W_OK) } catch { fail(`WeKan can't write to ${data}. Attach the volume at ${data} (WRITABLE_PATH).`) }

  const client = await connectMongo()
  const db = client.db()
  if ((await db.collection('users').countDocuments()) === 0) await createAdmin(db, cmd)
  const res = await db.collection('settings').updateOne({}, { $set: { disableRegistration: !allow } })
  if (!res.matchedCount) log('no settings yet; WeKan creates them with self-registration open, so it is set on the next boot')
  await client.close()

  log(`starting WeKan on port ${env.PORT} (self-registration ${allow ? 'open' : 'closed'})`)
  const wekan = spawn(cmd[0], cmd.slice(1), { cwd: '/build', stdio: 'inherit', env })
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => { try { wekan.kill(s) } catch {} })
  wekan.on('exit', (code, signal) => process.exit(code === null ? 1 : code))
}

main().catch((e) => {
  if (e instanceof Notice) return notice(e.message)
  console.error(e && e.stack ? e.stack : e)
  notice("WeKan's start-up failed; the deploy logs show why.")
})
