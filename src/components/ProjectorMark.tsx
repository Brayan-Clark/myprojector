/** Le diaphragme et les rayons de l’icône de l’application. */
export function ProjectorMark() {
  return (
    <svg className="mp-mark" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect width="40" height="40" rx="12" fill="#6069ec" />
      <g stroke="white" strokeWidth="2.2" strokeLinecap="round">
        <circle cx="20" cy="24" r="9" />
        <path d="M15 24a5 5 0 0 1 5-5M20 10V5M13 12l-3-5M27 12l3-5M8 16l-3-2M32 16l3-2" />
      </g>
    </svg>
  );
}
