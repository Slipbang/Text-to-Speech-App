import { useEffect, useRef } from "react";

interface AudioVisualizerProps {
  isPlaying: boolean;
  colorTheme?: string;
  barCount?: number;
}

export function AudioVisualizer({ isPlaying, barCount = 42 }: AudioVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameId = useRef<number | null>(null);
  const phaseRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let dpr = window.devicePixelRatio || 1;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.scale(dpr, dpr);
    };
    resize();

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;

      ctx.clearRect(0, 0, width, height);

      if (isPlaying) {
        phaseRef.current += 0.08;
      }

      const barWidth = Math.max(3, (width - (barCount - 1) * 3) / barCount);
      const centerY = height / 2;

      for (let i = 0; i < barCount; i++) {
        const x = i * (barWidth + 3);
        const norm = i / barCount;
        
        let amplitude = 0.12;
        if (isPlaying) {
          // Harmonic wave mix for realistic sound-wave fluctuation
          const wave1 = Math.sin(phaseRef.current * 1.8 + i * 0.35);
          const wave2 = Math.cos(phaseRef.current * 2.4 - i * 0.2);
          const wave3 = Math.sin(phaseRef.current * 3.1 + i * 0.7);
          const envelope = Math.sin(norm * Math.PI); // tapering edges
          amplitude = Math.max(0.1, (wave1 * 0.4 + wave2 * 0.35 + wave3 * 0.25 + 0.9) * envelope * 0.9);
        }

        const barHeight = Math.max(4, amplitude * (height * 0.85));
        const y = centerY - barHeight / 2;

        // Gradient for bars
        const gradient = ctx.createLinearGradient(0, y, 0, y + barHeight);
        if (isPlaying) {
          gradient.addColorStop(0, "#4f46e5"); // indigo-600
          gradient.addColorStop(0.5, "#06b6d4"); // cyan-500
          gradient.addColorStop(1, "#10b981"); // emerald-500
        } else {
          gradient.addColorStop(0, "#cbd5e1");
          gradient.addColorStop(1, "#94a3b8");
        }

        ctx.fillStyle = gradient;
        // Rounded bar
        const radius = Math.min(barWidth / 2, 3);
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, radius);
        ctx.fill();
      }

      animationFrameId.current = requestAnimationFrame(render);
    };

    render();

    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
      }
    };
  }, [isPlaying, barCount]);

  return (
    <div id="audio-visualizer-container" className="w-full h-14 bg-slate-900/5 rounded-xl flex items-center px-4 overflow-hidden">
      <canvas
        id="audio-visualizer-canvas"
        ref={canvasRef}
        className="w-full h-full block"
      />
    </div>
  );
}
