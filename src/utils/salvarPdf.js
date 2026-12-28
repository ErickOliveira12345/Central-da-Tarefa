
import { Capacitor, registerPlugin } from '@capacitor/core';

const PdfSave = registerPlugin('PdfSave');

export async function salvarPdf(doc, nomeArquivo) {
  // No computador, mantém o download normal.
  if (!Capacitor.isNativePlatform()) {
    doc.save(nomeArquivo);
    return;
  }

  // No Android, converte o PDF para Base64.
  const dataUri = doc.output('datauristring');
  const base64 = dataUri.split(',')[1];

  // Abre a janela nativa para escolher onde salvar.
  await PdfSave.save({
    fileName: nomeArquivo,
    base64
  });
}
