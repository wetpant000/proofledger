// Merkle trees exactly as the contract builds them: pairs hashed in sorted order,
// an odd last node moves up unchanged. Used for batch roots and for selective disclosure.
import { keccak256, AbiCoder } from 'ethers'

const coder = AbiCoder.defaultAbiCoder()
export const pair = (a, b) =>
  BigInt(a) < BigInt(b) ? keccak256(coder.encode(['bytes32', 'bytes32'], [a, b])) : keccak256(coder.encode(['bytes32', 'bytes32'], [b, a]))

export function layers(leaves) {
  const out = [leaves]
  while (out.at(-1).length > 1) {
    const l = out.at(-1)
    const next = []
    for (let i = 0; i < l.length; i += 2) next.push(i + 1 < l.length ? pair(l[i], l[i + 1]) : l[i])
    out.push(next)
  }
  return out
}

export const rootOf = (leaves) => layers(leaves).at(-1)[0]

export function proofOf(leaves, index) {
  const proof = []
  for (const l of layers(leaves).slice(0, -1)) {
    const sib = index ^ 1
    if (sib < l.length) proof.push(l[sib])
    index >>= 1
  }
  return proof
}

export const foldProof = (leaf, proof) => proof.reduce((h, p) => pair(h, p), leaf)
