// Chain access for both targets:
//  - "orchard": Quai Orchard via quais.js, signing with the Pelagus wallet
//  - "local":   a Hardhat node via ethers.js, signing with Hardhat's public dev keys
// (quais speaks Quai's own RPC and transaction format, so it cannot talk to a Hardhat node.)
import * as quais from 'quais'
import * as ethers from 'ethers'
import dep from './deployment.json'

export const cfg = dep
export const deployed = !!dep.address
export const isLocal = dep.network === 'local'
const L = isLocal ? ethers : quais

export const readProvider = !deployed
  ? null
  : isLocal
    ? new ethers.JsonRpcProvider(dep.rpc)
    : new quais.JsonRpcProvider(dep.rpc, undefined, { usePathing: true })

export const reader = deployed ? new L.Contract(dep.address, dep.abi, readProvider) : null
const iface = deployed ? new L.Interface(dep.abi) : null

export const ZERO32 = '0x' + '0'.repeat(64)
export const isAddress = (a) => L.isAddress(a)
export const shortHex = (h, n = 6) => (h ? `${h.slice(0, n + 2)}…${h.slice(-4)}` : '')
export const did = (addr) => `did:${isLocal ? 'ethr:31337' : 'quai'}:${addr}`
export const newCertId = () => L.hexlify(L.randomBytes(32))
export const hashBytes = (bytes) => L.keccak256(bytes)
export const sameAddr = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase()
export const explorerAddress = (a) => (dep.explorer ? `${dep.explorer}/address/${a}` : null)
export const explorerTx = (h) => (dep.explorer ? `${dep.explorer}/tx/${h}` : null)

// ── transactions behind on-chain records (from the contract's events) ──
const fromBlock = dep.deployBlock ?? 0
/** Map of the first indexed argument → transaction hash, for one event, filtered by indexed args. */
export async function txIndex(event, ...args) {
  const logs = await reader.queryFilter(reader.filters[event](...args), fromBlock, 'latest')
  return Object.fromEntries(logs.map((l) => [String(l.args[0]), l.transactionHash]))
}
export const issueTxOf = async (certId) => (await txIndex('CertificateIssued', certId))[certId] || null
export const revokeTxOf = async (certId) => (await txIndex('CertificateRevoked', certId))[certId] || null

// ── new wallets for students and institutions (created in the browser, never sent anywhere) ──
export function newWallet() {
  if (isLocal) return ethers.Wallet.createRandom()
  for (;;) {
    const w = new quais.Wallet(quais.hexlify(quais.randomBytes(32)))
    if (quais.getZoneForAddress(w.address) === quais.Zone.Cyprus1 && quais.isQuaiAddress(w.address)) return w
  }
}

// ── the exact digests the contract checks ──
const coder = L.AbiCoder.defaultAbiCoder()
export const certDigest = (c) =>
  L.keccak256(coder.encode(['bytes32', 'bytes32', 'address', 'bytes32'], [c.certId, c.docHash, c.student, L.id(c.credType)]))
export const batchHash = (digests) =>
  L.keccak256(coder.encode(['uint256', 'address', 'bytes32[]'], [BigInt(dep.chainId), dep.address, digests]))

// ── wallets ──
export async function connectWallet(devIndex) {
  if (isLocal) {
    const acct = dep.devAccounts[devIndex ?? 0]
    const signer = new ethers.Wallet(acct.pk, readProvider)
    return { signer, address: signer.address, label: acct.label }
  }
  if (!window.pelagus) throw new Error('Pelagus wallet not found. Install it from pelaguswallet.io, switch to Orchard, then reload.')
  const provider = new quais.BrowserProvider(window.pelagus)
  await provider.send('quai_requestAccounts', [])
  const signer = await provider.getSigner()
  const address = await signer.getAddress()
  const net = await provider.getNetwork()
  if (Number(net.chainId) !== dep.chainId) throw new Error(`Pelagus is on chain ${net.chainId}; switch it to Orchard (${dep.chainId}).`)
  if (quais.getZoneForAddress(address) !== quais.Zone.Cyprus1) throw new Error('Use a Cyprus-1 address in Pelagus.')
  return { signer, address, label: shortHex(address) }
}

export const writer = (signer) => new L.Contract(dep.address, dep.abi, signer)

/** Before signing: make sure Pelagus still has the connected account selected and authorised for this site. */
async function freshSigner(signer) {
  if (isLocal) return signer
  const expected = await signer.getAddress()
  const provider = new quais.BrowserProvider(window.pelagus)
  const accounts = await provider.send('quai_requestAccounts', []) // re-asks for permission if it was lost
  const active = accounts?.[0]
  if (!sameAddr(active, expected))
    throw new Error(
      `Pelagus is set to account ${shortHex(active)}, but this page is connected as ${shortHex(expected)}. ` +
        `Switch Pelagus back to ${shortHex(expected)}, or click Connect Pelagus to act as the new account.`
    )
  return provider.getSigner(expected)
}

