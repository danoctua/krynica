import { motion, useReducedMotion } from "motion/react";

type IconProps = { size?: number; className?: string };

function Svg({ size = 18, strokeWidth = 1.8, children, className }: IconProps & {
  strokeWidth?: number;
  children: React.ReactNode;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  );
}

export function Mark({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 21 21" aria-hidden="true" className="fill-rust">
      <rect x="7.7" y="0.7" width="5.6" height="5.6" rx="0.6" />
      <rect x="0.7" y="7.7" width="5.6" height="5.6" rx="0.6" />
      <rect x="14.7" y="7.7" width="5.6" height="5.6" rx="0.6" />
      <rect x="7.7" y="14.7" width="5.6" height="5.6" rx="0.6" />
    </svg>
  );
}

export const SearchIcon = (props: IconProps) => (
  <Svg size={20} {...props}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </Svg>
);

export const CloseIcon = (props: IconProps) => (
  <Svg size={16} strokeWidth={2} {...props}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);

export const ShareIcon = (props: IconProps) => (
  <Svg {...props}>
    <path d="M12 15V3" />
    <path d="m7 8 5-5 5 5" />
    <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
  </Svg>
);

export const CopyIcon = ({ size = 15, ...props }: IconProps) => (
  <Svg size={size} {...props}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </Svg>
);

export const SparkleIcon = (props: IconProps) => (
  <Svg {...props}>
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z" />
  </Svg>
);

export const ChevronIcon = (props: IconProps) => (
  <Svg {...props}>
    <path d="m9 6 6 6-6 6" />
  </Svg>
);

export const CrossIcon = (props: IconProps) => (
  <Svg strokeWidth={2.4} {...props}>
    <path d="M7 7l10 10M17 7 7 17" />
  </Svg>
);

export const SlidersIcon = (props: IconProps) => (
  <Svg {...props}>
    <path d="M4 6h16M4 12h16M4 18h16" />
    <circle cx="9" cy="6" r="1.5" fill="currentColor" />
    <circle cx="15" cy="12" r="1.5" fill="currentColor" />
    <circle cx="10" cy="18" r="1.5" fill="currentColor" />
  </Svg>
);

export const SunIcon = ({ size = 15, ...props }: IconProps) => (
  <Svg size={size} {...props}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
  </Svg>
);

export const MoonIcon = ({ size = 15, ...props }: IconProps) => (
  <Svg size={size} {...props}>
    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
  </Svg>
);

export const MonitorIcon = ({ size = 15, ...props }: IconProps) => (
  <Svg size={size} {...props}>
    <rect x="2" y="3" width="20" height="14" rx="2" />
    <path d="M8 21h8M12 17v4" />
  </Svg>
);

export const BookIcon = (props: IconProps) => (
  <Svg {...props}>
    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
  </Svg>
);

/** The tick draws itself in. */
export function CheckIcon({ size = 18 }: IconProps) {
  const reduced = useReducedMotion();
  return (
    <Svg size={size} strokeWidth={2.4}>
      <motion.path
        d="m5 12.5 4.5 4.5L19 7.5"
        initial={reduced ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.26, delay: 0.12, ease: "easeOut" }}
      />
    </Svg>
  );
}
