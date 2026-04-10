import { useState } from "react";
import {
  useVariants,
  useUpsertVariant,
  useDeleteVariant,
  useNodeRegions,
  useSetNodeRegions,
} from "../lib/hooks";
import type { ContentVariant } from "../lib/hooks";

const ALL_REGIONS = ["US", "CA", "UK", "LAC"] as const;
const LOCALES: Record<string, Array<{ code: string; label: string }>> = {
  US: [{ code: "en-US", label: "English (US)" }],
  CA: [{ code: "en-CA", label: "English (CA)" }, { code: "fr-CA", label: "French (CA)" }],
  UK: [{ code: "en-GB", label: "English (UK)" }],
  LAC: [{ code: "es-LAC", label: "Spanish (LAC)" }],
};

interface Props {
  entityType: string;
  entityId: string;
  canonicalTitle: string;
  canonicalDescription: string | null;
}

export function RegionTab({ entityType, entityId, canonicalTitle, canonicalDescription }: Props) {
  const { data: variants } = useVariants(entityType, entityId);
  const { data: regionsData } = useNodeRegions(entityType, entityId);
  const setRegionsMut = useSetNodeRegions();
  const upsertVariant = useUpsertVariant();
  const deleteVariant = useDeleteVariant();
  const [activeRegion, setActiveRegion] = useState("US");

  const applicableRegions = regionsData?.applicable_regions ?? ["US", "CA", "UK", "LAC"];

  const toggleRegion = (region: string) => {
    const next = applicableRegions.includes(region)
      ? applicableRegions.filter((r) => r !== region)
      : [...applicableRegions, region];
    setRegionsMut.mutate({ entity_type: entityType, entity_id: entityId, applicable_regions: next });
  };

  const findVariant = (regionCode: string, localeCode: string, fieldName: string): ContentVariant | undefined => {
    return variants?.find(
      (v) => v.region_code === regionCode && v.locale_code === localeCode && v.field_name === fieldName,
    );
  };

  return (
    <div className="region-tab">
      {/* Applicability toggles */}
      <div className="region-section">
        <div className="doc-section-label">APPLICABILITY</div>
        <div className="region-toggles">
          {ALL_REGIONS.map((r) => (
            <button
              key={r}
              type="button"
              className={`region-toggle${applicableRegions.includes(r) ? " active" : ""}`}
              onClick={() => toggleRegion(r)}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Region tabs */}
      <div className="region-section">
        <div className="doc-section-label">CONTENT VARIANTS</div>
        <div className="region-sub-tabs">
          {ALL_REGIONS.map((r) => (
            <button
              key={r}
              type="button"
              className={`region-sub-tab${activeRegion === r ? " active" : ""}`}
              onClick={() => setActiveRegion(r)}
            >
              {r}
            </button>
          ))}
        </div>

        {activeRegion === "US" ? (
          <div className="region-canonical">
            <div className="region-field">
              <div className="region-field-label">Title</div>
              <div className="region-field-value">{canonicalTitle}</div>
            </div>
            <div className="region-field">
              <div className="region-field-label">Description</div>
              <div className="region-field-value">{canonicalDescription ?? "\u2014"}</div>
            </div>
            <div className="region-canonical-note">US English is the canonical value. Edit on the main document.</div>
          </div>
        ) : (
          <div className="region-variants">
            {(LOCALES[activeRegion] ?? []).map((locale) => (
              <div key={locale.code} className="region-locale-section">
                {(LOCALES[activeRegion]?.length ?? 0) > 1 && (
                  <div className="region-locale-header">{locale.label}</div>
                )}
                <VariantField
                  label="Title"
                  fieldName="title"
                  canonical={canonicalTitle}
                  variant={findVariant(activeRegion, locale.code, "title")}
                  onSave={(value) => upsertVariant.mutate({
                    entity_type: entityType,
                    entity_id: entityId,
                    region_code: activeRegion,
                    locale_code: locale.code,
                    field_name: "title",
                    value,
                  })}
                  onDelete={(id) => deleteVariant.mutate(id)}
                />
                <VariantField
                  label="Description"
                  fieldName="description"
                  canonical={canonicalDescription ?? ""}
                  variant={findVariant(activeRegion, locale.code, "description")}
                  onSave={(value) => upsertVariant.mutate({
                    entity_type: entityType,
                    entity_id: entityId,
                    region_code: activeRegion,
                    locale_code: locale.code,
                    field_name: "description",
                    value,
                  })}
                  onDelete={(id) => deleteVariant.mutate(id)}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function VariantField({
  label,
  canonical,
  variant,
  onSave,
  onDelete,
}: {
  label: string;
  fieldName: string;
  canonical: string;
  variant: ContentVariant | undefined;
  onSave: (value: string) => void;
  onDelete: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState(variant?.value ?? "");

  const handleSave = () => {
    const trimmed = editValue.trim();
    if (!trimmed) {
      setEditing(false);
      return;
    }
    onSave(trimmed);
    setEditing(false);
  };

  if (variant) {
    return (
      <div className="region-field">
        <div className="region-field-label">{label}</div>
        {editing ? (
          <div className="region-edit-area">
            <textarea
              className="region-edit-input"
              aria-label={`${label} variant`}
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") { setEditing(false); setEditValue(variant.value); }
              }}
              autoFocus
              rows={3}
            />
            <div className="region-edit-actions">
              <button type="button" className="state-btn confirm" onClick={handleSave}>Save</button>
              <button type="button" className="state-btn" onClick={() => { setEditing(false); setEditValue(variant.value); }}>Cancel</button>
            </div>
          </div>
        ) : (
          <div className="region-field-value variant-value">
            {variant.value}
            <span className="region-field-actions">
              <button
                type="button"
                className="lineage-edit-btn"
                onClick={() => { setEditValue(variant.value); setEditing(true); }}
                title="Edit variant"
              >
                &#x270E;
              </button>
              <button
                type="button"
                className="ref-delete-btn region-delete-visible"
                onClick={() => onDelete(variant.id)}
                title="Delete variant (fall back to US)"
              >
                &times;
              </button>
            </span>
          </div>
        )}
      </div>
    );
  }

  // No variant — show canonical with "Add variant" link
  return (
    <div className="region-field">
      <div className="region-field-label">{label}</div>
      {editing ? (
        <div className="region-edit-area">
          <textarea
            className="region-edit-input"
            aria-label={`${label} variant`}
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") { setEditing(false); setEditValue(""); }
            }}
            placeholder={canonical}
            autoFocus
            rows={3}
          />
          <div className="region-edit-actions">
            <button type="button" className="state-btn confirm" onClick={handleSave}>Save</button>
            <button type="button" className="state-btn" onClick={() => { setEditing(false); setEditValue(""); }}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="region-field-value fallback">
          <span className="region-fallback-text">{canonical || "\u2014"}</span>
          <button
            type="button"
            className="ref-add-btn"
            onClick={() => { setEditValue(""); setEditing(true); }}
          >
            + Add variant
          </button>
        </div>
      )}
    </div>
  );
}
