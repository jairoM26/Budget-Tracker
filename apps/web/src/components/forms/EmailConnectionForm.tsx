import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CreateEmailConnectionInput, ImapCredentials } from "../../hooks/useEmailConnections";

interface EmailConnectionFormProps {
  onSubmit: (data: CreateEmailConnectionInput) => Promise<void>;
  onCancel: () => void;
}

export function EmailConnectionForm({ onSubmit, onCancel }: EmailConnectionFormProps) {
  const [email, setEmail] = useState("");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("993");
  const [tls, setTls] = useState(true);
  const [password, setPassword] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");

    if (!email.trim()) {
      setFormError("Email is required");
      return;
    }
    if (!host.trim()) {
      setFormError("IMAP host is required");
      return;
    }
    if (!password.trim()) {
      setFormError("Password is required");
      return;
    }

    const portNum = parseInt(port, 10);
    if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
      setFormError("Port must be between 1 and 65535");
      return;
    }

    const credentials: ImapCredentials = {
      provider: "IMAP",
      host: host.trim(),
      port: portNum,
      tls,
      password,
    };

    setIsSaving(true);
    try {
      await onSubmit({
        provider: "IMAP",
        email: email.trim(),
        credentials,
      });
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? ((err as { response: { data: { error: { message: string } } } }).response?.data?.error?.message ?? "Failed to save connection")
          : "Failed to save connection";
      setFormError(msg);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="conn-email">Email address</Label>
          <Input
            id="conn-email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="conn-host">IMAP host</Label>
          <Input
            id="conn-host"
            placeholder="imap.gmail.com"
            value={host}
            onChange={(e) => setHost(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="conn-port">Port</Label>
          <Input
            id="conn-port"
            type="number"
            value={port}
            onChange={(e) => setPort(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="conn-password">Password / App password</Label>
          <Input
            id="conn-password"
            type="password"
            placeholder="App-specific password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={tls}
          onChange={(e) => setTls(e.target.checked)}
          className="rounded border-input"
        />
        Use TLS (recommended)
      </label>

      {formError && <p className="text-sm text-destructive">{formError}</p>}

      <div className="flex items-center gap-2 pt-2">
        <Button type="submit" size="sm" disabled={isSaving}>
          {isSaving ? "Connecting..." : "Add connection"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={isSaving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
