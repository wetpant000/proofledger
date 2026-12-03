import { useEffect, useState } from 'react'
import { reader, isAddress, explain, shortHex, did, explorerAddress, explorerTx, txIndex } from '../chain.js'
import { verifyUrl } from '../certificate.js'

export default function Wallet({ wallet }) {
  const [addr, setAddr] = useState(wallet?.address || '')
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState('')
  const [txs, setTxs] = useState({})

  useEffect(() => {
    if (wallet?.address) setAddr(wallet.address)
  }, [wallet?.address])

  useEffect(() => {
    setList(null)
    setErr('')
    if (!isAddress(addr)) return
    ;(async () => {
      const ids = await reader.certsOfStudent(addr)
      const names = {}
      const certs = await Promise.all(
        ids.map(async (id) => {
          const c = (await reader.getCertificate(id)).toObject()
          names[c.issuer] ??= (await reader.getIssuer(c.issuer)).name
          return { id, ...c, issuerName: names[c.issuer] }
        })
      )
      setList(certs.reverse())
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
        <p className="muted">Every credential issued to this identity. Share a verify link with any employer.</p>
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
        {!isAddress(addr) && <p className="muted">No address yet? Create one on the <a href="#/id">Get wallet ID</a> page.</p>}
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
              <p>{c.issuerName}</p>
              <p className="muted">Issued {new Date(Number(c.issuedAt) * 1000).toLocaleDateString()}</p>
              {revoked && <p className="muted">Reason: {c.revokeReason}</p>}
              <p className="mono muted">{shortHex(c.id, 10)}</p>
              <div className="row">
                <a className="btn ghost small" href={`#/verify?id=${c.id}`}>Open</a>
                <button className="small" onClick={() => copy(c.id)}>{copied === c.id ? 'Copied ✓' : 'Copy verify link'}</button>
                {txs[c.id] && explorerTx(txs[c.id]) && <a className="btn small" href={explorerTx(txs[c.id])} target="_blank" rel="noreferrer">Tx ↗</a>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
