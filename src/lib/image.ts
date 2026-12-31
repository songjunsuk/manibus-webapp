/** 수정 배차표 이미지: 최대 폭 1280px · JPEG quality 0.78 로 자동 리사이즈/압축 */
export const AMENDED_IMAGE_MAX_WIDTH = 1280;
export const AMENDED_IMAGE_QUALITY = 0.78;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('파일을 읽지 못했어요.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('이미지를 읽을 수 없어요.'));
    img.src = dataUrl;
  });
}

export async function compressImageFile(file: File): Promise<string> {
  return compressToDataUrl(file, AMENDED_IMAGE_MAX_WIDTH, AMENDED_IMAGE_QUALITY);
}

/** 사진 자동 판독용: 글자가 더 잘 보이도록 최대 폭 1600px · JPEG quality 0.86 */
export const PARSE_IMAGE_MAX_WIDTH = 1600;
export const PARSE_IMAGE_QUALITY = 0.86;

export interface ParseImagePayload {
  imageBase64: string;
  mimeType: string;
}

export async function compressImageForParse(file: File): Promise<ParseImagePayload> {
  if (!file.type.startsWith('image/')) {
    throw new Error('이미지 파일만 올릴 수 있어요.');
  }
  const dataUrl = await compressToDataUrl(file, PARSE_IMAGE_MAX_WIDTH, PARSE_IMAGE_QUALITY);
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return { imageBase64: base64, mimeType: 'image/jpeg' };
}

async function compressToDataUrl(file: File, maxWidth: number, quality: number): Promise<string> {
  const sourceUrl = await readAsDataUrl(file);
  const img = await loadImage(sourceUrl);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!width || !height) throw new Error('이미지 크기를 확인할 수 없어요.');

  const scale = width > maxWidth ? maxWidth / width : 1;
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('이 브라우저에서는 이미지를 압축할 수 없어요.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  return canvas.toDataURL('image/jpeg', quality);
}
