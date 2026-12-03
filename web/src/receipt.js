// A verification receipt a recruiter can file: what was checked, when, and the on-chain evidence.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import QRCode from 'qrcode'
import { verifyUrl } from './certificate.js'
import { cfg, did, explorerTx, explorerAddress } from './chain.js'

const INK = rgb(0.17, 0.16, 0.15)
const MUTE = rgb(0.37, 0.36, 0.32)
const COLORS = { VALID: rgb(0.36, 0.88, 0.6), REVOKED: rgb(1, 0.66, 0.3), NOT_FOUND: rgb(1, 0.42, 0.42) }

export async function buildReceipt(r, { via, fileName, issueTx, revokeTx }) {
  const pdf = await PDFDocument.create()
  pdf.setTitle(`ProofLedger verification receipt ${r.certId}`)
  const page = pdf.addPage([595, 842])
  const { width, height } = page.getSize()
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const reg = await pdf.embedFont(StandardFonts.Helvetica)
  const mono = await pdf.embedFont(StandardFonts.Courier)
  const safe = (t) => String(t ?? '').replace(/[^\x20-\x7E -ÿ]/g, '?')
  let y = height - 60

  page.drawRectangle({ x: 36, y: 36, width: width - 72, height: height - 72, borderColor: INK, borderWidth: 2 })
  page.drawText('PROOFLEDGER · VERIFICATION RECEIPT', { x: 56, y, font: bold, size: 15, color: INK })
  y -= 22
  page.drawText(`Checked ${new Date().toLocaleString()} on ${cfg.network === 'orchard' ? 'Quai Orchard testnet' : 'local test chain'}`, { x: 56, y, font: reg, size: 10, color: MUTE })
  y -= 44
  page.drawRectangle({ x: 56, y: y - 10, width: 150, height: 34, color: COLORS[r.status], borderColor: INK, borderWidth: 2 })
  page.drawText(r.status.replace('_', ' '), { x: 68, y: y + 2, font: bold, size: 16, color: INK })
  page.drawText(safe(`${r.credType} · ${r.issuerName}`), { x: 222, y: y + 2, font: bold, size: 13, color: INK })
  y -= 50

  const row = (k, v, font = reg, size = 10) => {
    page.drawText(k.toUpperCase(), { x: 56, y, font: bold, size: 8, color: MUTE })
    const text = safe(v)
    const chunks = text.match(/.{1,70}/g) || ['']
    chunks.forEach((c, i) => page.drawText(c, { x: 200, y: y - i * 12, font, size, color: INK }))
    y -= 14 + chunks.length * 12
  }
  row('Checked via', via === 'file' ? `Original file (${fileName || 'PDF'})` : via === 'proof' ? 'Selective proof' : 'Certificate ID / QR link')
  row('Certificate ID', r.certId, mono, 8.5)
  row('Issuer', `${r.issuerName} ${r.issuerActive ? '(approved, active)' : '(no longer active)'}`)
  row('Issuer address', r.issuer, mono, 8.5)
  row('Holder (DID)', did(r.student), mono, 8.5)
  row('Issued', new Date(r.issuedAt * 1000).toLocaleString())
  if (r.status === 'REVOKED') row('Revoked', `${new Date(r.revokedAt * 1000).toLocaleString()}: ${r.revokeReason}`)
  row('Issuer signature', r.signatureOk ? 'Valid: recovered signer matches the issuer' : 'Does not match the issuer')
  if (via === 'file') row('File fingerprint', `${r.fileHash} (matches the ledger)`, mono, 8.5)
  row('Recorded as', r.mode === 'merkle' ? `Merkle batch #${r.anchorId}, ${r.batchSize} certificates, proof ${r.proofOk ? 'valid' : 'INVALID'}` : `Stored on-chain, batch #${r.batchId}`)
  if (issueTx) row('Issue transaction', explorerTx(issueTx) || issueTx, mono, 8)
  if (revokeTx) row('Revocation transaction', explorerTx(revokeTx) || revokeTx, mono, 8)
  row('Contract', explorerAddress(cfg.address) || cfg.address, mono, 8)

  const qr = await pdf.embedPng(await QRCode.toDataURL(verifyUrl(r.certId), { margin: 2, width: 360 }))
  page.drawImage(qr, { x: width - 196, y: 70, width: 140, height: 140 })
  page.drawText('Re-check this certificate live', { x: width - 196, y: 58, font: reg, size: 8, color: MUTE })
  page.drawText('This receipt records a check made at the time above. The ledger is the source of truth:', { x: 56, y: 100, font: reg, size: 8.5, color: MUTE })
  page.drawText('scan the QR code to check the current status again.', { x: 56, y: 88, font: reg, size: 8.5, color: MUTE })
  return pdf.save()
}

/** LinkedIn's "Add licence or certification" link, pre-filled. */
export function linkedinUrl(r) {
  const d = new Date(r.issuedAt * 1000)
  const q = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    name: r.credType,
    organizationName: r.issuerName,
    issueYear: String(d.getFullYear()),
    issueMonth: String(d.getMonth() + 1),
    certUrl: verifyUrl(r.certId),
    certId: r.certId.slice(0, 18),
  })
  return `https://www.linkedin.com/profile/add?${q}`
}
