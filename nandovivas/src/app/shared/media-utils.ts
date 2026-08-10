// Un vídeo subido siempre se guarda como .mp4 (ver StorageService.uploadMedia).
// Cubre tanto URLs ya subidas a Firebase Storage como previews locales (data:video/...).
export function isVideoUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return url.startsWith('data:video/') || /\.mp4(\?|$)/i.test(url);
}
