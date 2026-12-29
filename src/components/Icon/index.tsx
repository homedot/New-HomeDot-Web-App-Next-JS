type IconName =
  | "search"
  | "location"
  | "star"
  | "check"
  | "shield"
  | "arrow"
  | "heart"
  | "house"
  | "hardhat"
  | "compass"
  | "sofa"
  | "ruler"
  | "foundation"
  | "structure"
  | "brick"
  | "trowel"
  | "key"
  | "chef"
  | "leaf"
  | "cube"
  | "drop"
  | "bolt"
  | "saw"
  | "brush"
  | "spray"
  | "sparkle"
  | "verified"
  | "menu"
  | "close"
  | "phone"
  | "smartphone"
  | "mail"
  | "chevronDown"
  | "arrowLeft"
  | "chat"
  | "grid"
  | "villa"
  | "apartment"
  | "plot"
  | "office"
  | "share"
  | "clock"
  | "calendar"
  | "briefcase"
  | "book"
  | "bookmark"
  | "user"
  | "camera"
  | "logout"
  | "edit"
  | "trash"
  | "settings"
  | "facebook"
  | "twitter"
  | "instagram"
  | "linkedin"
  | "whatsapp"
  | "youtube"
  | "alertTriangle"
  | "bell"
  | "filter"
  | "send"
  | "minus";

