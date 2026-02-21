// ── Profile ──

export type BloodGroup =
  | 'A+'
  | 'A-'
  | 'B+'
  | 'B-'
  | 'AB+'
  | 'AB-'
  | 'O+'
  | 'O-';

export interface ProfileData {
  full_name?: string | null;
  aadhar_number?: string | null;
  phone_number?: string | null;
  address?: string | null;
  allergies: string[];
  medical_history: string[];
  height_cm?: number | null;
  weight_kg?: number | null;
}

export interface Profile {
  user_id: string;
  blood_group: BloodGroup | null;
  data: ProfileData;
  created_at: string;
  updated_at: string;
}

// ── Emergency Contact ──

export interface EmergencyContact {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  relationship: string;
  created_at: string;
}

export type EmergencyContactInsert = Omit<EmergencyContact, 'id' | 'created_at'>;

// ── Doctor Visit ──

export interface DoctorVisitData {
  doctor_name: string;
  specialty: string;
  diagnosis: string;
  notes: string;
  prescriptions: string[];
}

export interface DoctorVisit {
  id: string;
  user_id: string;
  visit_date: string;
  data: DoctorVisitData;
  created_at: string;
  updated_at: string;
}

export type DoctorVisitInsert = Omit<DoctorVisit, 'id' | 'created_at' | 'updated_at'>;

// ── Medication ──

export interface MedicationData {
  name: string;
  dosage: string;
  frequency: string;
  start_date: string;
  end_date: string | null;
  notes: string;
}

export interface Medication {
  id: string;
  user_id: string;
  active: boolean;
  data: MedicationData;
  created_at: string;
  updated_at: string;
}

export type MedicationInsert = Omit<Medication, 'id' | 'created_at' | 'updated_at'>;

export interface MedicationAdherence {
  id: string;
  user_id: string;
  medication_id: string;
  taken_on: string;
  taken: boolean;
  created_at: string;
  updated_at: string;
}

export type MedicationChecklistPeriod = 'Morning' | 'Evening' | 'Night';

export interface MedicationChecklistItem {
  medication_id: string;
  name: string;
  dose: string;
  period: MedicationChecklistPeriod;
  taken: boolean;
}

export interface RecordsSearchItem {
  id: string;
  type: 'doctor_visit' | 'medication' | 'vital' | 'medical_history';
  title: string;
  subtitle: string;
  keywords: string[];
  sort_date: string;
}

// ── Vitals ──

export type VitalType = 'weight' | 'calories' | 'steps' | 'bpm';

export interface Vital {
  id: string;
  user_id: string;
  type: VitalType;
  value: number;
  recorded_at: string;
  created_at: string;
}

export type VitalInsert = Pick<Vital, 'user_id' | 'type' | 'value'> & {
  recorded_at?: string;
};
