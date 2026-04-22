import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ScanRuleFormProps {
  onSubmit: (subjectFilter: string) => Promise<void>;
  onCancel: () => void;
}

export function ScanRuleForm({ onSubmit, onCancel }: ScanRuleFormProps) {
  const [subjectFilter, setSubjectFilter] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");

    if (!subjectFilter.trim()) {
      setFormError("Subject filter is required");
      return;
    }

    setIsSaving(true);
    try {
      await onSubmit(subjectFilter.trim());
    } catch {
      setFormError("Failed to create scan rule");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-center gap-2">
      <Input
        placeholder='e.g. "Payment receipt"'
        value={subjectFilter}
        onChange={(e) => setSubjectFilter(e.target.value)}
        className="flex-1"
      />
      <Button type="submit" size="sm" disabled={isSaving}>
        {isSaving ? "Adding..." : "Add"}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={isSaving}>
        Cancel
      </Button>
      {formError && <p className="text-sm text-destructive">{formError}</p>}
    </form>
  );
}
