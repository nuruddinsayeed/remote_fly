// What is kept between visits: the parameter backups, the logs that were
// fetched and ArduPilot's parameter descriptions. In a browser that is
// IndexedDB, on the operator's own computer; nothing of it goes to a server.
//
// Both stores below have the same methods. The one in memory is for tests.

/** Everything in memory, gone when the program ends. */
export class MemoryStore {
  constructor () {
    this.meta = new Map()
    this.backups = new Map()
    this.logs = new Map()
  }

  async getMeta (key) { return this.meta.get(key) ?? null }

  async putMeta (key, value) { this.meta.set(key, value) }

  async listBackups () { return [...this.backups.values()].map(({ name, t, text }) => ({ name, t, size: text.length })) }

  async getBackup (name) { return this.backups.get(name)?.text ?? null }

  async putBackup (b) { this.backups.set(b.name, b) }

  async deleteBackup (name) { this.backups.delete(name) }

  async listLogs () { return [...this.logs.values()].map(({ name, t, size }) => ({ name, t, size })) }

  async getLog (name) { return this.logs.get(name)?.bytes ?? null }

  async putLog (log) { this.logs.set(log.name, { ...log, bytes: log.bytes.slice() }) }

  async deleteLog (name) { this.logs.delete(name) }
}

const DB = 'remotefly'
const VERSION = 1
// a log's bytes are kept apart from its name and size, so that listing the
// logs does not read hundreds of megabytes
const STORES = ['meta', 'backups', 'logs', 'logBytes']

const done = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})

export class BrowserStore {
  // opened on first use, and again if the browser closed it
  _open () {
    this.db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, VERSION)
      req.onupgradeneeded = () => {
        for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s)
      }
      req.onsuccess = () => {
        const db = req.result
        db.onclose = () => { this.db = null }
        db.onversionchange = () => { db.close(); this.db = null }
        resolve(db)
      }
      req.onerror = () => { this.db = null; reject(req.error) }
    })
    return this.db
  }

  /** Run fn on the stores in one transaction, and wait until it is on disk. */
  async _run (names, mode, fn) {
    const tx = (await this._open()).transaction(names, mode)
    const ended = new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onabort = () => reject(tx.error || new Error('the browser stopped the storage'))
    })
    ended.catch(() => {})                 // reported by the await below
    const result = await fn(...names.map((n) => tx.objectStore(n)))
    await ended
    return result
  }

  async getMeta (key) { return await this._run(['meta'], 'readonly', (m) => done(m.get(key))) ?? null }

  putMeta (key, value) { return this._run(['meta'], 'readwrite', (m) => done(m.put(value, key))) }

  async listBackups () {
    const all = await this._run(['backups'], 'readonly', (s) => done(s.getAll()))
    return all.map(({ name, t, text }) => ({ name, t, size: text.length }))
  }

  async getBackup (name) { return (await this._run(['backups'], 'readonly', (s) => done(s.get(name))))?.text ?? null }

  putBackup (b) { return this._run(['backups'], 'readwrite', (s) => done(s.put(b, b.name))) }

  deleteBackup (name) { return this._run(['backups'], 'readwrite', (s) => done(s.delete(name))) }

  listLogs () { return this._run(['logs'], 'readonly', (s) => done(s.getAll())) }

  async getLog (name) { return await this._run(['logBytes'], 'readonly', (s) => done(s.get(name))) ?? null }

  putLog ({ name, t, size, bytes }) {
    return this._run(['logs', 'logBytes'], 'readwrite', (logs, data) => Promise.all([
      done(logs.put({ name, t, size }, name)), done(data.put(bytes, name))]))
  }

  deleteLog (name) {
    return this._run(['logs', 'logBytes'], 'readwrite', (logs, data) => Promise.all([
      done(logs.delete(name)), done(data.delete(name))]))
  }
}
