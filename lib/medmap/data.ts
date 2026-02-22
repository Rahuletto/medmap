import type { MedMapIllness } from '@/lib/graph-layout';
import {
  getDoctorVisits,
  getMedicationChecklist,
  getMedications,
  getProfile,
} from '@/lib/medical-records';
import { getLatestVitals } from '@/lib/vitals';
import type { DrawerMedDetails, MedMapPayload } from '@/lib/medmap/types';

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'general-care';

const prettyDate = (value?: string | null) => {
  if (!value) return 'Unknown';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString();
};

const mapDiagnosisIcon = (diagnosis: string) => {
  const text = diagnosis.toLowerCase();
  if (text.includes('diabet')) return 'droplets';
  if (text.includes('asthma') || text.includes('lung')) return 'stethoscope';
  if (text.includes('heart') || text.includes('cardio') || text.includes('hypert')) return 'heart-pulse';
  if (text.includes('lipid') || text.includes('cholesterol')) return 'flask-conical';
  return 'stethoscope';
};

const mapIllnessColor = (diagnosis: string) => {
  const text = diagnosis.toLowerCase();
  if (text.includes('heart') || text.includes('cardio') || text.includes('hypert')) return '#E5E7EB';
  if (text.includes('diabet') || text.includes('metabolic') || text.includes('obesity')) return '#E2E8F0';
  if (text.includes('lipid') || text.includes('cholesterol') || text.includes('ldl')) return '#E4E4E7';
  return '#F1F5F9';
};

const inferMedicationInteraction = (notes: string, frequency: string) => {
  const text = `${notes} ${frequency}`.toLowerCase();
  return text.includes('interaction') || text.includes('avoid with') || text.includes('contraind');
};

const extractMedicationDiagnosis = (notes: string) => {
  const match = notes.match(/(?:^|\n)\s*diagnosis\s*:\s*(.+)\s*$/im);
  return match?.[1]?.trim() || null;
};

