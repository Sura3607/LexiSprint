import type { SVGProps } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Flame,
  Home,
  Lightbulb,
  Link2,
  LogOut,
  RefreshCw,
  Settings,
  Snowflake,
  Sparkles,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';

export interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

export function HomeIcon({ size = 20, ...props }: IconProps) {
  return <Home size={size} aria-hidden="true" {...props} />;
}

export function BookIcon({ size = 20, ...props }: IconProps) {
  return <BookOpen size={size} aria-hidden="true" {...props} />;
}

export function ChartIcon({ size = 20, ...props }: IconProps) {
  return <BarChart3 size={size} aria-hidden="true" {...props} />;
}

export function VolumeIcon({ size = 20, ...props }: IconProps) {
  return <Volume2 size={size} aria-hidden="true" {...props} />;
}

export interface EqualizerIconProps extends IconProps {
  animated?: boolean;
}

export function EqualizerIcon({
  size = 20,
  animated = true,
  ...props
}: EqualizerIconProps) {
  const barClass = animated ? 'animate-eq-bar' : '';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      {...props}
    >
      <rect x="4" y="9" width="3.2" height="11" rx="1.6" className={barClass} />
      <rect
        x="10.4"
        y="4"
        width="3.2"
        height="16"
        rx="1.6"
        className={barClass}
        style={animated ? { animationDelay: '140ms' } : undefined}
      />
      <rect
        x="16.8"
        y="7"
        width="3.2"
        height="13"
        rx="1.6"
        className={barClass}
        style={animated ? { animationDelay: '280ms' } : undefined}
      />
    </svg>
  );
}

export function ChevronDownIcon({ size = 18, ...props }: IconProps) {
  return <ChevronDown size={size} aria-hidden="true" {...props} />;
}

export function LightbulbIcon({ size = 18, ...props }: IconProps) {
  return <Lightbulb size={size} aria-hidden="true" {...props} />;
}

export function FlameIcon({ size = 18, ...props }: IconProps) {
  return <Flame size={size} aria-hidden="true" {...props} />;
}

export function CheckCircleIcon({ size = 20, ...props }: IconProps) {
  return <CheckCircle2 size={size} aria-hidden="true" {...props} />;
}

export function XCircleIcon({ size = 20, ...props }: IconProps) {
  return <XCircle size={size} aria-hidden="true" {...props} />;
}

export function CloseIcon({ size = 20, ...props }: IconProps) {
  return <X size={size} aria-hidden="true" {...props} />;
}

export function RefreshIcon({ size = 18, ...props }: IconProps) {
  return <RefreshCw size={size} aria-hidden="true" {...props} />;
}

export function SparklesIcon({ size = 18, ...props }: IconProps) {
  return <Sparkles size={size} aria-hidden="true" {...props} />;
}

export function SnowflakeIcon({ size = 18, ...props }: IconProps) {
  return <Snowflake size={size} aria-hidden="true" {...props} />;
}

export function ArrowRightIcon({ size = 18, ...props }: IconProps) {
  return <ArrowRight size={size} aria-hidden="true" {...props} />;
}

export function SettingsIcon({ size = 20, ...props }: IconProps) {
  return <Settings size={size} aria-hidden="true" {...props} />;
}

export function DownloadIcon({ size = 18, ...props }: IconProps) {
  return <Download size={size} aria-hidden="true" {...props} />;
}

export function CopyIcon({ size = 18, ...props }: IconProps) {
  return <Copy size={size} aria-hidden="true" {...props} />;
}

export function CheckIcon({ size = 18, ...props }: IconProps) {
  return <Check size={size} aria-hidden="true" {...props} />;
}

export function LogOutIcon({ size = 18, ...props }: IconProps) {
  return <LogOut size={size} aria-hidden="true" {...props} />;
}

export function LinkIcon({ size = 18, ...props }: IconProps) {
  return <Link2 size={size} aria-hidden="true" {...props} />;
}
