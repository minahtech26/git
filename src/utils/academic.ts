export function studyYearLabel(year: number | null) {
  if (year === null) return 'Year not assigned'
  const suffix = ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[year] ?? 'th'
  return `${year}${suffix} year`
}
