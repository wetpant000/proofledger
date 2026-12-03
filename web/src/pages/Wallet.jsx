import { useEffect, useState } from 'react'
import { reader, isAddress, explain, shortHex, did, explorerAddress, explorerTx, txIndex, certsOfStudentAll } from '../chain.js'
import { linkedinUrl } from '../receipt.js'
import { verifyUrl } from '../certificate.js'

const LAST = 'pl-last-student'

/** A student's credentials. Starts from the address in the link, else the last one looked up here,
 *  never from the connected wallet automatically (that is usually the issuer's). */
export default function Wallet({ wallet, initialAddr }) {
  const [addr, setAddr] = useState(() => (isAddress(initialAddr || '') ? initialAddr : localStorage.getItem(LAST) || ''))
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState('')
  const [txs, setTxs] = useState({})
  const [connectedIssuer, setConnectedIssuer] = useState(null)

  useEffect(() => {
    if (isAddress(initialAddr || '')) setAddr(initialAddr)
  }, [initialAddr])

  // is the connected wallet an institution? then it is not a student wallet
  useEffect(() => {
    setConnectedIssuer(null)
    if (wallet?.address) reader.getIssuer(wallet.address).then((i) => setConnectedIssuer(Number(i.registeredAt) > 0 ? i.name : '')).catch(() => {})
  }, [wallet?.address])

  useEffect(() => {
    setList(null)
    setErr('')
    if (!isAddress(addr)) return
    localStorage.setItem(LAST, addr)
    history.replaceState(null, '', `#/wallet?addr=${addr}`) // a shareable link to this wallet
    ;(async () => {
      const rows = await certsOfStudentAll(addr)
      const names = {}
      for (const c of rows) names[c.issuer] ??= (await reader.getIssuer(c.issuer)).name
      setList(rows.map((c) => ({ ...c, issuerName: names[c.issuer] })))
      setTxs(await txIndex('CertificateIssued', null, null, addr))
    })().catch((e) => setErr(explain(e)))
  }, [addr])

  const copy = async (id) => {
    await navigator.clipboard.writeText(verifyUrl(id))
    setCopied(id)
    setTimeout(() => setCopied(''), 1500)
  }

  return (
    <div className="stack">
      <section className="hero">
        <h1>Student wallet</h1>
        <p className="muted">Every credential issued to this identity. Share a verify link with any employer, or <a href="#/share">share selectively</a> to reveal only some fields.</p>
      </section>
      <div className="card">
        <label className="lbl">
          <span>Student address</span>
          <input value={addr} onChange={(e) => setAddr(e.target.value.trim())} placeholder="0x…" />
        </label>
        {isAddress(addr) && (
          <div className="row">
            <span className="mono muted">{did(addr)}</span>
            {explorerAddress(addr) && <a className="btn small" href={explorerAddress(addr)} target="_blank" rel="noreferrer">This address on Quaiscan ↗</a>}
          </div>
        )}
        {isAddress(addr) && (
          <div className="row">
            <button className="small" onClick={() => { navigator.clipboard.writeText(location.href); setCopied('wallet'); setTimeout(() => setCopied(''), 1500) }}>
              {copied === 'wallet' ? 'Copied ✓' : 'Copy wallet link'}
            </button>
            <button className="ghost small" onClick={() => { setAddr(''); localStorage.removeItem(LAST); history.replaceState(null, '', '#/wallet') }}>Clear</button>
          </div>
        )}
        {!isAddress(addr) && <p className="muted">Enter a student’s wallet address. No address yet? Create one on the <a href="#/id">Get wallet ID</a> page.</p>}
        {wallet?.address && connectedIssuer && (
          <p className="note small-t">You are connected as an issuer ({connectedIssuer}). This page shows a student’s credentials, so enter the student’s address above.</p>
        )}
        {wallet?.address && connectedIssuer === '' && addr.toLowerCase() !== wallet.address.toLowerCase() && (
          <div className="row"><button className="ghost small" onClick={() => setAddr(wallet.address)}>Use my connected wallet ({shortHex(wallet.address)})</button></div>
        )}
      </div>
      {err && <p className="banner bad">{err}</p>}
      {list && !list.length && <p className="muted">No credentials for this address yet.</p>}
      <div className="cards">
        {list?.map((c) => {
          const revoked = Number(c.revokedAt) > 0
          return (
            <div key={c.id} className={`cred ${revoked ? 'rv' : 'ok'}`}>
              <span className="tag">{revoked ? 'REVOKED' : 'VALID'}</span>
              <h3>{c.credType}</h3>
              <p><a href={`#/issuer?addr=${c.issuer}`}>{c.issuerName}</a></p>
              <p className="muted">Issued {new Date(Number(c.issuedAt) * 1000).toLocaleDateString()}</p>
              {revoked && <p className="muted">Reason: {c.revokeReason}</p>}
              <p className="mono muted">{shortHex(c.id, 10)}</p>
              <div className="row">
                <a className="btn ghost small" href={`#/verify?id=${c.id}`}>Open</a>
                <button className="small" onClick={() => copy(c.id)}>{copied === c.id ? 'Copied ✓' : 'Copy verify link'}</button>
                {(c.tx || txs[c.id]) && explorerTx(c.tx || txs[c.id]) && <a className="btn small" href={explorerTx(c.tx || txs[c.id])} target="_blank" rel="noreferrer">Tx ↗</a>}
                {!revoked && <a className="btn small" href={linkedinUrl({ ...c, certId: c.id })} target="_blank" rel="noreferrer">LinkedIn ↗</a>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
