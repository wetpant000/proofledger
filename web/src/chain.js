// Chain access for both targets:
//  - "orchard": Quai Orchard via quais.js, signing with the Pelagus wallet
//  - "local":   a Hardhat node via ethers.js, signing with Hardhat's public dev keys
// (quais speaks Quai's own RPC and transaction format, so it cannot talk to a Hardhat node.)
import * as quais from 'quais'
import * as ethers from 'ethers'
import dep from './deployment.json'
import { rootOf, proofOf, foldProof } from './merkle.js'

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
// Public Quai nodes return logs for at most 10,000 blocks per request, so long ranges are read in chunks.
const LOG_SPAN = 10000
// At most 2 log requests in flight across the whole app: the public node rate-limits bursts
// (the browser then reports a CORS failure), so requests queue here and a failed one is retried.
let inFlight = 0
const waiting = []
async function limited(fn) {
  if (inFlight >= 2) await new Promise((go) => waiting.push(go))
  inFlight++
  try {
    for (let attempt = 0; ; attempt++) {
      try { return await fn() } catch (e) {
        if (attempt >= 3) throw e
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)))
      }
    }
  } finally {
    inFlight--
    waiting.shift()?.()
  }
}
async function eventLogs(filter) {
  if (isLocal) return reader.queryFilter(filter, fromBlock, 'latest')
  const head = await readProvider.getBlockNumber(quais.Shard.Cyprus1)
  const ranges = []
  for (let a = fromBlock; a <= head; a += LOG_SPAN) ranges.push([a, Math.min(a + LOG_SPAN - 1, head)])
  return (await Promise.all(ranges.map(([a, b]) => limited(() => reader.queryFilter(filter, a, b))))).flat()
}
/** Map of the first indexed argument → transaction hash, for one event, filtered by indexed args. */
export async function txIndex(event, ...args) {
  const logs = await eventLogs(reader.filters[event](...args))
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

/** Unlocks a wallet ID backup file (from "Get wallet ID") in memory, to act as that wallet without Pelagus. */
export async function unlockWalletFile(json, password) {
  const w = isLocal ? await ethers.Wallet.fromEncryptedJson(json, password) : await quais.Wallet.fromEncryptedJson(json, password)
  const signer = w.connect(readProvider)
  return { signer, address: signer.address, label: shortHex(signer.address), kind: 'file' }
}

/** Native balance of an address, as a number of QUAI (ETH on the local chain). */
export async function balanceOf(address) {
  const b = await readProvider.getBalance(address)
  return Number(isLocal ? ethers.formatEther(b) : quais.formatQuai(b))
}

/** Before signing: make sure Pelagus still has the connected account selected and authorised for this site. */
async function freshSigner(signer) {
  if (isLocal || signer.provider === readProvider) return signer // demo keys and unlocked wallet files sign directly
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

// ── Merkle-root batches ──
export const leafOf = (c) => L.keccak256(certDigest(c))
export const anchorHash = (root) => L.keccak256(coder.encode(['uint256', 'address', 'bytes32'], [BigInt(dep.chainId), dep.address, root]))
const asArg = (i) => [i.certId, i.docHash, i.student, i.credType]

/** Signs ONE Merkle root for the whole set and anchors it in one transaction. */
export async function anchorBatchTx(signer, items, onStage = () => {}) {
  signer = await freshSigner(signer)
  const root = rootOf(items.map(leafOf))
  onStage('Sign the Merkle root of the batch in your wallet…')
  const signature = await signer.signMessage(L.getBytes(anchorHash(root)))
  const args = [items.map(asArg), signature]
  onStage('Checking with the contract…')
  const from = await signer.getAddress()
  await reader.anchorBatch.staticCall(...args, { from })
  const gasLimit = ((await reader.anchorBatch.estimateGas(...args, { from })) * 13n) / 10n
  onStage('Confirm the transaction in your wallet…')
  const tx = await writer(signer).anchorBatch(...args, { gasLimit })
  onStage('Waiting for the block…')
  await tx.wait()
  return tx.hash
}

const anchoredItem = (log) => ({
  certId: log.args.certId,
  docHash: log.args.docHash,
  student: log.args.student,
  credType: log.args.credType,
  anchorId: Number(log.args.anchorId),
  index: Number(log.args.index),
  tx: log.transactionHash,
  block: log.blockNumber,
})
const anchoredLogs = async (...args) =>
  (await eventLogs(reader.filters.CertificateAnchored(...args))).map(anchoredItem)

const receipts = new Map()
/** All certificates of one Merkle batch, in tree order, read back from its transaction. */
export async function batchMembers(txHash) {
  if (!receipts.has(txHash)) receipts.set(txHash, readProvider.getTransactionReceipt(txHash))
  const rc = await receipts.get(txHash)
  return rc.logs
    .filter((l) => sameAddr(l.address, dep.address))
    .map((l) => {
      try {
        const p = iface.parseLog(l)
        return p?.name === 'CertificateAnchored' ? anchoredItem({ args: p.args, transactionHash: txHash, blockNumber: rc.blockNumber }) : null
      } catch {
        return null
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.index - b.index)
}

async function verifyAnchoredItem(item) {
  const [a, [revokedAt, revokeReason], members] = await Promise.all([reader.getAnchor(item.anchorId), reader.anchoredStatus(item.certId), batchMembers(item.tx)])
  const issuer = await reader.getIssuer(a.issuer)
  const leaves = members.map(leafOf)
  const proof = proofOf(leaves, item.index)
  let recovered = null
  try {
    recovered = L.verifyMessage(L.getBytes(anchorHash(a.root)), a.signature)
  } catch {}
  return {
    status: Number(revokedAt) > 0 ? 'REVOKED' : 'VALID',
    mode: 'merkle',
    certId: item.certId,
    docHash: item.docHash,
    issuer: a.issuer,
    issuerName: issuer.name,
    issuerActive: issuer.active,
    student: item.student,
    credType: item.credType,
    issuedAt: Number(a.anchoredAt),
    revokedAt: Number(revokedAt),
    revokeReason,
    anchorId: item.anchorId,
    batchSize: Number(a.count),
    root: a.root,
    proofLength: proof.length,
    proofOk: rootOf(leaves) === a.root && foldProof(leafOf(item), proof) === a.root,
    signatureOk: sameAddr(recovered, a.issuer),
    issueTx: item.tx,
    item,
  }
}

export async function revokeAnchoredTx(signer, item, reason) {
  signer = await freshSigner(signer)
  const members = await batchMembers(item.tx)
  const proof = proofOf(members.map(leafOf), item.index)
  const args = [item.anchorId, asArg(item), proof, reason]
  const from = await signer.getAddress()
  await reader.revokeAnchored.staticCall(...args, { from })
  const gasLimit = ((await reader.revokeAnchored.estimateGas(...args, { from })) * 13n) / 10n
  const tx = await writer(signer).revokeAnchored(...args, { gasLimit })
  await tx.wait()
  return tx.hash
}

// ── listings that merge stored and Merkle-anchored certificates ──
async function storedRow(id) {
  const c = (await reader.getCertificate(id)).toObject()
  return { id, mode: 'stored', credType: c.credType, student: c.student, issuer: c.issuer, issuedAt: Number(c.issuedAt), revokedAt: Number(c.revokedAt), revokeReason: c.revokeReason }
}
async function anchoredRow(item) {
  const [a, [revokedAt, revokeReason]] = await Promise.all([reader.getAnchor(item.anchorId), reader.anchoredStatus(item.certId)])
  return { id: item.certId, mode: 'merkle', credType: item.credType, student: item.student, issuer: a.issuer, issuedAt: Number(a.anchoredAt), revokedAt: Number(revokedAt), revokeReason, tx: item.tx, item }
}
const newestFirst = (rows) => rows.sort((a, b) => b.issuedAt - a.issuedAt)

export async function certsOfIssuerAll(issuer) {
  const stored = await Promise.all((await reader.certsOfIssuer(issuer)).map(storedRow))
  const batches = await eventLogs(reader.filters.BatchAnchored(null, issuer))
  const items = (await Promise.all(batches.map((b) => batchMembers(b.transactionHash)))).flat()
  return newestFirst([...stored, ...(await Promise.all(items.map(anchoredRow)))])
}

export async function certsOfStudentAll(student) {
  const stored = await Promise.all((await reader.certsOfStudent(student)).map(storedRow))
  const anchored = await Promise.all((await anchoredLogs(null, null, student)).map(anchoredRow))
  return newestFirst([...stored, ...anchored])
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
  if (Number(c.issuedAt) === 0) {
    const [anchored] = await anchoredLogs(certId)
    return anchored ? verifyAnchoredItem(anchored) : { status: 'NOT_FOUND', certId }
  }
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
    mode: 'stored',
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
  if (id === ZERO32) {
    const [anchored] = await anchoredLogs(null, docHash)
    if (!anchored) return { status: 'NOT_FOUND', docHash }
    return { ...(await verifyAnchoredItem(anchored)), fileHash: docHash, fileMatches: true }
  }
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
    BadProof: 'The Merkle proof does not match this batch.',
    UnknownAnchor: 'That Merkle batch does not exist.',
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
  if (/insufficient funds|base fee exceeds/i.test(all)) return 'This wallet does not have enough QUAI to pay the network fee. Send some QUAI to it from Pelagus, then try again.'
  if (/invalid password|incorrect password/i.test(all)) return 'Wrong password for this wallet file.'
  if (/nonce/i.test(all)) return 'Wallet nonce out of sync: wait for pending transactions, or reset the account in Pelagus, then retry.'
  if (inner) return `Wallet error: ${inner}${e?.payload?.method ? ` (during ${e.payload.method})` : ''}`
  return e?.shortMessage || e?.reason || e?.message || String(e)
}

// ── whole-ledger activity (for the live ledger page and issuer profiles) ──
const blockTimes = new Map()
export async function blockTime(n) {
  if (!blockTimes.has(n))
    blockTimes.set(
      n,
      (isLocal ? readProvider.getBlock(n) : readProvider.getBlock(quais.Shard.Cyprus1, n)).then((b) =>
        Number(b?.timestamp ?? b?.woHeader?.timestamp ?? b?.header?.timestamp ?? 0)
      )
    )
  return blockTimes.get(n)
}

const EVENTS = ['IssuerRegistered', 'CertificateIssued', 'CertificateAnchored', 'BatchAnchored', 'CertificateRevoked', 'AnchoredCertificateRevoked']

/** Every ProofLedger event since deployment, newest first, plus totals. */
export async function ledgerActivity() {
  const lists = await Promise.all(EVENTS.map((e) => eventLogs(reader.filters[e]())))
  const by = Object.fromEntries(EVENTS.map((e, i) => [e, lists[i]]))
  const issuerName = Object.fromEntries(by.IssuerRegistered.map((l) => [l.args.issuer, l.args.name]))
  const anchorIssuer = Object.fromEntries(by.BatchAnchored.map((l) => [Number(l.args.anchorId), l.args.issuer]))
  const storedTypes = Object.fromEntries(
    await Promise.all(by.CertificateIssued.map(async (l) => [l.args.certId, (await reader.getCertificate(l.args.certId)).credType]))
  )
  const typeOf = { ...storedTypes, ...Object.fromEntries(by.CertificateAnchored.map((l) => [l.args.certId, l.args.credType])) }
  const issuerOfCert = {
    ...Object.fromEntries(by.CertificateIssued.map((l) => [l.args.certId, l.args.issuer])),
    ...Object.fromEntries(by.CertificateAnchored.map((l) => [l.args.certId, anchorIssuer[Number(l.args.anchorId)]])),
  }
  const row = (kind, l, extra) => ({ kind, tx: l.transactionHash, block: l.blockNumber, logIndex: l.index ?? l.logIndex ?? 0, ...extra })
  const events = [
    ...by.IssuerRegistered.map((l) => row('issuer', l, { issuer: l.args.issuer, name: l.args.name })),
    ...by.CertificateIssued.map((l) => row('issued', l, { certId: l.args.certId, issuer: l.args.issuer, student: l.args.student, credType: typeOf[l.args.certId] })),
    ...by.BatchAnchored.map((l) => row('batch', l, { issuer: l.args.issuer, anchorId: Number(l.args.anchorId), count: Number(l.args.count), root: l.args.root })),
    ...by.CertificateRevoked.map((l) => row('revoked', l, { certId: l.args.certId, issuer: l.args.issuer, reason: l.args.reason, credType: typeOf[l.args.certId] })),
    ...by.AnchoredCertificateRevoked.map((l) => row('revoked', l, { certId: l.args.certId, issuer: issuerOfCert[l.args.certId], reason: l.args.reason, credType: typeOf[l.args.certId] })),
  ].sort((a, b) => b.block - a.block || b.logIndex - a.logIndex)

  const certs = Object.keys(typeOf)
  const count = (pick) => certs.reduce((m, id) => ((m[pick(id)] = (m[pick(id)] || 0) + 1), m), {})
  return {
    events,
    issuerName,
    stats: {
      certificates: certs.length,
      revoked: by.CertificateRevoked.length + by.AnchoredCertificateRevoked.length,
      issuers: by.IssuerRegistered.length,
      merkleBatches: by.BatchAnchored.length,
      merkleCertificates: by.CertificateAnchored.length,
      byType: count((id) => typeOf[id]),
      byIssuer: count((id) => issuerOfCert[id]),
    },
  }
}
