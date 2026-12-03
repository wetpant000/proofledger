import { useEffect, useState } from 'react'
import { reader, writer, isAddress, explain, shortHex, sameAddr, explorerAddress, explorerTx, txIndex } from '../chain.js'

export default function Admin({ wallet }) {
  const [owner, setOwner] = useState(null)
  const [issuers, setIssuers] = useState([])
  const [addr, setAddr] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [n, setN] = useState(0)
  const [regTx, setRegTx] = useState({})

  useEffect(() => {
    ;(async () => {
      setOwner(await reader.owner())
      const list = await reader.getIssuers()
      setIssuers(await Promise.all(list.map(async (a) => ({ address: a, ...(await reader.getIssuer(a)).toObject() }))))
      setRegTx(await txIndex('IssuerRegistered'))
    })().catch((e) => setErr(explain(e)))
  }, [n])

  const isAdmin = sameAddr(wallet?.address, owner)
  const act = async (fn) => {
    setErr('')
    setBusy(true)
    try {
      const tx = await fn(writer(wallet.signer))
      await tx.wait()
      setN((x) => x + 1)
      return true
    } catch (e) {
      setErr(explain(e))
    } finally {
      setBusy(false)
    }
  }

  const register = async (e) => {
    e.preventDefault()
    if (!isAddress(addr)) return setErr('Enter a valid address.')
    if (!name.trim()) return setErr('Enter the institution’s name.')
    if (await act((c) => c.registerIssuer(addr, name.trim()))) {
      setAddr('')
      setName('')
    }
  }

  return (
    <div className="stack">
      <section className="hero">
        <h1>Issuer registry</h1>
        <p className="muted">
          Only approved institutions can issue. The admin ({owner ? shortHex(owner) : '…'}) plays the accreditation body. An institution without an address can create one on the <a href="#/id">Get wallet ID</a> page.
        </p>
      </section>
      {isAdmin ? (
        <form className="card form" onSubmit={register}>
          <div className="grid2">
            <label className="lbl"><span>Issuer wallet address</span><input value={addr} onChange={(e) => setAddr(e.target.value.trim())} placeholder="0x…" /></label>
            <label className="lbl"><span>Institution name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Anna University" /></label>
          </div>
          <button disabled={busy}>{busy ? 'Working…' : 'Approve issuer'}</button>
        </form>
      ) : (
        <div className="card"><p className="muted">Connect the admin wallet to approve or suspend issuers.</p></div>
      )}
      {err && <p className="banner bad">{err}</p>}
      <div className="card">
        <table>
          <thead><tr><th>Institution</th><th>Address</th><th>Since</th><th>Status</th><th>Approval tx</th><th /></tr></thead>
          <tbody>
            {issuers.map((i) => (
              <tr key={i.address}>
                <td><a href={`#/issuer?addr=${i.address}`}>{i.name}</a></td>
                <td className="mono">{explorerAddress(i.address) ? <a href={explorerAddress(i.address)} target="_blank" rel="noreferrer">{shortHex(i.address)} ↗</a> : shortHex(i.address)}</td>
                <td>{new Date(Number(i.registeredAt) * 1000).toLocaleDateString()}</td>
                <td>{i.active ? 'Active' : 'Suspended'}</td>
                <td>{regTx[i.address] && explorerTx(regTx[i.address]) ? <a className="ext" href={explorerTx(regTx[i.address])} target="_blank" rel="noreferrer">{shortHex(regTx[i.address])} ↗</a> : '—'}</td>
                <td>
                  {isAdmin && (
                    <button className="ghost small" disabled={busy} onClick={() => act((c) => c.setIssuerActive(i.address, !i.active))}>
                      {i.active ? 'Suspend' : 'Re-activate'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
