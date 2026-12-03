import { useEffect, useState } from 'react'
import Papa from 'papaparse'
import JSZip from 'jszip'
import { reader, issueBatch, anchorBatchTx, revokeCert, revokeAnchoredTx, certsOfIssuerAll, hashBytes, isAddress, explain, shortHex, cfg, isLocal, explorerTx, explorerAddress, txIndex } from '../chain.js'
import { makeKit } from '../disclosure.js'
import { loadTemplates, pickTemplate } from '../templates.js'
import Designer from './Designer.jsx'
import { buildCertificatePdf, download, fileName, verifyUrl } from '../certificate.js'
import { TYPES, TYPE_NAMES, COMMON, fieldsOf, blankFor, validate, keyOfColumn, normalise, templateRows, colOf } from '../credentials.js'
import { readRecipients, readDelimited } from '../importers.js'

const CHUNK = { stored: 20, merkle: 200 } // certificates per transaction (one signature + one confirmation each)
const MAX_ROWS = 500

const devStudents = isLocal ? cfg.devAccounts.slice(2) : []
const commonOnly = (f) => Object.fromEntries(COMMON.map((c) => [c.k, f[c.k]]))
const details = (f) => (TYPES[f.credType]?.fields || []).map((fd) => f[fd.k]).filter(Boolean).slice(0, 3).join(' · ')

/** Builds each PDF (its ID derived from the selective-disclosure kit), hashes it, then registers the set in ONE
 *  transaction: either stored per certificate, or anchored as one Merkle root (mode 'merkle'). */
async function issueSet(wallet, issuerName, list, setStage, label = '', mode = 'stored', templateFor = () => null) {
  const made = []
  for (const [i, f] of list.entries()) {
    setStage(`${label}Building PDF ${i + 1} of ${list.length}…`)
    const { certId, kit } = makeKit(f, issuerName)
    const full = { ...f, certId, issuerName }
    const bytes = await buildCertificatePdf(full, templateFor(f.credType))
    made.push({ ...full, bytes, docHash: hashBytes(bytes), kit })
  }
  const items = made.map((m) => ({ certId: m.certId, docHash: m.docHash, student: m.student, credType: m.credType }))
  const send = mode === 'merkle' ? anchorBatchTx : issueBatch
  const tx = await send(wallet.signer, items, (s) => setStage(label + s))
  return { tx, made }
}

const kitName = (m) => fileName(m).replace(/\.pdf$/, '_kit.json')
const downloadKit = (m) => download(new TextEncoder().encode(JSON.stringify(m.kit, null, 2)), kitName(m), 'application/json')

const mailto = (m, issuerName) =>
  `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(`Your ${TYPES[m.credType].title(m)} from ${issuerName}`)}&body=${encodeURIComponent(
    `Dear ${m.studentName},\n\nYour ${m.credType.toLowerCase()} certificate has been issued on ProofLedger.\n\nAnyone can verify it here:\n${verifyUrl(m.certId)}\n\nYour certificate PDF is attached. Keep the original file: an edited copy will not verify.\n\n${issuerName}`
  )}`

export default function Issue({ wallet }) {
  const [issuer, setIssuer] = useState(null)
  const [tab, setTab] = useState('single')
  const [refresh, setRefresh] = useState(0)
  const [templates, setTemplates] = useState({})

  useEffect(() => {
    if (wallet) loadTemplates(wallet.address).then(setTemplates).catch(() => setTemplates({}))
  }, [wallet?.address])

  useEffect(() => {
    setIssuer(null)
    if (wallet) reader.getIssuer(wallet.address).then((i) => setIssuer({ name: i.name, active: i.active }))
  }, [wallet?.address])

  if (!wallet) return <Gate text="Connect the issuer’s wallet to issue certificates." />
  if (!issuer) return <p className="muted">Checking the issuer registry…</p>
  if (!issuer.active)
    return <Gate text={`${shortHex(wallet.address)} is not an approved issuer. The admin must register it first (Admin page).`} />

  return (
    <div className="stack">
      <section className="hero">
        <h1>Issue certificates</h1>
        <p className="muted">
          Signed as <b>{issuer.name}</b> · <Addr a={wallet.address} />
        </p>
      </section>
      <div className="tabs">
        {[['single', 'Single certificate'], ['bulk', 'Bulk upload'], ['issued', 'Issued & revoke'], ['design', 'Certificate design']].map(([k, v]) => (
          <button key={k} className={tab === k ? 'on' : 'ghost'} onClick={() => setTab(k)}>
            {v}
          </button>
        ))}
      </div>
      {tab === 'single' && <Single wallet={wallet} issuer={issuer} templates={templates} onDone={() => setRefresh((n) => n + 1)} />}
      {tab === 'bulk' && <Bulk wallet={wallet} issuer={issuer} templates={templates} onDone={() => setRefresh((n) => n + 1)} />}
      {tab === 'design' && <Designer wallet={wallet} issuer={issuer} onSaved={setTemplates} />}
      {tab === 'issued' && <Issued wallet={wallet} refresh={refresh} />}
    </div>
  )
}

