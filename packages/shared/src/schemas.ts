import { z } from 'zod'
import { isValidDate } from './calendar'
import { provinces } from './types'

const name = (label: string) => z.string().trim().min(1, `Enter the learner's ${label}`).max(80)
const id = (message: string) => z.string().uuid(message)

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter your email address'),
  password: z.string().min(1, 'Enter your password'),
})
export const signUpSchema = z.object({
  firstName: z.string().trim().min(1, 'Enter your first name').max(80),
  surname: z.string().trim().min(1, 'Enter your surname').max(80),
  email: z.string().trim().toLowerCase().email('Enter a real email address'),
  password: z.string().min(10, 'Use at least 10 characters').max(200),
  accountType: z.enum(['parent', 'staff']),
})
export type SignUpInput = z.infer<typeof signUpSchema>

export const changePasswordSchema = z.object({
  current: z.string().min(1, 'Enter your current password'),
  next: z.string().min(10, 'Use at least 10 characters').max(200),
})

export const announcementSchema = z.object({
  title: z.string().trim().min(1, 'Give it a title').max(100),
  body: z.string().trim().min(1, 'Write the message').max(2000),
})

export const supportNoteSchema = z.object({
  kind: z.enum(['note', 'call', 'meeting', 'plan']),
  body: z.string().trim().min(1, 'Say what happened or what you plan').max(1000),
  followUp: z.string().refine(isValidDate, 'Choose a date').optional(),
})

export const applicationSchema = z.object({
  schoolId: id('Choose a school'),
  academicYearId: id('Choose a year'),
  gradeId: id('Choose a grade'),
  firstName: name('first name'),
  surname: name('surname'),
  dateOfBirth: z.string().refine(isValidDate, 'Enter the date as YYYY-MM-DD'),
  type: z.enum(['new', 'transfer']),
  documents: z.array(z.string().max(80)).max(10),
  consent: z.boolean().refine((v) => v, 'You need to give consent before you can submit'),
})
export type ApplicationInput = z.infer<typeof applicationSchema>

export const schoolApplicationSchema = z.object({
  name: z.string().trim().min(2, "Enter the school's name").max(120),
  emisNumber: z.string().trim().max(20).optional(),
  schoolType: z.enum(['public', 'independent', 'other']),
  province: z.enum(provinces, { message: 'Choose a province' }),
  district: z.string().trim().max(80).optional(),
  principalName: z.string().trim().max(120).optional(),
  contactEmail: z.string().trim().toLowerCase().email('Enter an email the platform team can reach'),
})
export type SchoolApplicationInput = z.infer<typeof schoolApplicationSchema>

export const eventSchema = z.object({
  title: z.string().trim().min(1, 'Give the event a name').max(80),
  date: z.string().refine(isValidDate, 'Choose a date'),
  audience: z.string().min(1),
  detail: z.string().trim().max(200).optional(),
})
export type EventInput = z.infer<typeof eventSchema>

export const homeworkSchema = z.object({
  title: z.string().trim().min(1, 'Give the homework a title').max(80),
  instructions: z.string().trim().min(1, 'Tell learners what to do').max(500),
  due: z.string().refine(isValidDate, 'Choose a due date'),
})
export type HomeworkInput = z.infer<typeof homeworkSchema>

export const assessmentSchema = z.object({
  name: z.string().trim().min(1, 'Name the assessment').max(80),
  date: z.string().refine(isValidDate, 'Choose a date'),
  maximum: z.coerce.number({ message: 'Enter a number' }).positive('Must be more than 0').max(1000),
  weight: z.coerce.number({ message: 'Enter a number' }).positive('Must be more than 0').max(100),
})
export type AssessmentInput = z.infer<typeof assessmentSchema>

export const classSchema = z.object({
  name: z.string().trim().min(1, 'Name the class, for example 5-B').max(20),
  capacity: z.coerce.number({ message: 'Enter a number' }).int().positive('Must be at least 1').max(200),
})

/** First message per field, for showing beside inputs. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const i of error.issues) out[String(i.path[0])] ??= i.message
  return out
}
