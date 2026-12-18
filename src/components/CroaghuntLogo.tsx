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
 * Combines an abstract Croagunk silhouette (amphibian petrol-teal hide, focused
 * obsidian visor brow, twin venom-amber slit eyes, paired vermilion cheek sacs)
 * with a forensic magnifier lens reticle.
 */
export function getCroaghuntLogoSvgString(variant: CroaghuntLogoVariant = 'mark'): string {
  const markPathsColor = `
  <g fill="none" fill-rule="evenodd">
    <!-- Outer investigative lens & Croagunk amphibian petrol-teal silhouette -->
    <path d="M32 7C19.2 7 10 15.8 10 27.5c0 4.6 1.5 8.8 4.1 12.2L9.5 47.2c-.8 1.3-.3 3 1.1 3.7 1.3.7 2.9.2 3.7-1.1l4.4-7.1C22.4 45.4 27 47 32 47c12.8 0 22-8.8 22-19.5S44.8 7 32 7Z" fill="#118397"/>
    <!-- Upper detective brow ridge & shadowed petrol crown facet -->
    <path d="M12.2 21.5C15.4 13.6 23 8.5 32 8.5c9 0 16.6 5.1 19.8 13-4.6-2.4-11.5-3.9-19.8-3.9-8.3 0-15.2 1.5-19.8 3.9Z" fill="#0A5665"/>
    <!-- Sleek obsidian investigative visor / mask band -->
    <path d="M13 24.5c5.2-2.3 11.7-3.5 19-3.5s13.8 1.2 19 3.5c-1.1 5.6-4.5 10.4-9.5 13.2-2.9 1.6-6.1 2.4-9.5 2.4s-6.6-.8-9.5-2.4c-5-2.8-8.4-7.6-9.5-13.2Z" fill="#0A1A22"/>
    <!-- Left & right angled venom-amber investigative eyes -->
    <path d="M17.5 25.4c3.4-.5 6.8.6 9.1 2.7-1.7 3.1-5.1 4.6-8.4 3.6-1.7-.5-2.8-1.9-3-3.7-.1-1.3.9-2.4 2.3-2.6Z" fill="#F0B429"/>
    <path d="M46.5 25.4c-3.4-.5-6.8.6-9.1 2.7 1.7 3.1 5.1 4.6 8.4 3.6 1.7-.5 2.8-1.9 3-3.7.1-1.3-.9-2.4-2.3-2.6Z" fill="#F0B429"/>
    <!-- Sharp vertical detective slit pupils -->
    <rect x="21.4" y="26.3" width="2.2" height="5.2" rx="1.1" fill="#061117"/>
    <rect x="40.4" y="26.3" width="2.2" height="5.2" rx="1.1" fill="#061117"/>
    <!-- Subtle center reticle nose-bridge diamond -->
    <path d="M32 23.6l2.4 3.4-2.4 3.4-2.4-3.4L32 23.6Z" fill="#56D4E8"/>
    <!-- Signature Croagunk vermilion cheek sacs -->
    <path d="M14.2 35.8c2.6-.9 5.5.4 6.5 2.9.9 2.3-.3 4.8-2.6 5.6-2.5.9-5.3-.5-6.1-2.9-.8-2.4.1-4.9 2.2-5.6Z" fill="#E5563A"/>
    <path d="M49.8 35.8c-2.6-.9-5.5.4-6.5 2.9-.9 2.3.3 4.8 2.6 5.6 2.5.9 5.3-.5 6.1-2.9.8-2.4-.1-4.9-2.2-5.6Z" fill="#E5563A"/>
    <!-- Crisp mouth / card-slot baseline -->
    <path d="M25.5 39.2h13c.8 0 1.5.7 1.5 1.5s-.7 1.5-1.5 1.5h-13c-.8 0-1.5-.7-1.5-1.5s.7-1.5 1.5-1.5Z" fill="#7CE0EF" opacity="0.88"/>
    <!-- Minimal magnifier-lens rim arc accent -->
    <path d="M46.5 11.2A24.5 24.5 0 0 1 56 29.5" stroke="#F0B429" stroke-width="2.4" stroke-linecap="round"/>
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
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 248 60" fill="none">\n${markPathsMono}\n  <text x="72" y="38" fill="currentColor" font-family="'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace" font-size="25" font-weight="700" letter-spacing="-0.03em">Croaghunt</text>\n</svg>`;
  }

  if (variant === 'vertical') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 112" fill="none">\n  <style>.ch-w{fill:#0B1920}.ch-h{fill:#B87306}@media(prefers-color-scheme:dark){.ch-w{fill:#ECF4F7}.ch-h{fill:#F0B429}}</style>\n  <g transform="translate(68, 4)">\n${markPathsColor}\n  </g>\n  <text x="100" y="92" text-anchor="middle" class="ch-w" font-family="'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace" font-size="24" font-weight="700" letter-spacing="-0.03em">Croag<tspan class="ch-h">hunt</tspan></text>\n</svg>`;
  }

  // horizontal
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 248 60" fill="none">\n  <style>.ch-w{fill:#0B1920}.ch-h{fill:#B87306}@media(prefers-color-scheme:dark){.ch-w{fill:#ECF4F7}.ch-h{fill:#F0B429}}</style>\n${markPathsColor}\n  <text x="72" y="38" class="ch-w" font-family="'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace" font-size="25" font-weight="700" letter-spacing="-0.03em">Croag<tspan class="ch-h">hunt</tspan></text>\n</svg>`;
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
          className="fill-ch-ink"
          fontFamily="'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
          fontSize="24"
          fontWeight="700"
          letterSpacing="-0.03em"
        >
          Croag
          <tspan className="fill-ch-amber-text">hunt</tspan>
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
          y="38"
          fill="currentColor"
          fontFamily="'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
          fontSize="25"
          fontWeight="700"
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
        y="38"
        className="fill-ch-ink"
        fontFamily="'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
        fontSize="25"
        fontWeight="700"
        letterSpacing="-0.03em"
      >
        Croag
        <tspan className="fill-ch-amber-text">hunt</tspan>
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
        fill="#118397"
      />
      <path
        d="M12.2 21.5C15.4 13.6 23 8.5 32 8.5c9 0 16.6 5.1 19.8 13-4.6-2.4-11.5-3.9-19.8-3.9-8.3 0-15.2 1.5-19.8 3.9Z"
        fill="#0A5665"
      />
      <path
        d="M13 24.5c5.2-2.3 11.7-3.5 19-3.5s13.8 1.2 19 3.5c-1.1 5.6-4.5 10.4-9.5 13.2-2.9 1.6-6.1 2.4-9.5 2.4s-6.6-.8-9.5-2.4c-5-2.8-8.4-7.6-9.5-13.2Z"
        fill="#0A1A22"
      />
      <path
        d="M17.5 25.4c3.4-.5 6.8.6 9.1 2.7-1.7 3.1-5.1 4.6-8.4 3.6-1.7-.5-2.8-1.9-3-3.7-.1-1.3.9-2.4 2.3-2.6Z"
        fill="#F0B429"
      />
      <path
        d="M46.5 25.4c-3.4-.5-6.8.6-9.1 2.7 1.7 3.1 5.1 4.6 8.4 3.6 1.7-.5 2.8-1.9 3-3.7.1-1.3-.9-2.4-2.3-2.6Z"
        fill="#F0B429"
      />
      <rect x="21.4" y="26.3" width="2.2" height="5.2" rx="1.1" fill="#061117" />
      <rect x="40.4" y="26.3" width="2.2" height="5.2" rx="1.1" fill="#061117" />
      <path d="M32 23.6l2.4 3.4-2.4 3.4-2.4-3.4L32 23.6Z" fill="#56D4E8" />
      <path
        d="M14.2 35.8c2.6-.9 5.5.4 6.5 2.9.9 2.3-.3 4.8-2.6 5.6-2.5.9-5.3-.5-6.1-2.9-.8-2.4.1-4.9 2.2-5.6Z"
        fill="#E5563A"
      />
      <path
        d="M49.8 35.8c-2.6-.9-5.5.4-6.5 2.9-.9 2.3.3 4.8 2.6 5.6 2.5.9 5.3-.5 6.1-2.9.8-2.4-.1-4.9-2.2-5.6Z"
        fill="#E5563A"
      />
      <path
        d="M25.5 39.2h13c.8 0 1.5.7 1.5 1.5s-.7 1.5-1.5 1.5h-13c-.8 0-1.5-.7-1.5-1.5s.7-1.5 1.5-1.5Z"
        fill="#7CE0EF"
        opacity="0.88"
      />
      <path
        d="M46.5 11.2A24.5 24.5 0 0 1 56 29.5"
        stroke="#F0B429"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </g>
  );
}
