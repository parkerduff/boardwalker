// Every item occupies the first grid row. Percentage margins scale with
// the column width, so the server can place cards before images load.
function placement(ratios: number[], columns: number) {
  const heights = Array<number>(columns).fill(0)
  const counts = Array<number>(columns).fill(0)
  return ratios.map((ratio) => {
    const index = heights.indexOf(Math.min(...heights))
    const top = `calc(${heights[index] * 100}% + ${counts[index]} * var(--gallery-gap))`
    heights[index] += ratio
    counts[index]++
    return { column: index + 1, top }
  })
}

export function masonryStyles(ratios: number[]) {
  const phone = placement(ratios, 2)
  const wide = placement(ratios, 3)
  const desktop = placement(ratios, 4)
  return ratios.map((ratio, i) => ({
    '--ratio': 1 / ratio,
    '--phone': phone[i].column, '--phone-top': phone[i].top,
    '--wide': wide[i].column, '--wide-top': wide[i].top,
    '--desktop': desktop[i].column, '--desktop-top': desktop[i].top,
  } as React.CSSProperties))
}