/** Own design or the built-in layout: the choice is always there, even when a design is saved. */
function DesignPicker({ templates, types, value, onChange }) {
  const own = types.map((t) => pickTemplate(templates, t)).filter(Boolean)
  const names = [...new Set(own.map((t) => t.name))]
  return (
    <L label="Certificate design">
      <select value={own.length ? value : 'builtin'} onChange={(e) => onChange(e.target.value)} disabled={!own.length}>
        {own.length > 0 && <option value="own">Our design: {names.join(', ')}</option>}
        <option value="builtin">Built-in ProofLedger layout (no template needed)</option>
      </select>
    </L>
  )
}
const templateChooser = (templates, choice) => (type) => (choice === 'own' ? pickTemplate(templates, type) : null)

function TypePicker({ value, onChange }) {
  return (
    <L label="Credential type">
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {TYPE_NAMES.map((t) => <option key={t}>{t}</option>)}
      </select>
    </L>
  )
}

function Field({ fd, value, onChange }) {
  const label = `${fd.label}${fd.req ? ' *' : ''}`
  const set = (e) => onChange(e.target.value)
  if (fd.type === 'select')
    return (
      <L label={label}>
        <select value={value} onChange={set}>
          {!fd.req && <option value="">—</option>}
          {fd.options.map((o) => <option key={o}>{o}</option>)}
        </select>
      </L>
    )
  return (
    <L label={label}>
      <input
        type={fd.type === 'date' ? 'date' : fd.type === 'number' ? 'number' : fd.type === 'email' ? 'email' : 'text'}
        value={value}
        onChange={set}
        placeholder={fd.ph}
        list={fd.type === 'address' && devStudents.length ? 'dev-students' : undefined}
      />
      {fd.type === 'address' && (
        <datalist id="dev-students">
          {devStudents.map((s) => <option key={s.address} value={s.address}>{s.label}</option>)}
        </datalist>
      )}
    </L>
  )
}

function Single({ wallet, issuer, templates, onDone }) {
  const [design, setDesign] = useState('own')
  const [f, setF] = useState(() => ({ ...blankFor('Degree'), credType: 'Degree' }))
  const [stage, setStage] = useState('')
  const [err, setErr] = useState('')
  const [done, setDone] = useState(null)
  const setType = (t) => setF({ ...blankFor(t, commonOnly(f)), credType: t })

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    setDone(null)
    const problems = validate(f, isAddress)
    if (problems.length) return setErr(problems.join(' · '))
    try {
      const { tx, made } = await issueSet(wallet, issuer.name, [f], setStage, '', 'stored', templateChooser(templates, design))
      setDone({ tx, cert: made[0] })
      onDone()
    } catch (e) {
      setErr(explain(e))
    } finally {
      setStage('')
    }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <div className="grid2">
        <TypePicker value={f.credType} onChange={setType} />
        <DesignPicker templates={templates} types={[f.credType]} value={design} onChange={setDesign} />
      </div>
      <h3 className="h-card">RECIPIENT</h3>
      <div className="grid2">
        {COMMON.map((fd) => <Field key={fd.k} fd={fd} value={f[fd.k]} onChange={(v) => setF({ ...f, [fd.k]: v })} />)}
      </div>
      <h3 className="h-card">{f.credType.toUpperCase()} DETAILS</h3>
      <div className="grid2">
        {TYPES[f.credType].fields.map((fd) => <Field key={fd.k} fd={fd} value={f[fd.k]} onChange={(v) => setF({ ...f, [fd.k]: v })} />)}
      </div>
      <button disabled={!!stage}>{stage || `Sign & issue ${TYPES[f.credType].title(f).toLowerCase()}`}</button>
      {err && <p className="banner bad">{err}</p>}
      {done && (
        <div className="banner ok">
          <b>Issued.</b> Fingerprint {shortHex(done.cert.docHash)} is on the ledger.
          <button type="button" onClick={() => download(done.cert.bytes, fileName(done.cert))}>Download PDF</button>
          <button type="button" onClick={() => downloadKit(done.cert)} title="Lets the holder reveal single fields (e.g. only the result) later">Credential kit</button>
          <CopyLink id={done.cert.certId} />
          {done.cert.email && <a className="btn small" href={mailto(done.cert, issuer.name)}>Email to recipient</a>}
          <TxLink hash={done.tx} />
        </div>
      )}
    </form>
  )
}

