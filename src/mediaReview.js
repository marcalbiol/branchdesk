export function isMediaPath(path="") {
  return /\.(png|jpe?g|gif|webp|pdf)$/i.test(path);
}
