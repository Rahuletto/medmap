import { supabase } from '@/lib/supabase';
import type { Vital, VitalInsert, VitalType } from '@/lib/types';

const VITAL_TYPES: VitalType[] = ['weight', 'calories', 'steps', 'bpm'];

export async function getLatestVitals(
  userId: string
): Promise<Record<VitalType, Vital | null>> {
  const result: Record<VitalType, Vital | null> = {
    weight: null,
    calories: null,
    steps: null,
    bpm: null,
  };

  const promises = VITAL_TYPES.map(async (type) => {
    const { data } = await supabase
      .from('vitals')
      .select('*')
      .eq('user_id', userId)
      .eq('type', type)
      .order('recorded_at', { ascending: false })
      .limit(1)
      .single();

    if (data) result[type] = data;
  });

  await Promise.all(promises);
  return result;
}

export async function addVital(vital: VitalInsert): Promise<void> {
  const { error } = await supabase.from('vitals').insert({
    user_id: vital.user_id,
    type: vital.type,
    value: vital.value,
    recorded_at: vital.recorded_at ?? new Date().toISOString(),
  });
  if (error) throw error;
}

export async function getVitalHistory(
  userId: string,
  type: VitalType
): Promise<Vital[]> {
  const { data, error } = await supabase
    .from('vitals')
    .select('*')
    .eq('user_id', userId)
    .eq('type', type)
    .order('recorded_at', { ascending: false })
    .limit(30);

  if (error) throw error;
  return data ?? [];
}
