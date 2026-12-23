/**
 * Colors the system's status bar like a sheet that reaches up to it, as Android
 * draws the bar in the page's theme color. Both colors are in index.html.
 * Returns a function that puts the page's own color back.
 */
export function applySheetThemeColor(sheet: HTMLElement): () => void {
  // On larger screens the sheet is inside a column, away from the bar.
  if (sheet.getBoundingClientRect().top > 0) return () => {};
  const metas = [
    ...document.querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"][data-sheet]',
    ),
  ];
  const own = metas.map((meta) => meta.content);
  for (const meta of metas) meta.content = meta.dataset.sheet ?? meta.content;
  return () => {
    for (const [index, meta] of metas.entries()) meta.content = own[index];
  };
}
