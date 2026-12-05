<div align="center">

<img src="docs/assets/logo.svg" width="72" alt="ProofLedger logo">

# ProofLedger

### Tamper-proof credentials. Verified anywhere, in seconds.

Institutions issue certificates on a public blockchain. Students own them. Anyone verifies them instantly,
without a login, without a phone call, and without trusting any single website.

[![Network](https://img.shields.io/badge/network-Quai%20Orchard-2b2a27?style=flat-square)](https://orchard.quaiscan.io/address/0x004661d2ad60b13168FCf92807A2317558c29e35)
[![Solidity](https://img.shields.io/badge/Solidity-0.8.20-4f6bff?style=flat-square)](contracts/ProofLedger.sol)
[![Tests](https://img.shields.io/badge/contract%20tests-20%20passing-5ce199?style=flat-square)](test)
[![Frontend](https://img.shields.io/badge/React%20%2B%20Vite-static%2C%20no%20backend-ffd84d?style=flat-square)](web)

**[Live app](https://proofledger-kappa.vercel.app)** · **[1-minute demo](https://proofledger-kappa.vercel.app/demo.mp4)** · **[Intro video](media/proofledger-intro.mp4)** · **[Contract on Quaiscan](https://orchard.quaiscan.io/address/0x004661d2ad60b13168FCf92807A2317558c29e35)** · **[How it works](#how-it-works)** · **[Quick start](#quick-start)**

<a href="media/proofledger-intro.mp4"><img src="docs/assets/intro-thumb.jpg" width="720" alt="ProofLedger 30-second intro video"></a>

<sub>Watch the 30-second intro (with sound): <a href="media/proofledger-intro.mp4">media/proofledger-intro.mp4</a> · Narrated 1-minute demo: <a href="https://proofledger-kappa.vercel.app/demo.mp4">proofledger-kappa.vercel.app/demo.mp4</a></sub>

</div>

---

## The problem

A forged certificate takes minutes to make and weeks to catch. Degrees, marksheets, experience letters and
licences are edited or invented outright, and checking one still means emailing the issuer and waiting.
When a certificate is revoked, the paper copy still looks valid.

## The solution

ProofLedger puts a **cryptographic fingerprint** of every certificate on the Quai blockchain, signed by an
**approved institution**. Verifying a certificate is a two-second, free, independent check:

| Verdict | Meaning |
| --- | --- |
| ![VALID](https://img.shields.io/badge/-VALID-5ce199?style=flat-square) | The file is exactly what an approved issuer signed, and it has not been revoked |
| ![NOT FOUND](https://img.shields.io/badge/-NOT%20FOUND-ff6b6b?style=flat-square) | The file is forged or has been edited (one changed character changes the fingerprint) |
| ![REVOKED](https://img.shields.io/badge/-REVOKED-ffa94d?style=flat-square) | The issuer cancelled it; the date, reason and revocation transaction are shown |

> **Hash for integrity, signature for authenticity, blockchain for permanence.**

---

## Features

### <img src="docs/assets/icon-issue.svg" width="22" align="center" alt=""> Issuing (institutions)
- **Approved issuers only.** A registry admin (an accreditation body) approves or suspends institutions on-chain
- **Nine credential types**, each with its own form, validation and certificate wording: Degree, Marksheet, Internship, Experience letter, Event certificate, Volunteering, Course / training, Hackathon, Professional licence
- **Single issue** from a type-specific form
- **Bulk issue** from **CSV, Excel (.xlsx), JSON, or rows pasted from Google Sheets / Excel**, with per-type templates, flexible column names and row-by-row validation (bad rows never reach the chain)
- **Merkle-root batches:** a whole class is anchored under one signed root, **about 27× cheaper per certificate** than storing each one
- **Every recipient gets their own certificate:** PDF, credential kit, verify link, email draft and transaction link, plus a ZIP of the whole batch with a manifest
- **Revocation with a reason**, for stored and Merkle certificates alike; nothing is ever deleted
- **Safe signing:** dry-run before sending, our own gas estimate, and a check that Pelagus still has the right account selected

### <img src="docs/assets/icon-certificate.svg" width="22" align="center" alt=""> Certificates
- Professionally laid-out **PDF** generated in the browser, with wording that matches the credential type
- A large **QR code** with a proper quiet zone, readable from photos and screenshots
- The **certificate ID commits to every field**, enabling selective disclosure
- **Your own design or ours:** issue on the built-in ProofLedger layout (no template needed), or on the institution's own certificate artwork

### <img src="docs/assets/icon-issue.svg" width="22" align="center" alt=""> Certificate designer (institutions)
- **Upload your artwork:** your existing certificate designed in Canva, Photoshop or Word, exported as PNG or JPG with empty spaces; landscape or portrait is detected automatically
- **Add a logo, signature and seal**, and your own **font** (TTF or OTF)
- **Drag every field into place** on a live preview: institution name, title, recipient name, ID number, details, certificate ID, holder address and QR code
- **Style each field:** font, size, colour, alignment, box width; hide fields you don't need
- **Test PDF** with sample data for any credential type, before issuing anything
- **One design for all types, or a different design per type** (for example Degree and Internship)
- **Export and import design files** to share a design with colleagues or move it to another computer
- **Guard rails:** the QR code and certificate ID cannot be removed, the QR keeps a scannable minimum size on a white backing, and long text shrinks to fit its box
- **Built-in layout always available:** single and bulk issuing let the issuer choose their own design or the ProofLedger layout

### <img src="docs/assets/icon-holder.svg" width="22" align="center" alt=""> Holders (students and employees)
- **Wallet ID:** a public address created in the browser, like an Aadhaar number for credentials, with a printable **ID card PDF** and an **encrypted backup**
- **Student wallet:** every credential issued to an address, with verify links and Quaiscan links, and a shareable wallet link (`#/wallet?addr=…`); it never assumes the connected issuer is the student
- **Selective disclosure:** prove “passed” or “won first place” **without revealing marks or anything else**; share a proof link or file
- **Add to LinkedIn** in one click
- **Use a wallet ID as the acting wallet:** unlock its backup file with its password (in memory only) to sign as that wallet without Pelagus; **Switch wallet** at any time; the sidebar shows the balance and warns when there is no QUAI for fees

### <img src="docs/assets/icon-verify.svg" width="22" align="center" alt=""> Verifying (anyone, free)
- Drop the **original PDF** for a full fingerprint check (the file never leaves the device)
- **Scan the QR** with the camera, or upload a photo or screenshot of it
- Paste a **certificate ID, verify link or selective-proof link**
- Every check shown: issuer approval, **signature recovery**, fingerprint match, **Merkle inclusion proof**, revocation status, issue and revocation transactions
- **Verification receipt PDF** a recruiter can file
- Available in **English, हिंदी and ಕನ್ನಡ**

### <img src="docs/assets/icon-ledger.svg" width="22" align="center" alt=""> Transparency
- **Live ledger:** totals, certificates by type and by issuer, and an activity feed of every approval, issuance, batch and revocation, refreshed every 20 seconds
- **Public issuer profiles:** approval date and transaction, certificates by type, latest certificates
- **Quaiscan links everywhere:** every address and every transaction is one click from the public explorer

### <img src="docs/assets/icon-privacy.svg" width="22" align="center" alt=""> Privacy and security
- **No personal data on-chain:** only fingerprints, addresses, a credential type and timestamps
- **Non-custodial:** signing keys stay in the institution's wallet; credential kits stay with the holder
- Signatures are **bound to the chain and contract**, so they cannot be replayed elsewhere
- Verification works **without ProofLedger's servers**: the contract is public, so anyone can check independently

---

<a name="how-it-works"></a>

## <img src="docs/assets/icon-how.svg" width="22" align="center" alt=""> How it works

```mermaid
flowchart TD
    subgraph ISSUER["Issuer (institution)"]
        A["Enter details, or upload<br/>CSV / Excel / JSON"] --> B{"Every row valid?"}
        B -- "No" --> B2["Flag the row<br/>(never sent to the chain)"]
        B -- "Yes" --> C["Build each PDF + QR code<br/>(built-in layout or own design)"]
        C --> D["Fingerprint = keccak256(PDF bytes)<br/>+ salted fields kit for the holder"]
        D --> E["Sign in Pelagus or with a wallet ID file<br/>one signature per batch"]
    end

    subgraph CHAIN["Quai blockchain: ProofLedger contract"]
        F{"Approved, active issuer?<br/>Signer = sender?"}
        F -- "No" --> F2["Transaction rejected"]
        F -- "Yes" --> G[("Store the fingerprint,<br/>or one Merkle root for the class")]
        G --> H["Public events on Quaiscan:<br/>issued · revoked · approvals"]
        R["Issuer revokes with a reason"] --> G
    end

    subgraph HOLDER["Holder (student)"]
        I["Receives PDF, kit,<br/>verify link and email"] --> J["Shares the PDF, the link,<br/>or a selective proof"]
    end

    subgraph VERIFIER["Verifier (recruiter): free, no login"]
        K["Drops the PDF, scans the QR,<br/>or opens a link or proof"] --> L["Recompute the fingerprint<br/>and look it up on-chain"]
        L --> M{"Found on the ledger?"}
        M -- "No" --> N["NOT FOUND<br/>forged or edited"]
        M -- "Yes" --> O{"Revoked by the issuer?"}
        O -- "Yes" --> P["REVOKED<br/>date and reason shown"]
        O -- "No" --> V["VALID<br/>issuer status, signature check,<br/>receipt and Quaiscan link shown"]
    end

    E --> F
    G -. "certificate issued" .-> I
    J --> K
    L -. "reads" .-> G

    classDef ok fill:#d7f5ea,stroke:#0b7a55,color:#0b3d2b
    classDef bad fill:#fde0e4,stroke:#c93447,color:#5c1420
    classDef warn fill:#fdefc9,stroke:#9a6708,color:#4a3204
    classDef store fill:#e3e9ff,stroke:#2457c5,color:#122a63
    class V ok
    class N,F2,B2 bad
    class P warn
    class G store
```

<sub>The issuer signs once per batch; the contract accepts only approved issuers whose signature matches the sender; anyone can verify for free, with no login.</sub>

| Building block | Implementation |
| --- | --- |
| **Integrity** | Keccak-256 of the exact PDF bytes; any edit produces a different fingerprint |
| **Authenticity** | The issuer signs the batch (EIP-191); the contract requires `signer == sender`; verifiers recover the signer again from on-chain data |
| **Authorization** | `Ownable` admin approves issuers; only active issuers can issue; only the original issuer can revoke |
| **Scale** | Merkle-root batches: the contract rebuilds the root itself and emits one event per certificate |
| **Privacy** | Salted field commitments: `certId = keccak256(fieldsRoot, nonce)`; holders reveal single fields with Merkle proofs |

### Measured cost (gas per certificate)

| Method | Gas per certificate |
| --- | --- |
| Stored batch of 50 | 237,870 |
| Merkle batch of 100 | 10,392 |
| **Merkle batch of 500** | **8,933** |

<sub>Measured with the contract's test suite on a local Hardhat chain. Fees depend on the network's gas price at the time.</sub>

---

## Roles

| Role | Can | Cannot |
| --- | --- | --- |
| **Registry admin** | Approve, suspend and re-activate institutions | Issue or change certificates |
| **Issuer** | Issue single or bulk certificates, revoke with a reason | Act for another institution |
| **Holder** | View, download and share credentials, share selectively | Edit any certificate |
| **Verifier** | Verify, download a receipt | See fields the holder did not reveal |
| **ProofLedger** | Run the website | Issue, edit or delete anything; hold anyone's keys |

---

## Tech stack

| Layer | Technology |
| --- | --- |
| Blockchain | Quai Network, Orchard testnet (Cyprus-1 zone) |
| Smart contract | Solidity 0.8.20, OpenZeppelin 5.0.2 (`Ownable`, `ECDSA`, `MessageHashUtils`) |
| Tooling | Hardhat, Mocha/Chai, `@quai/hardhat-deploy-metadata` |
| Chain access | quais.js (Quai), ethers.js v6 (local chain and hashing) |
| Wallet | Pelagus |
| Frontend | React 18, Vite 6, plain CSS |
| Documents | pdf-lib (+ fontkit for custom fonts), qrcode, html5-qrcode, jsQR |
| Data import | PapaParse, read-excel-file, JSZip |
| Hosting | Vercel (static, no backend) |

---

## Quick start

**Prerequisites:** Node.js 18+, and for Orchard the [Pelagus](https://pelaguswallet.io) wallet.

```bash
git clone https://github.com/wetpant000/proofledger.git && cd proofledger
npm install && npm --prefix web install

npm test                    # 20 contract tests
npm run chain               # terminal 1: local blockchain
npm run deploy:local        # terminal 2: deploy + demo accounts
npm run web                 # http://localhost:5173
```

On the local chain, the **Acting as** menu switches between demo accounts (admin, an issuer, three students).
They use Hardhat's public test keys: never use them anywhere real.

### Deploy to Quai Orchard

```bash
cp .env.example .env        # CYPRUS1_PK = a testnet-only key that pays gas
                            # ADMIN_ADDRESS = your Pelagus address (becomes admin + issuer)
npm run deploy:orchard                       # dry run: checks chain, zone and balance
CONFIRM_DEPLOY=yes npm run deploy:orchard    # deploy, approve issuer, hand over admin
npm run web                                  # then Connect Pelagus (Orchard, Cyprus-1)
```

Set `VITE_PUBLIC_URL` to the public site address before issuing, so certificate QR codes open on phones.

### Deployments

| Network | Contract | Notes |
| --- | --- | --- |
| Quai Orchard | [`0x004661d2ad60b13168FCf92807A2317558c29e35`](https://orchard.quaiscan.io/address/0x004661d2ad60b13168FCf92807A2317558c29e35) | v2, current: Merkle batches |
| Quai Orchard | [`0x0055B8bc85976fE10AD64598D7030B3FAE18eCf6`](https://orchard.quaiscan.io/address/0x0055B8bc85976fE10AD64598D7030B3FAE18eCf6) | v1, archived ([record](deployments/orchard-v1.json)) |

---

## Project structure

```
proofledger/
├── contracts/ProofLedger.sol     Issuer registry · stored batches · Merkle batches · revocation · reads
├── test/                         20 tests: registry, forgery, tampering, signatures, revocation, Merkle proofs, gas
├── scripts/                      deploy-local.js · deploy-orchard.js (dry run, resumable, admin hand-over)
├── deployments/                  Public deployment records
├── samples/                      Demo CSVs (graduation_10.csv, …), excel/ (5 graduating classes), demo/ (one valid CSV per credential type, plus a mixed file)
├── media/                        30-second product intro video
├── web/public/demo.mp4          Narrated 1-minute product demo (served at /demo.mp4)
└── web/src/
    ├── chain.js                  All blockchain access: reads, signing, Merkle verification, listings
    ├── credentials.js            The nine credential types: fields, validation, wording
    ├── certificate.js            Certificate PDF + QR (built-in layout or an institution's design)
    ├── templates.js              Certificate designs: fields, layout, storage in the browser
    ├── disclosure.js, merkle.js  Selective disclosure and Merkle trees (same algorithm as the contract)
    ├── importers.js, qr.js       CSV / Excel / JSON import · QR reading from photos
    ├── receipt.js, idcard.js     Verification receipt · wallet ID card
    ├── i18n.js                   English, Hindi, Kannada
    └── pages/                    Verify · Issue · Certificate designer · Student wallet · Share · Wallet ID · Live ledger · Issuer profile · Admin
```

---

## Roadmap

- [x] Issuer registry, signed batch issuance, revocation
- [x] Bulk issuance from CSV, Excel, JSON and pasted rows
- [x] Merkle-root batches
- [x] Selective disclosure
- [x] Live ledger, issuer profiles, receipts, LinkedIn, Hindi and Kannada
- [x] Custom certificate designs (own artwork, logos, signatures, fonts)
- [ ] Multi-signature issuing (registrar + controller of exams)
- [ ] One registry admin per country or sector
- [ ] W3C Verifiable Credentials export
- [ ] Email login for institution staff, and a paid verification API
- [ ] Security audit and Quai mainnet

## Known limitations

- Any change to a PDF's bytes breaks its fingerprint, even a harmless re-save; verify the original file, or use a selective proof.
- A QR code alone proves a certificate exists, not that a paper copy is unedited.
- Holder addresses are visible on-chain, so credentials linked to one address can be listed.
- Hindi and Kannada text is machine-assisted and should be reviewed by native speakers.
- Certificate designs are saved in the issuer's browser; use export and import to move them between computers. Hindi or Kannada names on a custom design need an uploaded font that covers those scripts, and complex letter joins may not render perfectly.
- Orchard is a testnet; production use needs an audit and a mainnet deployment.

---

<div align="center">

*Trust that doesn’t need a phone call.*

</div>
