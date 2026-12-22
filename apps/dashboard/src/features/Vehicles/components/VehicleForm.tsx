'use client'

import { AvatarFormInput, NForm } from 'najm-kit'
import { FormInput } from 'najm-kit';

import { NFormSectionHeader as FormHeader } from 'najm-kit';
import React, { useMemo } from 'react'
import { useWatch } from 'react-hook-form'
import { vehicleDrawing } from './VehiclePhoto'
import { Car, Hash, Calendar, DollarSign, Gauge, Tag, Truck, Users, Activity, User, FileText, Wrench, ShieldCheck, ClipboardCheck, Receipt } from 'lucide-react'
import { useDialog } from '@/shared/useDialog'
import { createVehicleSchema, VEHICLE_PAPER_YEARS_AHEAD } from '../config/vehicleSchemas'
import { yearsAheadISODate } from '@/lib/utils'
import { buildVehicleStatusOptions, buildVehicleTypeOptions } from '../config/vehicleOptions'
import { useTranslation } from 'najm-i18n/react'
import { DEFAULT_OIL_CHANGE_INTERVAL_KM, DEFAULT_OIL_CHANGE_INTERVAL_MONTHS } from '@sms/contracts'

const VehicleForm = ({ vehicle = null, drivers = [] }) => {

   const { t } = useTranslation();
   const vehicleSchema = useMemo(() => createVehicleSchema(t), [t]);
   const { pop } = useDialog();

   const defaultValues = {
      ...(vehicle?.id && { id: vehicle.id }),
      image: vehicle?.image || null,
      name: vehicle?.name || '',
      brand: vehicle?.brand || '',
      model: vehicle?.model || '',
      year: vehicle?.year || new Date().getFullYear(),
      type: vehicle?.type || 'fullbus',
      capacity: vehicle?.capacity || 30,
      licensePlate: vehicle?.licensePlate || '',
      driverId: vehicle?.driverId || '',
      purchaseDate: vehicle?.purchaseDate || '',
      purchasePrice: vehicle?.purchasePrice || 0,
      initialMileage: vehicle?.initialMileage || 0,
      status: vehicle?.status || 'active',
      notes: vehicle?.notes || '',
      oilChangeIntervalKm: vehicle?.oilChangeIntervalKm ?? DEFAULT_OIL_CHANGE_INTERVAL_KM,
      oilChangeIntervalMonths: vehicle?.oilChangeIntervalMonths ?? DEFAULT_OIL_CHANGE_INTERVAL_MONTHS,
      insuranceExpiresOn: vehicle?.insuranceExpiresOn || '',
      technicalInspectionExpiresOn: vehicle?.technicalInspectionExpiresOn || '',
      taxExpiresOn: vehicle?.taxExpiresOn || '',
   }

   const handleSubmit = async (formData) => {
      pop(formData);
   }

   return (
      <NForm id='vehicle-form' schema={vehicleSchema} defaultValues={defaultValues} onSubmit={handleSubmit}>
         <VehicleFormContent drivers={drivers} />
      </NForm>
   )
}

