export const CANVAS_W = 360;
export const CANVAS_H = 640;
export const CX = CANVAS_W / 2;
export const CY = CANVAS_H / 2;

export type GraphNodeType = 'patient' | 'illness' | 'medSub';

export interface MedMapMedication {
  id: string;
  name: string;
  dosage?: string | null;
  frequency?: string | null;
  interaction?: boolean;
}

export interface MedMapIllness {
  id: string;
  label: string;
  icon?: string;
  color?: string;
  summary?: string;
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

const ILLNESS_COLORS = ['#FF7675', '#A78BFA', '#22D3EE', '#F59E0B', '#34D399', '#F472B6'];

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function polarPoint(centerX: number, centerY: number, radius: number, angleRad: number) {
  return {
    x: centerX + Math.cos(angleRad) * radius,
    y: centerY + Math.sin(angleRad) * radius,
  };
}

export function buildGraph(illnesses: MedMapIllness[]): GraphData {
  const patientNode: GraphNode = {
    id: 'patient',
    type: 'patient',
    x: CX,
    y: CY,
    r: 32,
    label: 'Patient',
    icon: '👤',
    color: '#00C9A7',
  };

  if (!illnesses.length) {
    return { nodes: [patientNode], edges: [] };
  }

  const baseRadius = clamp(118 + illnesses.length * 9, 122, 196);
  const nodes: GraphNode[] = [patientNode];
  const edges: GraphEdge[] = [];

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
    edges.push({ from: 'patient', to: node.id });
  });

  return { nodes, edges };
}

export function getMedSubNodes(illnessNode: GraphNode): GraphNode[] {
  const meds = illnessNode.illnessFull?.medications ?? [];
  if (!meds.length) return [];

  const spread = (2 * Math.PI) / Math.max(meds.length, 3);
  const orbitRadius = illnessNode.r + 76;

  return meds.map((med, index) => {
    const angle = -Math.PI / 2 + index * spread;
    const point = polarPoint(illnessNode.x, illnessNode.y, orbitRadius, angle);

    return {
      id: `${illnessNode.id}::${med.id}`,
      type: 'medSub',
      parentId: illnessNode.id,
      x: point.x,
      y: point.y,
      r: 14,
      label: med.name,
      icon: '💊',
      color: illnessNode.color ?? '#00C9A7',
      medFull: med,
    };
  });
}