/** Signs and registers certificates in ONE transaction. items: [{certId, docHash, student, credType}] */
export async function issueBatch(signer, items, onStage = () => {}) {
  signer = await freshSigner(signer)
  const digests = items.map(certDigest)
  onStage('Sign the batch fingerprint in your wallet…')
  const signature = await signer.signMessage(L.getBytes(batchHash(digests)))
  const c = writer(signer)
  const args = [items.map((i) => [i.certId, i.docHash, i.student, i.credType]), signature]
  onStage('Checking with the contract…')
  const from = await signer.getAddress()
  await reader.issue.staticCall(...args, { from })
  // estimate gas ourselves (with headroom) so the wallet doesn't have to
  const gasLimit = ((await reader.issue.estimateGas(...args, { from })) * 13n) / 10n
  onStage('Confirm the transaction in your wallet…')
  const tx = await c.issue(...args, { gasLimit })
  onStage('Waiting for the block…')
  await tx.wait()
  return tx.hash
}

export async function revokeCert(signer, certId, reason) {
  signer = await freshSigner(signer)
  const c = writer(signer)
  const from = await signer.getAddress()
  await reader.revoke.staticCall(certId, reason, { from })
  const gasLimit = ((await reader.revoke.estimateGas(certId, reason, { from })) * 13n) / 10n
  const tx = await c.revoke(certId, reason, { gasLimit })
  await tx.wait()
  return tx.hash
}

/** Full verification of a certificate id: on-chain record, issuer registry and the batch signature. */
export async function verifyById(certId) {
  const c = await reader.getCertificate(certId)
  if (Number(c.issuedAt) === 0) return { status: 'NOT_FOUND', certId }
  const issuer = await reader.getIssuer(c.issuer)
  const batch = await reader.getBatch(c.batchId)
  const members = await Promise.all(batch.certIds.map((id) => (id === certId ? c : reader.getCertificate(id))))
  const digests = members.map((m, i) =>
    certDigest({ certId: batch.certIds[i], docHash: m.docHash, student: m.student, credType: m.credType })
  )
  let recovered = null
  try {
    recovered = L.verifyMessage(L.getBytes(batchHash(digests)), batch.signature)
  } catch {}
  return {
    status: Number(c.revokedAt) > 0 ? 'REVOKED' : 'VALID',
    certId,
    docHash: c.docHash,
    issuer: c.issuer,
    issuerName: issuer.name,
    issuerActive: issuer.active,
    student: c.student,
    credType: c.credType,
    issuedAt: Number(c.issuedAt),
    revokedAt: Number(c.revokedAt),
    revokeReason: c.revokeReason,
    batchId: Number(c.batchId),
    batchSize: batch.certIds.length,
    signatureOk: sameAddr(recovered, c.issuer),
    recovered,
  }
}

export async function verifyByHash(docHash) {
  const id = await reader.certIdByHash(docHash)
  if (id === ZERO32) return { status: 'NOT_FOUND', docHash }
  const r = await verifyById(id)
  return { ...r, fileHash: docHash, fileMatches: r.docHash === docHash }
}

/** Turns a contract revert into a readable message. */
export function explain(e) {
  const data = e?.data || e?.info?.error?.data || e?.error?.data
  let name = e?.revert?.name
  if (!name && typeof data === 'string' && data.length >= 10) {
    try {
      name = iface.parseError(data)?.name
    } catch {}
  }
  const friendly = {
    NotActiveIssuer: 'This wallet is not an approved, active issuer.',
    BadSignature: 'The signature does not match the sending wallet.',
    HashTaken: 'This exact file is already registered.',
    CertIdTaken: 'This certificate id is already used.',
    NotCertificateIssuer: 'Only the original issuer can revoke this certificate.',
    AlreadyRevoked: 'This certificate is already revoked.',
    EmptyReason: 'Give a reason for revoking.',
    OwnableUnauthorizedAccount: 'Only the admin can do this.',
    AlreadyIssuer: 'That address is already registered as an issuer.',
    BadBatchSize: 'A batch must hold between 1 and 50 certificates.',
    ZeroValue: 'A required value is missing.',
    EmptyName: 'The issuer needs a name.',
  }
  if (name) return friendly[name] || name
  // the wallet's own message hides under the library's wrapper ("could not coalesce error")
  const inner = e?.error?.message || e?.info?.error?.message || e?.error?.data?.message
  const all = `${e?.message || ''} ${inner || ''}`
  if (e?.code === 'ACTION_REJECTED' || /reject|denied|cancel|closed/i.test(all)) return 'You cancelled or closed the wallet popup.'
  if (/not been authori[sz]ed|unauthori[sz]ed/i.test(all))
    return 'Pelagus has not authorised this site for the selected account. Open Pelagus, select your issuer account, then click Connect Pelagus again.'
  if (/insufficient funds/i.test(all)) return 'The issuer wallet does not have enough QUAI for the fee.'
  if (/nonce/i.test(all)) return 'Wallet nonce out of sync: wait for pending transactions, or reset the account in Pelagus, then retry.'
  if (inner) return `Wallet error: ${inner}${e?.payload?.method ? ` (during ${e.payload.method})` : ''}`
  return e?.shortMessage || e?.reason || e?.message || String(e)
}
