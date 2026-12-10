interface PhoneFrameProps {
  src: string;
  alt: string;
  className?: string;
}

/** A real product screenshot inside a quiet device outline. */
export default function PhoneFrame({ src, alt, className = '' }: PhoneFrameProps) {
  return (
    <div
      className={`relative mx-auto w-[240px] sm:w-[270px] rounded-[44px] bg-ink p-[9px] shadow-[0_30px_60px_-25px_rgba(43,38,34,0.45)] ${className}`}
    >
      <div className="absolute left-1/2 top-[15px] z-10 h-[18px] w-[72px] -translate-x-1/2 rounded-full bg-ink" aria-hidden="true" />
      <div className="overflow-hidden rounded-[36px] bg-cream">
        <img
          src={src}
          alt={alt}
          width={640}
          height={1385}
          loading="lazy"
          decoding="async"
          className="block h-auto w-full pt-6"
        />
      </div>
    </div>
  );
}
