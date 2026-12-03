const { expect } = require('chai')
const { ethers } = require('hardhat')

const coder = ethers.AbiCoder.defaultAbiCoder()
const rand = () => ethers.hexlify(ethers.randomBytes(32))

const digestOf = (c) =>
  ethers.keccak256(coder.encode(['bytes32', 'bytes32', 'address', 'bytes32'], [c.certId, c.docHash, c.student, ethers.id(c.credType)]))

async function signBatch(signer, contract, items) {
  const { chainId } = await ethers.provider.getNetwork()
  const bh = ethers.keccak256(coder.encode(['uint256', 'address', 'bytes32[]'], [chainId, await contract.getAddress(), items.map(digestOf)]))
  return signer.signMessage(ethers.getBytes(bh))
}

const cert = (student, credType = 'Degree') => ({ certId: rand(), docHash: rand(), student, credType })

describe('ProofLedger', () => {
  let ledger, admin, uni, student, stranger

  beforeEach(async () => {
    ;[admin, uni, student, stranger] = await ethers.getSigners()
    ledger = await ethers.deployContract('ProofLedger', [admin.address])
    await ledger.registerIssuer(uni.address, 'Anna University')
  })

  it('issues a certificate and finds it by hash, id and student', async () => {
    const c = cert(student.address)
    const sig = await signBatch(uni, ledger, [c])
    await expect(ledger.connect(uni).issue([c], sig)).to.emit(ledger, 'CertificateIssued')

    expect(await ledger.certIdByHash(c.docHash)).to.equal(c.certId)
    const rec = await ledger.getCertificate(c.certId)
    expect(rec.issuer).to.equal(uni.address)
    expect(rec.student).to.equal(student.address)
    expect(rec.revokedAt).to.equal(0n)
    expect(await ledger.certsOfStudent(student.address)).to.deep.equal([c.certId])
  })

  it('stores a batch signature anyone can re-verify off-chain', async () => {
    const items = [cert(student.address), cert(stranger.address)]
    const sig = await signBatch(uni, ledger, items)
    await ledger.connect(uni).issue(items, sig)

    const batch = await ledger.getBatch(1)
    expect(batch.certIds).to.deep.equal(items.map((i) => i.certId))
    const { chainId } = await ethers.provider.getNetwork()
    const bh = ethers.keccak256(coder.encode(['uint256', 'address', 'bytes32[]'], [chainId, await ledger.getAddress(), items.map(digestOf)]))
    expect(ethers.verifyMessage(ethers.getBytes(bh), batch.signature)).to.equal(uni.address)
  })

  it('a tampered file (different hash) is not found', async () => {
    const c = cert(student.address)
    await ledger.connect(uni).issue([c], await signBatch(uni, ledger, [c]))
    expect(await ledger.certIdByHash(rand())).to.equal(ethers.ZeroHash)
  })

  it('rejects issuers that are not approved, or deactivated', async () => {
    const c = cert(student.address)
    await expect(ledger.connect(stranger).issue([c], await signBatch(stranger, ledger, [c])))
      .to.be.revertedWithCustomError(ledger, 'NotActiveIssuer')
    await ledger.setIssuerActive(uni.address, false)
    await expect(ledger.connect(uni).issue([c], await signBatch(uni, ledger, [c])))
      .to.be.revertedWithCustomError(ledger, 'NotActiveIssuer')
  })

  it('rejects a signature from someone other than the sender', async () => {
    const c = cert(student.address)
    await expect(ledger.connect(uni).issue([c], await signBatch(stranger, ledger, [c])))
      .to.be.revertedWithCustomError(ledger, 'BadSignature')
  })

  it('rejects a signature for different contents', async () => {
    const c = cert(student.address)
    const sig = await signBatch(uni, ledger, [c])
    await expect(ledger.connect(uni).issue([{ ...c, docHash: rand() }], sig))
      .to.be.revertedWithCustomError(ledger, 'BadSignature')
  })

  it('refuses duplicate hashes and ids', async () => {
    const c = cert(student.address)
    await ledger.connect(uni).issue([c], await signBatch(uni, ledger, [c]))
    const sameHash = { ...cert(student.address), docHash: c.docHash }
    await expect(ledger.connect(uni).issue([sameHash], await signBatch(uni, ledger, [sameHash])))
      .to.be.revertedWithCustomError(ledger, 'HashTaken')
    const sameId = { ...cert(student.address), certId: c.certId }
    await expect(ledger.connect(uni).issue([sameId], await signBatch(uni, ledger, [sameId])))
      .to.be.revertedWithCustomError(ledger, 'CertIdTaken')
  })

  it('only the original issuer can revoke, once, with a reason', async () => {
    const c = cert(student.address)
    await ledger.connect(uni).issue([c], await signBatch(uni, ledger, [c]))
    await ledger.registerIssuer(stranger.address, 'Other College')

    await expect(ledger.connect(stranger).revoke(c.certId, 'x')).to.be.revertedWithCustomError(ledger, 'NotCertificateIssuer')
    await expect(ledger.connect(uni).revoke(c.certId, '')).to.be.revertedWithCustomError(ledger, 'EmptyReason')
    await expect(ledger.connect(uni).revoke(c.certId, 'Academic misconduct')).to.emit(ledger, 'CertificateRevoked')
    const rec = await ledger.getCertificate(c.certId)
    expect(rec.revokedAt).to.be.greaterThan(0n)
    expect(rec.revokeReason).to.equal('Academic misconduct')
    await expect(ledger.connect(uni).revoke(c.certId, 'again')).to.be.revertedWithCustomError(ledger, 'AlreadyRevoked')
  })

  it('only the admin manages issuers', async () => {
    await expect(ledger.connect(uni).registerIssuer(stranger.address, 'Fake IIT'))
      .to.be.revertedWithCustomError(ledger, 'OwnableUnauthorizedAccount')
    await expect(ledger.registerIssuer(uni.address, 'Again')).to.be.revertedWithCustomError(ledger, 'AlreadyIssuer')
  })

  it('bulk-issues a class in one transaction and enforces the batch limit', async () => {
    const items = Array.from({ length: 8 }, () => cert(student.address))
    await expect(ledger.connect(uni).issue(items, await signBatch(uni, ledger, items)))
      .to.emit(ledger, 'BatchIssued').withArgs(1, uni.address, 8)
    expect((await ledger.certsOfIssuer(uni.address)).length).to.equal(8)

    const tooMany = Array.from({ length: 51 }, () => cert(student.address))
    await expect(ledger.connect(uni).issue(tooMany, '0x')).to.be.revertedWithCustomError(ledger, 'BadBatchSize')
  })
})
