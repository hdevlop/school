import { describe, expect, it } from 'bun:test';
import { schoolI18n } from '@sms/contracts/locales';
import { createOwnProfileSchema, ownProfileChanges, ownProfileDefaults } from '@/features/Teachers/config/ownProfile';

const schema = createOwnProfileSchema((key) => schoolI18n.translate('en', key as never));
const profile = {
  name: 'Sara Alami', nameAr: null,
  cin: 'AB123456', phone: '+212612345678', address: 'Rabat', academicDegrees: [{ title: 'Licence', year: 2010 }],
  emergencyContact: 'Omar', emergencyPhone: '+212600000000', phoneIsLogin: false,
};
const submit = (values: object) => ownProfileChanges(profile, schema.parse({ ...ownProfileDefaults(profile), ...values }));

describe('a teacher\'s own details form', () => {
  it('sends nothing when nothing changed', () => {
    expect(submit({})).toEqual({});
  });

  it('sends only what changed', () => {
    expect(submit({ cin: 'CD654321', nameAr: 'سارة العلمي' })).toEqual({ cin: 'CD654321', nameAr: 'سارة العلمي' });
  });

  it('sends the whole list of degrees when one is added, changed or removed', () => {
    const licence = { title: 'Licence', year: 2010 };
    expect(submit({ academicDegrees: [licence, { title: ' Master ', year: '2015' }] })).toEqual({ academicDegrees: [licence, { title: 'Master', year: 2015 }] });
    expect(submit({ academicDegrees: [] })).toEqual({ academicDegrees: [] });
  });

  it('asks the teacher for the year of each degree', () => {
    for (const year of [null, '', 1900, new Date().getFullYear() + 1]) {
      expect(schema.safeParse({ ...ownProfileDefaults(profile), academicDegrees: [{ title: 'Master', year }] }).success, String(year)).toBe(false);
    }
  });

  it('clears an optional detail left blank', () => {
    expect(submit({ emergencyContact: '', emergencyPhone: '' })).toEqual({ emergencyContact: null, emergencyPhone: null });
  });

  it('keeps the name, CIN, phone and address required', () => {
    for (const field of ['name', 'cin', 'phone', 'address']) {
      expect(schema.safeParse({ ...ownProfileDefaults(profile), [field]: '' }).success, field).toBe(false);
    }
  });
});
