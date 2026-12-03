# ProofLedger

Tamper-proof academic certificates on **Quai Network**. Institutions issue, anyone verifies in seconds, without contacting the issuer.

- **Hash** (keccak-256 of the final PDF) → integrity: one changed byte = Not found
- **Signature** (issuer signs each batch, EIP-191) → authenticity, re-checked by every verifier
- **Blockchain** (Quai Orchard) → permanence, public revocation status
- **Issuer registry** → only admin-approved institutions can issue
- **No personal data on-chain**: only hashes, addresses, a credential type and timestamps

## Layout

```
contracts/ProofLedger.sol      registry · batch issue (1–50 per tx) · revoke with reason · reads
test/ProofLedger.test.js       10 tests (forgery, tamper, impersonation, bad signature, revoke rules, batch)
scripts/deploy-local.js        local Hardhat chain + demo roles → web/src/deployment.json
scripts/deploy-orchard.js      Orchard Cyprus-1 deploy (dry run by default) → web/src/deployment.json
web/                           React + Vite app: Verify · Issue (single + CSV) · Student wallet · Admin
samples/                       CSVs for the bulk-issuance demo (local demo addresses)
```

## Run locally (no wallet needed)

```bash
npm install && npm --prefix web install   # once
npm test                                  # contract tests
npm run chain                             # terminal 1: local chain
npm run deploy:local                      # terminal 2: deploy + demo roles
npm run web                               # terminal 2: http://localhost:5173
```

In local mode the dropdown at the top switches between demo accounts: Admin, Anna University (issuer), and three students. These are Hardhat's public test keys, so never use them anywhere real. Restarting `npm run chain` wipes the chain, so re-run `deploy:local` after it.

## Deploy to Quai Orchard (Pelagus)

1. `cp .env.example .env` and put the private key of a **dedicated testnet** Cyprus-1 wallet in `CYPRUS1_PK` (export it from Pelagus). Never commit `.env`.
2. `npm run deploy:orchard`: a dry run that checks the chain, zone and balance and sends nothing.
3. `CONFIRM_DEPLOY=yes npm run deploy:orchard`: deploys, registers the deployer as `DEMO_ISSUER_NAME`, and writes `web/src/deployment.json`.
4. `npm run web`, then **Connect Pelagus** (Orchard network, Cyprus-1 account). The deployer wallet is both admin and issuer. To issue from a different wallet, approve it on the Admin page.

Verifiers need no wallet: reads go straight to the Orchard RPC.
To make the QR codes open on phones, serve the app on a reachable URL and set `VITE_PUBLIC_URL` (for example `VITE_PUBLIC_URL=http://<laptop-ip>:5173 npm run web`) **before** issuing.

## Demo script

1. **Issue** → single certificate for Ravi → Download PDF
2. **Verify** → drop the PDF → **VALID** (issuer approved, signature ✓, fingerprint matches)
3. Edit the PDF (any change) → drop it → **NOT FOUND**
4. **Issue → Bulk from CSV** → `samples/batch_with_error.csv` → the bad row is flagged → issue the rest in **one transaction** → ZIP of PDFs
5. **Issue → Issued & revoke** → revoke one with a reason → verify it → **REVOKED** with time and reason
6. **Student wallet** → pick a student → their credentials and "Copy verify link"
7. Scan a certificate's QR with the camera (or upload a screenshot of it)

The QR proves a certificate *exists*. Only uploading the original file proves *this file* is untouched. The verifier page says so.

## How a certificate is issued

```
certId = random 32 bytes (chosen first, printed in the QR)
PDF    = render(details + QR(verify link with certId))
docHash = keccak256(PDF bytes)
digest_i = keccak256(abi.encode(certId, docHash, student, keccak256(credType)))
batch    = keccak256(abi.encode(chainId, contract, [digest_1..n]))
issuer signs batch (EIP-191) → issue([...], signature)   // contract checks signer == msg.sender
```
Verifiers rebuild every digest from on-chain data and recover the signer, so the check never depends on this website.
