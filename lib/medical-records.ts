import { supabase } from '@/lib/supabase';
import type {
  BloodGroup,
  DoctorVisit,
  DoctorVisitData,
  DoctorVisitInsert,
  EmergencyContact,
  EmergencyContactInsert,
  MedicationChecklistItem,
  Medication,
  MedicationAdherence,
  MedicationData,
  MedicationInsert,
  Profile,
  ProfileData,
  RecordsSearchItem,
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

function toAadharDigits(value: string | null | undefined) {
  return (value ?? '').replace(/\D/g, '').slice(0, 12);
}

function formatAadharFromDigits(digits: string) {
  const p1 = digits.slice(0, 4);
  const p2 = digits.slice(4, 8);
  const p3 = digits.slice(8, 12);
  return [p1, p2, p3].join('-');
}

function createPlaceholderAadhar(userId: string) {
  let seed = 0;
  for (let index = 0; index < userId.length; index += 1) {
    seed = (seed * 33 + userId.charCodeAt(index)) % 1000000000;
  }

  const digits = Array.from({ length: 12 }, (_, index) => {
    seed = (seed * 1664525 + 1013904223 + index) % 1000000000;
    return String(seed % 10);
  }).join('');

  const safeDigits = digits.startsWith('0') ? `9${digits.slice(1)}` : digits;
  return formatAadharFromDigits(safeDigits);
}

function resolveAadharNumber(userId: string, value: string | null | undefined) {
  const digits = toAadharDigits(value);
  if (digits.length === 12) {
    return formatAadharFromDigits(digits);
  }
  return createPlaceholderAadhar(userId);
}

// ── Profile ──

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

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
    aadhar_number: resolveAadharNumber(userId, profileData.aadhar_number),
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

export async function deleteDoctorVisit(id: string, userId: string): Promise<void> {
  // Fetch the visit first so we can match its medications
  const { data: visit, error: fetchError } = await supabase
    .from('doctor_visits')
    .select('visit_date, diagnosis')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) throw fetchError;

  // Delete all medications that were created from this visit:
  // matched by user_id + start_date + notes starting with "Diagnosis: <diagnosis>"
  if (visit) {
    const diagnosisPrefix = `Diagnosis: ${visit.diagnosis ?? ''}`;
    await supabase
      .from('medications')
      .delete()
      .eq('user_id', userId)
      .eq('start_date', visit.visit_date)
      .like('notes', `${diagnosisPrefix}%`);
  }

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

export async function restartMedication(id: string, days: number): Promise<void> {
  const today = new Date();
  const startDate = today.toISOString().slice(0, 10);
  const end = new Date(today);
  end.setDate(end.getDate() + days);
  const endDate = end.toISOString().slice(0, 10);
  const { error } = await supabase
    .from('medications')
    .update({
      active: true,
      start_date: startDate,
      end_date: endDate,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) throw error;
}

function inferMedicationPeriod(frequency: string | null | undefined): MedicationChecklistItem['period'] {
  const normalized = (frequency ?? '').toLowerCase();
  if (normalized.includes('night')) return 'Night';
  if (normalized.includes('evening')) return 'Evening';
  return 'Morning';
}

export async function getMedicationChecklist(
  userId: string,
  takenOn: string
): Promise<MedicationChecklistItem[]> {
  // Only fetch medications that are active AND whose date range covers today:
  //   start_date <= today  AND  (end_date IS NULL OR end_date >= today)
  const { data: medications, error: medicationsError } = await supabase
    .from('medications')
    .select('id,name,dosage,frequency,active,start_date,end_date')
    .eq('user_id', userId)
    .eq('active', true)
    .lte('start_date', takenOn)
    .or(`end_date.is.null,end_date.gte.${takenOn}`)
    .order('created_at', { ascending: false });

  if (medicationsError) throw medicationsError;

  const { data: adherenceRows, error: adherenceError } = await supabase
    .from('medication_adherence')
    .select('medication_id,taken')
    .eq('user_id', userId)
    .eq('taken_on', takenOn);

  if (adherenceError) throw adherenceError;

  const takenMap = new Map<string, boolean>();
  for (const row of adherenceRows ?? []) {
    takenMap.set(row.medication_id, Boolean(row.taken));
  }

  return (medications ?? []).map((row) => ({
    medication_id: row.id,
    name: row.name ?? 'Untitled medication',
    dose: row.dosage ?? '',
    period: inferMedicationPeriod(row.frequency),
    taken: takenMap.get(row.id) ?? false,
  }));
}

export async function setMedicationTaken(
  userId: string,
  medicationId: string,
  takenOn: string,
  taken: boolean
): Promise<void> {
  const payload: Omit<MedicationAdherence, 'id' | 'created_at' | 'updated_at'> = {
    user_id: userId,
    medication_id: medicationId,
    taken_on: takenOn,
    taken,
  };

  const { error } = await supabase
    .from('medication_adherence')
    .upsert(payload, { onConflict: 'user_id,medication_id,taken_on' });
  if (error) throw error;
}

export async function getRecordsSearchItems(userId: string): Promise<RecordsSearchItem[]> {
  const [profile, visits, medications, vitalsResult] = await Promise.all([
    getProfile(userId),
    getDoctorVisits(userId),
    getMedications(userId),
    supabase
      .from('vitals')
      .select('id,type,value,recorded_at')
      .eq('user_id', userId)
      .order('recorded_at', { ascending: false })
      .limit(100),
  ]);

  if (vitalsResult.error) throw vitalsResult.error;

  const medicalHistoryItems: RecordsSearchItem[] = (profile?.data.medical_history ?? []).map(
    (entry, index) => ({
      id: `mh-${index}-${entry}`,
      type: 'medical_history',
      title: entry,
      subtitle: 'Medical history',
      keywords: [entry, 'medical history'],
      sort_date: profile?.updated_at ?? profile?.created_at ?? new Date(0).toISOString(),
    })
  );

  const visitItems: RecordsSearchItem[] = visits.map((visit) => ({
    id: `dv-${visit.id}`,
    type: 'doctor_visit',
    title: visit.data.doctor_name || 'Doctor Visit',
    subtitle: `${visit.visit_date} • ${visit.data.specialty || 'General'}`,
    keywords: [
      visit.data.doctor_name,
      visit.data.specialty,
      visit.data.diagnosis,
      visit.data.notes,
      ...visit.data.prescriptions,
    ].filter(Boolean),
    sort_date: visit.visit_date,
  }));

  const medicationItems: RecordsSearchItem[] = medications.map((medication) => ({
    id: `med-${medication.id}`,
    type: 'medication',
    title: medication.data.name || 'Medication',
    subtitle: `${medication.data.dosage || 'No dose'} • ${medication.data.frequency || 'No frequency'}`,
    keywords: [
      medication.data.name,
      medication.data.dosage,
      medication.data.frequency,
      medication.data.notes,
    ].filter(Boolean),
    sort_date: medication.updated_at ?? medication.created_at,
  }));

  const vitalItems: RecordsSearchItem[] = (vitalsResult.data ?? []).map((vital) => ({
    id: `vital-${vital.id}`,
    type: 'vital',
    title: `${String(vital.type).toUpperCase()} • ${vital.value}`,
    subtitle: new Date(vital.recorded_at).toLocaleString(),
    keywords: [String(vital.type), String(vital.value)],
    sort_date: vital.recorded_at,
  }));

  return [...medicalHistoryItems, ...visitItems, ...medicationItems, ...vitalItems].sort((a, b) =>
    b.sort_date.localeCompare(a.sort_date)
  );
}
