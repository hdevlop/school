'use client'

import { NForm } from 'najm-kit'
import { FormInput } from 'najm-kit';

import { NFormSectionHeader as FormSectionHeader } from 'najm-kit';
import { DollarSign, FileText, Tag, CalendarClock, BadgeMinus, Activity, Wallet } from 'lucide-react'
import { useTranslation } from 'najm-i18n/react'
import { useFormContext, useWatch } from 'react-hook-form'
import { useCallback, useEffect, useMemo } from 'react'
import { createFeeSchemas } from '../config/feeSchemas'
import { buildFeeStatusOptions, buildScheduleOptions } from '../config/feeOptions'
import { useDialog } from '@/shared/useDialog'
import { getFeeEditNetAmount, getFeeDiscountPerPeriod, getFeeTypeDisplayName, prepareFeeEdit, withoutRegistrationWaiver } from '@/features/Financial/Fees/utils/feeUtils'
import { usePrefix } from 'najm-kit';


const EditFeeForm = ({ fee: storedFee, feeTypes = [] }) => {
   const { pop } = useDialog();
   const { t } = useTranslation();
   const fee = useMemo(() => withoutRegistrationWaiver(storedFee), [storedFee]);
   const feeSchema = useMemo(() => createFeeSchemas(t).fee, [t]);

   const defaultValues = {
      id: fee?.id || undefined,
      studentId: fee?.studentId || '',
      feeTypeId: fee?.feeTypeId || '',
      schedule: fee?.schedule || 'monthly',
      baseAmount: fee?.baseAmount || 0,
      netAmount: fee?.netAmount || 0,
      discountAmount: getFeeDiscountPerPeriod(fee ?? {}),
      status: fee?.status || 'pending',
      notes: fee?.notes || '',
   }

   const handleSubmit = async (feeData) => {
      await pop(prepareFeeEdit(fee, feeData))
   }

   const isEditMode = !!fee?.id

   return (
      <div className='w-full'>
         <NForm
            id='simple-fee-form'
            schema={feeSchema}
            defaultValues={defaultValues}
            onSubmit={handleSubmit}
         >
            <SimpleFeeFormContent fee={fee} feeTypes={feeTypes} isEditMode={isEditMode} />
         </NForm>
      </div>
   )
}

const SimpleFeeFormContent = ({ fee, feeTypes, isEditMode }) => {
   const { t, language } = useTranslation()
   const { setValue, register } = useFormContext()
   const prefix = usePrefix();
   const f = useCallback((name: string) => prefix != null ? `${prefix}.${name}` : name, [prefix]);

   const feeTypeId = useWatch({ name: f('feeTypeId') })
   const baseAmount = useWatch({ name: f('baseAmount') }) || 0
   const discountAmount = useWatch({ name: f('discountAmount') }) || 0
   const schedule = useWatch({ name: f('schedule') })

   const selectedFeeType = feeTypes.find(ft => ft.id === feeTypeId)
   const feeTypeAmount = selectedFeeType?.amount || 0
   const paymentType = fee?.paymentType || selectedFeeType?.paymentType || 'recurring'

   const isOccasional = schedule === 'occasional'

   useEffect(() => {
      if (feeTypeId && selectedFeeType && !baseAmount) {
         setValue(f('baseAmount'), feeTypeAmount)
      }
   }, [feeTypeId, selectedFeeType, feeTypeAmount, baseAmount, f, setValue])

   useEffect(() => {
      if (feeTypeId && selectedFeeType) {
         if (paymentType === 'oneTime' && schedule !== 'oneTime' && schedule !== 'occasional') {
            setValue(f('schedule'), 'oneTime')
            return
         }
         setValue(f('netAmount'), getFeeEditNetAmount(
            { ...fee, paymentType }, { baseAmount, schedule, discountAmount },
         ))
      }
   }, [baseAmount, schedule, discountAmount, selectedFeeType, paymentType, f, feeTypeId, setValue, fee])

   useEffect(() => {
      if (isOccasional && discountAmount) setValue(f('discountAmount'), 0)
   }, [isOccasional, discountAmount, f, setValue])

   const scheduleOptions = buildScheduleOptions(t).filter(option => paymentType !== 'oneTime' || ['oneTime', 'occasional'].includes(option.value))

   // Shown, never sent: feeSchema has no `status`, so the server keeps
   // deriving it from the installments and the payments against them.
   const statusOptions = buildFeeStatusOptions(t)

   return (
      <div className='flex flex-col gap-2'>
         {/* Hidden fields for IDs */}
         {isEditMode && <input type="hidden" {...register(f('id'))} />}
         <input type="hidden" {...register(f('studentId'))} />

         <FormSectionHeader
            icon={DollarSign}
            title={t('fees.form.feeInformation')}
         />

         <div className='flex flex-col gap-2'>

            {!isEditMode && (
               <FormInput
                  name='feeTypeId'
                  type='select'
                  icon={Tag}
                  formLabel={t('fees.form.feeType') || 'Fee Type'}
                  placeholder={t('fees.form.feeTypePlaceholder') || 'Select fee type'}
                  items={feeTypes.map(ft => ({ value: ft.id, label: getFeeTypeDisplayName(ft, t, language) }))}
                  required={true}
               />
            )}

            <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
               <FormInput
                  name='baseAmount'
                  type='number'
                  icon={DollarSign}
                  formLabel={t(isOccasional ? 'fees.occasional.unitPrice' : 'fees.form.amount')}
                  placeholder="0"
                  required={true}
               />

               <div className="flex flex-col gap-1">
                  <FormInput
                     name='schedule'
                     type='select'
                     icon={CalendarClock}
                     formLabel={t('fees.form.schedule')}
                     placeholder={t('fees.form.schedulePlaceholder')}
                     items={scheduleOptions}
                     required={true}
                  />
                  {isOccasional && <p className="text-xs text-muted-foreground">{t('fees.occasional.hint')}</p>}
               </div>
            </div>

            {/* Discount Amount and Status - 2 Columns */}
            <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
               <FormInput
                  name='discountAmount'
                  type='number'
                  icon={BadgeMinus}
                  formLabel={t('fees.form.discountAmount')}
                  disabled={isOccasional}
                  placeholder={t('fees.form.discountAmountPlaceholder')}
               />

               <FormInput
                  name='status'
                  type='select'
                  icon={Activity}
                  formLabel={t('fees.form.status')}
                  items={statusOptions}
               />
            </div>

            {/* Net Amount - Full Width */}
            <FormInput
               name='netAmount'
               type='number'
               icon={Wallet}
               formLabel={t(paymentType === 'recurring' ? 'fees.form.netAmountForYear' : 'fees.form.netAmount')}
               readOnly={true}
               className="border-green-700 bg-green-100 text-green-950 [&_input]:text-green-950 dark:bg-green-950/40 dark:text-green-100 dark:[&_input]:text-green-100"
            />
         </div>

         <FormSectionHeader
            icon={FileText}
            title={t('fees.form.additionalInformation')}
         />

         <div className='grid grid-cols-1 gap-2'>
            <FormInput
               name='notes'
               type='textarea'
               icon={FileText}
               formLabel={t('fees.form.notes')}
               placeholder={t('fees.form.notesPlaceholder')}
            />
         </div>
      </div>
   )
}

export default EditFeeForm
