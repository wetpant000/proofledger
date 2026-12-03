import { useEffect, useState } from 'react'
import { reader, certsOfIssuerAll, txIndex, explorerAddress, explorerTx, shortHex, isAddress, explain, did } from '../chain.js'
import { BarChart } from './Ledger.jsx'

/** Public profile of one institution: who they are, since when, and everything they issued. */
export default function IssuerProfile({ addr }) {
  const [info, setInfo] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    setInfo(null)
    setErr('')
    if (!isAddress(addr || '')) return setErr('No issuer address in the link.')
    ;(async () => {
      const [i, certs, reg] = await Promise.all([reader.getIssuer(addr), certsOfIssuerAll(addr), txIndex('IssuerRegistered', addr)])
      setInfo({ ...i.toObject(), certs, regTx: Object.values(reg)[0] })
    })().catch((e) => setErr(explain(e)))
  }, [addr])

  if (err) return <p className="banner bad">{err}</p>
  if (!info) return <p className="mono muted">READING THE LEDGER…</p>
  if (!Number(info.registeredAt)) return <div className="card"><p>{shortHex(addr)} is not a registered issuer.</p></div>

  const byType = {}
  for (const c of info.certs) byType[c.credType] = (byType[c.credType] || 0) + 1
  const revoked = info.certs.filter((c) => c.revokedAt).length
  const merkle = info.certs.filter((c) => c.mode === 'merkle').length
  return (
    <div className="stack">
      <section className="hero">
        <p className="eyebrow mono">
          <b className="dot" /> {info.active ? 'APPROVED ISSUER' : 'SUSPENDED ISSUER'}
        </p>
        <h1>{info.name}</h1>
        <div className="row">
          <span className="mono muted">{did(addr)}</span>
          {explorerAddress(addr) && <a className="btn small" href={explorerAddress(addr)} target="_blank" rel="noreferrer">Address on Quaiscan ↗</a>}
          {info.regTx && explorerTx(info.regTx) && <a className="btn small" href={explorerTx(info.regTx)} target="_blank" rel="noreferrer">Approval transaction ↗</a>}
        </div>
      </section>

      <div className="kpis">
        <div className="kpi"><span className="mono k">APPROVED SINCE</span><span className="mono v sm">{new Date(Number(info.registeredAt) * 1000).toLocaleDateString()}</span></div>
        <div className="kpi"><span className="mono k">CERTIFICATES</span><span className="mono v">{info.certs.length}</span></div>
        <div className="kpi"><span className="mono k">IN MERKLE BATCHES</span><span className="mono v">{merkle}</span></div>
        <div className="kpi"><span className="mono k">REVOKED</span><span className="mono v">{revoked}</span></div>
      </div>

      <div className="grid2">
        <BarChart title="Certificates by credential type" rows={Object.entries(byType).sort((a, b) => b[1] - a[1])} />
        <div className="card">
          <h3 className="h-card">LATEST CERTIFICATES</h3>
          <table>
            <thead><tr><th>Certificate</th><th>Type</th><th>Issued</th><th>Status</th></tr></thead>
            <tbody>
              {info.certs.slice(0, 10).map((c) => (
                <tr key={c.id}>
                  <td className="mono"><a href={`#/verify?id=${c.id}`}>{shortHex(c.id)}</a></td>
                  <td>{c.credType}</td>
                  <td>{new Date(c.issuedAt * 1000).toLocaleDateString()}</td>
                  <td>{c.revokedAt ? 'Revoked' : 'Valid'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
