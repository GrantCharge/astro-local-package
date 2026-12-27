export interface ServiceGridLayout {
  desktopCols: number;
  splitAt: number;
}
export function getServiceGridLayout(
  serviceCount: number,
  layout: 'auto' | 'fixed' | 'balanced' = 'auto',
  columns: number = 3
): ServiceGridLayout {
  if (layout !== 'auto') return { desktopCols: columns, splitAt: 0 };
  if (serviceCount <= 3) return { desktopCols: serviceCount || 1, splitAt: 0 };
  if (serviceCount === 4) return { desktopCols: 2, splitAt: 0 };
  if (serviceCount % 3 === 1 && serviceCount >= 7) {
    return { desktopCols: 3, splitAt: serviceCount - 4 };
  }
  return { desktopCols: 3, splitAt: 0 };
}
