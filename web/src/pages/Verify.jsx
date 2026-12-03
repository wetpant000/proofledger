import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { hashBytes, verifyByHash, verifyById, explain, shortHex, explorerAddress, explorerTx, issueTxOf, revokeTxOf, cfg, did, reader } from '../chain.js'
import { IconPlus, IconCamera, IconHash, IconKey, IconLink } from '../icons.jsx'
import { decodeQr } from '../qr.js'

const ID_RE = /0x[0-9a-fA-F]{64}/

export default function Verify({ initialId }) {
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [manual, setManual] = useState('')
  const [scanning, setScanning] = useState(false)
  const scanner = useRef(null)

  const run = async (fn) => {
    setBusy(true)
    setErr('')
    setResult(null)
    try {
      setResult(await fn())
    } catch (e) {
      setErr(explain(e))
    } finally {
      setBusy(false)
    }
  }

  const byId = (text, via) => {
    const m = String(text).match(ID_RE)
    if (!m) return setErr('No certificate ID found in that text or QR code.')
    run(async () => ({ ...(await verifyById(m[0])), via }))
  }

  const onFile = async (file) => {
    if (!file) return
    if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name)) {
      // an image can't be fingerprint-checked like the PDF: read the QR code in it instead
      setErr('')
      setResult(null)
      setBusy(true)
      let text = null
      try {
        text = await decodeQr(file)
      } catch {}
      if (!text) {
        try {
          const q = new Html5Qrcode('qr-file')
          text = await q.scanFile(file, false)
          q.clear()
        } catch {}
      }
      setBusy(false)
      if (!text)
        return setErr(
          'No QR code found in that image. Make sure the QR is sharp and fully visible (or crop the image to it), or upload the original PDF instead.'
        )
      if (!ID_RE.test(text)) return setErr('That QR code is not a ProofLedger certificate link.')
      return byId(text, 'qr')
    }
    const bytes = new Uint8Array(await file.arrayBuffer())
    run(async () => ({ ...(await verifyByHash(hashBytes(bytes))), via: 'file', fileName: file.name, fileHash: hashBytes(bytes) }))
  }

  const startCamera = async () => {
    setErr('')
    setScanning(true)
    try {
      scanner.current = new Html5Qrcode('qr-cam')
      await scanner.current.start({ facingMode: 'environment' }, { fps: 10, qrbox: 240 }, async (text) => {
        await stopCamera()
        byId(text, 'qr')
      })
    } catch (e) {
      setScanning(false)
      setErr('Camera unavailable: ' + (e?.message || e))
    }
  }
  const stopCamera = async () => {
    try {
      await scanner.current?.stop()
      scanner.current?.clear()
    } catch {}
    scanner.current = null
    setScanning(false)
  }
  useEffect(() => () => void stopCamera(), [])
  useEffect(() => {
    if (initialId) byId(initialId, 'link')
  }, [initialId])

  return (
    <div className="stack">
      <div className="hero-grid">
        <section className="hero">
          <p className="eyebrow mono">
            <b className="dot" /> PROOFLEDGER · RUNS IN YOUR BROWSER <span className="chip-y">ON QUAI NETWORK</span>
          </p>
          <h1 className="display">
            REAL OR FAKE?
            <br />
            KNOW IN <span className="mark-y">SECONDS.</span>
          </h1>
          <p className="lede">
            Drop a certificate and we check its fingerprint against the ledger. <b>No login, no phone call to the university</b>, and the
            file never leaves this device.
          </p>

          <label
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              onFile(e.dataTransfer.files[0])
            }}
          >
            <input type="file" accept="application/pdf,image/*" hidden onChange={(e) => onFile(e.target.files[0])} />
            <span className="badge mono">TAMPER CHECK</span>
            <span className="plus"><IconPlus size={30} /></span>
            <span className="drop-title">DROP A CERTIFICATE</span>
            <span className="drop-sub">The original PDF, or an image of its QR code.</span>
            <span className="chips">
              {['PDF', 'PNG', 'JPG', 'WEBP', 'QR'].map((c) => <span key={c} className="chip mono">{c}</span>)}
            </span>
            <span className="drop-actions">
              <span className="btn ink">Choose file</span>
              <span className="safe mono"><b className="dot" /> NOTHING LEAVES THIS DEVICE</span>
            </span>
          </label>
          <Stats />
        </section>

        <section className="side-col">
          <div className="card">
            <h3 className="h-card">SCAN OR PASTE</h3>
            {!scanning ? (
              <button className="btn" onClick={startCamera}><IconCamera size={16} /> Scan QR with camera</button>
            ) : (
              <button className="btn" onClick={stopCamera}>Stop camera</button>
            )}
            <div id="qr-cam" className={scanning ? 'cam' : ''} />
            <div className="row">
              <input placeholder="Certificate ID or verify link" value={manual} onChange={(e) => setManual(e.target.value)} />
              <button className="btn ink" onClick={() => byId(manual, 'link')}>Check</button>
            </div>
          </div>
          <p className="side-label">HOW IT WORKS</p>
          <div className="how">
            {[
              [IconHash, 'blue', 'Hash', 'Keccak-256 fingerprint of the file. One changed character, a different hash.'],
              [IconKey, 'yellow', 'Signature', 'The issuer signs each batch. We recover the signer and match the registry.'],
              [IconLink, 'green', 'Blockchain', 'Fingerprints and revocations live on Quai: public and append-only.'],
            ].map(([Icon, tint, t, d]) => (
              <div key={t} className="how-item">
                <span className={`tile big ${tint}`}><Icon size={20} /></span>
                <span><b>{t}</b><span className="muted">{d}</span></span>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div id="qr-file" hidden />

      {busy && <p className="mono muted">CHECKING THE LEDGER…</p>}
      {err && <p className="banner bad">{err}</p>}
      {result && <Result r={result} />}
    </div>
  )
}

function Stats() {
  const [s, setS] = useState(null)
  useEffect(() => {
    ;(async () => {
      const issuers = await reader.getIssuers()
      const counts = await Promise.all(issuers.map((a) => reader.certsOfIssuer(a)))
      setS({ issuers: issuers.length, certs: counts.reduce((n, c) => n + c.length, 0) })
    })().catch(() => {})
  }, [])
  return (
    <div className="stats">
      <div><span className="mono k">CERTIFICATES</span><span className="mono v">{s ? s.certs : '–'}</span></div>
      <div><span className="mono k">ISSUERS</span><span className="mono v">{s ? s.issuers : '–'}</span></div>
      <div><span className="mono k">CHAIN ID</span><span className="mono v">{cfg.chainId}</span></div>
    </div>
  )
}

function Result({ r }) {
  if (r.status === 'NOT_FOUND') {
    return (
      <div className="verdict nf">
        <span className="tag">NOT FOUND</span>
        <h2>{r.via === 'file' ? 'This file is not a registered certificate' : 'No certificate with this ID'}</h2>
        <p>
          {r.via === 'file'
            ? 'Its fingerprint is not on the ledger, so the file is forged or has been edited since it was issued (even one changed character changes the fingerprint).'
            : 'The ID is not on the ledger.'}
        </p>
        {r.fileHash && <Field k="File fingerprint (keccak-256)" v={r.fileHash} mono />}
      </div>
    )
  }
  return <Found r={r} />
}

function Found({ r }) {
  const revoked = r.status === 'REVOKED'
  const [txs, setTxs] = useState({})
  useEffect(() => {
    setTxs({})
    Promise.all([issueTxOf(r.certId), revoked ? revokeTxOf(r.certId) : null])
      .then(([issue, revoke]) => setTxs({ issue, revoke, done: true }))
      .catch(() => setTxs({ done: true }))
  }, [r.certId, revoked])
  return (
    <div className={`verdict ${revoked ? 'rv' : 'ok'}`}>
      <span className="tag">{revoked ? 'REVOKED' : 'VALID'}</span>
      <h2>
        {r.credType} issued by {r.issuerName}
      </h2>
      {revoked && (
        <p className="strong">
          Revoked on {new Date(r.revokedAt * 1000).toLocaleString()}: {r.revokeReason}
        </p>
      )}
      {r.via !== 'file' && !revoked && (
        <p className="note">
          The QR or link proves this certificate exists. To prove a document has not been edited, upload the original PDF.
        </p>
      )}
      <div className="fields">
        <Field k="Issued" v={new Date(r.issuedAt * 1000).toLocaleString()} />
        <Field k="Issuer" v={`${r.issuerName} ${r.issuerActive ? '(approved issuer)' : '(issuer no longer active)'}`} />
        <Field k="Issuer address" v={r.issuer} mono link={explorerAddress(r.issuer)} />
        <Field k="Holder (DID)" v={did(r.student)} mono link={explorerAddress(r.student)} />
        <Field k="Issue transaction" v={txs.issue ? `${shortHex(txs.issue, 10)} ↗` : txs.done ? '—' : 'looking up…'} mono link={txs.issue && explorerTx(txs.issue)} />
        {revoked && <Field k="Revocation transaction" v={txs.revoke ? `${shortHex(txs.revoke, 10)} ↗` : txs.done ? '—' : 'looking up…'} mono link={txs.revoke && explorerTx(txs.revoke)} />}
        <Field k="Issuer signature" v={r.signatureOk ? '✓ Valid: signed by the issuer’s key' : '✗ Does not match the issuer'} />
        {r.via === 'file' && <Field k="File fingerprint" v={`${r.fileHash} ✓ matches the ledger`} mono />}
        <Field k="Certificate ID" v={r.certId} mono />
        <Field k="Batch" v={`#${r.batchId} · ${r.batchSize} certificate${r.batchSize > 1 ? 's' : ''} signed together`} />
        <Field k="Contract" v={shortHex(cfg.address)} mono link={explorerAddress(cfg.address)} />
      </div>
    </div>
  )
}

const Field = ({ k, v, mono, link }) => (
  <div className="field">
    <span className="k">{k}</span>
    {link ? (
      <a className={mono ? 'mono' : ''} href={link} target="_blank" rel="noreferrer">
        {v}
      </a>
    ) : (
      <span className={mono ? 'mono' : ''}>{v}</span>
    )}
  </div>
)
