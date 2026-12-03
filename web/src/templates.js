// Custom certificate designs: an institution's own artwork with fields placed on it.
// Saved in the issuer's browser (IndexedDB holds large images), per issuer account and per credential type.
// Units are PDF points (A4 = 842 × 595 landscape), measured from the top-left corner.
import { TYPES } from './credentials.js'
import { cfg } from './chain.js'

export const PAGE = { landscape: { w: 842, h: 595 }, portrait: { w: 595, h: 842 } }
export const FONTS = [
  ['sans', 'Sans'],
  ['sansBold', 'Sans bold'],
  ['serif', 'Serif'],
  ['serifBold', 'Serif bold'],
  ['mono', 'Monospace'],
  ['custom', 'Uploaded font'],
]

/** The text blocks a design can place. certId cannot be hidden: verifiers need it. */
export const FIELD_DEFS = [
  { key: 'issuerName', label: 'Institution name' },
  { key: 'title', label: 'Certificate title' },
  { key: 'certify', label: '“This is to certify that”' },
  { key: 'studentName', label: 'Recipient name' },
  { key: 'rollNo', label: 'ID / roll number' },
  { key: 'details', label: 'Details (the type’s wording)', multi: true },
  { key: 'certId', label: 'Certificate ID', required: true },
  { key: 'holder', label: 'Holder wallet address' },
]

/** What a field prints for one certificate. 'details' is a list of sentences. */
export function fieldText(key, f) {
  const type = TYPES[f.credType] || TYPES.Degree
  switch (key) {
    case 'issuerName': return f.issuerName || ''
    case 'title': return type.title(f)
    case 'certify': return 'This is to certify that'
    case 'studentName': return f.studentName || ''
    case 'rollNo': return f.rollNo ? `ID ${f.rollNo}` : ''
    case 'details': return type.lines(f).filter(Boolean)
    case 'certId': return `Certificate ID ${f.certId}`
    case 'holder': return f.student ? `Holder ${f.student}` : ''
    default: return ''
  }
}

/** A starting layout close to the built-in certificate, on a plain page. */
export function defaultTemplate(orientation = 'landscape') {
  const { w, h } = PAGE[orientation]
  const land = orientation === 'landscape'
  const col = (y, wd, extra) => ({ x: (w - wd) / 2, y, w: wd, align: 'center', color: '#0d3b53', visible: true, ...extra })
  return {
    v: 1,
    name: 'My certificate design',
    orientation,
    page: { w, h },
    background: null,
    customFont: null,
    fields: {
      issuerName: col(land ? 48 : 70, w - 120, { size: 20, font: 'sansBold' }),
      title: col(land ? 112 : 170, w - 120, { size: 34, font: 'serifBold' }),
      certify: col(land ? 178 : 250, w - 120, { size: 13, font: 'sans', color: '#3f5f70' }),
      studentName: col(land ? 202 : 278, w - 120, { size: 32, font: 'serifBold' }),
      rollNo: col(land ? 244 : 322, w - 120, { size: 12, font: 'sans', color: '#3f5f70' }),
      details: col(land ? 278 : 360, land ? 560 : w - 120, { size: 14, font: 'sans', h: land ? 100 : 160 }),
      certId: { x: 48, y: h - 70, w: land ? 440 : 330, size: 8, font: 'mono', align: 'left', color: '#0d3b53', visible: true },
      holder: { x: 48, y: h - 52, w: land ? 440 : 330, size: 8, font: 'mono', align: 'left', color: '#3f5f70', visible: true },
    },
    images: [],
    qr: { x: w - 200, y: h - 200, size: 150 },
  }
}

// ── tiny IndexedDB wrapper ──
const DB = 'proofledger'
const STORE = 'templates'
const open = () =>
  new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE)
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
const run = async (mode, fn) => {
  const db = await open()
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, mode)
    const req = fn(tx.objectStore(STORE))
    tx.oncomplete = () => res(req?.result)
    tx.onerror = () => rej(tx.error)
  })
}
const keyOf = (owner) => `${cfg.chainId}:${cfg.address}:${owner.toLowerCase()}`

/** All saved designs of one issuer: { '*': template, Degree: template, … } */
export const loadTemplates = async (owner) => (await run('readonly', (s) => s.get(keyOf(owner)))) || {}
export const saveTemplates = (owner, map) => run('readwrite', (s) => s.put(map, keyOf(owner)))
/** The design for a credential type: its own, else the 'all types' one, else none (built-in layout). */
export const pickTemplate = (map, credType) => map?.[credType] || map?.['*'] || null
