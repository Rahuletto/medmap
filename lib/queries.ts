import { supabase } from './supabase';

export async function getUserContext(userId: string): Promise<string> {
  const [{ data: profile }, { data: medications }, { data: visits }] = await Promise.all([
    supabase
      .from('profiles')
      .select('full_name, blood_group, allergies, medical_history, height_cm, weight_kg')
      .eq('user_id', userId)
      .single(),

    supabase
      .from('medications')
      .select('name, dosage, frequency, start_date, end_date, notes, active')
      .eq('user_id', userId)
      .order('start_date', { ascending: false }),

    supabase
      .from('doctor_visits')
      .select('visit_date, doctor_name, specialty, diagnosis, prescriptions, notes')
      .eq('user_id', userId)
      .order('visit_date', { ascending: false })
      .limit(20),
  ]);

  return `
PATIENT PROFILE:
Name: ${profile?.full_name ?? 'unknown'}
Blood Group: ${profile?.blood_group ?? 'unknown'}
Allergies: ${(profile?.allergies ?? []).join(', ') || 'none recorded'}
Medical History: ${(profile?.medical_history ?? []).join(', ') || 'none recorded'}

MEDICATIONS (all time):
${
  medications?.length
    ? medications.map(m =>
        `• ${m.name} ${m.dosage ?? ''} ${m.frequency ?? ''}
         Status: ${m.active ? 'ACTIVE' : 'STOPPED'}
         From: ${m.start_date ?? 'unknown'}${m.end_date ? ` to ${m.end_date}` : ''}
         Notes: ${m.notes ?? 'none'}`
      ).join('\n')
    : 'No medications recorded'
}

DOCTOR VISITS:
${
  visits?.length
    ? visits.map(v =>
        `• ${v.visit_date} — Dr. ${v.doctor_name} (${v.specialty ?? 'General'})
         Diagnosis: ${v.diagnosis ?? 'not recorded'}
         Prescribed: ${(v.prescriptions ?? []).join(', ') || 'none'}
         Notes: ${v.notes ?? 'none'}`
      ).join('\n')
    : 'No visits recorded'
}

`.trim();
}