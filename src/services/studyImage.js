import api from './api';
import { arrayBufferToBase64 } from './fileService';

export async function loadStudyImage(examId, filename) {
  if (!/^[1-9]\d{0,14}$/.test(String(examId)) || typeof filename !== 'string' || !filename) {
    throw new Error('Imagen no válida');
  }
  const response = await api.get(`/exams/${examId}/results/file?filename=${encodeURIComponent(filename)}`, {
    responseType: 'arraybuffer',
  });
  const mime = String(response.headers?.['content-type'] || '').split(';')[0].toLowerCase();
  if (!['image/jpeg', 'image/png', 'image/gif'].includes(mime)) throw new Error('Formato de imagen no válido');
  const base64 = arrayBufferToBase64(response.data);
  if (!base64) throw new Error('La imagen está vacía');
  return { uri: `data:${mime};base64,${base64}` };
}
