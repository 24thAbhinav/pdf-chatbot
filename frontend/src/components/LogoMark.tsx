interface LogoMarkProps {
  className?: string;
}

export default function LogoMark({ className = 'logo-icon' }: LogoMarkProps) {
  return (
    <svg
      viewBox="0 0 75 65"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path d="M37.5 0L75 65H0L37.5 0Z" fill="currentColor" />
    </svg>
  );
}
