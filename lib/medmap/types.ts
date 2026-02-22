import type { MedMapIllness } from '@/lib/graph-layout';

export type DrawerIllnessDetails = {
  since: string;
  doctor: string;
  specialty: string;
  notes: string;
};

export type DrawerMedDetails = {
  name: string;
  dosage: string;
  frequency: string;
  since: string;
  end_date: string | null;
  expired: boolean;
  adherence: 'Taken today' | 'Pending today';
  notes: string;
  interaction: boolean;
};

export interface MedMapPayload {
  patientName: string;
  illnesses: MedMapIllness[];
  illnessDetails: Record<string, DrawerIllnessDetails>;
  medicationDetails: Record<string, DrawerMedDetails>;
  hasData: boolean;
}

export const INITIAL_PAYLOAD: MedMapPayload = {
  patientName: 'Patient',
  illnesses: [],
  illnessDetails: {},
  medicationDetails: {},
  hasData: false,
};
