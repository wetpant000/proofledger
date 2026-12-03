import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { hashBytes, verifyByHash, verifyById, explain, shortHex, explorerAddress, explorerTx, issueTxOf, revokeTxOf, cfg, did, reader, txIndex } from '../chain.js'
import { IconPlus, IconCamera, IconHash, IconKey, IconLink } from '../icons.jsx'
import { decodeQr } from '../qr.js'
import { checkProof, decodeProof, labelOf } from '../disclosure.js'
import { buildReceipt, linkedinUrl } from '../receipt.js'
import { download } from '../certificate.js'
import { LANGS, getLang, setLangStored, tr } from '../i18n.js'

const ID_RE = /0x[0-9a-fA-F]{64}/

export default function Verify({ initialId, initialProof }) {
  const [lang, setLang] = useState(getLang)
  const t = tr(lang)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [manual, setManual] = useState('')
  const [scanning, setScanning] = useState(false)
  const scanner = useRef(null)
  const pickLang = (l) => {
    setLang(l)
    setLangStored(l)
  }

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

  const byProof = (proof) =>
    run(async () => {
      const p = checkProof(proof)
      const r = await verifyById(p.certId)
      return { ...r, via: 'proof', disclosed: p }
    })

  const onFile = async (file) => {
    if (!file) return
    if (/\.json$/i.test(file.name) || file.type === 'application/json') {
      try {
        const j = JSON.parse(await file.text())
        if (j.proofledgerKit) return setErr('This is a private credential kit. Use “Share selectively” to make a proof from it, and share the proof instead.')
        return byProof(j)
      } catch (e) {
        return setErr(`Could not read ${file.name}: ${e.message}`)
      }
    }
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
        return setErr('No QR code found in that image. Make sure the QR is sharp and fully visible (or crop the image to it), or upload the original PDF instead.')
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
    if (initialProof) {
      try {
        byProof(decodeProof(initialProof))
      } catch {
        setErr('That proof link is damaged or incomplete.')
      }
    } else if (initialId) byId(initialId, 'link')
  }, [initialId, initialProof])

  return (
    <div className={`stack lang-${lang}`} lang={lang}>
      <div className="langbar">
        {LANGS.map(([k, label]) => (
          <button key={k} className={lang === k ? 'on small' : 'ghost small'} onClick={() => pickLang(k)}>
            {label}
          </button>
        ))}
      </div>
      <div className="hero-grid">
        <section className="hero">
          <p className="eyebrow mono">
            <b className="dot" /> {t.eyebrow} <span className="chip-y">{t.chip}</span>
          </p>
          <h1 className="display">
            {t.h1a}
            <br />
            {t.h1b} <span className="mark-y">{t.h1c}</span>
          </h1>
          <p className="lede">
            {t.lede1}
            <b>{t.ledeB}</b>
            {t.lede2}
          </p>

          <label
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              onFile(e.dataTransfer.files[0])
            }}
          >
            <input type="file" accept="application/pdf,image/*,.json,application/json" hidden onChange={(e) => onFile(e.target.files[0])} />
            <span className="badge mono">{t.badge}</span>
            <span className="plus"><IconPlus size={30} /></span>
            <span className="drop-title">{t.dropTitle}</span>
            <span className="drop-sub">{t.dropSub}</span>
            <span className="chips">
              {['PDF', 'PNG', 'JPG', 'QR', 'PROOF'].map((c) => <span key={c} className="chip mono">{c}</span>)}
            </span>
            <span className="drop-actions">
              <span className="btn ink">{t.choose}</span>
              <span className="safe mono"><b className="dot" /> {t.safe}</span>
            </span>
          </label>
          <Stats t={t} />
        </section>

        <section className="side-col">
          <div className="card">
            <h3 className="h-card">{t.scanTitle}</h3>
            {!scanning ? (
              <button className="btn" onClick={startCamera}><IconCamera size={16} /> {t.scan}</button>
            ) : (
              <button className="btn" onClick={stopCamera}>{t.stop}</button>
            )}
            <div id="qr-cam" className={scanning ? 'cam' : ''} />
            <div className="row">
              <input placeholder={t.paste} value={manual} onChange={(e) => setManual(e.target.value)} />
              <button className="btn ink" onClick={() => (manual.includes('proof=') ? byProof(decodeProof(manual.split('proof=')[1])) : byId(manual, 'link'))}>
                {t.check}
              </button>
            </div>
          </div>
          <p className="side-label">{t.how}</p>
          <div className="how">
            {[
              [IconHash, 'blue', t.hash, t.hashD],
              [IconKey, 'yellow', t.sig, t.sigD],
              [IconLink, 'green', t.chain, t.chainD],
            ].map(([Icon, tint, title, d]) => (
              <div key={title} className="how-item">
                <span className={`tile big ${tint}`}><Icon size={20} /></span>
                <span><b>{title}</b><span className="muted">{d}</span></span>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div id="qr-file" hidden />

      {busy && <p className="mono muted">{t.checking}</p>}
      {err && <p className="banner bad">{err}</p>}
      {result && <Result r={result} t={t} />}
    </div>
  )
}

function Stats({ t }) {
  const [s, setS] = useState(null)
  useEffect(() => {
    ;(async () => {
      const [issuers, stored, anchored] = await Promise.all([reader.getIssuers(), txIndex('CertificateIssued'), txIndex('CertificateAnchored')])
      setS({ issuers: issuers.length, certs: Object.keys(stored).length + Object.keys(anchored).length })
    })().catch(() => {})
  }, [])
  return (
    <div className="stats">
      <div><span className="mono k">{t.sCerts}</span><span className="mono v">{s ? s.certs : '–'}</span></div>
      <div><span className="mono k">{t.sIssuers}</span><span className="mono v">{s ? s.issuers : '–'}</span></div>
      <div><span className="mono k">{t.sChain}</span><span className="mono v">{cfg.chainId}</span></div>
    </div>
  )
}

function Result({ r, t }) {
  if (r.status === 'NOT_FOUND') {
    return (
      <div className="verdict nf">
        <span className="tag">{t.NOT_FOUND}</span>
        <h2>{r.via === 'file' ? t.nfFile : t.nfId}</h2>
        <p>{r.via === 'file' ? t.nfFileD : t.nfIdD}</p>
        {r.fileHash && <Field k={`${t.fFile} (keccak-256)`} v={r.fileHash} mono />}
      </div>
    )
  }
  return <Found r={r} t={t} />
}

function Found({ r, t }) {
  const revoked = r.status === 'REVOKED'
  const [txs, setTxs] = useState({})
  useEffect(() => {
    setTxs({})
    const revokeLookup = !revoked ? null : r.mode === 'merkle' ? txIndex('AnchoredCertificateRevoked', r.certId).then((m) => m[r.certId]) : revokeTxOf(r.certId)
    Promise.all([r.issueTx || issueTxOf(r.certId), revokeLookup])
      .then(([issue, revoke]) => setTxs({ issue, revoke, done: true }))
      .catch(() => setTxs({ done: true }))
  }, [r.certId, revoked])

  const receipt = async () =>
    download(await buildReceipt(r, { via: r.via, fileName: r.fileName, issueTx: txs.issue, revokeTx: txs.revoke }), `verification_receipt_${r.certId.slice(2, 10)}.pdf`)

  return (
    <div className={`verdict ${revoked ? 'rv' : 'ok'}`}>
      <span className="tag">{revoked ? t.REVOKED : t.VALID}</span>
      <h2>{t.issuedBy(r.credType, r.issuerName)}</h2>
      {revoked && <p className="strong">{t.revokedOn(new Date(r.revokedAt * 1000).toLocaleString(), r.revokeReason)}</p>}
      {r.disclosed && !r.disclosed.ok && <p className="banner bad">At least one revealed field does not match the certificate: treat this proof as tampered.</p>}
      {r.disclosed && <Disclosed d={r.disclosed} credType={r.credType} t={t} />}
      {r.via !== 'file' && r.via !== 'proof' && !revoked && <p className="note">{t.qrNote}</p>}
      <div className="row">
        <button className="btn ink small" onClick={receipt}>{t.receipt}</button>
        {!revoked && <a className="btn small" href={linkedinUrl(r)} target="_blank" rel="noreferrer">{t.linkedin} ↗</a>}
      </div>
      <div className="fields">
        <Field k={t.fIssued} v={new Date(r.issuedAt * 1000).toLocaleString()} />
        <Field k={t.fIssuer} v={`${r.issuerName} ${r.issuerActive ? t.approved : t.inactive}`} link={`#/issuer?addr=${r.issuer}`} />
        <Field k={t.fIssuerAddr} v={r.issuer} mono link={explorerAddress(r.issuer)} />
        <Field k={t.fHolder} v={did(r.student)} mono link={explorerAddress(r.student)} />
        <Field k={t.fSig} v={r.signatureOk ? t.sigOk : t.sigBad} />
        {r.via === 'file' && <Field k={t.fFile} v={`${r.fileHash} ${t.matches}`} mono />}
        <Field k={t.fId} v={r.certId} mono />
        <Field k={t.fRecorded} v={r.mode === 'merkle' ? t.merkle(r.anchorId, r.batchSize) : t.stored(r.batchId, r.batchSize)} />
        {r.mode === 'merkle' && <Field k={t.merkleProof} v={r.proofOk ? t.proofOk(r.proofLength) : t.proofBad} />}
        {r.mode === 'merkle' && <Field k="Merkle root" v={r.root} mono />}
        <Field k={t.fIssueTx} v={txs.issue ? `${shortHex(txs.issue, 10)} ↗` : txs.done ? '—' : t.looking} mono link={txs.issue && explorerTx(txs.issue)} />
        {revoked && <Field k={t.fRevokeTx} v={txs.revoke ? `${shortHex(txs.revoke, 10)} ↗` : txs.done ? '—' : t.looking} mono link={txs.revoke && explorerTx(txs.revoke)} />}
        <Field k={t.fContract} v={shortHex(cfg.address)} mono link={explorerAddress(cfg.address)} />
      </div>
    </div>
  )
}

function Disclosed({ d, credType, t }) {
  return (
    <div className="disclosed">
      <p className="eyebrow mono">{t.spTitle}</p>
      <p>{t.spLead}</p>
      <table>
        <thead><tr><th>{t.spField}</th><th>Value</th><th /></tr></thead>
        <tbody>
          {d.fields.map((f) => (
            <tr key={f.k} className={f.ok ? '' : 'badrow'}>
              <td>{labelOf(f.k, credType)}</td>
              <td className="strong">{f.v}</td>
              <td>{f.ok ? t.spOk : t.spBad}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">{t.spHidden}</p>
    </div>
  )
}

const Field = ({ k, v, mono, link }) => (
  <div className="field">
    <span className="k">{k}</span>
    {link ? (
      <a className={mono ? 'mono' : ''} href={link} target={link.startsWith('#') ? undefined : '_blank'} rel="noreferrer">
        {v}
      </a>
    ) : (
      <span className={mono ? 'mono' : ''}>{v}</span>
    )}
  </div>
)
