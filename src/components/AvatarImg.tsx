import { useState } from 'react';

interface AvatarImgProps {
  src?: string | null;
  alt: string;
  initials: string;
  className?: string;
}

export function AvatarImg({ src, alt, initials, className = 'w-9 h-9 rounded-full object-cover shrink-0' }: AvatarImgProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        aria-label={alt}
        className={`${className} bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center font-body text-label-md font-semibold`}
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