export async function loadMedMapPayload(userId: string): Promise<MedMapPayload> {
  const today = new Date().toISOString().slice(0, 10);

  const [profile, visits, medications, checklist, latestVitals] = await Promise.all([
    getProfile(userId),
    getDoctorVisits(userId),
    getMedications(userId, false), // load all including expired so they appear in graph
    getMedicationChecklist(userId, today),
    getLatestVitals(userId),
  ]);

  const patientName = profile?.data.full_name?.trim() || 'Patient';
  const adherenceMap = new Map(checklist.map((item) => [item.medication_id, item.taken]));

  const illnessMap = new Map<
    string,
    {
      illness: MedMapIllness;
      details: {
        since: string;
        doctor: string;
        specialty: string;
        notes: string;
      };
      visitIds: Set<string>;
    }
  >();

  const createOrGetIllness = (
    key: string,
    label: string,
    diagnosis: string,
    doctorName: string,
    specialty: string,
    notes: string,
    visitDate: string,
    visitId: string
  ) => {
    const existing = illnessMap.get(key);
    if (existing) {
      existing.visitIds.add(visitId);
      if (new Date(visitDate).getTime() >= new Date(existing.details.since).getTime()) {
        existing.details = {
          since: visitDate,
          doctor: doctorName || existing.details.doctor,
          specialty: specialty || existing.details.specialty,
          notes: notes || existing.details.notes,
        };
        existing.illness.summary = notes || diagnosis || label;
        existing.illness.doctorName = doctorName || existing.illness.doctorName;
        existing.illness.specialty = specialty || existing.illness.specialty;
      }
      return existing;
    }

    const created = {
      illness: {
        id: key,
        label,
        icon: mapDiagnosisIcon(diagnosis || label),
        color: mapIllnessColor(diagnosis || label),
        summary: notes || diagnosis || label,
        doctorName: doctorName || 'Unknown doctor',
        specialty: specialty || 'General',
        medications: [],
      },
      details: {
        since: visitDate,
        doctor: doctorName || 'Unknown doctor',
        specialty: specialty || 'General',
        notes: notes || 'No notes',
      },
      visitIds: new Set([visitId]),
    };

    illnessMap.set(key, created);
    return created;
  };

  for (const visit of visits) {
    const diagnosis = visit.data.diagnosis?.trim() || 'General Care';
    const illnessId = slugify(diagnosis);
    createOrGetIllness(
      illnessId,
      diagnosis,
      diagnosis,
      visit.data.doctor_name,
      visit.data.specialty,
      visit.data.notes,
      visit.visit_date,
      visit.id
    );
  }

  if (!illnessMap.size) {
    createOrGetIllness(
      'general-care',
      'General Care',
      'General Care',
      'Unknown doctor',
      'General',
      'No doctor visits available yet',
      new Date().toISOString(),
      'fallback'
    );
  }

  const illnessEntries = [...illnessMap.entries()];

  const findBestIllnessForMedication = (medication: (typeof medications)[number]) => {
    const linkedDiagnosis = extractMedicationDiagnosis(medication.data.notes || '');
    if (linkedDiagnosis) {
      const exactKey = slugify(linkedDiagnosis);
      if (illnessMap.has(exactKey)) return exactKey;

      const linkedText = linkedDiagnosis.toLowerCase();
      const fuzzyMatch = illnessEntries.find(([, bucket]) => {
        const label = bucket.illness.label.toLowerCase();
        return label === linkedText || label.includes(linkedText) || linkedText.includes(label);
      });

      if (fuzzyMatch) return fuzzyMatch[0];
    }

    const medName = medication.data.name.toLowerCase();

    for (const [illnessId, bucket] of illnessEntries) {
      for (const visit of visits) {
        if (!bucket.visitIds.has(visit.id)) continue;
        const prescribed = visit.data.prescriptions.some((item) => item.toLowerCase().includes(medName));
        if (prescribed) return illnessId;
      }
    }

    return illnessEntries[0]?.[0] ?? 'general-care';
  };

  const medicationDetails: Record<string, DrawerMedDetails> = {};

  for (const medication of medications) {
    const illnessId = findBestIllnessForMedication(medication);
    const bucket = illnessMap.get(illnessId);
    if (!bucket) continue;

    const interaction = inferMedicationInteraction(medication.data.notes, medication.data.frequency);

    bucket.illness.medications.push({
      id: medication.id,
      name: medication.data.name || 'Medication',
      dosage: medication.data.dosage || '',
      frequency: medication.data.frequency || '',
      interaction,
    });

    const endDate = medication.data.end_date ?? null;
    const expired = endDate !== null && endDate < today;

    medicationDetails[medication.id] = {
      name: medication.data.name || 'Medication',
      dosage: medication.data.dosage || 'N/A',
      frequency: medication.data.frequency || 'N/A',
      since: prettyDate(medication.data.start_date),
      end_date: endDate,
      expired,
      adherence: adherenceMap.get(medication.id) ? 'Taken today' : 'Pending today',
      notes: medication.data.notes || 'No notes',
      interaction,
    };
  }

  const illnessDetails: MedMapPayload['illnessDetails'] = {};
  for (const [key, value] of illnessMap.entries()) {
    illnessDetails[key] = {
      since: prettyDate(value.details.since),
      doctor: value.details.doctor,
      specialty: value.details.specialty,
      notes: value.details.notes,
    };

    const vitalsSummary = [
      latestVitals.bpm ? `BPM ${latestVitals.bpm.value}` : null,
      latestVitals.weight ? `Wt ${latestVitals.weight.value}` : null,
    ]
      .filter(Boolean)
      .join(' • ');

    if (vitalsSummary && value.illness.summary) {
      value.illness.summary = `${value.illness.summary} • ${vitalsSummary}`;
    }
  }

  const illnesses = [...illnessMap.values()]
    .map((entry) => entry.illness)
    .sort((a, b) => b.medications.length - a.medications.length);

  return {
    patientName,
    illnesses,
    illnessDetails,
    medicationDetails,
    hasData: illnesses.some((item) => item.medications.length > 0) || visits.length > 0,
  };
}
