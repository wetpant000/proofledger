// A printable wallet ID card: name, role, public address (as text and QR) and DID.
// It holds only PUBLIC information; the private key never goes on it.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import QRCode from 'qrcode'

const INK = rgb(0.17, 0.16, 0.15)
const MUTE = rgb(0.37, 0.36, 0.32)
const PAPER = rgb(0.97, 0.96, 0.93)
const YELLOW = rgb(1, 0.85, 0.3)

export async function buildIdCard({ name, role, address, did, network, explorerUrl }) {
  const pdf = await PDFDocument.create()
  pdf.setTitle(`ProofLedger wallet ID — ${name}`)
  const page = pdf.addPage([486, 306]) // credit-card proportions, enlarged
  const { width, height } = page.getSize()
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const reg = await pdf.embedFont(StandardFonts.Helvetica)
  const mono = await pdf.embedFont(StandardFonts.Courier)
  const safe = (t) => String(t).replace(/[^\x20-\x7E -ÿ]/g, '?')

  page.drawRectangle({ x: 0, y: 0, width, height, color: PAPER })
  page.drawRectangle({ x: 6, y: 6, width: width - 12, height: height - 12, borderColor: INK, borderWidth: 2.5 })
  page.drawRectangle({ x: 6, y: height - 56, width: width - 12, height: 50, color: YELLOW, borderColor: INK, borderWidth: 2.5 })
  page.drawText('PROOFLEDGER WALLET ID', { x: 22, y: height - 38, font: bold, size: 17, color: INK })
  page.drawText(safe(network.toUpperCase()), { x: width - 22 - reg.widthOfTextAtSize(safe(network.toUpperCase()), 9), y: height - 35, font: reg, size: 9, color: INK })

  page.drawText('NAME', { x: 22, y: height - 84, font: bold, size: 8, color: MUTE })
  page.drawText(safe(name), { x: 22, y: height - 104, font: bold, size: 18, color: INK })
  page.drawText('ROLE', { x: 22, y: height - 128, font: bold, size: 8, color: MUTE })
  page.drawText(safe(role), { x: 22, y: height - 144, font: reg, size: 13, color: INK })

  page.drawText('PUBLIC ADDRESS (share this to receive certificates)', { x: 22, y: height - 170, font: bold, size: 8, color: MUTE })
  page.drawText(address.slice(0, 22), { x: 22, y: height - 186, font: mono, size: 11, color: INK })
  page.drawText(address.slice(22), { x: 22, y: height - 200, font: mono, size: 11, color: INK })
  page.drawText('DID', { x: 22, y: height - 222, font: bold, size: 8, color: MUTE })
  page.drawText(did.length > 46 ? did.slice(0, 46) : did, { x: 22, y: height - 236, font: mono, size: 8, color: INK })
  if (did.length > 46) page.drawText(did.slice(46), { x: 22, y: height - 247, font: mono, size: 8, color: INK })
  page.drawText('Public information only. Never share your private key or backup password.', { x: 22, y: 22, font: reg, size: 7.5, color: MUTE })

  const qr = await pdf.embedPng(await QRCode.toDataURL(explorerUrl || address, { margin: 2, width: 400, color: { dark: '#2B2A27', light: '#FFFFFF' } }))
  page.drawRectangle({ x: width - 168, y: 44, width: 146, height: 146, borderColor: INK, borderWidth: 2 })
  page.drawImage(qr, { x: width - 165, y: 47, width: 140, height: 140 })
  page.drawText('Scan: address on Quaiscan', { x: width - 162, y: 32, font: reg, size: 8, color: MUTE })
  return pdf.save()
}
