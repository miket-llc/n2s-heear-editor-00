import { useCallback, useEffect, useRef } from "react";

interface Props {
  onResize: (width: number) => void;
  minWidth?: number;
  maxWidth?: number;
  offsetLeft?: number;
}

export function ResizeHandle({ onResize, minWidth = 220, maxWidth = 600, offsetLeft = 0 }: Props) {
  const dragging = useRef(false);
  const currentWidth = useRef(300);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    dragging.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 50 : 10;
    let newWidth = currentWidth.current;
    if (e.key === "ArrowLeft") {
      newWidth = Math.max(minWidth, currentWidth.current - step);
    } else if (e.key === "ArrowRight") {
      newWidth = Math.min(maxWidth, currentWidth.current + step);
    } else {
      return;
    }
    e.preventDefault();
    currentWidth.current = newWidth;
    onResize(newWidth);
  }, [onResize, minWidth, maxWidth]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      const clamped = Math.min(maxWidth, Math.max(minWidth, e.clientX - offsetLeft));
      currentWidth.current = clamped;
      onResize(clamped);
    };

    const handleMouseUp = () => {
      if (!dragging.current) return;
      dragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [onResize, minWidth, maxWidth, offsetLeft]);

  return (
    <div
      className="resize-handle"
      onMouseDown={handleMouseDown}
      onKeyDown={handleKeyDown}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize navigator panel"
      aria-valuenow={currentWidth.current}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      tabIndex={0}
    />
  );
}
