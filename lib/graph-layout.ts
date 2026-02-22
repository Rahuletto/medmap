export const CANVAS_W = 360;
export const CANVAS_H = 640;
export const CX = CANVAS_W / 2;
export const CY = CANVAS_H / 2;

export type GraphNodeType = 'patient' | 'illness' | 'doctor' | 'medication';

export interface MedMapMedication {
  id: string;
  name: string;
  dosage?: string | null;
  frequency?: string | null;
  interaction?: boolean;
}

export interface MedMapDoctor {
  id: string;
  name: string;
  specialty: string;
  illnessLabels: string[];
}

export interface MedMapIllness {
  id: string;
  label: string;
  icon?: string;
  color?: string;
  summary?: string;
  doctorName?: string;
  specialty?: string;
  medications: MedMapMedication[];
}

export interface GraphNode {
  id: string;
  type: GraphNodeType;
  x: number;
  y: number;
  r: number;
  label: string;
  icon?: string;
  sub?: string;
  color?: string;
  parentId?: string;
  illnessFull?: MedMapIllness;
  medFull?: MedMapMedication;
  doctorFull?: MedMapDoctor;
}

export interface GraphEdge {
  from: string;
  to: string;
  sub?: boolean;
  warn?: boolean;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

const ILLNESS_COLORS = ['#E5E7EB', '#E2E8F0', '#E5E5E5', '#F1F5F9', '#E4E4E7', '#F3F4F6'];

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function polarPoint(centerX: number, centerY: number, radius: number, angleRad: number) {
  return {
    x: centerX + Math.cos(angleRad) * radius,
    y: centerY + Math.sin(angleRad) * radius,
  };
}

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'node';

export function buildGraph(illnesses: MedMapIllness[]): GraphData {
  const patientNode: GraphNode = {
    id: 'patient',
    type: 'patient',
    x: CX,
    y: CY,
    r: 22,
    label: 'Patient',
    icon: 'user-round',
    color: '#F5F5F5',
  };

  if (!illnesses.length) {
    return { nodes: [patientNode], edges: [] };
  }

  const baseRadius = clamp(118 + illnesses.length * 9, 122, 196);
  const nodes: GraphNode[] = [patientNode];
  const illnessNodeById = new Map<string, GraphNode>();
  const doctorNodeById = new Map<string, GraphNode>();
  const medicationNodeById = new Map<string, GraphNode>();
  const edgeKeys = new Set<string>();
  const edges: GraphEdge[] = [];

  const pushEdge = (from: string, to: string, extra?: Pick<GraphEdge, 'sub' | 'warn'>) => {
    const key = `${from}->${to}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({
      from,
      to,
      ...extra,
    });
  };

  illnesses.forEach((illness, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / illnesses.length;
    const point = polarPoint(CX, CY, baseRadius, angle);
    const color = illness.color ?? ILLNESS_COLORS[index % ILLNESS_COLORS.length];

    const node: GraphNode = {
      id: illness.id,
      type: 'illness',
      x: point.x,
      y: point.y,
      r: 24,
      label: illness.label,
      icon: illness.icon ?? '🩺',
      sub: illness.summary,
      color,
      illnessFull: {
        ...illness,
        color,
      },
    };

    nodes.push(node);
    illnessNodeById.set(node.id, node);
    pushEdge('patient', node.id);
  });

  illnesses.forEach((illness, index) => {
    const illnessNode = illnessNodeById.get(illness.id);
    if (!illnessNode) return;

    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / illnesses.length;

    const doctorName = illness.doctorName?.trim();
    if (doctorName) {
      const specialty = illness.specialty?.trim() || 'General';
      const doctorId = `doctor:${slugify(`${doctorName}-${specialty}`)}`;
      const existingDoctor = doctorNodeById.get(doctorId);

      if (existingDoctor) {
        const labels = new Set(existingDoctor.doctorFull?.illnessLabels ?? []);
        labels.add(illness.label);
        existingDoctor.doctorFull = {
          id: doctorId,
          name: doctorName,
          specialty,
          illnessLabels: [...labels],
        };
      } else {
        const point = polarPoint(illnessNode.x, illnessNode.y, illnessNode.r + 86, angle);
        const prefixedName = doctorName.toLowerCase().startsWith('dr.') ? doctorName : `Dr. ${doctorName}`;
        const doctorNode: GraphNode = {
          id: doctorId,
          type: 'doctor',
          x: point.x,
          y: point.y,
          r: 18,
          label: prefixedName,
          icon: 'briefcase-medical',
          sub: specialty,
          color: '#DBEAFE',
          doctorFull: {
            id: doctorId,
            name: doctorName,
            specialty,
            illnessLabels: [illness.label],
          },
        };
        doctorNodeById.set(doctorId, doctorNode);
        nodes.push(doctorNode);
      }

      pushEdge(illness.id, doctorId);
    }

    const meds = illness.medications;
    if (!meds.length) return;

    const spread = meds.length <= 2 ? Math.PI / 3 : Math.min(Math.PI / 1.55, Math.PI / 3 + meds.length * 0.22);
    const start = angle + Math.PI - spread / 2;
    const step = meds.length > 1 ? spread / (meds.length - 1) : 0;
    const orbitRadius = illnessNode.r + 74;

    meds.forEach((med, medIndex) => {
      const medId = `medication:${med.id}`;
      const existingMed = medicationNodeById.get(medId);
      if (!existingMed) {
        const medAngle = meds.length === 1 ? angle + Math.PI : start + step * medIndex;
        const point = polarPoint(illnessNode.x, illnessNode.y, orbitRadius, medAngle);
        const medNode: GraphNode = {
          id: medId,
          type: 'medication',
          x: point.x,
          y: point.y,
          r: 16,
          label: med.name,
          icon: 'pill',
          color: illnessNode.color ?? '#E5E7EB',
          medFull: med,
        };
        medicationNodeById.set(medId, medNode);
        nodes.push(medNode);
      }

      pushEdge(illness.id, medId, { sub: true, warn: Boolean(med.interaction) });
    });
  });

  return { nodes, edges };
}
