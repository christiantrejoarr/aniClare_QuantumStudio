export interface ReceiptCard {
  title: string;
  serviceName: string;
  therapistName: string;
  whenLabel: string;
  amount: string;
  folio: string;
}

export type ShareChannel = 'share' | 'whatsapp' | 'instagram' | 'facebook' | 'tiktok' | 'sms';

const pink = '#e7a5c0';
const navy = '#2f4e6b';
const gold = '#c6a36a';
const blush = '#fbeff4';
const ink = '#5c7590';

const logoCrop = { x: 126, y: 0, width: 898, height: 980 };
const logoWidth = 188;

export function renderReceipt(card: ReceiptCard): Promise<File> {
  return loadLogo().then((logo) => drawReceipt(card, logo));
}

function loadLogo(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image.naturalWidth > 0 ? image : null);
    image.onerror = () => resolve(null);
    image.src = new URL('assets/brand/aniclare-logo.png', document.baseURI).href;
  });
}

function drawReceipt(card: ReceiptCard, logo: HTMLImageElement | null): Promise<File> {
  const width = 840;
  const pad = 56;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) {
    return Promise.reject(new Error('No se pudo dibujar el comprobante.'));
  }
  const titleFont = '700 30px Georgia, "Times New Roman", serif';
  const bodyFont = '600 26px "Segoe UI", sans-serif';
  context.font = titleFont;
  const titleLines = wrap(context, card.title, width - pad * 2);
  context.font = '600 22px "Segoe UI", sans-serif';
  const folioLines = wrap(context, card.folio, width - pad * 2 - 48);
  const boxHeight = 56 + folioLines.length * 32;
  const logoHeight = logo ? Math.round(logoWidth * (logoCrop.height / logoCrop.width)) : 0;
  const afterFolio = 376 + titleLines.length * 40 + folioLines.length * 32;
  const height = logo ? afterFolio + 24 + logoHeight + 88 : afterFolio + 92;
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;
  context.scale(scale, scale);
  context.fillStyle = pink;
  context.fillRect(0, 0, width, height);
  roundRect(context, 28, 28, width - 56, height - 56, 28);
  context.fillStyle = blush;
  context.fill();

  let y = 84;
  context.fillStyle = navy;
  context.font = '700 16px "Segoe UI", sans-serif';
  context.textAlign = 'left';
  context.fillText('PAGO REALIZADO', pad, y);
  y += 18;
  context.fillStyle = gold;
  context.fillRect(pad, y, 132, 3);
  y += 42;
  context.fillStyle = navy;
  context.font = titleFont;
  for (const line of titleLines) {
    context.fillText(line, pad, y);
    y += 40;
  }
  y += 12;
  context.font = bodyFont;
  context.fillText(card.serviceName, pad, y);
  y += 38;
  context.fillText(card.therapistName, pad, y);
  y += 38;
  context.font = '400 24px "Segoe UI", sans-serif';
  context.fillStyle = ink;
  context.fillText(card.whenLabel, pad, y);
  y += 40;
  context.fillStyle = navy;
  context.font = bodyFont;
  context.fillText(`Monto ${card.amount}`, pad, y);
  y += 46;
  roundRect(context, pad, y, width - pad * 2, boxHeight, 16);
  context.fillStyle = '#fff';
  context.fill();
  context.strokeStyle = gold;
  context.lineWidth = 2;
  context.stroke();
  y += 28;
  context.fillStyle = gold;
  context.font = '700 14px "Segoe UI", sans-serif';
  context.fillText('FOLIO', pad + 24, y);
  y += 30;
  context.fillStyle = navy;
  context.font = '600 22px "Segoe UI", sans-serif';
  for (const line of folioLines) {
    context.fillText(line, pad + 24, y);
    y += 32;
  }
  if (logo) {
    context.drawImage(logo, logoCrop.x, logoCrop.y, logoCrop.width, logoCrop.height, pad, y + 24, logoWidth, logoHeight);
  } else {
    context.fillStyle = gold;
    context.font = '700 18px Georgia, "Times New Roman", serif';
    context.fillText('AniClare', pad, y + 36);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('No se pudo preparar la imagen del comprobante.'));
        return;
      }
      const safe = card.folio.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'aniclare';
      resolve(new File([blob], `comprobante-${safe}.png`, { type: 'image/png' }));
    }, 'image/png');
  });
}

export async function handReceipt(channel: ShareChannel | 'download', file: File, caption: string): Promise<string> {
  if (channel === 'download') {
    downloadFile(file);
    return 'Imagen del comprobante descargada, con el folio.';
  }
  if (channel === 'share') {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Comprobante AniClare', text: caption });
        return '';
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return '';
        }
      }
    }
    const copied = await copyText(caption);
    return copied
      ? 'El texto del comprobante está copiado. Pégalo en la app que elijas.'
      : 'No se pudo copiar el texto del comprobante.';
  }
  await copyText(caption);
  openChannel(channel, caption);
  return textNote(channel);
}

export function receiptCaption(card: ReceiptCard): string {
  return [card.title, '', 'PAGO REALIZADO', card.serviceName, card.therapistName, card.whenLabel, `Monto ${card.amount}`, `Folio ${card.folio}`]
    .join('\n');
}

function textNote(channel: ShareChannel): string {
  if (channel === 'whatsapp') {
    return 'El texto del comprobante ya quedó en WhatsApp.';
  }
  if (channel === 'sms') {
    return 'El texto del comprobante ya quedó en el mensaje.';
  }
  return 'El texto del comprobante está copiado. Pégalo en el mensaje.';
}

function openChannel(channel: Exclude<ShareChannel, 'share'>, caption: string): void {
  const text = encodeURIComponent(caption);
  const hrefs: Record<Exclude<ShareChannel, 'share'>, string> = {
    whatsapp: `https://wa.me/?text=${text}`,
    instagram: 'https://www.instagram.com/direct/inbox/',
    facebook: 'https://www.messenger.com/',
    tiktok: 'https://www.tiktok.com/messages',
    sms: `sms:?&body=${text}`,
  };
  const link = document.createElement('a');
  link.href = hrefs[channel];
  link.target = channel === 'sms' ? '_self' : '_blank';
  link.rel = 'noopener';
  link.click();
}

async function copyText(value: string): Promise<boolean> {
  if (!navigator.clipboard) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function wrap(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter((word) => word.length > 0).flatMap((word) => breakWord(context, word, maxWidth));
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) {
    lines.push(line);
  }
  return lines.length > 0 ? lines : [''];
}

function breakWord(context: CanvasRenderingContext2D, word: string, maxWidth: number): string[] {
  if (context.measureText(word).width <= maxWidth) {
    return [word];
  }
  const parts: string[] = [];
  let chunk = '';
  for (const char of word) {
    const next = chunk + char;
    if (context.measureText(next).width > maxWidth && chunk) {
      parts.push(chunk);
      chunk = char;
    } else {
      chunk = next;
    }
  }
  if (chunk) {
    parts.push(chunk);
  }
  return parts;
}

function roundRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}
