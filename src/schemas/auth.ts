import { z } from 'zod'

export const loginSchema = z.object({
  email: z.email('Enter a valid institutional email address.'),
  password: z.string().min(1, 'Enter your password.'),
})

export type LoginValues = z.infer<typeof loginSchema>

export const studentLoginSchema = z.object({
  roll_number: z.string().trim().min(1, 'Enter your roll number.').max(40, 'Roll number must be 40 characters or fewer.'),
  date_of_birth: z.iso.date('Enter your date of birth.').refine((value) => value <= new Date().toISOString().slice(0, 10), 'Date of birth cannot be in the future.'),
})

export type StudentLoginValues = z.infer<typeof studentLoginSchema>
