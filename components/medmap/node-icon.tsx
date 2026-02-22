import {
  BriefcaseMedical,
  Droplets,
  FlaskConical,
  HeartPulse,
  Pill,
  Stethoscope,
  UserRound,
  type LucideIcon,
} from 'lucide-react-native';
import * as React from 'react';

type Props = {
  icon?: string;
  size: number;
  color: string;
  strokeWidth?: number;
};

const ICON_MAP: Record<string, LucideIcon> = {
  'briefcase-medical': BriefcaseMedical,
  droplets: Droplets,
  'flask-conical': FlaskConical,
  'heart-pulse': HeartPulse,
  pill: Pill,
  stethoscope: Stethoscope,
  'user-round': UserRound,
};

export const NodeIcon = ({ icon, size, color, strokeWidth = 2.1 }: Props) => {
  const Icon = ICON_MAP[(icon ?? '').toLowerCase()] ?? Stethoscope;
  return <Icon size={size} color={color} strokeWidth={strokeWidth} />;
};
