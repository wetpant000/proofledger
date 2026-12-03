import { useEffect, useRef, useState } from 'react'
import { cfg, deployed, isLocal, connectWallet, explain, shortHex, explorerAddress } from './chain.js'
import { IconVerify, IconIssue, IconWallet, IconAdmin, IconKey, IconLink, IconHash } from './icons.jsx'
import Verify from './pages/Verify.jsx'
import Issue from './pages/Issue.jsx'
import Wallet from './pages/Wallet.jsx'
import Admin from './pages/Admin.jsx'
import WalletId from './pages/WalletId.jsx'
import Share from './pages/Share.jsx'
import Ledger from './pages/Ledger.jsx'
import IssuerProfile from './pages/IssuerProfile.jsx'

const PAGES = {
  verify: { label: 'Verify', Icon: IconVerify, tint: 'green', hint: 'anyone' },
  issue: { label: 'Issue', Icon: IconIssue, tint: 'yellow', hint: 'issuers' },
  wallet: { label: 'Student wallet', Icon: IconWallet, tint: 'blue', hint: 'students' },
  share: { label: 'Share selectively', Icon: IconHash, tint: 'blue', hint: 'holders' },
  id: { label: 'Get wallet ID', Icon: IconKey, tint: 'orange', hint: 'new users' },
  ledger: { label: 'Live ledger', Icon: IconLink, tint: 'green', hint: 'everyone' },
  issuer: { label: 'Issuer profile', Icon: IconAdmin, tint: 'pink', hint: '', hidden: true },
  admin: { label: 'Admin', Icon: IconAdmin, tint: 'pink', hint: 'registry' },
}

function useRoute() {
  const read = () => {
    const [p, q] = window.location.hash.replace(/^#\/?/, '').split('?')
    return { page: PAGES[p] ? p : 'verify', params: new URLSearchParams(q || '') }
  }
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const on = () => setRoute(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

export default function App() {
  const { page, params } = useRoute()
  const [wallet, setWallet] = useState(null)
  const [devIndex, setDevIndex] = useState(1)
  const [err, setErr] = useState('')

  const connect = async (i = devIndex) => {
    setErr('')
    try {
      setWallet(await connectWallet(i))
    } catch (e) {
      setErr(explain(e))
    }
  }
  useEffect(() => {
    if (isLocal) connect(devIndex)
  }, [devIndex])

  // Pelagus: follow account switches, so the page never signs as an account Pelagus no longer has selected
  const connected = useRef(false)
  connected.current = !!wallet
  useEffect(() => {
    if (isLocal || !window.pelagus?.on) return
    const onAccounts = (accs) => {
      if (!accs || !accs.length) setWallet(null)
      else if (connected.current) connect()
    }
    window.pelagus.on('accountsChanged', onAccounts)
    return () => window.pelagus.removeListener?.('accountsChanged', onAccounts)
  }, [])

  return (
    <div className="shell">
      <aside className="side">
        <a className="brand" href="#/verify">
          <span className="mark" aria-hidden="true"><i /><i /><i /><i /></span>
          PROOFLEDGER
        </a>
        <p className="side-label">PAGES</p>
        <nav>
          {Object.entries(PAGES).filter(([, p]) => !p.hidden).map(([k, { label, Icon, tint, hint }]) => (
            <a key={k} href={`#/${k}`} className={page === k ? 'on' : ''}>
              <span className={`tile ${tint}`}><Icon size={16} /></span>
              <span className="nav-text">{label}</span>
              <span className="nav-hint">{hint}</span>
            </a>
          ))}
        </nav>
        <div className="side-foot">
          <p className="side-label">ACTING AS</p>
          {deployed && isLocal && (
            <select value={devIndex} onChange={(e) => setDevIndex(Number(e.target.value))} title="Demo account (local chain only)">
              {cfg.devAccounts.map((a, i) => (
                <option key={a.address} value={i}>{a.label}</option>
              ))}
            </select>
          )}
          {deployed && !isLocal &&
            (wallet ? (
              <p className="mono acct">{shortHex(wallet.address)}</p>
            ) : (
              <button className="btn yellow" onClick={() => connect()}>Connect Pelagus</button>
            ))}
          {!deployed && <p className="muted">Not deployed</p>}
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <span className="crumb">{PAGES[page].label.toUpperCase()}</span>
          <span className="sep" />
          <span className="kbd-hint">
            <kbd>PDF</kbd> drop to verify
          </span>
          <span className="kbd-hint">
            <kbd>QR</kbd> scan or upload
          </span>
          <span className="grow" />
          {deployed && (
            <a className="pill mono" href={explorerAddress(cfg.address) || undefined} target="_blank" rel="noreferrer">
              CONTRACT {shortHex(cfg.address)}
            </a>
          )}
          {deployed && <span className="pill green mono"><b className="dot" /> {isLocal ? 'LOCAL CHAIN' : 'QUAI ORCHARD'}</span>}
        </header>

        <main className="content">
          {err && <p className="banner bad">{err}</p>}
          {!deployed ? (
            <div className="card">
              <h2 className="h-sec">NOT DEPLOYED YET</h2>
              <p>Run <code>npm run chain</code> and <code>npm run deploy:local</code> (or deploy to Orchard), then reload.</p>
            </div>
          ) : page === 'verify' ? (
            <Verify initialId={params.get('id')} initialProof={params.get('proof')} />
          ) : page === 'issue' ? (
            <Issue wallet={wallet} />
          ) : page === 'wallet' ? (
            <Wallet wallet={wallet} />
          ) : page === 'id' ? (
            <WalletId />
          ) : page === 'share' ? (
            <Share />
          ) : page === 'ledger' ? (
            <Ledger />
          ) : page === 'issuer' ? (
            <IssuerProfile addr={params.get('addr')} />
          ) : (
            <Admin wallet={wallet} />
          )}
          <footer className="foot mono">ONLY FINGERPRINTS (HASHES) ARE STORED ON-CHAIN · NO PERSONAL DATA</footer>
        </main>
      </div>
    </div>
  )
}
