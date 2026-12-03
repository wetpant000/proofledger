import { useState } from 'react'
import QRCode from 'qrcode'
import { makeProof, encodeProof, labelOf, checkProof } from '../disclosure.js'
import { verifyById, explain } from '../chain.js'
import { download } from '../certificate.js'

const base = () => (import.meta.env.VITE_PUBLIC_URL || window.location.origin + window.location.pathname).replace(/\/$/, '')
const PRESETS = [
  ['Only the result', ['credType', 'issuerName', 'result', 'achievement', 'position']],
  ['Name and credential', ['credType', 'issuerName', 'studentName']],
  ['Everything except marks', null],
]

/** Holder side of selective disclosure: from the private kit, share only the fields you choose. */
export default function Share() {
  const [kit, setKit] = useState(null)
  const [status, setStatus] = useState(null)
  const [keys, setKeys] = useState([])
  const [out, setOut] = useState(null)
  const [err, setErr] = useState('')

  const load = async (file) => {
    setErr('')
    setOut(null)
    try {
      const k = JSON.parse(await file.text())
      if (!k.proofledgerKit) throw new Error('This is not a ProofLedger credential kit (the *_kit.json file you received with the certificate).')
      setKit(k)
      const type = k.fields.find((f) => f.k === 'credType')?.v
      setKeys(['credType', 'issuerName'].filter((x) => k.fields.some((f) => f.k === x)))
      setStatus({ loading: true, type })
      const r = await verifyById(k.certId)
      setStatus({ ...r, type })
    } catch (e) {
      setKit(null)
      setErr(explain(e))
    }
  }

  const toggle = (k) => setKeys((ks) => (ks.includes(k) ? ks.filter((x) => x !== k) : [...ks, k]))
  const preset = (list) =>
    setKeys(list ? kit.fields.map((f) => f.k).filter((k) => list.includes(k)) : kit.fields.map((f) => f.k).filter((k) => !['grade', 'score'].includes(k)))

  const make = async () => {
    const proof = makeProof(kit, keys)
    if (!checkProof(proof).ok) return setErr('Could not build a valid proof from this kit.')
    const link = `${base()}/#/verify?proof=${encodeProof(proof)}`
    const qr = link.length < 1800 ? await QRCode.toDataURL(link, { margin: 2, width: 320, errorCorrectionLevel: 'L' }) : null
    setOut({ proof, link, qr })
  }

  return (
    <div className="stack">
      <section className="hero">
        <h1>Share selectively</h1>
        <p className="muted">
          Prove one thing, such as “passed” or “won first place”, without showing your marks or anything else. The verifier still checks the
          certificate on the ledger.
        </p>
      </section>

      <label className="drop small-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]) }}>
        <input type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files[0] && load(e.target.files[0])} />
        <span className="badge mono">PRIVATE · STAYS ON THIS DEVICE</span>
        <span className="drop-title">OPEN YOUR CREDENTIAL KIT</span>
        <span className="drop-sub">The <code>*_kit.json</code> file issued with your certificate.</span>
      </label>
      {err && <p className="banner bad">{err}</p>}

      {kit && (
        <div className="grid2">
          <div className="card">
            <h3 className="h-card">CHOOSE WHAT TO REVEAL</h3>
            <p className="muted">
              {status?.loading ? 'Checking the ledger…' : status?.status ? `On-chain status: ${status.status.replace('_', ' ')}` : ''}
            </p>
            <div className="row">
              {PRESETS.map(([label, list]) => <button key={label} className="small ghost" onClick={() => preset(list)}>{label}</button>)}
            </div>
            <div className="checks">
              {kit.fields.map((f) => (
                <label key={f.k} className={`check ${keys.includes(f.k) ? 'on' : ''}`}>
                  <input type="checkbox" checked={keys.includes(f.k)} onChange={() => toggle(f.k)} />
                  <span className="k">{labelOf(f.k, status?.type)}</span>
                  <span className="v">{keys.includes(f.k) ? f.v : '•••••• hidden'}</span>
                </label>
              ))}
            </div>
            <button className="btn ink" disabled={!keys.length} onClick={make}>Create proof ({keys.length} of {kit.fields.length} fields)</button>
          </div>

          <div className="card">
            <h3 className="h-card">YOUR PROOF</h3>
            {!out ? (
              <p className="muted">Pick fields and create the proof. Anyone you send it to sees only those fields, each proven against the ledger.</p>
            ) : (
              <>
                {out.qr && <img src={out.qr} alt="QR code of the proof link" width="220" height="220" className="qr-img" />}
                <div className="row">
                  <button className="small" onClick={() => navigator.clipboard.writeText(out.link)}>Copy proof link</button>
                  <button className="small" onClick={() => download(new TextEncoder().encode(JSON.stringify(out.proof, null, 2)), 'proofledger_proof.json', 'application/json')}>Download proof file</button>
                  <a className="btn small ink" href={`#/verify?proof=${encodeProof(out.proof)}`}>Open as a verifier ↗</a>
                </div>
                <p className="muted">Reveals: {out.proof.revealed.map((r) => labelOf(r.k, status?.type)).join(', ')}. Everything else stays hidden.</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
