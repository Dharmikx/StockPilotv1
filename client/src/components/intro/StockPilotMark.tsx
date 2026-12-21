import React from 'react';

export const BRAND_COLORS = {
  base: '#0b1220',
  amber: '#FF9F1C',
  cyan: '#35D6F5',
  softText: '#B9C2F0',
} as const;

export interface StockPilotMarkProps {
  size?: number | string;
  className?: string;
  style?: React.CSSProperties;
  strokeWidth?: number;
  title?: string;
}

/**
 * Reusable geometric brand mark for StockPilot ERP:
 * Isometric stock crate in safety-amber (#FF9F1C) with an upward pilot chevron in electric cyan (#35D6F5).
 * Designed cleanly at 100x100 viewBox for navbar, favicon, and intro morph lockup.
 */
export const StockPilotMark: React.FC<StockPilotMarkProps> = ({
  size = 32,
  className,
  style,
  strokeWidth = 6,
  title = 'StockPilot ERP',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 100 100"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={style}
    role="img"
    aria-label={title}
  >
    {/* Isometric crate outer hexagon & inner edges (Stock) */}
    <path
      d="M50 6 L90 28 L90 72 L50 94 L10 72 L10 28 Z"
      stroke={BRAND_COLORS.amber}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M10 28 L50 50 L90 28 M50 50 L50 94"
      stroke={BRAND_COLORS.amber}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Upward pilot chevron nested cleanly on top isometric diamond face (Pilot) */}
    <path
      d="M34 36 L50 24 L66 36"
      stroke={BRAND_COLORS.cyan}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export default StockPilotMark;
