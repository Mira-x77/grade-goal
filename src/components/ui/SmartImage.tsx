import { useEffect, useRef, useState, type ImgHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SmartImageProps
  extends Omit<ImgHTMLAttributes<HTMLImageElement>, "onLoad" | "onError" | "src"> {
  src?: string | null;
  alt: string;
  /**
   * Load eagerly with high fetch priority. Use for above-the-fold images
   * (hero, first couple of feed cards) so they start downloading immediately.
   */
  priority?: boolean;
  /** Rendered when src is empty or the image fails to load. */
  fallback?: ReactNode;
  /** Show a pulsing skeleton while the image downloads. Default true. */
  skeleton?: boolean;
  /** Class for the outer wrapper (sizing / rounding / positioning). */
  wrapperClassName?: string;
}

/**
 * Feed-friendly image:
 * - native lazy loading + async decode for everything below the fold
 * - `priority` for the first visible cards (eager + high fetch priority)
 * - skeleton placeholder so cards don't pop in from an empty box
 * - fade-in once decoded (no jarring pop)
 * - safe fallback when the URL is missing or 404s
 */
export function SmartImage({
  src,
  alt,
  priority = false,
  fallback = null,
  skeleton = true,
  wrapperClassName,
  className,
  ...rest
}: SmartImageProps) {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">(
    src ? "loading" : "error",
  );
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (!src) {
      setStatus("error");
      return;
    }
    // Cached / already-decoded images can miss the load event after a remount.
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setStatus("loaded");
    } else {
      setStatus("loading");
    }
  }, [src]);

  const showImage = Boolean(src) && status !== "error";

  return (
    <span
      className={cn(
        "relative block overflow-hidden",
        skeleton && status === "loading" && "bg-muted animate-pulse",
        wrapperClassName,
      )}
    >
      {showImage && (
        <img
          ref={imgRef}
          src={src ?? undefined}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={priority ? "high" : "auto"}
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("error")}
          className={cn(
            "transition-opacity duration-300 ease-out",
            status === "loaded" ? "opacity-100" : "opacity-0",
            className,
          )}
          {...rest}
        />
      )}
      {status === "error" && fallback}
    </span>
  );
}
