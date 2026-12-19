interface BrandLoadingScreenProps {
  message?: string;
}

export function BrandLoadingScreen({ message = "Restoring your session" }: BrandLoadingScreenProps) {
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center px-6"
      style={{ backgroundColor: "#0d0c0d", color: "var(--text-primary)" }}
      role="status"
      aria-live="polite"
      aria-label={message}
    >
      <div className="relative flex items-center justify-center mb-6">
        <div
          aria-hidden="true"
          className="absolute w-28 h-28 rounded-full pointer-events-none"
          style={{
            background: "radial-gradient(circle, rgba(255,119,83,0.28) 0%, rgba(255,119,83,0) 72%)",
            filter: "blur(10px)",
          }}
        />
        <img
          src="/brand/foresight-keycap-256.png"
          alt="Foresight"
          width={76}
          height={76}
          className="relative w-[76px] h-[76px] object-contain select-none fs-keycap-float"
          draggable={false}
        />
      </div>
      <span className="fs-wordmark text-[20px]">foresight</span>
      <span className="fs-eyebrow mt-2.5" style={{ color: "var(--text-muted)" }}>
        {message}
      </span>
    </div>
  );
}
