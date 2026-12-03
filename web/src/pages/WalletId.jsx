import { useState } from 'react'
import QRCode from 'qrcode'
import { newWallet, did, explorerAddress, isLocal, cfg, shortHex } from '../chain.js'
import { buildIdCard } from '../idcard.js'
import { download } from '../certificate.js'

/** Like an Aadhaar number for credentials: every student and institution gets one public address. */
export default function WalletId() {
  const [name, setName] = useState('')
  const [role, setRole] = useState('Student')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [made, setMade] = useState(null)
  const [reveal, setReveal] = useState(false)

  const create = async (e) => {
    e.preventDefault()
    setErr('')
    if (!name.trim()) return setErr('Enter a name.')
    if (pw.length < 8) return setErr('Choose a backup password of at least 8 characters.')
    if (pw !== pw2) return setErr('The two passwords do not match.')
    try {
      setBusy('Creating the wallet…')
      const w = newWallet()
      setBusy('Encrypting the backup (takes a few seconds)…')
      const backup = await w.encrypt(pw)
      const card = await buildIdCard({
        name: name.trim(),
        role,
        address: w.address,
        did: did(w.address),
        network: isLocal ? 'Local test chain' : 'Quai Orchard testnet',
        explorerUrl: explorerAddress(w.address),
      })
      const qr = await QRCode.toDataURL(w.address, { margin: 2, width: 220 })
      setMade({ address: w.address, privateKey: w.privateKey, backup, card, qr, name: name.trim() })
      setReveal(false)
      setPw('')
      setPw2('')
    } catch (e) {
      setErr(e.message || String(e))
    } finally {
      setBusy('')
    }
  }

  const slug = made?.name.replace(/[^A-Za-z0-9]+/g, '_')
  return (
    <div className="stack">
      <section className="hero">
        <h1>Get a wallet ID</h1>
        <p className="muted">
          Like an Aadhaar number for credentials: every student and every institution has one public address. Certificates are issued to it, and
          anyone can look it up on {isLocal ? 'the chain' : 'Quaiscan'}.
        </p>
      </section>

      <div className="grid2">
        <form className="card form" onSubmit={create}>
          <h3 className="h-card">CREATE A NEW WALLET</h3>
          <label className="lbl"><span>Full name *</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Priya S" /></label>
          <label className="lbl">
            <span>Role</span>
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option>Student</option>
              <option>Institution</option>
              <option>Employee</option>
            </select>
          </label>
          <label className="lbl"><span>Backup password * (min 8)</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <label className="lbl"><span>Repeat password *</span><input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
          <button disabled={!!busy}>{busy || 'Create wallet ID'}</button>
          <p className="muted">
            Created in this browser only: nothing is sent to any server. {!isLocal && 'The address is in the Cyprus-1 zone, as Quai requires.'}
          </p>
          {err && <p className="banner bad">{err}</p>}
        </form>

        <div className="card">
          <h3 className="h-card">OR USE PELAGUS (RECOMMENDED FOR INSTITUTIONS)</h3>
          <ol className="steps-list">
            <li>Install Pelagus from pelaguswallet.io and create a wallet</li>
            <li>Switch the network to <b>Orchard</b></li>
            <li>Use an account in <b>Cyprus-1</b>: its address starts with <code>0x00</code></li>
            <li>Copy the address and give it to your institution (students) or to the ProofLedger admin (institutions)</li>
          </ol>
          <p className="muted">
            Institutions sign certificates, so they should keep their key in Pelagus or a hardware wallet, never in a downloaded file.
          </p>
        </div>
      </div>

      {made && (
        <div className="card">
          <span className="tag mono" style={{ background: 'var(--green)' }}>WALLET CREATED</span>
          <div className="idrow">
            <img src={made.qr} alt="QR code of the public address" width="150" height="150" />
            <div className="stack" style={{ gap: 8 }}>
              <span className="mono muted">PUBLIC ADDRESS · share this</span>
              <span className="mono strong">{made.address}</span>
              <span className="mono muted">{did(made.address)}</span>
              <div className="row">
                <button className="small" onClick={() => navigator.clipboard.writeText(made.address)}>Copy address</button>
                {explorerAddress(made.address) && (
                  <a className="btn small" href={explorerAddress(made.address)} target="_blank" rel="noreferrer">View on Quaiscan ↗</a>
                )}
              </div>
            </div>
          </div>
          <div className="row">
            <button className="btn ink" onClick={() => download(made.card, `${slug}_wallet_id.pdf`)}>Download ID card (PDF)</button>
            <button className="btn yellow" onClick={() => download(new TextEncoder().encode(made.backup), `${slug}_wallet_backup.json`, 'application/json')}>
              Download encrypted backup
            </button>
          </div>
          <p className="note">
            Keep the backup file and its password safe: together they restore this wallet. Lose both and the address can still receive certificates,
            but you can no longer sign with it.
          </p>
          <div className="row">
            <button className="ghost small" onClick={() => setReveal((r) => !r)}>{reveal ? 'Hide private key' : 'Show private key (to import into a wallet app)'}</button>
          </div>
          {reveal && (
            <p className="banner bad mono" style={{ wordBreak: 'break-all' }}>
              {made.privateKey} · anyone with this key controls the wallet. Never share it or send it to anyone.
            </p>
          )}
        </div>
      )}
      {!made && isLocal && (
        <p className="muted">Local chain: demo accounts such as {shortHex(cfg.devAccounts[2]?.address)} already exist in the “Acting as” list.</p>
      )}
    </div>
  )
}