function Bulk({ wallet, issuer, templates, onDone }) {
  const [design, setDesign] = useState('own')
  const [type, setType] = useState('Degree')
  const [mode, setMode] = useState('merkle')
  const [rows, setRows] = useState([])
  const [ignored, setIgnored] = useState([])
  const [paste, setPaste] = useState('')
  const [showPaste, setShowPaste] = useState(false)
  const [stage, setStage] = useState('')
  const [err, setErr] = useState('')

  const load = (records) => {
    setErr('')
    if (!records.length) return setErr('No rows found. The first row must hold the column names.')
    if (records.length > MAX_ROWS) return setErr(`At most ${MAX_ROWS} recipients per upload.`)
    const used = new Set()
    const allCols = new Set()
    setRows(
      records.map((rec, i) => {
        const typeCol = Object.keys(rec).find((c) => keyOfColumn(c, type) === 'credType')
        const raw = typeCol && String(rec[typeCol]).trim()
        const t = raw ? TYPE_NAMES.find((n) => n.toLowerCase() === raw.toLowerCase()) || raw : type
        const f = { ...blankFor(TYPES[t] ? t : type), credType: t }
        for (const [col, val] of Object.entries(rec)) {
          if (String(col).trim()) allCols.add(col)
          const k = keyOfColumn(col, t)
          if (!k) continue
          used.add(col)
          if (k !== 'credType') f[k] = normalise(val, fieldsOf(t).find((x) => x.k === k))
        }
        return { line: i + 2, f, errs: validate(f, isAddress), status: 'ready' }
      })
    )
    setIgnored([...allCols].filter((c) => !used.has(c)))
  }

  const onFile = async (file) => {
    try {
      load(await readRecipients(file))
    } catch (e) {
      setErr(`Could not read ${file.name}: ${e.message}`)
    }
  }

  const template = (fmt) => {
    const data = templateRows(type, devStudents.map((s) => s.address))
    if (fmt === 'json') return download(new TextEncoder().encode(JSON.stringify(data, null, 2)), `proofledger_${type.replace(/\W+/g, '_').toLowerCase()}_template.json`, 'application/json')
    download(new TextEncoder().encode(Papa.unparse(data)), `proofledger_${type.replace(/\W+/g, '_').toLowerCase()}_template.csv`, 'text/csv')
  }

  const update = (lines, patch) => setRows((rs) => rs.map((r) => (lines.includes(r.line) ? { ...r, ...patch(r) } : r)))

  const issueAll = async () => {
    setErr('')
    const todo = rows.filter((r) => !r.errs.length && r.status !== 'issued')
    const chunks = []
    for (let i = 0; i < todo.length; i += CHUNK[mode]) chunks.push(todo.slice(i, i + CHUNK[mode]))
    for (const [k, chunk] of chunks.entries()) {
      const lines = chunk.map((r) => r.line)
      update(lines, () => ({ status: 'issuing', error: '' }))
      try {
        const label = chunks.length > 1 ? `Batch ${k + 1} of ${chunks.length}: ` : ''
        const { tx, made } = await issueSet(wallet, issuer.name, chunk.map((r) => r.f), setStage, label, mode, templateChooser(templates, design))
        update(lines, (r) => ({ status: 'issued', tx, cert: made[lines.indexOf(r.line)] }))
        onDone()
      } catch (e) {
        const msg = explain(e)
        update(lines, () => ({ status: 'failed', error: msg }))
        setErr(`Batch ${k + 1} failed: ${msg}. Rows already issued stay issued; press the button again to retry the rest.`)
        break
      }
    }
    setStage('')
  }

  const zipAll = async () => {
    const zip = new JSZip()
    const issued = rows.filter((r) => r.status === 'issued')
    for (const r of issued) {
      zip.file(fileName(r.cert), r.cert.bytes)
      zip.file(`kits/${kitName(r.cert)}`, JSON.stringify(r.cert.kit, null, 2))
    }
    zip.file(
      'manifest.csv',
      Papa.unparse(issued.map((r) => ({ name: r.cert.studentName, email: r.cert.email, wallet: r.cert.student, type: r.cert.credType, cert_id: r.cert.certId, verify_link: verifyUrl(r.cert.certId), file: fileName(r.cert) })))
    )
    download(await zip.generateAsync({ type: 'uint8array' }), `proofledger_${issued.length}_certificates.zip`, 'application/zip')
  }

  const valid = rows.filter((r) => !r.errs.length)
  const issued = rows.filter((r) => r.status === 'issued')
  const remaining = valid.length - issued.length
  const txCount = Math.ceil(remaining / CHUNK[mode])

  return (
    <div className="stack">
      <div className="card">
        <div className="grid2">
          <TypePicker value={type} onChange={setType} />
          <L label="Record on-chain as">
            <select value={mode} onChange={(e) => setMode(e.target.value)} disabled={!!stage}>
              <option value="merkle">One Merkle root per batch (about 27× cheaper)</option>
              <option value="stored">Stored per certificate</option>
            </select>
          </L>
          <DesignPicker templates={templates} types={rows.length ? [...new Set(rows.map((r) => r.f.credType))] : [type]} value={design} onChange={setDesign} />
        </div>
        <p className="muted">
          Columns for <b>{type}</b>: {fieldsOf(type).map((fd) => `${colOf(fd.k)}${fd.req ? '*' : ''}`).join(', ')}. A{' '}
          <code>credential_type</code> column lets one file mix types. Dates as YYYY-MM-DD or DD/MM/YYYY.
        </p>
        <div className="row">
          <label className="filebtn">
            <input type="file" accept=".csv,.tsv,.txt,.xlsx,.json" hidden onChange={(e) => e.target.files[0] && onFile(e.target.files[0])} />
            Upload CSV / Excel / JSON
          </label>
          <button className="ghost" onClick={() => setShowPaste((s) => !s)}>Paste from Google Sheets / Excel</button>
          <button className="ghost" onClick={() => template('csv')}>CSV template</button>
          <button className="ghost" onClick={() => template('json')}>JSON template</button>
        </div>
        {showPaste && (
          <div className="stack">
            <textarea rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Copy the cells (with the header row) in Google Sheets or Excel and paste them here" />
            <div className="row"><button className="btn ink" onClick={() => load(readDelimited(paste))}>Use pasted rows</button></div>
          </div>
        )}
      </div>

      {ignored.length > 0 && <p className="note">Ignored columns (no recipient's type uses them): {ignored.join(', ')}</p>}
      {err && <p className="banner bad">{err}</p>}

      {rows.length > 0 && (
        <div className="card">
          <table>
            <thead>
              <tr><th>Line</th><th>Recipient</th><th>Type</th><th>Details</th><th>Status</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.line} className={r.errs.length || r.status === 'failed' ? 'badrow' : ''}>
                  <td>{r.line}</td>
                  <td>
                    {r.f.studentName || '—'}
                    <br />
                    <span className="mono muted">{shortHex(r.f.student)}{r.f.email ? ` · ${r.f.email}` : ''}</span>
                  </td>
                  <td>{r.f.credType}</td>
                  <td>{details(r.f)}</td>
                  <td>
                    {r.errs.length
                      ? `✗ ${r.errs.join(', ')}`
                      : { ready: 'Ready', issuing: 'Issuing…', issued: '✓ Issued', failed: `✗ ${r.error}` }[r.status]}
                  </td>
                  <td>
                    {r.status === 'issued' && (
                      <div className="row">
                        <button className="small" onClick={() => download(r.cert.bytes, fileName(r.cert))}>PDF</button>
                        <button className="small" onClick={() => downloadKit(r.cert)}>Kit</button>
                        <CopyLink id={r.cert.certId} small />
                        {r.cert.email && <a className="btn small" href={mailto(r.cert, issuer.name)}>Email</a>}
                        <TxLink hash={r.tx} label="Tx ↗" />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            {valid.length} valid, {rows.length - valid.length} with errors, {issued.length} issued. Rows with errors are never sent to the chain:
            fix them in the file and upload again.
          </p>
          <div className="row">
            {remaining > 0 && (
              <button className="btn ink" disabled={!!stage} onClick={issueAll}>
                {stage || `Sign & issue ${remaining} certificate${remaining === 1 ? '' : 's'} (${txCount} transaction${txCount === 1 ? '' : 's'})`}
              </button>
            )}
            {issued.length > 0 && <button onClick={zipAll}>Download all {issued.length} PDFs (ZIP)</button>}
          </div>
          {txCount > 1 && remaining > 0 && !stage && (
            <p className="muted">Each transaction carries up to {CHUNK[mode]} certificates and needs one signature and one confirmation in your wallet.</p>
          )}
        </div>
      )}
    </div>
  )
}

function Issued({ wallet, refresh }) {
  const [list, setList] = useState(null)
  const [txs, setTxs] = useState({ issued: {}, revoked: {} })
  const [err, setErr] = useState('')
  const [n, setN] = useState(0)

  useEffect(() => {
    ;(async () => {
      setList(await certsOfIssuerAll(wallet.address))
      const [issued, revoked, revokedAnchored] = await Promise.all([
        txIndex('CertificateIssued', null, wallet.address),
        txIndex('CertificateRevoked', null, wallet.address),
        txIndex('AnchoredCertificateRevoked'),
      ])
      setTxs({ issued, revoked: { ...revoked, ...revokedAnchored } })
    })().catch((e) => setErr(explain(e)))
  }, [wallet.address, refresh, n])

  const revoke = async (c) => {
    const reason = window.prompt('Reason for revoking (shown to verifiers):', 'Academic misconduct')
    if (!reason) return
    setErr('')
    try {
      if (c.mode === 'merkle') await revokeAnchoredTx(wallet.signer, c.item, reason)
      else await revokeCert(wallet.signer, c.id, reason)
      setN((x) => x + 1)
    } catch (e) {
      setErr(explain(e))
    }
  }

  if (!list) return <p className="muted">Loading…</p>
  return (
    <div className="card">
      {err && <p className="banner bad">{err}</p>}
      {!list.length ? (
        <p className="muted">Nothing issued yet.</p>
      ) : (
        <table>
          <thead><tr><th>Certificate</th><th>Type</th><th>Holder</th><th>Issued</th><th>Status</th><th>On Quaiscan</th><th /></tr></thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id}>
                <td className="mono"><a href={`#/verify?id=${c.id}`}>{shortHex(c.id)}</a></td>
                <td>{c.credType}<br /><span className="muted small-t">{c.mode === 'merkle' ? 'Merkle batch' : 'Stored'}</span></td>
                <td className="mono"><Addr a={c.student} /></td>
                <td>{new Date(Number(c.issuedAt) * 1000).toLocaleString()}</td>
                <td>{Number(c.revokedAt) ? `Revoked: ${c.revokeReason}` : 'Valid'}</td>
                <td>
                  <TxLink hash={c.tx || txs.issued[c.id]} label="Issue tx ↗" />
                  {txs.revoked[c.id] && <><br /><TxLink hash={txs.revoked[c.id]} label="Revoke tx ↗" /></>}
                </td>
                <td>{!Number(c.revokedAt) && <button className="ghost small" onClick={() => revoke(c)}>Revoke</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function CopyLink({ id, small }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      className={small ? 'small' : ''}
      onClick={async () => {
        await navigator.clipboard.writeText(verifyUrl(id))
        setOk(true)
        setTimeout(() => setOk(false), 1500)
      }}
    >
      {ok ? 'Copied ✓' : 'Copy link'}
    </button>
  )
}

const L = ({ label, children }) => (
  <label className="lbl">
    <span>{label}</span>
    {children}
  </label>
)
const Gate = ({ text }) => <div className="card"><p>{text}</p></div>
const TxLink = ({ hash, label = 'View transaction on Quaiscan ↗' }) => {
  if (!hash) return <span className="muted">…</span>
  const url = explorerTx(hash)
  return url ? <a className="ext" href={url} target="_blank" rel="noreferrer">{label}</a> : <span className="mono muted">tx {shortHex(hash)}</span>
}
const Addr = ({ a }) => {
  const url = explorerAddress(a)
  return url ? <a className="mono" href={url} target="_blank" rel="noreferrer">{shortHex(a)} ↗</a> : <span className="mono">{shortHex(a)}</span>
}
