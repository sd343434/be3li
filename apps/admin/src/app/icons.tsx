/** Outline icons for the admin panel: 24px grid, 1.8px stroke. */
const PATHS = {
  grid: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h6v6h-6z'],
  file: ['M7 3h7l4 4v14H7z', 'M14 3v4h4'],
  users: ['M4 20a5 5 0 0 1 10 0', 'M9 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M15.5 5.3a3.5 3.5 0 0 1 0 6.4', 'M17 15.2a5 5 0 0 1 3 4.8'],
  bag: ['M6 8h12l1 12H5z', 'M9 8V7a3 3 0 0 1 6 0v1'],
  gear: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M12 3v2.500', 'M12 18.500V21', 'M3 12h2.500', 'M18.500 12H21', 'M5.600 5.600l1.800 1.800', 'M16.600 16.600l1.800 1.800', 'M5.600 18.400l1.800-1.800', 'M16.600 7.400l1.800-1.800'],
  truck: ['M3 7h10v9H3z', 'M13 10h4l3 3v3h-7', 'M7.500 18.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3z', 'M16.500 18.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3z'],
  helmet: ['M4 14a8 8 0 0 1 16 0v2H4z', 'M12 6v4h8', 'M4 19h16'],
  tag: ['M4 4h8l8 8-8 8-8-8z', 'M8.500 8.500h.01'],
  folder: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  globe: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M3 12h18', 'M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.500 5.600 12 3z'],
  logout: ['M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4', 'M14 8l4 4-4 4', 'M18 12H9'],
  plus: ['M12 5v14', 'M5 12h14'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M16.5 16.5L20 20'],
  bell: ['M6 17v-6a6 6 0 0 1 12 0v6z', 'M4 17h16', 'M10 20h4'],
  check: ['M6 12.5l4 4 8-9'],
  calendar: ['M5 6h14v14H5z', 'M5 10h14', 'M9 4v4', 'M15 4v4'],
  dots: ['M6 12h.01', 'M12 12h.01', 'M18 12h.01'],
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'dots' ? 2.6 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** The folder tile used for categories. */
export function FolderArt({ muted = false }: { muted?: boolean }) {
  const back = muted ? '#C9CDD3' : '#E5521B';
  const front = muted ? '#DFE2E6' : '#FF7A45';
  return (
    <svg viewBox="0 0 96 76" width="100%" aria-hidden style={{ display: 'block' }}>
      <path d="M6 14a8 8 0 0 1 8-8h20a8 8 0 0 1 6.200 3l4.600 5.600H82a8 8 0 0 1 8 8V62a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8z" fill={back} />
      <path d="M14.500 30a8 8 0 0 1 7.900-6.700H86a6 6 0 0 1 5.900 7L86.300 63.300A8 8 0 0 1 78.400 70H12a6 6 0 0 1-5.900-7z" fill={front} />
    </svg>
  );
}
