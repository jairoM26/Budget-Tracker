import { useState, useEffect, useCallback } from "react";
import { api } from "../lib/api";

export interface ScanRule {
  id: string;
  emailConnectionId: string;
  subjectFilter: string;
  active: boolean;
  createdAt: string;
}

export interface EmailConnection {
  id: string;
  provider: "IMAP" | "GMAIL";
  email: string;
  active: boolean;
  lastSyncAt: string | null;
  createdAt: string;
  scanRules: ScanRule[];
}

export interface CreateEmailConnectionInput {
  provider: "IMAP" | "GMAIL";
  email: string;
  credentials: ImapCredentials | GmailCredentials;
}

export interface ImapCredentials {
  provider: "IMAP";
  host: string;
  port: number;
  tls: boolean;
  password: string;
}

export interface GmailCredentials {
  provider: "GMAIL";
  accessToken: string;
  refreshToken: string;
}

export interface UpdateEmailConnectionInput {
  active?: boolean;
  credentials?: ImapCredentials | GmailCredentials;
}

export interface TestResult {
  success: boolean;
  message: string;
}

export interface SyncResult {
  connectionId: string;
  emailsStored: number;
  errors: string[];
}

export function useEmailConnections() {
  const [connections, setConnections] = useState<EmailConnection[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchConnections = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await api.get<{ success: boolean; data: EmailConnection[] }>("/email-connections");
      setConnections(res.data.data);
    } catch {
      setError("Failed to load email connections");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConnections();
  }, [fetchConnections]);

  async function createConnection(input: CreateEmailConnectionInput) {
    const res = await api.post<{ success: boolean; data: EmailConnection }>("/email-connections", input);
    setConnections((prev) => [res.data.data, ...prev]);
    return res.data.data;
  }

  async function updateConnection(id: string, input: UpdateEmailConnectionInput) {
    const res = await api.patch<{ success: boolean; data: EmailConnection }>(`/email-connections/${id}`, input);
    setConnections((prev) => prev.map((c) => (c.id === id ? res.data.data : c)));
    return res.data.data;
  }

  async function deleteConnection(id: string) {
    await api.delete(`/email-connections/${id}`);
    setConnections((prev) => prev.filter((c) => c.id !== id));
  }

  async function testConnection(id: string): Promise<TestResult> {
    const res = await api.post<{ success: boolean; data: TestResult }>(`/email-connections/${id}/test`);
    return res.data.data;
  }

  async function syncConnection(id: string): Promise<SyncResult> {
    const res = await api.post<{ success: boolean; data: SyncResult }>(`/email-connections/${id}/sync`);
    return res.data.data;
  }

  // --- Scan Rules ---

  async function createScanRule(connectionId: string, subjectFilter: string) {
    const res = await api.post<{ success: boolean; data: ScanRule }>(
      `/email-connections/${connectionId}/scan-rules`,
      { subjectFilter }
    );
    setConnections((prev) =>
      prev.map((c) =>
        c.id === connectionId ? { ...c, scanRules: [...c.scanRules, res.data.data] } : c
      )
    );
    return res.data.data;
  }

  async function updateScanRule(connectionId: string, ruleId: string, input: { subjectFilter?: string; active?: boolean }) {
    const res = await api.patch<{ success: boolean; data: ScanRule }>(
      `/email-connections/${connectionId}/scan-rules/${ruleId}`,
      input
    );
    setConnections((prev) =>
      prev.map((c) =>
        c.id === connectionId
          ? { ...c, scanRules: c.scanRules.map((r) => (r.id === ruleId ? res.data.data : r)) }
          : c
      )
    );
    return res.data.data;
  }

  async function deleteScanRule(connectionId: string, ruleId: string) {
    await api.delete(`/email-connections/${connectionId}/scan-rules/${ruleId}`);
    setConnections((prev) =>
      prev.map((c) =>
        c.id === connectionId
          ? { ...c, scanRules: c.scanRules.filter((r) => r.id !== ruleId) }
          : c
      )
    );
  }

  return {
    connections,
    isLoading,
    error,
    createConnection,
    updateConnection,
    deleteConnection,
    testConnection,
    syncConnection,
    createScanRule,
    updateScanRule,
    deleteScanRule,
    refetch: fetchConnections,
  };
}
