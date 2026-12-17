export type CroaghuntLogoVariant = 'mark' | 'horizontal' | 'vertical' | 'mono';

interface CroaghuntLogoProps {
  variant?: CroaghuntLogoVariant;
  className?: string;
  size?: number;
  label?: string;
}

/**
 * Pure geometric SVG markup for the Croaghunt brand suite (zero background,
 * optically balanced on a 64x64 grid, tested for 16px favicon legibility).
 * Combines an abstract Croagunk silhouette (focused detective brow, twin amber-gold
 * investigative eyes, paired coral cheek sacs) with a subtle forensic lens reticle.
 */
export function getCroaghuntLogoSvgString(variant: CroaghuntLogoVariant = 'mark'): string {
  const markPathsColor = `
  <g fill="none" fill-rule="evenodd">
    <!-- Outer investigative lens & Croagunk head silhouette -->
    <path d="M32 7C19.2 7 10 15.8 10 27.5c0 4.6 1.5 8.8 4.1 12.2L9.5 47.2c-.8 1.3-.3 3 1.1 3.7 1.3.7 2.9.2 3.7-1.1l4.4-7.1C22.4 45.4 27 47 32 47c12.8 0 22-8.8 22-19.5S44.8 7 32 7Z" fill="#3B6CF6"/>
    <!-- Upper detective brow ridge & shadowed crown facet -->
    <path d="M12.2 21.5C15.4 13.6 23 8.5 32 8.5c9 0 16.6 5.1 19.8 13-4.6-2.4-11.5-3.9-19.8-3.9-8.3 0-15.2 1.5-19.8 3.9Z" fill="#2345A8"/>
    <!-- Sleek investigative visor / lens band -->
    <path d="M13 24.5c5.2-2.3 11.7-3.5 19-3.5s13.8 1.2 19 3.5c-1.1 5.6-4.5 10.4-9.5 13.2-2.9 1.6-6.1 2.4-9.5 2.4s-6.6-.8-9.5-2.4c-5-2.8-8.4-7.6-9.5-13.2Z" fill="#131D3A"/>
    <!-- Left & right angled amber-gold investigative eyes -->
    <path d="M17.5 25.4c3.4-.5 6.8.6 9.1 2.7-1.7 3.1-5.1 4.6-8.4 3.6-1.7-.5-2.8-1.9-3-3.7-.1-1.3.9-2.4 2.3-2.6Z" fill="#F5B82E"/>
    <path d="M46.5 25.4c-3.4-.5-6.8.6-9.1 2.7 1.7 3.1 5.1 4.6 8.4 3.6 1.7-.5 2.8-1.9 3-3.7.1-1.3-.9-2.4-2.3-2.6Z" fill="#F5B82E"/>
    <!-- Sharp vertical detective pupils -->
    <rect x="21.4" y="26.3" width="2.2" height="5.2" rx="1.1" fill="#0B1020"/>
    <rect x="40.4" y="26.3" width="2.2" height="5.2" rx="1.1" fill="#0B1020"/>
    <!-- Subtle center reticle nose-bridge diamond -->
    <path d="M32 23.6l2.4 3.4-2.4 3.4-2.4-3.4L32 23.6Z" fill="#7CA1FF"/>
    <!-- Signature Croagunk vermilion-coral cheek sacs -->
    <path d="M14.2 35.8c2.6-.9 5.5.4 6.5 2.9.9 2.3-.3 4.8-2.6 5.6-2.5.9-5.3-.5-6.1-2.9-.8-2.4.1-4.9 2.2-5.6Z" fill="#E85D4A"/>
    <path d="M49.8 35.8c-2.6-.9-5.5.4-6.5 2.9-.9 2.3.3 4.8 2.6 5.6 2.5.9 5.3-.5 6.1-2.9.8-2.4-.1-4.9-2.2-5.6Z" fill="#E85D4A"/>
    <!-- Crisp mouth / card-slot baseline -->
    <path d="M25.5 39.2h13c.8 0 1.5.7 1.5 1.5s-.7 1.5-1.5 1.5h-13c-.8 0-1.5-.7-1.5-1.5s.7-1.5 1.5-1.5Z" fill="#8FB0FF" opacity="0.85"/>
    <!-- Minimal magnifier-lens rim arc accent -->
    <path d="M46.5 11.2A24.5 24.5 0 0 1 56 29.5" stroke="#F5B82E" stroke-width="2.4" stroke-linecap="round"/>
  </g>`.trim();

  const markPathsMono = `
  <g fill="none" fill-rule="evenodd">
    <path d="M32 7C19.2 7 10 15.8 10 27.5c0 4.6 1.5 8.8 4.1 12.2L9.5 47.2c-.8 1.3-.3 3 1.1 3.7 1.3.7 2.9.2 3.7-1.1l4.4-7.1C22.4 45.4 27 47 32 47c12.8 0 22-8.8 22-19.5S44.8 7 32 7Zm0 14c7.3 0 13.8 1.2 19 3.5-1.1 5.6-4.5 10.4-9.5 13.2-2.9 1.6-6.1 2.4-9.5 2.4s-6.6-.8-9.5-2.4c-5-2.8-8.4-7.6-9.5-13.2 5.2-2.3 11.7-3.5 19-3.5Z" fill="currentColor"/>
    <path d="M17.5 25.4c3.4-.5 6.8.6 9.1 2.7-1.7 3.1-5.1 4.6-8.4 3.6-1.7-.5-2.8-1.9-3-3.7-.1-1.3.9-2.4 2.3-2.6Z" fill="currentColor"/>
    <path d="M46.5 25.4c-3.4-.5-6.8.6-9.1 2.7 1.7 3.1 5.1 4.6 8.4 3.6 1.7-.5 2.8-1.9 3-3.7.1-1.3-.9-2.4-2.3-2.6Z" fill="currentColor"/>
    <path d="M32 23.6l2.4 3.4-2.4 3.4-2.4-3.4L32 23.6Z" fill="currentColor" opacity="0.75"/>
    <path d="M46.5 11.2A24.5 24.5 0 0 1 56 29.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
  </g>`.trim();

  if (variant === 'mark') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 60" fill="none">\n${markPathsColor}\n</svg>`;
  }

  if (variant === 'mono') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 248 60" fill="none">\n${markPathsMono}\n  <text x="72" y="39" fill="currentColor" font-family="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" letter-spacing="-0.03em">Croaghunt</text>\n</svg>`;
  }

  if (variant === 'vertical') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 112" fill="none">\n  <g transform="translate(68, 4)">\n${markPathsColor}\n  </g>\n  <text x="100" y="92" text-anchor="middle" fill="#F8FAFC" font-family="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif" font-size="26" font-weight="800" letter-spacing="-0.03em">Croag<tspan fill="#F5B82E">hunt</tspan></text>\n</svg>`;
  }

  // horizontal
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 248 60" fill="none">\n${markPathsColor}\n  <text x="72" y="39" fill="#F8FAFC" font-family="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" letter-spacing="-0.03em">Croag<tspan fill="#F5B82E">hunt</tspan></text>\n</svg>`;
}

