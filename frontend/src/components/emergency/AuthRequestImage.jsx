import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { fetchRequestImageBlobUrl } from '../../api/emergencyRequestApi.js';
import { Skeleton } from '../ui/skeleton.jsx';

export function AuthRequestImage({ requestId, image, className = 'h-36 w-full' }) {
  const [src, setSrc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = null;

    setLoading(true);
    setFailed(false);

    fetchRequestImageBlobUrl(requestId, image.imageId)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setSrc(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [requestId, image.imageId]);

  if (loading) {
    return <Skeleton className={`rounded-md ${className}`} />;
  }

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-400 ${className}`}
      >
        <ImageOff className="h-5 w-5" aria-hidden="true" />
        <span className="mt-1 text-[10px]">Image unavailable</span>
      </div>
    );
  }

  return (
    <figure className="overflow-hidden rounded-md border border-slate-200 bg-white">
      <img
        src={src}
        alt={image.originalName || 'Uploaded component'}
        className={`object-cover ${className}`}
      />
      <figcaption className="flex items-center justify-between gap-2 border-t border-slate-100 px-2.5 py-1.5 text-[10px] text-slate-500">
        <span className="truncate font-medium text-slate-700">{image.originalName}</span>
        <span className="uppercase tracking-wider shrink-0">{image.purpose || 'component'}</span>
      </figcaption>
    </figure>
  );
}
