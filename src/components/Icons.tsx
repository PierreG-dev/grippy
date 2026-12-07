// Icônes des maquettes (trait 2 px, couleur courante). Toujours décoratives : le libellé est porté par le bouton.

type P = { size?: number };
const svg = (size: number, children: React.ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    {children}
  </svg>
);

export const IconLink = ({ size = 16 }: P) => svg(size, <path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" />);
export const IconTrash = ({ size = 16 }: P) => svg(size, <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />);
export const IconUpload = ({ size = 22 }: P) => svg(size, <path d="M12 16V4M6 10l6-6 6 6M4 20h16" />);
export const IconSearch = ({ size = 16 }: P) =>
  svg(
    size,
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>,
  );
export const IconPlay = ({ size = 16 }: P) => svg(size, <path d="M7 4v16l13-8z" />);
export const IconCopy = ({ size = 16 }: P) =>
  svg(
    size,
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a1 1 0 0 1 1-1h10" />
    </>,
  );
export const IconDuplicate = ({ size = 16 }: P) => svg(size, <path d="M8 8h11v11H8zM16 8V5H5v11h3M13.5 11v5M11 13.5h5" />);
export const IconEdit = ({ size = 16 }: P) => svg(size, <path d="M4 20h4L19 9l-4-4L4 16z" />);
export const IconLock = ({ size = 20 }: P) =>
  svg(
    size,
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>,
  );
export const IconEye = ({ size = 18 }: P) =>
  svg(
    size,
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>,
  );
export const IconEyeOff = ({ size = 18 }: P) => svg(size, <path d="M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.8 9.8 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2" />);
export const IconPencil = IconEdit;
