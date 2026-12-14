import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';

export const SecureScreenshot: React.FC<{ filename: string; alt?: string; className?: string }> = ({
  filename,
  alt = 'Test screenshot',
  className = ''
}) => {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    api
      .get(`/screenshots/${encodeURIComponent(filename)}`, { responseType: 'blob' })
      .then((res) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(res.data);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (active) setError(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [filename]);

  if (error) {
    return (
      <div className="text-xs text-slate-500 dark:text-zinc-400 p-3 border border-slate-200 dark:border-zinc-800 rounded-lg">
        Screenshot unavailable ({filename})
      </div>
    );
  }

  if (!src) {
    return <div className="h-40 rounded-lg bg-slate-100 dark:bg-zinc-800 animate-pulse" />;
  }

  return (
    <a href={src} target="_blank" rel="noreferrer" className="block">
      <img
        src={src}
        alt={alt}
        className={`rounded-lg border border-slate-200 dark:border-zinc-800 object-contain max-h-72 w-full bg-zinc-950 ${className}`}
      />
    </a>
  );
};
