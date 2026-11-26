/** Company branding for on-screen and print bills (favicon on black plate, like sidebar). */
export default function BillBrandHeader({ style = {}, imgStyle = {}, variant = 'screen' }) {
  const isPrint = variant === 'print';
  const maxH = isPrint ? 72 : 80;

  return (
    <div
      style={{
        textAlign: 'center',
        marginBottom: isPrint ? '1rem' : '1.5rem',
        ...style
      }}
    >
      <div
        style={{
          display: 'inline-block',
          margin: '0 auto',
          maxWidth: '240px',
          width: '100%',
          background: '#000000',
          borderRadius: '12px',
          padding: '0.75rem 1.25rem',
          border: '1px solid rgba(226, 232, 240, 0.12)',
          boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35)'
        }}
      >
        <img
          src="/favicon.png"
          alt="KAM Sea Foods"
          style={{
            display: 'block',
            width: '100%',
            maxHeight: maxH,
            height: 'auto',
            objectFit: 'contain',
            ...imgStyle
          }}
        />
      </div>
    </div>
  );
}

/** Inline HTML for print/PDF templates (absolute favicon URL when printing from origin). */
export function billBrandHeaderHtml() {
  return `
    <div style="text-align:center;margin-bottom:1rem;">
      <div style="display:inline-block;max-width:240px;width:100%;background:#000;border-radius:12px;padding:12px 20px;">
        <img src="/favicon.png" alt="KAM Sea Foods" style="display:block;width:100%;max-height:72px;object-fit:contain;" />
      </div>
    </div>`;
}