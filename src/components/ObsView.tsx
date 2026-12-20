import { useEffect, useState } from "react";

export function ObsView() {
  const [frame, setFrame] = useState<{
    text: string;
    reference: string;
  } | null>(null);
  useEffect(() => {
    const refresh = () =>
      setFrame(JSON.parse(localStorage.getItem("obs.frame") || "null"));
    refresh();
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  return (
    <div className="flex h-screen flex-col items-center justify-end bg-[#00ff00] pb-[5vh] text-center text-white">
      {frame?.text && (
        <div className="max-w-[90vw] whitespace-pre-line rounded-xl bg-black px-[3vw] py-[2vh] text-[4.5vh] font-bold leading-tight">
          {frame.reference && (
            <div className="mb-2 text-[3vh] text-amber-200">
              {frame.reference}
            </div>
          )}
          {frame.text}
        </div>
      )}
    </div>
  );
}
