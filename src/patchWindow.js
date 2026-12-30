export const PATCH_LINE_HEIGHT = 23;
export const PATCH_HEADER_HEIGHT = 34;

// Store offsets for headers and lines so the viewport can locate rows in O(log n).
export function patchLayout(hunks) {
  const rows = [], focusable = [];
  let height = 0;
  function append(row, rowHeight, canFocus) {
    const index = rows.length;
    rows.push({...row, top: height, height: rowHeight,
      focusPosition: canFocus ? focusable.length : -1});
    if (canFocus) focusable.push(index);
    height += rowHeight;
  }
  hunks.forEach((hunk, hunkIndex) => {
    const ids = hunk.lines.filter(line => line.change).map(line => line.id);
    append({kind: "header", hunk, hunkIndex, ids}, PATCH_HEADER_HEIGHT, true);
    hunk.lines.forEach(line => append({kind: "line", line}, PATCH_LINE_HEIGHT, line.change));
  });
  return {rows, focusable, height};
}

export function patchRange(rows, top, viewport, overscan = 300) {
  function firstAfter(offset) {
    let low = 0, high = rows.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (rows[mid].top + rows[mid].height <= offset) low = mid + 1;
      else high = mid;
    }
    return low;
  }
  return [firstAfter(Math.max(0, top - overscan)),
    Math.min(rows.length, firstAfter(top + viewport + overscan) + 1)];
}
