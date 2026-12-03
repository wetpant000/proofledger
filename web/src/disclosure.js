// Selective disclosure.
// Every field of a certificate (name, grade, result, …) is salted and hashed into a Merkle tree.
// The certificate ID is keccak256(fieldsRoot, nonce), and that ID is what goes on-chain.
// So the holder can later reveal ONE field (e.g. "result: PASS") with its salt and Merkle proof,
// and a verifier can rebuild the on-chain ID without seeing any other field.
import { keccak256, AbiCoder, hexlify, randomBytes } from 'ethers'
import { rootOf, proofOf, foldProof } from './merkle.js'
import { fieldsOf } from './credentials.js'

const coder = AbiCoder.defaultAbiCoder()
const leaf = (k, v, salt) => keccak256(coder.encode(['string', 'string', 'bytes32'], [k, String(v), salt]))
export const certIdFrom = (fieldsRoot, nonce) => keccak256(coder.encode(['bytes32', 'bytes32'], [fieldsRoot, nonce]))

/** Builds the private kit for one certificate. f = form values; returns { certId, kit }. */
export function makeKit(f, issuerName) {
  const pairs = [['credType', f.credType], ['issuerName', issuerName]]
  for (const fd of fieldsOf(f.credType)) {
    if (['student', 'email'].includes(fd.k)) continue // address is public anyway; email is private contact data
    const v = (f[fd.k] ?? '').toString().trim()
    if (v) pairs.push([fd.k, v])
  }
  pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const fields = pairs.map(([k, v]) => ({ k, v, salt: hexlify(randomBytes(32)) }))
  const fieldsRoot = rootOf(fields.map((x) => leaf(x.k, x.v, x.salt)))
  const nonce = hexlify(randomBytes(32))
  const certId = certIdFrom(fieldsRoot, nonce)
  return { certId, kit: { proofledgerKit: 1, certId, nonce, fieldsRoot, fields } }
}

/** From a kit, a proof that reveals only the chosen field keys. */
export function makeProof(kit, keys) {
  const leaves = kit.fields.map((x) => leaf(x.k, x.v, x.salt))
  return {
    proofledgerProof: 1,
    nonce: kit.nonce,
    fieldsRoot: kit.fieldsRoot,
    revealed: kit.fields
      .map((x, i) => ({ ...x, proof: proofOf(leaves, i) }))
      .filter((x) => keys.includes(x.k)),
  }
}

/** Checks a proof's maths. Returns { certId, fields: [{k, v, ok}], ok }; the on-chain status is checked separately. */
export function checkProof(p) {
  if (!p || p.proofledgerProof !== 1) throw new Error('Not a ProofLedger proof file.')
  const fields = p.revealed.map((x) => ({ k: x.k, v: x.v, ok: foldProof(leaf(x.k, x.v, x.salt), x.proof) === p.fieldsRoot }))
  return { certId: certIdFrom(p.fieldsRoot, p.nonce), fields, ok: fields.length > 0 && fields.every((x) => x.ok) }
}

// proofs travel in links as base64url JSON
export const encodeProof = (p) => btoa(unescape(encodeURIComponent(JSON.stringify(p)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const decodeProof = (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))))

// human labels for field keys
export function labelOf(k, credType) {
  if (k === 'credType') return 'Credential type'
  if (k === 'issuerName') return 'Issued by'
  return fieldsOf(credType).find((f) => f.k === k)?.label || k
}
