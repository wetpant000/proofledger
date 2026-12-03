import { useEffect, useState } from 'react'
import { ledgerActivity, blockTime, explorerTx, shortHex, explain, isLocal } from '../chain.js'

const KIND = {
  issuer: ['APPROVED', 'pink'],
  issued: ['ISSUED', 'green'],
  batch: ['MERKLE BATCH', 'blue'],
  revoked: ['REVOKED', 'orange'],
}
const REFRESH_MS = 20000

/** Live view of everything on the ledger: totals, certificates by type, and a feed of transactions. */
export default function Ledger() {
  const [data, setData] = useState(null)
  const [times, setTimes] = useState({})
  const [err, setErr] = useState('')
  const [updated, setUpdated] = useState(null)

  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const d = await ledgerActivity()
        if (!alive) return
        setData(d)
        setUpdated(new Date())
        setErr('')
        const blocks = [...new Set(d.events.slice(0, 40).map((e) => e.block))]
        const pairs = await Promise.all(blocks.map(async (b) => [b, await blockTime(b)]))
        if (alive) setTimes((t) => ({ ...t, ...Object.fromEntries(pairs) }))
      } catch (e) {
        if (alive) setErr(explain(e))
      }
    }
    load()
    const id = setInterval(load, REFRESH_MS)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])

  const s = data?.stats
  const name = (a) => data?.issuerName[a] || shortHex(a)
  return (
    <div className="stack">
      <section className="hero">
        <p className="eyebrow mono"><b className="dot pulse" /> LIVE · REFRESHES EVERY 20 S{updated ? ` · UPDATED ${updated.toLocaleTimeString()}` : ''}</p>
        <h1>The ledger, live</h1>
        <p className="muted">Every approval, certificate, Merkle batch and revocation on {isLocal ? 'the local chain' : 'Quai Orchard'}, read straight from the contract.</p>
      </section>
      {err && <p className="banner bad">{err}</p>}
      {!data && !err && <p className="mono muted">READING THE LEDGER…</p>}

      {s && (
        <>
          <div className="kpis">
            <Kpi k="CERTIFICATES" v={s.certificates} />
            <Kpi k="IN MERKLE BATCHES" v={s.merkleCertificates} sub={`${s.merkleBatches} batch${s.merkleBatches === 1 ? '' : 'es'}`} />
            <Kpi k="REVOKED" v={s.revoked} />
            <Kpi k="APPROVED ISSUERS" v={s.issuers} />
          </div>

          <div className="grid2">
            <BarChart title="Certificates by credential type" rows={Object.entries(s.byType).sort((a, b) => b[1] - a[1])} />
            <BarChart
              title="Certificates by issuer"
              rows={Object.entries(s.byIssuer).sort((a, b) => b[1] - a[1]).map(([a, n]) => [name(a), n, `#/issuer?addr=${a}`])}
            />
          </div>

          <div className="card">
            <h3 className="h-card">ACTIVITY</h3>
            <table>
              <thead><tr><th>When</th><th>Event</th><th>Details</th><th>Issuer</th><th>Transaction</th></tr></thead>
              <tbody>
                {data.events.slice(0, 40).map((e, i) => (
                  <tr key={e.tx + i}>
                    <td>{times[e.block] ? new Date(times[e.block] * 1000).toLocaleString() : `block ${e.block}`}</td>
                    <td><span className={`evt ${KIND[e.kind][1]}`}>{KIND[e.kind][0]}</span></td>
                    <td>
                      {e.kind === 'issuer' && e.name}
                      {e.kind === 'issued' && <a href={`#/verify?id=${e.certId}`}>{e.credType} · {shortHex(e.certId)}</a>}
                      {e.kind === 'batch' && `${e.count} certificate${e.count === 1 ? '' : 's'} under root ${shortHex(e.root)}`}
                      {e.kind === 'revoked' && <a href={`#/verify?id=${e.certId}`}>{e.credType} · {e.reason}</a>}
                    </td>
                    <td><a href={`#/issuer?addr=${e.issuer}`}>{name(e.issuer)}</a></td>
                    <td>{explorerTx(e.tx) ? <a className="mono ext" href={explorerTx(e.tx)} target="_blank" rel="noreferrer">{shortHex(e.tx)} ↗</a> : <span className="mono">{shortHex(e.tx)}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.events.length > 40 && <p className="muted">Showing the latest 40 of {data.events.length} events.</p>}
          </div>
        </>
      )}
    </div>
  )
}

const Kpi = ({ k, v, sub }) => (
  <div className="kpi">
    <span className="mono k">{k}</span>
    <span className="mono v">{v}</span>
    {sub && <span className="muted">{sub}</span>}
  </div>
)

/** Horizontal bars: one series, one hue, value at the bar end, hover tooltip, and a table view. */
export function BarChart({ title, rows }) {
  const [hover, setHover] = useState(null)
  const [asTable, setAsTable] = useState(false)
  const max = Math.max(1, ...rows.map((r) => r[1]))
  const total = rows.reduce((n, r) => n + r[1], 0)
  return (
    <div className="card chart">
      <div className="row between">
        <h3 className="h-card">{title.toUpperCase()}</h3>
        <button className="ghost small" onClick={() => setAsTable((x) => !x)}>{asTable ? 'Chart' : 'Table'}</button>
      </div>
      {!rows.length && <p className="muted">Nothing yet.</p>}
      {asTable ? (
        <table>
          <thead><tr><th>{title.split(' by ')[1]}</th><th>Certificates</th><th>Share</th></tr></thead>
          <tbody>{rows.map(([label, n]) => <tr key={label}><td>{label}</td><td>{n}</td><td>{Math.round((n / total) * 100)}%</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="bars" role="img" aria-label={`${title}: ${rows.map(([l, n]) => `${l} ${n}`).join(', ')}`}>
          {rows.map(([label, n, href]) => (
            <div key={label} className="bar-row" onMouseEnter={() => setHover(label)} onMouseLeave={() => setHover(null)}>
              <span className="bar-label">{href ? <a href={href}>{label}</a> : label}</span>
              <span className="bar-track">
                <span className="bar-fill" style={{ width: `${(n / max) * 100}%` }} />
                <span className="bar-val mono">{n}</span>
                {hover === label && (
                  <span className="tip">
                    <b>{label}</b>: {n} certificate{n === 1 ? '' : 's'} ({Math.round((n / total) * 100)}% of {total})
                  </span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