export function CroaghuntLogo({
  variant = 'horizontal',
  className = '',
  size,
  label = 'Croaghunt',
}: CroaghuntLogoProps) {
  if (variant === 'mark') {
    const dim = size ?? 32;
    return (
      <svg
        width={dim}
        height={Math.round((dim * 60) / 64)}
        viewBox="0 0 64 60"
        fill="none"
        role="img"
        aria-label={label}
        className={className}
      >
        <CroaghuntMarkGeometry mono={false} />
      </svg>
    );
  }

  if (variant === 'vertical') {
    const w = size ?? 144;
    return (
      <svg
        width={w}
        height={Math.round((w * 112) / 200)}
        viewBox="0 0 200 112"
        fill="none"
        role="img"
        aria-label={label}
        className={className}
      >
        <g transform="translate(68, 4)">
          <CroaghuntMarkGeometry mono={false} />
        </g>
        <text
          x="100"
          y="92"
          textAnchor="middle"
          fill="#F8FAFC"
          fontFamily="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
          fontSize="26"
          fontWeight="800"
          letterSpacing="-0.03em"
        >
          Croag
          <tspan fill="#F5B82E">hunt</tspan>
        </text>
      </svg>
    );
  }

  if (variant === 'mono') {
    const h = size ?? 32;
    const w = Math.round((h * 248) / 60);
    return (
      <svg
        width={w}
        height={h}
        viewBox="0 0 248 60"
        fill="none"
        role="img"
        aria-label={label}
        className={className}
      >
        <CroaghuntMarkGeometry mono={true} />
        <text
          x="72"
          y="39"
          fill="currentColor"
          fontFamily="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
          fontSize="28"
          fontWeight="800"
          letterSpacing="-0.03em"
        >
          Croaghunt
        </text>
      </svg>
    );
  }

  // horizontal default
  const h = size ?? 32;
  const w = Math.round((h * 248) / 60);
  return (
    <svg
      width={w}
      height={h}
      viewBox="0 0 248 60"
      fill="none"
      role="img"
      aria-label={label}
      className={className}
    >
      <CroaghuntMarkGeometry mono={false} />
      <text
        x="72"
        y="39"
        fill="#F8FAFC"
        fontFamily="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
        fontSize="28"
        fontWeight="800"
        letterSpacing="-0.03em"
      >
        Croag
        <tspan fill="#F5B82E">hunt</tspan>
      </text>
    </svg>
  );
}

