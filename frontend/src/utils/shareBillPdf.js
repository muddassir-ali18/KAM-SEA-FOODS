function formatWaPhone(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.startsWith('91') ? digits : `91${digits}`;
}

/**
 * Share a bill PDF via OS share sheet (e.g. WhatsApp). No automatic downloads.
 */
export async function shareBillPdf({ pdfBlob, filename, phone, caption }) {
  if (!pdfBlob || pdfBlob.size === 0) {
    alert('Could not prepare PDF for sharing.');
    return;
  }

  const safeName = filename?.endsWith('.pdf') ? filename : `${filename || 'Bill'}.pdf`;
  const file = new File([pdfBlob], safeName, { type: 'application/pdf' });
  const text = caption || 'Please find the attached bill.';

  if (navigator.share && navigator.canShare) {
    const shareData = { title: safeName, text, files: [file] };
    if (navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.warn('Web Share failed, using fallback:', err);
      }
    }
  }

  const waPhone = formatWaPhone(phone);
  if (waPhone) {
    const url = `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  const blobUrl = URL.createObjectURL(pdfBlob);
  window.open(blobUrl, '_blank', 'noopener,noreferrer');

  if (!waPhone) {
    alert(
      'Your browser could not open the share menu with the PDF attached.\n\n' +
        'The bill PDF is open in a new tab — attach it from WhatsApp using the paperclip, then send.'
    );
  } else {
    alert(
      'Share with file is not available in this browser.\n\n' +
        'WhatsApp chat opened with a caption. The PDF is in a new tab — attach it there, then send.'
    );
  }

  setTimeout(() => URL.revokeObjectURL(blobUrl), 120_000);
}