const VehicleFormContent = ({ drivers }) => {

   const { t } = useTranslation();
   // Until a photo is picked, the box shows the drawing of the chosen type.
   const type = useWatch({ name: 'type' });

   const vehicleTypeOptions = buildVehicleTypeOptions(t)

   const statusOptions = buildVehicleStatusOptions(t)

   const driverOptions = drivers.map((driver) => ({
      value: driver.id,
      label: `${driver.name} - ${driver.licenseNumber || driver.cin}`
   }))

   return (
      <>

         {/* Vehicle Information Section */}
         <FormHeader
            icon={Car}
            title={t('vehicles.form.vehicleInformation')}
         />

         <div className='grid grid-cols-1 md:grid-cols-[auto_1fr] gap-4'>

            <AvatarFormInput
               name='image'
               defaultImage={vehicleDrawing(type)}
               formLabel={t('vehicles.form.image')}
               radius='xl'
               allowClear
               previewStyle={{ width: 200, height: 150 }}
            />

            <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
               <FormInput
                  name='name'
                  type='text'
                  formLabel={t('vehicles.form.name')}
                  placeholder={t('vehicles.form.namePlaceholder')}
                  icon={Car}
                  required={true}
               />

               <FormInput
                  name='brand'
                  type='text'
                  formLabel={t('vehicles.form.brand')}
                  placeholder={t('vehicles.form.brandPlaceholder')}
                  icon={Tag}
                  required={true}
               />

               <FormInput
                  name='model'
                  type='text'
                  formLabel={t('vehicles.form.model')}
                  placeholder={t('vehicles.form.modelPlaceholder')}
                  icon={Car}
                  required={true}
               />

               <FormInput
                  name='year'
                  type='number'
                  formLabel={t('vehicles.form.year')}
                  placeholder={t('vehicles.form.yearPlaceholder')}
                  icon={Calendar}
                  required={true}
               />

               <FormInput
                  name='type'
                  type='select'
                  formLabel={t('vehicles.form.type')}
                  items={vehicleTypeOptions}
                  icon={Truck}
                  required={true}
               />

               <FormInput
                  name='capacity'
                  type='number'
                  formLabel={t('vehicles.form.capacity')}
                  placeholder={t('vehicles.form.capacityPlaceholder')}
                  icon={Users}
                  required={true}
               />

               <FormInput
                  name='licensePlate'
                  type='text'
                  formLabel={t('vehicles.form.licensePlate')}
                  placeholder={t('vehicles.form.licensePlatePlaceholder')}
                  icon={Hash}
                  required={true}
               />

               <FormInput
                  name='status'
                  type='select'
                  formLabel={t('vehicles.form.status')}
                  items={statusOptions}
                  icon={Activity}
               />
            </div>
         </div>

         {/* Additional Details Section */}
         <FormHeader
            icon={DollarSign}
            title={t('vehicles.form.additionalDetails')}
         />

         <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
            <FormInput
               name='purchaseDate'
               type='date'
               formLabel={t('vehicles.form.purchaseDate')}
               icon={Calendar}
            />

            <FormInput
               name='purchasePrice'
               type='number'
               formLabel={t('vehicles.form.purchasePrice')}
               placeholder={t('vehicles.form.purchasePricePlaceholder')}
               icon={DollarSign}
            />

            <FormInput
               name='initialMileage'
               type='number'
               formLabel={t('vehicles.form.initialMileage')}
               placeholder={t('vehicles.form.initialMileagePlaceholder')}
               icon={Gauge}
            />

            <FormInput
               name='driverId'
               type='combobox'
               icon={User}
               formLabel={t('vehicles.form.driver')}
               placeholder={t('vehicles.form.driverPlaceholder')}
               searchPlaceholder={t('vehicles.form.searchDriver') || 'Search driver...'}
               emptyMessage={t('vehicles.form.noDriverFound') || 'No driver found.'}
               items={driverOptions}
            />
         </div>

         {/* Upkeep: when the oil is due and when each paper runs out */}
         <FormHeader
            icon={Wrench}
            title={t('vehicles.form.upkeep')}
         />

         <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
            <FormInput
               name='oilChangeIntervalKm'
               type='number'
               formLabel={t('vehicles.form.oilChangeIntervalKm')}
               icon={Gauge}
            />
            <FormInput
               name='oilChangeIntervalMonths'
               type='number'
               formLabel={t('vehicles.form.oilChangeIntervalMonths')}
               icon={Calendar}
            />
            <FormInput
               name='technicalInspectionExpiresOn'
               type='date'
               formLabel={t('vehicles.form.technicalInspectionExpiresOn')}
               icon={ClipboardCheck}
               max={yearsAheadISODate(VEHICLE_PAPER_YEARS_AHEAD)}
            />
            <FormInput
               name='insuranceExpiresOn'
               type='date'
               formLabel={t('vehicles.form.insuranceExpiresOn')}
               icon={ShieldCheck}
               max={yearsAheadISODate(VEHICLE_PAPER_YEARS_AHEAD)}
            />
            <FormInput
               name='taxExpiresOn'
               type='date'
               formLabel={t('vehicles.form.taxExpiresOn')}
               icon={Receipt}
               max={yearsAheadISODate(VEHICLE_PAPER_YEARS_AHEAD)}
            />
         </div>

         <FormInput
            name='notes'
            type='textarea'
            formLabel={t('vehicles.form.notes')}
            placeholder={t('vehicles.form.notesPlaceholder')}
            icon={FileText}
         />

      </>
   )
}

export default VehicleForm
