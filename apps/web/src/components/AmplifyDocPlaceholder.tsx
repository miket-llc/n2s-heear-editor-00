import { Sparkles } from "lucide-react";

export function AmplifyDocPlaceholder() {
  return (
    <div className="editor-empty amplify-doc-placeholder">
      <div className="amplify-doc-icon">
        <Sparkles size={48} strokeWidth={1.25} />
      </div>
      <div className="editor-empty-title">AI Amplification</div>
      <div className="editor-empty-hint">
        Bulk generation campaigns, content suggestions, and intelligent gap-filling
        are planned for Wave 4.
      </div>
      <div className="amplify-doc-note">
        Individual BP generation is available now via the Author and Explore modes.
      </div>
    </div>
  );
}
