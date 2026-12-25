'use client'

import { useEffect, useRef } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { defaultTotalMarks, passingMarksOf } from '@sms/contracts'

/**
 * A new exam's or assessment's marks follow the class chosen for it: out of 20
 * in collège, out of 10 elsewhere. Marks typed by hand stay as they were typed.
 */
export const ClassMarks = ({ classes }: { classes: ReadonlyArray<{ id: string; level?: string | null }> }) => {
  const { getValues, setValue } = useFormContext()
  const classId = useWatch({ name: 'classId' })
  const chosen = classes.find(({ id }) => id === classId)
  const totalMarks = chosen ? defaultTotalMarks(chosen.level) : null
  // The marks the form was last given, by its defaults or here: any others are the user's.
  const given = useRef<{ total: number; passing: number } | null>(null)

  useEffect(() => {
    const total = Number(getValues('totalMarks')), passing = Number(getValues('passingMarks'))
    given.current ??= { total, passing }
    if (totalMarks === null) return
    const next = { total: totalMarks, passing: passingMarksOf(totalMarks) }
    const isAt = (marks: { total: number; passing: number }) => total === marks.total && passing === marks.passing
    if (isAt(next)) { given.current = next; return }
    if (!isAt(given.current)) return
    given.current = next
    setValue('totalMarks', next.total, { shouldValidate: true })
    setValue('passingMarks', next.passing, { shouldValidate: true })
  }, [totalMarks, getValues, setValue])

  return null
}