const PATHS: Record<IconName, React.ReactNode> = {
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.2-3.2" />
    </>
  ),
  location: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-10.2A6.5 6.5 0 0 1 18.5 10.8C18.5 15.4 12 21 12 21Z" />
      <circle cx="12" cy="10.5" r="2.3" />
    </>
  ),
  star: (
    <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 17l-5.2 2.6 1-5.8L3.5 9.7l5.9-.9z" />
  ),
  check: <path d="M4 12.5l5 5L20 6.5" />,
  shield: (
    <>
      <path d="M12 3l7 2.5v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V5.5z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  arrow: (
    <>
      <path d="M5 12h14" />
      <path d="M13 6l6 6-6 6" />
    </>
  ),
  heart: (
    <path d="M12 20s-7-4.5-7-9.5A3.8 3.8 0 0 1 12 7.5 3.8 3.8 0 0 1 19 10.5C19 15.5 12 20 12 20Z" />
  ),

  house: (
    <>
      <path d="M4 11.5 12 5l8 6.5" />
      <path d="M6 10.5V19a1 1 0 0 0 1 1h3v-5h4v5h3a1 1 0 0 0 1-1v-8.5" />
    </>
  ),
  hardhat: (
    <>
      <path d="M4 17a8 8 0 0 1 16 0" />
      <path d="M10 9.2A8 8 0 0 0 4 17M14 9.2A8 8 0 0 1 20 17M10 9V6.5A1.5 1.5 0 0 1 11.5 5h1A1.5 1.5 0 0 1 14 6.5V9M3 17h18v1.5H3z" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </>
  ),
  sofa: (
    <>
      <path d="M5 11V9a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2" />
      <path d="M3.5 12.5A1.5 1.5 0 0 1 5 14v2h14v-2a1.5 1.5 0 0 1 3 0V18a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-4a1.5 1.5 0 0 1 1.5-1.5Z" />
      <path d="M7 14v-1.5h10V14" />
    </>
  ),
  ruler: (
    <>
      <rect x="3" y="8" width="18" height="8" rx="1.5" />
      <path d="M7 8v3M11 8v4M15 8v3M19 8v4" />
    </>
  ),
  foundation: (
    <>
      <path d="M4 19h16" />
      <path d="M5 19v-5.5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1V19" />
      <path d="M8.5 12.5V9M12 12.5V8.5M15.5 12.5V9" />
    </>
  ),
  structure: (
    <>
      <path d="M4 6h16" />
      <path d="M6 6v13M12 6v13M18 6v13" />
      <path d="M4 19h16" />
    </>
  ),
  brick: (
    <>
      <rect x="3" y="6" width="7" height="5" rx="1" />
      <rect x="13" y="6" width="8" height="5" rx="1" />
      <rect x="3" y="13" width="4" height="5" rx="1" />
      <rect x="10" y="13" width="8" height="5" rx="1" />
      <rect x="19" y="13" width="2" height="5" rx="1" />
    </>
  ),
  trowel: (
    <>
      <path d="M15 4l5 5-9.5 9.5-5-5z" />
      <path d="M6 18l-2.5 3" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="8" r="4" />
      <path d="M11 11l9.5 9.5" />
      <path d="M16 16l2.2-2.2M18.8 18.8l2.2-2.2" />
    </>
  ),
  chef: (
    <>
      <path d="M8 13.5A3.5 3.5 0 0 1 7.5 6.6 4 4 0 0 1 15 6 3.6 3.6 0 0 1 16 13.5" />
      <path d="M8 13.5h8V18a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z" />
    </>
  ),
  leaf: (
    <>
      <path d="M5 19C5 11 11 5 19 5c0 8-6 14-14 14Z" />
      <path d="M5 19c3-5 6-7 10-9" />
    </>
  ),
  cube: (
    <>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
      <path d="M12 3v9m0 0 8-4.5M12 12 4 7.5M12 12v9" />
    </>
  ),
  drop: (
    <path d="M12 3.5c3 4 5.5 6.6 5.5 9.5a5.5 5.5 0 0 1-11 0c0-2.9 2.5-5.5 5.5-9.5Z" />
  ),
  bolt: <path d="M13 3 5 13h5l-1 8 8-10h-5z" />,
  saw: (
    <>
      <path d="M3 9h13l-2 3H5z" />
      <path d="M16 9l4-3v6zM5 12l1 7" />
    </>
  ),
  brush: (
    <>
      <path d="M14 4l6 6-7 7-3-3z" />
      <path d="M10 14l-4 1-2 5 5-2 1-4" />
    </>
  ),
  spray: (
    <>
      <rect x="8" y="9" width="7" height="11" rx="1.5" />
      <path d="M8 12h7M11 9V6h3M18 5v.01M20 7v.01M18 9v.01M16 7v.01" />
    </>
  ),
  sparkle: (
    <path d="M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6z" />
  ),
  verified: (
    <path d="M12 2c5.52 0 10 4.48 10 10s-4.48 10-10 10S2 17.52 2 12 6.48 2 12 2zm-2 14.5 7.09-7.09-1.42-1.42L10 13.67l-2.67-2.67-1.42 1.42L10 16.5z" />
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  phone: (
    <path d="M6 3h3l1.5 5L8 9.5a12 12 0 0 0 6.5 6.5L16 14l5 1.5V19a2 2 0 0 1-2.2 2A16 16 0 0 1 5 7.2 2 2 0 0 1 7 5z" />
  ),
  smartphone: (
    <>
      <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
      <path d="M12 7v6M9.5 10.5 12 13l2.5-2.5M10.5 18h3" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2" />
      <path d="M4 7l8 6 8-6" />
    </>
  ),
  chevronDown: <path d="M6 9l6 6 6-6" />,
  arrowLeft: (
    <>
      <path d="M19 12H5" />
      <path d="M11 6l-6 6 6 6" />
    </>
  ),
  chat: <path d="M5 5h14v10H9l-4 4z" />,
  grid: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  villa: (
    <>
      <path d="M3 12l6-4.5L15 12" />
      <path d="M5 11v7a1 1 0 0 0 1 1h4v-4h2v4h2a1 1 0 0 0 1-1v-4" />
      <path d="M15 12h5v6a1 1 0 0 1-1 1h-4" />
    </>
  ),
  apartment: (
    <>
      <rect x="6" y="3.5" width="12" height="17" rx="1" />
      <path d="M9 7h1.5M13.5 7H15M9 10.5h1.5M13.5 10.5H15M9 14h1.5M13.5 14H15" />
      <path d="M10 20.5V17h4v3.5" />
    </>
  ),
  plot: (
    <>
      <path d="M3 8l9-4.5L21 8v9l-9 4.5L3 17z" />
      <path d="M3 8l9 4.5M12 12.5 21 8M12 12.5V21" />
    </>
  ),
  office: (
    <>
      <rect x="5" y="3" width="10" height="18" rx="1" />
      <path d="M8 6.5h1M11 6.5h1M8 9.5h1M11 9.5h1M8 12.5h1M11 12.5h1M8 15.5h1M11 15.5h1" />
      <path d="M15 9v12h5V13h-5" />
    </>
  ),
  share: (
    <>
      <path d="M12 15V3" />
      <path d="M7.5 7.5 12 3l4.5 4.5" />
      <path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4.5l3 1.8" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="15" rx="2.5" />
      <path d="M4 10h16M8 3.5v4M16 3.5v4" />
    </>
  ),
  briefcase: (
    <>
      <rect x="4" y="7.5" width="16" height="12" rx="2" />
      <path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M4 13h16" />
    </>
  ),
  book: (
    <>
      <path d="M4 5.5a2 2 0 0 1 2-2h5.5v15H6a2 2 0 0 0-2 2z" />
      <path d="M20 5.5a2 2 0 0 0-2-2h-5.5v15H18a2 2 0 0 1 2 2z" />
    </>
  ),
  bookmark: <path d="M6 3.5h12v17l-6-4-6 4z" />,
  user: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.5 20c0-4.1 3.4-6.5 7.5-6.5s7.5 2.4 7.5 6.5" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.1-1.8A1.5 1.5 0 0 1 9.9 4.5h4.2a1.5 1.5 0 0 1 1.3.7L16.5 7h2A1.5 1.5 0 0 1 20 8.5v9A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5z" />
      <circle cx="12" cy="12.5" r="3.4" />
    </>
  ),
  logout: (
    <>
      <path d="M9 21H5.5A1.5 1.5 0 0 1 4 19.5v-15A1.5 1.5 0 0 1 5.5 3H9" />
      <path d="M16 16.5 21 12l-5-4.5" />
      <path d="M21 12H9" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20l.7-4L16.6 4.1a1.7 1.7 0 0 1 2.4 0l1 1a1.7 1.7 0 0 1 0 2.4L8 19.3z" />
      <path d="M14.5 6.5l3 3" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2" />
      <path d="M6 7l1 13a1.5 1.5 0 0 0 1.5 1.4h7a1.5 1.5 0 0 0 1.5-1.4l1-13" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="2.6" />
      <path d="M12 4v2.4M12 17.6V20M20 12h-2.4M6.4 12H4M17.3 6.7l-1.7 1.7M8.4 15.6l-1.7 1.7M17.3 17.3l-1.7-1.7M8.4 8.4 6.7 6.7" />
    </>
  ),
  facebook: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M13.5 20v-6.5H16l.4-3h-2.9V8.3c0-.9.3-1.5 1.6-1.5H16V4.2A14 14 0 0 0 14 4c-2.2 0-3.7 1.3-3.7 3.8v2.7H8v3h2.3V20" />
    </>
  ),
  twitter: (
    <path d="M21 6.4c-.7.3-1.4.5-2.2.6a3.9 3.9 0 0 0 1.7-2.1 7.7 7.7 0 0 1-2.4.9 3.8 3.8 0 0 0-6.5 3.5A10.9 10.9 0 0 1 3.9 5.1a3.8 3.8 0 0 0 1.2 5.1c-.6 0-1.2-.2-1.7-.4v.1c0 1.9 1.3 3.4 3.1 3.8a3.9 3.9 0 0 1-1.7.1 3.8 3.8 0 0 0 3.6 2.7A7.7 7.7 0 0 1 3 18a10.9 10.9 0 0 0 5.9 1.7c7.1 0 11-5.9 11-11v-.5c.8-.5 1.4-1.2 1.9-2Z" />
  ),
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.1" cy="6.9" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  linkedin: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <circle cx="8" cy="8.2" r="1" fill="currentColor" stroke="none" />
      <path d="M8 11v6" />
      <path d="M12 17v-3.5a2.2 2.2 0 0 1 4.4 0V17M12 11v6" />
    </>
  ),
  whatsapp: (
    <g transform="translate(1.5 0) scale(0.046875)">
      <path
        d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z"
        fill="currentColor"
        stroke="none"
      />
    </g>
  ),
  youtube: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="4" />
      <path
        d="M10.3 9.6v4.8l4.4-2.4-4.4-2.4Z"
        fill="currentColor"
        stroke="none"
      />
    </>
  ),
  alertTriangle: (
    <>
      <path d="M12 3.3 2.4 20h19.2L12 3.3Z" />
      <path d="M12 9.7v4.6" strokeLinecap="round" />
      <circle cx="12" cy="17.3" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  bell: (
    <>
      <path d="M18 8.5a6 6 0 0 0-12 0c0 5.5-2 7-2 7h16s-2-1.5-2-7Z" />
      <path d="M10.7 20a1.6 1.6 0 0 0 2.6 0" strokeLinecap="round" />
    </>
  ),
  filter: (
    <>
      <path d="M4 6h16M7 12h10M10.5 18h3" />
    </>
  ),
  send: (
    <>
      <path d="M20.5 3.5 3.5 10l7 3.5 3.5 7z" />
      <path d="m10.5 13.5 4-4" />
    </>
  ),
  minus: <path d="M6 12h12" />,
};

export type { IconName };

export default function Icon({
  name,
  size = 24,
  strokeWidth = 1.8,
  filled = false,
  color,
  className,
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  filled?: boolean;
  color?: string;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={{
        color,
        fill: filled ? "currentColor" : "none",
        stroke: filled ? "none" : "currentColor",
      }}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
