(async () => {
  const status = document.getElementById('pdf-status');
  status.textContent = 'Das PDF wird geladen …';

  try {
    const response = await fetch(status.dataset.pdfSource, { credentials: 'omit' });
    if (!response.ok) throw new Error('PDF delivery failed');
    const pdf = await response.arrayBuffer();
    const signature = new TextDecoder().decode(pdf.slice(0, 5));
    if (signature !== '%PDF-') throw new Error('Unexpected document format');
    window.location.replace(URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' })));
  } catch {
    status.textContent = 'Die Leseansicht konnte nicht geladen werden. Die PDF-Datei steht zum Download bereit.';
  }
})();
