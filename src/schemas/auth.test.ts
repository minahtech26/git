import { describe, expect, it } from 'vitest'
import { loginSchema, studentLoginSchema } from './auth'

describe('authentication validation', () => {
  it('accepts a valid staff or administrator login', () => {
    expect(loginSchema.parse({
      email: 'staff@globaltech.edu',
      password: 'password',
    })).toEqual({
      email: 'staff@globaltech.edu',
      password: 'password',
    })
  })

  it('rejects malformed staff login email', () => {
    expect(loginSchema.safeParse({
      email: 'not-an-email',
      password: 'password',
    }).success).toBe(false)
  })

  it('accepts a valid student roll number and past date of birth', () => {
    expect(studentLoginSchema.safeParse({
      roll_number: 'GIT-2026-001',
      date_of_birth: '2005-01-15',
    }).success).toBe(true)
  })

  it('rejects a future date of birth', () => {
    expect(studentLoginSchema.safeParse({
      roll_number: 'GIT-2026-001',
      date_of_birth: '2999-01-15',
    }).success).toBe(false)
  })

  it('rejects an empty roll number', () => {
    expect(studentLoginSchema.safeParse({
      roll_number: ' ',
      date_of_birth: '2005-01-15',
    }).success).toBe(false)
  })
})
