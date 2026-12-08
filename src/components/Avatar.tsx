import { useState } from 'react';
import { isSafeMediaUrl } from '../lib/api';

interface AvatarProps {
  src?: string | null;
  firstName: string;
  lastName: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-24 h-24 text-2xl',
};

export function Avatar({ src, firstName, lastName, size = 'md', online }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const initials = `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase() || '?';
  const showImage = isSafeMediaUrl(src) && !failed;

  return (
    <div className={`relative inline-flex shrink-0 ${SIZE_CLASSES[size]}`}>
      {showImage ? (
        <img
          src={src!}
          alt={`${firstName} ${lastName}`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full rounded-full object-cover border border-neutral-200 bg-neutral-100"
        />
      ) : (
        <div
          aria-label={`${firstName} ${lastName}`}
          className="w-full h-full rounded-full bg-neutral-200 text-neutral-700 font-display font-semibold flex items-center justify-center border border-neutral-300/70 select-none"
        >
          {initials}
        </div>
      )}
      {online && (
        <span
          title="Online now"
          className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-600 ring-2 ring-white"
        />
      )}
    </div>
  );
}
