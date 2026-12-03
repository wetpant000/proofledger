/**
 * ProofLedger — deploy to Quai Orchard (Cyprus-1).
 *
 *   npm run deploy:orchard                       → DRY RUN: preflight checks, sends nothing
 *   CONFIRM_DEPLOY=yes npm run deploy:orchard    → deploys, registers ADMIN_ADDRESS (your Pelagus wallet)
 *                                                  as the demo issuer, then hands it the admin role
 *
 * Follows the Quai reference flow: quais.JsonRpcProvider(usePathing) + quais.Wallet +
 * deployMetadata.pushMetadataToIPFS + quais.ContractFactory(abi, bytecode, wallet, ipfsHash).
 * Resumable: progress is saved to deployments/orchard.json.
 */
const fs = require('fs')
const path = require('path')
const quais = require('quais')
const hre = require('hardhat')
const { deployMetadata } = hre
require('dotenv').config()

const ROOT = path.join(__dirname, '..')
const STATE_FILE = path.join(ROOT, 'deployments', 'orchard.json')
const WEB_FILE = path.join(ROOT, 'web', 'src', 'deployment.json')
const EXPECTED_CHAIN_ID = 15000n
const CONFIRM = process.env.CONFIRM_DEPLOY === 'yes'
const ISSUER_NAME = process.env.DEMO_ISSUER_NAME || ''
const ADMIN = process.env.ADMIN_ADDRESS || ''

const readJson = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d)
const writeJson = (f, v) => {
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, JSON.stringify(v, null, 2))
}

async function main() {
  if (hre.network.name !== 'cyprus1') throw new Error('Run with --network cyprus1')
  if (!process.env.CYPRUS1_PK) throw new Error('CYPRUS1_PK missing in .env (use a dedicated TESTNET wallet)')
  const Json = await hre.artifacts.readArtifact('ProofLedger')

  const rpc = hre.network.config.url
  const provider = new quais.JsonRpcProvider(rpc, undefined, { usePathing: true })
  const wallet = new quais.Wallet(process.env.CYPRUS1_PK, provider)
  const { chainId } = await provider.getNetwork()
  const balance = await provider.getBalance(wallet.address)
  const inCyprus1 = quais.getZoneForAddress(wallet.address) === quais.Zone.Cyprus1
  const state = readJson(STATE_FILE, {})

  console.log('\n══════════ ProofLedger · Orchard preflight ══════════')
  console.log('RPC        ', rpc)
  console.log('Chain ID   ', chainId.toString(), chainId === EXPECTED_CHAIN_ID ? '✔ Orchard' : '✘ WRONG CHAIN')
  console.log('Deployer   ', wallet.address, inCyprus1 ? '(Cyprus-1 ✔)' : '(✘ NOT a Cyprus-1 address)')
  console.log('Balance    ', quais.formatQuai(balance), 'QUAI')
  const target = ADMIN || wallet.address
  console.log('Admin      ', ADMIN ? `${ADMIN} (your Pelagus wallet, after hand-over)` : 'deployer')
  console.log('Issuer     ', ISSUER_NAME ? `${target} → "${ISSUER_NAME}"` : '(none — set DEMO_ISSUER_NAME)')
  if (state.address) console.log('Resuming   ', state.address)
  console.log('═════════════════════════════════════════════════════\n')

  if (chainId !== EXPECTED_CHAIN_ID) throw new Error('Chain mismatch — refusing to deploy.')
  if (!inCyprus1) throw new Error('Deployer is not a Cyprus-1 address.')
  if (ADMIN && (!quais.isAddress(ADMIN) || quais.getZoneForAddress(ADMIN) !== quais.Zone.Cyprus1)) throw new Error('ADMIN_ADDRESS must be a Cyprus-1 address.')
  if (balance < quais.parseQuai('0.5')) throw new Error('Balance too low: keep at least ~0.5 QUAI for gas.')
  if (!CONFIRM) {
    console.log('DRY RUN — nothing was sent. Re-run with CONFIRM_DEPLOY=yes to deploy.\n')
    return
  }

  if (!state.address) {
    const ipfs = await deployMetadata.pushMetadataToIPFS('ProofLedger')
    const factory = new quais.ContractFactory(Json.abi, Json.bytecode, wallet, ipfs)
    const c = await factory.deploy(wallet.address)
    console.log('Deploy tx  ', c.deploymentTransaction().hash)
    await c.waitForDeployment()
    state.address = await c.getAddress()
    state.deployTx = c.deploymentTransaction().hash
    state.deployer = wallet.address
    state.deployBlock = (await provider.getTransactionReceipt(state.deployTx)).blockNumber
    writeJson(STATE_FILE, state)
    console.log('Deployed at', state.address)
  }

  if (ISSUER_NAME && !state.issuerTx) {
    const c = new quais.Contract(state.address, Json.abi, wallet)
    const tx = await c.registerIssuer(target, ISSUER_NAME)
    await tx.wait()
    state.issuerTx = tx.hash
    writeJson(STATE_FILE, state)
    console.log('Issuer tx  ', tx.hash)
  }

  if (ADMIN && !state.ownerTx) {
    const c = new quais.Contract(state.address, Json.abi, wallet)
    const tx = await c.transferOwnership(ADMIN)
    await tx.wait()
    state.ownerTx = tx.hash
    state.admin = ADMIN
    writeJson(STATE_FILE, state)
    console.log('Admin tx   ', tx.hash, '→', ADMIN)
  }

  if (state.deployBlock == null) {
    state.deployBlock = (await provider.getTransactionReceipt(state.deployTx)).blockNumber
    writeJson(STATE_FILE, state)
  }
  writeJson(WEB_FILE, {
    network: 'orchard',
    deployBlock: state.deployBlock,
    chainId: Number(chainId),
    rpc,
    address: state.address,
    explorer: process.env.EXPLORER_URL || 'https://orchard.quaiscan.io',
    devAccounts: [],
    abi: Json.abi,
  })
  console.log('\n✔ ProofLedger is live on Orchard Cyprus-1:', state.address)
  console.log('  Web config written to web/src/deployment.json\n')
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error('\n✘', e.shortMessage || e.message)
    process.exit(1)
  })
