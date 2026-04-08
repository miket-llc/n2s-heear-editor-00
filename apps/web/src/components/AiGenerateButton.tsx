import { useState, useEffect, useCallback } from "react";
import { useAiGenerate } from "../lib/hooks";

interface Props {
  bpId: string;
  bpTitle: string;
  existingCiCount: number;
  existingDrcCount: number;
}

export function AiGenerateButton({
  bpId,
  bpTitle,
  existingCiCount,
  existingDrcCount,
}: Props) {
  const generate = useAiGenerate();
  const [showSuccess, setShowSuccess] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");

  // Auto-fade success message
  useEffect(() => {
    if (!showSuccess) return;
    const timer = setTimeout(() => setShowSuccess(false), 4000);
    return () => clearTimeout(timer);
  }, [showSuccess]);

  const handleGenerate = useCallback(() => {
    generate.mutate(
      { bpId, ci_count: 5, drc_count: 3 },
      {
        onSuccess: (data) => {
          const ciLen = data.generated.configuration_items.length;
          const drcLen = data.generated.delivery_readiness_checkpoints.length;
          setSuccessMsg(`Generated ${String(ciLen)} CIs and ${String(drcLen)} DRCs`);
          setShowSuccess(true);
        },
      },
    );
  }, [bpId, generate]);

  return (
    <div className="ai-generate-section">
      <div className="ai-generate-row">
        <button
          type="button"
          className="ai-generate-btn"
          disabled={generate.isPending}
          onClick={handleGenerate}
          title={`Generate Configuration Items and Delivery Readiness Checkpoints for "${bpTitle}"`}
        >
          {generate.isPending ? (
            <>
              <span className="ai-spinner" />
              Generating...
            </>
          ) : (
            <>
              &#x2728; Generate CIs &amp; DRCs
            </>
          )}
        </button>
        <span className="ai-generate-hint">
          {existingCiCount} CIs, {existingDrcCount} DRCs
        </span>
      </div>
      {showSuccess && (
        <div className="ai-generate-success">{successMsg}</div>
      )}
      {generate.isError && (
        <div className="ai-generate-error">
          {generate.error.message}
          <button
            type="button"
            className="ai-retry-btn"
            onClick={handleGenerate}
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
