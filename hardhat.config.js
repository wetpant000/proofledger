/**
 * ProofLedger — Hardhat config (Quai reference settings: Solidity 0.8.20, London EVM, IPFS metadata).
 * Tests and the local demo chain use the `hardhat` / `localhost` networks; Orchard is `cyprus1`.
 * @type import('hardhat/config').HardhatUserConfig
 */
require('@nomicfoundation/hardhat-toolbox')
require('@quai/hardhat-deploy-metadata')
require('dotenv').config({ path: './.env' })

const pk = process.env.CYPRUS1_PK

module.exports = {
  defaultNetwork: 'hardhat',
  networks: {
    hardhat: { hardfork: 'london' },
    localhost: { url: 'http://127.0.0.1:8545' },
    cyprus1: {
      url: process.env.RPC_URL || 'https://orchard.rpc.quai.network',
      accounts: pk ? [pk] : [],
      chainId: Number(process.env.CHAIN_ID || 15000),
    },
  },
  solidity: {
    version: '0.8.20',
    settings: {
      optimizer: { enabled: true, runs: 1000 },
      metadata: { bytecodeHash: 'ipfs', useLiteralContent: true },
      evmVersion: 'london',
    },
  },
  mocha: { timeout: 60000 },
}
