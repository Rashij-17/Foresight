import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

export function OfflineBanner() {
  const [offline, setOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full border-b px-4 py-2 flex items-center justify-center gap-2.5 text-[12px]"
      style={{
        backgroundColor: "#1b1614",
        borderColor: "rgba(255, 144, 118, 0.3)",
        color: "#FFC3A0",
      }}
    >
      <img
        src="/brand/foresight-keycap-256.png"
        alt=""
        width={18}
        height={18}
        className="w-[18px] h-[18px] object-contain shrink-0"
      />
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>You're offline — showing cached interface. Live sync resumes automatically.</span>
    </div>
  );
}
