import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, Keyboard, Loader2 } from "lucide-react";
import BackHeader from "@/components/layout/BackHeader";

const tokenFromScan = (raw) => {
  const v = String(raw || "").trim();
  try {
    const url = new URL(v);
    const m = url.pathname.match(/\/m\/([^/]+)/);
    if (m) return decodeURIComponent(m[1]);
  } catch {}
  return v.length >= 4 ? v : null;
};

export default function ScanQr() {
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const [manual, setManual] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const supported = typeof window !== "undefined" && "BarcodeDetector" in window;

  useEffect(() => {
    if (!supported) return;
    let stream, detector, raf;
    let alive = true;
    let done = false;

    const go = (raw) => {
      const token = tokenFromScan(raw);
      if (!token || done) return;
      done = true;
      navigate(`/m/${encodeURIComponent(token)}`);
    };

    (async () => {
      try {
        detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!alive || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setReady(true);
        const tick = async () => {
          if (!alive || done) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length && codes[0].rawValue) { go(codes[0].rawValue); return; }
          } catch {}
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        if (alive) setError("Camera access is needed to scan. You can also enter your barn code below.");
      }
    })();

    return () => {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [supported, navigate]);

  const submitManual = (e) => {
    e.preventDefault();
    const token = tokenFromScan(manual);
    if (!token) { setError("Enter the code printed under your barn QR."); return; }
    navigate(`/m/${encodeURIComponent(token)}`);
  };

  return (
    <div>
      <BackHeader title="Scan barn QR" to="/" />
      <div className="pt-4">
        <p className="text-muted-foreground">Point your camera at the QR code in your barn to pull up your last order and reorder.</p>

        {supported ? (
          <div className="mt-4 relative rounded-2xl overflow-hidden bg-secondary border border-border aspect-square">
            <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
            {!ready && !error && (
              <div className="absolute inset-0 grid place-items-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
              </div>
            )}
            <div className="absolute inset-8 rounded-3xl border-4 border-primary-foreground/70 pointer-events-none" aria-hidden="true" />
          </div>
        ) : (
          <div className="mt-4 rounded-2xl border border-dashed border-border p-5 text-center">
            <Camera className="h-6 w-6 mx-auto text-muted-foreground" aria-hidden="true" />
            <p className="mt-2 text-sm text-muted-foreground">Camera scanning isn't supported in this browser. Enter your barn code below.</p>
          </div>
        )}

        {error && <p role="alert" className="mt-3 text-destructive font-medium">{error}</p>}

        <form onSubmit={submitManual} className="mt-5">
          <label htmlFor="scan-manual" className="flex items-center gap-2 font-semibold mb-2">
            <Keyboard className="h-4 w-4" aria-hidden="true" /> Barn code
          </label>
          <div className="flex gap-2">
            <input
              id="scan-manual"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="mb_…"
              className="flex-1 h-14 rounded-2xl border-2 border-input bg-card px-4 focus:border-primary"
            />
            <button type="submit" className="h-14 px-5 rounded-2xl bg-primary text-primary-foreground font-bold">Go</button>
          </div>
        </form>
      </div>
    </div>
  );
}