// Small stroke icons (24×24, currentColor).
const I = ({ d, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((p, i) => <path key={i} d={p} />)}
  </svg>
)

export const IconVerify = (p) => <I {...p} d={['M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z', 'M9 12l2 2 4-4']} />
export const IconIssue = (p) => <I {...p} d={['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5', 'M12 12v6', 'M9 15h6']} />
export const IconWallet = (p) => <I {...p} d={['M3 7a2 2 0 0 1 2-2h13v4', 'M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z', 'M16 14.5h.01']} />
export const IconAdmin = (p) => <I {...p} d={['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M22 21v-2a4 4 0 0 0-3-3.9', 'M16 3.1a4 4 0 0 1 0 7.8']} />
export const IconPlus = (p) => <I {...p} d={['M12 5v14', 'M5 12h14']} />
export const IconCamera = (p) => <I {...p} d={['M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z']} />
export const IconHash = (p) => <I {...p} d={['M4 9h16', 'M4 15h16', 'M10 3L8 21', 'M16 3l-2 18']} />
export const IconKey = (p) => <I {...p} d={['M15 7a4 4 0 1 1-3.9 5H3v3h3v3h3v-3h2.1A4 4 0 0 1 15 7z']} />
export const IconLink = (p) => <I {...p} d={['M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7', 'M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7']} />
export const IconArrow = (p) => <I {...p} d={['M5 12h14', 'M13 6l6 6-6 6']} />