function CroaghuntMarkGeometry({ mono }: { mono: boolean }) {
  if (mono) {
    return (
      <g fill="none" fillRule="evenodd">
        <path
          d="M32 7C19.2 7 10 15.8 10 27.5c0 4.6 1.5 8.8 4.1 12.2L9.5 47.2c-.8 1.3-.3 3 1.1 3.7 1.3.7 2.9.2 3.7-1.1l4.4-7.1C22.4 45.4 27 47 32 47c12.8 0 22-8.8 22-19.5S44.8 7 32 7Zm0 14c7.3 0 13.8 1.2 19 3.5-1.1 5.6-4.5 10.4-9.5 13.2-2.9 1.6-6.1 2.4-9.5 2.4s-6.6-.8-9.5-2.4c-5-2.8-8.4-7.6-9.5-13.2 5.2-2.3 11.7-3.5 19-3.5Z"
          fill="currentColor"
        />
        <path
          d="M17.5 25.4c3.4-.5 6.8.6 9.1 2.7-1.7 3.1-5.1 4.6-8.4 3.6-1.7-.5-2.8-1.9-3-3.7-.1-1.3.9-2.4 2.3-2.6Z"
          fill="currentColor"
        />
        <path
          d="M46.5 25.4c-3.4-.5-6.8.6-9.1 2.7 1.7 3.1 5.1 4.6 8.4 3.6 1.7-.5 2.8-1.9 3-3.7.1-1.3-.9-2.4-2.3-2.6Z"
          fill="currentColor"
        />
        <path
          d="M32 23.6l2.4 3.4-2.4 3.4-2.4-3.4L32 23.6Z"
          fill="currentColor"
          opacity="0.75"
        />
        <path
          d="M46.5 11.2A24.5 24.5 0 0 1 56 29.5"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </g>
    );
  }

  return (
    <g fill="none" fillRule="evenodd">
      <path
        d="M32 7C19.2 7 10 15.8 10 27.5c0 4.6 1.5 8.8 4.1 12.2L9.5 47.2c-.8 1.3-.3 3 1.1 3.7 1.3.7 2.9.2 3.7-1.1l4.4-7.1C22.4 45.4 27 47 32 47c12.8 0 22-8.8 22-19.5S44.8 7 32 7Z"
        fill="#3B6CF6"
      />
      <path
        d="M12.2 21.5C15.4 13.6 23 8.5 32 8.5c9 0 16.6 5.1 19.8 13-4.6-2.4-11.5-3.9-19.8-3.9-8.3 0-15.2 1.5-19.8 3.9Z"
        fill="#2345A8"
      />
      <path
        d="M13 24.5c5.2-2.3 11.7-3.5 19-3.5s13.8 1.2 19 3.5c-1.1 5.6-4.5 10.4-9.5 13.2-2.9 1.6-6.1 2.4-9.5 2.4s-6.6-.8-9.5-2.4c-5-2.8-8.4-7.6-9.5-13.2Z"
        fill="#131D3A"
      />
      <path
        d="M17.5 25.4c3.4-.5 6.8.6 9.1 2.7-1.7 3.1-5.1 4.6-8.4 3.6-1.7-.5-2.8-1.9-3-3.7-.1-1.3.9-2.4 2.3-2.6Z"
        fill="#F5B82E"
      />
      <path
        d="M46.5 25.4c-3.4-.5-6.8.6-9.1 2.7 1.7 3.1 5.1 4.6 8.4 3.6 1.7-.5 2.8-1.9 3-3.7.1-1.3-.9-2.4-2.3-2.6Z"
        fill="#F5B82E"
      />
      <rect x="21.4" y="26.3" width="2.2" height="5.2" rx="1.1" fill="#0B1020" />
      <rect x="40.4" y="26.3" width="2.2" height="5.2" rx="1.1" fill="#0B1020" />
      <path d="M32 23.6l2.4 3.4-2.4 3.4-2.4-3.4L32 23.6Z" fill="#7CA1FF" />
      <path
        d="M14.2 35.8c2.6-.9 5.5.4 6.5 2.9.9 2.3-.3 4.8-2.6 5.6-2.5.9-5.3-.5-6.1-2.9-.8-2.4.1-4.9 2.2-5.6Z"
        fill="#E85D4A"
      />
      <path
        d="M49.8 35.8c-2.6-.9-5.5.4-6.5 2.9-.9 2.3.3 4.8 2.6 5.6 2.5.9 5.3-.5 6.1-2.9.8-2.4-.1-4.9-2.2-5.6Z"
        fill="#E85D4A"
      />
      <path
        d="M25.5 39.2h13c.8 0 1.5.7 1.5 1.5s-.7 1.5-1.5 1.5h-13c-.8 0-1.5-.7-1.5-1.5s.7-1.5 1.5-1.5Z"
        fill="#8FB0FF"
        opacity="0.85"
      />
      <path
        d="M46.5 11.2A24.5 24.5 0 0 1 56 29.5"
        stroke="#F5B82E"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </g>
  );
}
