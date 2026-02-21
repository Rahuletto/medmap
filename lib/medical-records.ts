import { supabase } from '@/lib/supabase';
import type {
  BloodGroup,
  DoctorVisit,
  DoctorVisitData,
  DoctorVisitInsert,
  EmergencyContact,
  EmergencyContactInsert,
  Medication,
  MedicationData,
  MedicationInsert,
  Profile,
  ProfileData,
} from '@/lib/types';

function ensureStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeContactValue(value: string | null | undefined) {
  return (value ?? '').trim().toLowerCase();
}

function normalizePhoneValue(value: string | null | undefined) {
  return (value ?? '').replace(/\s+/g, '');
}

function isMissingPhoneColumnError(error: unknown) {
  const message =
    typeof error === 'object' && error && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : String(error ?? '');
  return message.includes('phone_number');
}

// ── Profile ──

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) return null;

  return {
    user_id: data.user_id,
    blood_group: data.blood_group,
    data: {
      full_name: data.full_name ?? null,
      aadhar_number: data.aadhar_number ?? null,
      phone_number: data.phone_number ?? null,
      address: data.address ?? null,
      allergies: ensureStringArray(data.allergies),
      medical_history: ensureStringArray(data.medical_history),
      height_cm: data.height_cm == null ? null : Number(data.height_cm),
      weight_kg: data.weight_kg == null ? null : Number(data.weight_kg),
    },
    created_at: data.created_at,
    updated_at: data.updated_at,
  };
}

export async function upsertProfile(
  userId: string,
  bloodGroup: BloodGroup | null,
  profileData: ProfileData
): Promise<void> {
  const payload = {
    user_id: userId,
    full_name: profileData.full_name?.trim() ?? '',
    aadhar_number: profileData.aadhar_number?.trim() ?? '',
    phone_number: profileData.phone_number?.trim() ?? null,
    address: profileData.address?.trim() ?? null,
    blood_group: bloodGroup,
    height_cm: profileData.height_cm ?? null,
    weight_kg: profileData.weight_kg ?? null,
    allergies: profileData.allergies ?? [],
    medical_history: profileData.medical_history ?? [],
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase.from('profiles').upsert(payload);
  if (!error) return;
  if (!isMissingPhoneColumnError(error)) throw error;

  const { phone_number: _phoneNumber, ...payloadWithoutPhone } = payload;
  const { error: fallbackError } = await supabase.from('profiles').upsert(payloadWithoutPhone);
  if (fallbackError) throw fallbackError;
}

// ── Emergency Contacts ──

export async function getEmergencyContacts(userId: string): Promise<EmergencyContact[]> {
  const { data, error } = await supabase
    .from('emergency_contacts')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  const unique = new Map<string, EmergencyContact>();
  for (const row of data ?? []) {
    const key = `${normalizeContactValue(row.name)}::${normalizePhoneValue(row.phone)}`;
    if (!unique.has(key)) {
      unique.set(key, row);
    }
  }

  return [...unique.values()];
}

export async function addEmergencyContact(contact: EmergencyContactInsert): Promise<void> {
  const normalizedName = contact.name.trim();
  const normalizedPhone = normalizePhoneValue(contact.phone);

  const { data: existingRows, error: lookupError } = await supabase
    .from('emergency_contacts')
    .select('id,name,phone')
    .eq('user_id', contact.user_id)
    .eq('phone', normalizedPhone);

  if (lookupError) throw lookupError;

  const alreadyExists = (existingRows ?? []).some(
    (row) => normalizeContactValue(row.name) === normalizeContactValue(normalizedName)
  );

  if (alreadyExists) return;

  const { error } = await supabase.from('emergency_contacts').insert({
    ...contact,
    name: normalizedName,
    phone: normalizedPhone,
  });
  if (error) throw error;
}

export async function updateEmergencyContact(
  id: string,
  updates: Partial<Omit<EmergencyContactInsert, 'user_id'>>
): Promise<void> {
  const { error } = await supabase.from('emergency_contacts').update(updates).eq('id', id);
  if (error) throw error;
}

export async function deleteEmergencyContact(id: string): Promise<void> {
  const { error } = await supabase.from('emergency_contacts').delete().eq('id', id);
  if (error) throw error;
}

// ── Doctor Visits ──

export async function getDoctorVisits(userId: string): Promise<DoctorVisit[]> {
  const { data, error } = await supabase
    .from('doctor_visits')
    .select('*')
    .eq('user_id', userId)
    .order('visit_date', { ascending: false });

  if (error) throw error;

  return (data ?? []).map((row) => {
    return {
      id: row.id,
      user_id: row.user_id,
      visit_date: row.visit_date,
      data: {
        doctor_name: row.doctor_name ?? '',
        specialty: row.specialty ?? '',
        diagnosis: row.diagnosis ?? '',
        notes: row.notes ?? '',
        prescriptions: ensureStringArray(row.prescriptions),
      },
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  });
}

export async function addDoctorVisit(visit: DoctorVisitInsert): Promise<void> {
  const { error } = await supabase.from('doctor_visits').insert({
    user_id: visit.user_id,
    visit_date: visit.visit_date,
    doctor_name: visit.data.doctor_name,
    specialty: visit.data.specialty,
    diagnosis: visit.data.diagnosis,
    notes: visit.data.notes,
    prescriptions: visit.data.prescriptions,
  });

  if (error) throw error;
}

export async function updateDoctorVisit(
  id: string,
  userId: string,
  visitDate: string,
  visitData: DoctorVisitData
): Promise<void> {
  const { error } = await supabase
    .from('doctor_visits')
    .update({
      visit_date: visitDate,
      doctor_name: visitData.doctor_name,
      specialty: visitData.specialty,
      diagnosis: visitData.diagnosis,
      notes: visitData.notes,
      prescriptions: visitData.prescriptions,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) throw error;
}

export async function deleteDoctorVisit(id: string): Promise<void> {
  const { error } = await supabase.from('doctor_visits').delete().eq('id', id);
  if (error) throw error;
}

// ── Medications ──

export async function getMedications(
  userId: string,
  activeOnly = false
): Promise<Medication[]> {
  let query = supabase
    .from('medications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (activeOnly) {
    query = query.eq('active', true);
  }

  const { data, error } = await query;

  if (error) throw error;

  return (data ?? []).map((row) => {
    return {
      id: row.id,
      user_id: row.user_id,
      active: row.active,
      data: {
        name: row.name ?? '',
        dosage: row.dosage ?? '',
        frequency: row.frequency ?? '',
        start_date: row.start_date ?? '',
        end_date: row.end_date ?? null,
        notes: row.notes ?? '',
      },
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  });
}

export async function addMedication(medication: MedicationInsert): Promise<void> {
  const { error } = await supabase.from('medications').insert({
    user_id: medication.user_id,
    active: medication.active,
    name: medication.data.name,
    dosage: medication.data.dosage,
    frequency: medication.data.frequency,
    start_date: medication.data.start_date,
    end_date: medication.data.end_date,
    notes: medication.data.notes,
  });

  if (error) throw error;
}

export async function updateMedication(
  id: string,
  userId: string,
  active: boolean,
  medicationData: MedicationData
): Promise<void> {
  const { error } = await supabase
    .from('medications')
    .update({
      active,
      name: medicationData.name,
      dosage: medicationData.dosage,
      frequency: medicationData.frequency,
      start_date: medicationData.start_date,
      end_date: medicationData.end_date,
      notes: medicationData.notes,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) throw error;
}

export async function deleteMedication(id: string): Promise<void> {
  const { error } = await supabase.from('medications').delete().eq('id', id);
  if (error) throw error;
}
