/**
 * Local demo chain: deploys ProofLedger to `npx hardhat node` and wires demo roles.
 *   account #0 = admin (accreditation body), #1 = demo university, #2-#4 = students
 * Writes web/src/deployment.json so the web app runs against this chain with dev wallets.
 * The keys are Hardhat's well-known public test keys — never use them anywhere real.
 */
const fs = require('fs')
const path = require('path')
const hre = require('hardhat')

// Hardhat's default, publicly known development keys (accounts #0-#4).
const DEV_KEYS = [
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a',
  '0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6',
  '0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a',
]

async function main() {
  const [admin, uni] = await hre.ethers.getSigners()
  const ledger = await hre.ethers.deployContract('ProofLedger', [admin.address])
  await ledger.waitForDeployment()
  const address = await ledger.getAddress()
  await (await ledger.registerIssuer(uni.address, 'Anna University (demo)')).wait()

  const roles = ['Admin (accreditation body)', 'Anna University (issuer)', 'Student: Ravi', 'Student: Priya', 'Student: Arjun']
  const out = {
    network: 'local',
    deployBlock: 0,
    chainId: 31337,
    rpc: 'http://127.0.0.1:8545',
    address,
    explorer: null,
    devAccounts: DEV_KEYS.map((pk, i) => ({ label: roles[i], pk, address: new hre.ethers.Wallet(pk).address })),
    abi: (await hre.artifacts.readArtifact('ProofLedger')).abi,
  }
  const file = path.join(__dirname, '..', 'web', 'src', 'deployment.json')
  fs.writeFileSync(file, JSON.stringify(out, null, 2))
  console.log('ProofLedger (local) at', address)
  console.log('Issuer registered:', uni.address, '→ Anna University (demo)')
  console.log('Wrote', path.relative(process.cwd(), file))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
