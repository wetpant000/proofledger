const { expect } = require('chai')
const { ethers } = require('hardhat')

const coder = ethers.AbiCoder.defaultAbiCoder()
const rand = () => ethers.hexlify(ethers.randomBytes(32))
const digestOf = (c) =>
  ethers.keccak256(coder.encode(['bytes32', 'bytes32', 'address', 'bytes32'], [c.certId, c.docHash, c.student, ethers.id(c.credType)]))
const leafOf = (c) => ethers.keccak256(digestOf(c))
const pair = (a, b) => (BigInt(a) < BigInt(b) ? ethers.keccak256(coder.encode(['bytes32', 'bytes32'], [a, b])) : ethers.keccak256(coder.encode(['bytes32', 'bytes32'], [b, a])))

// same algorithm as the contract (and the web app): sorted pairs, odd last node moves up
function tree(leaves) {
  const layers = [leaves]
  while (layers.at(-1).length > 1) {
    const l = layers.at(-1), next = []
    for (let i = 0; i < l.length; i += 2) next.push(i + 1 < l.length ? pair(l[i], l[i + 1]) : l[i])
    layers.push(next)
  }
  return layers
}
const rootOf = (leaves) => tree(leaves).at(-1)[0]
function proofOf(leaves, index) {
  const proof = []
  for (const l of tree(leaves).slice(0, -1)) {
    const sib = index ^ 1
    if (sib < l.length) proof.push(l[sib])
    index >>= 1
  }
  return proof
}

const cert = (student, credType = 'Degree') => ({ certId: rand(), docHash: rand(), student, credType })
const args = (items) => items.map((i) => [i.certId, i.docHash, i.student, i.credType])

describe('ProofLedger · Merkle-root batches', () => {
  let ledger, admin, uni, student, stranger, chainId
  const sign = async (signer, items) => {
    const root = rootOf(items.map(leafOf))
    const h = ethers.keccak256(coder.encode(['uint256', 'address', 'bytes32'], [chainId, await ledger.getAddress(), root]))
    return signer.signMessage(ethers.getBytes(h))
  }

  beforeEach(async () => {
    ;[admin, uni, student, stranger] = await ethers.getSigners()
    ledger = await ethers.deployContract('ProofLedger', [admin.address])
    await ledger.registerIssuer(uni.address, 'Anna University')
    ;({ chainId } = await ethers.provider.getNetwork())
  })

  it('anchors a batch: one root stored, one event per certificate', async () => {
    const items = Array.from({ length: 7 }, () => cert(student.address))
    const tx = await ledger.connect(uni).anchorBatch(args(items), await sign(uni, items))
    const rc = await tx.wait()
    const events = rc.logs.map((l) => ledger.interface.parseLog(l)).filter((e) => e?.name === 'CertificateAnchored')
    expect(events.length).to.equal(7)
    expect(events[3].args.certId).to.equal(items[3].certId)
    const a = await ledger.getAnchor(1)
    expect(a.root).to.equal(rootOf(items.map(leafOf)))
    expect(a.issuer).to.equal(uni.address)
    expect(a.count).to.equal(7n)
  })

  for (const n of [1, 2, 3, 7, 10]) {
    it(`proves inclusion of every certificate in a batch of ${n}`, async () => {
      const items = Array.from({ length: n }, () => cert(student.address))
      await ledger.connect(uni).anchorBatch(args(items), await sign(uni, items))
      const leaves = items.map(leafOf)
      for (let i = 0; i < n; i++) expect(await ledger.verifyAnchored(1, args([items[i]])[0], proofOf(leaves, i))).to.equal(true)
      const outsider = cert(student.address)
      expect(await ledger.verifyAnchored(1, args([outsider])[0], proofOf(leaves, 0))).to.equal(false)
    })
  }

  it('rejects a tampered certificate against the root', async () => {
    const items = Array.from({ length: 4 }, () => cert(student.address))
    await ledger.connect(uni).anchorBatch(args(items), await sign(uni, items))
    const forged = { ...items[2], docHash: rand() }
    expect(await ledger.verifyAnchored(1, args([forged])[0], proofOf(items.map(leafOf), 2))).to.equal(false)
  })

  it('rejects unapproved issuers and signatures from someone else', async () => {
    const items = [cert(student.address)]
    await expect(ledger.connect(stranger).anchorBatch(args(items), await sign(stranger, items))).to.be.revertedWithCustomError(ledger, 'NotActiveIssuer')
    await expect(ledger.connect(uni).anchorBatch(args(items), await sign(stranger, items))).to.be.revertedWithCustomError(ledger, 'BadSignature')
  })

  it('only the batch issuer can revoke, with a valid proof, once', async () => {
    const items = Array.from({ length: 5 }, () => cert(student.address))
    await ledger.connect(uni).anchorBatch(args(items), await sign(uni, items))
    const leaves = items.map(leafOf)
    const c = args([items[1]])[0]
    await ledger.registerIssuer(stranger.address, 'Other College')
    await expect(ledger.connect(stranger).revokeAnchored(1, c, proofOf(leaves, 1), 'x')).to.be.revertedWithCustomError(ledger, 'NotCertificateIssuer')
    await expect(ledger.connect(uni).revokeAnchored(1, c, proofOf(leaves, 2), 'x')).to.be.revertedWithCustomError(ledger, 'BadProof')
    await expect(ledger.connect(uni).revokeAnchored(1, c, proofOf(leaves, 1), 'Academic misconduct')).to.emit(ledger, 'AnchoredCertificateRevoked')
    const [at, reason] = await ledger.anchoredStatus(items[1].certId)
    expect(at).to.be.greaterThan(0n)
    expect(reason).to.equal('Academic misconduct')
    await expect(ledger.connect(uni).revokeAnchored(1, c, proofOf(leaves, 1), 'again')).to.be.revertedWithCustomError(ledger, 'AlreadyRevoked')
  })

  it('gas: Merkle batches vs stored batches', async () => {
    const digest = (items) => ethers.keccak256(coder.encode(['uint256', 'address', 'bytes32[]'], [chainId, await_addr, items.map(digestOf)]))
    var await_addr = await ledger.getAddress()
    for (const n of [10, 100, 500]) {
      const items = Array.from({ length: n }, () => cert(student.address))
      const g = (await (await ledger.connect(uni).anchorBatch(args(items), await sign(uni, items))).wait()).gasUsed
      console.log(`      Merkle batch of ${n}: ${g} gas (${(Number(g) / n).toFixed(0)} per certificate)`)
    }
    const items = Array.from({ length: 50 }, () => cert(student.address))
    const sig = await uni.signMessage(ethers.getBytes(digest(items)))
    const g = (await (await ledger.connect(uni).issue(args(items), sig)).wait()).gasUsed
    console.log(`      Stored batch of 50: ${g} gas (${(Number(g) / 50).toFixed(0)} per certificate)`)
  })
})
