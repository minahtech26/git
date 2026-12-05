import { describe, expect, it } from 'vitest'
import { studyYearLabel } from './academic'

describe('study year labels', () => {
  it('labels all four engineering program years', () => {
    expect([1, 2, 3, 4].map(studyYearLabel)).toEqual([
      '1st year',
      '2nd year',
      '3rd year',
      '4th year',
    ])
  })

  it('identifies legacy semesters that have not been classified', () => {
    expect(studyYearLabel(null)).toBe('Year not assigned')
  })
})
