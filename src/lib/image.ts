export async function compressImage(file: File, maxSize = 1200, quality = 0.82): Promise<File> {
  if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem válido.')
  const source = await createImageBitmap(file)
  const ratio = Math.min(1, maxSize / Math.max(source.width, source.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(source.width * ratio); canvas.height = Math.round(source.height * ratio)
  canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
  source.close()
  if (!blob) throw new Error('Não foi possível processar a foto.')
  return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type: 'image/webp' })
}
