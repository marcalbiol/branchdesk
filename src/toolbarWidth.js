export function toolbarLevel(width) {
  return width >= 1120 ? 2 : width >= 760 ? 1 : width >= 540 ? 0 : -1;
}
