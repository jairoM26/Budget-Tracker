import { useState } from "react";
import { AppHeader } from "../components/AppHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmailConnectionForm } from "../components/forms/EmailConnectionForm";
import { ScanRuleForm } from "../components/forms/ScanRuleForm";
import {
  useEmailConnections,
  type EmailConnection,
  type CreateEmailConnectionInput,
} from "../hooks/useEmailConnections";

export function EmailSettingsPage() {
  const {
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
  } = useEmailConnections();

  const [showForm, setShowForm] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [addRuleForId, setAddRuleForId] = useState<string | null>(null);

  // Per-connection action state
  const [actionState, setActionState] = useState<
    Record<string, { type: "test" | "sync"; loading: boolean; result?: string; error?: string }>
  >({});

  async function handleCreate(data: CreateEmailConnectionInput) {
    await createConnection(data);
    setShowForm(false);
  }

  async function handleDelete(id: string) {
    setIsDeleting(true);
    try {
      await deleteConnection(id);
      setDeleteConfirmId(null);
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleToggleActive(conn: EmailConnection) {
    await updateConnection(conn.id, { active: !conn.active });
  }

  async function handleTest(id: string) {
    setActionState((s) => ({ ...s, [id]: { type: "test", loading: true } }));
    try {
      const result = await testConnection(id);
      setActionState((s) => ({
        ...s,
        [id]: { type: "test", loading: false, result: result.message },
      }));
    } catch {
      setActionState((s) => ({
        ...s,
        [id]: { type: "test", loading: false, error: "Connection test failed" },
      }));
    }
  }

  async function handleSync(id: string) {
    setActionState((s) => ({ ...s, [id]: { type: "sync", loading: true } }));
    try {
      const result = await syncConnection(id);
      setActionState((s) => ({
        ...s,
        [id]: {
          type: "sync",
          loading: false,
          result: `Synced ${result.emailsStored} email(s)`,
        },
      }));
    } catch {
      setActionState((s) => ({
        ...s,
        [id]: { type: "sync", loading: false, error: "Sync failed" },
      }));
    }
  }

  async function handleCreateScanRule(connectionId: string, subjectFilter: string) {
    await createScanRule(connectionId, subjectFilter);
    setAddRuleForId(null);
  }

  async function handleToggleRule(connectionId: string, ruleId: string, active: boolean) {
    await updateScanRule(connectionId, ruleId, { active: !active });
  }

  async function handleDeleteRule(connectionId: string, ruleId: string) {
    await deleteScanRule(connectionId, ruleId);
  }

  function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return (
    <div className="min-h-screen bg-muted/40">
      <AppHeader activePath="/settings/email" />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-xl font-semibold tracking-tight">Email Connections</h1>
          {!showForm && (
            <Button size="sm" onClick={() => setShowForm(true)}>
              Add connection
            </Button>
          )}
        </div>

        {/* Create form */}
        {showForm && (
          <Card className="mb-6">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">New IMAP connection</CardTitle>
            </CardHeader>
            <CardContent>
              <EmailConnectionForm onSubmit={handleCreate} onCancel={() => setShowForm(false)} />
            </CardContent>
          </Card>
        )}

        {/* Loading / error */}
        {isLoading && (
          <p className="text-sm text-muted-foreground text-center py-12">Loading connections...</p>
        )}
        {error && !isLoading && (
          <p className="text-sm text-destructive text-center py-12">{error}</p>
        )}

        {/* Empty state */}
        {!isLoading && !error && connections.length === 0 && !showForm && (
          <Card>
            <CardContent className="py-12 text-center">
              <p className="text-sm text-muted-foreground">
                No email connections yet. Add one to start scanning for transactions.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Connection list */}
        {!isLoading && !error && connections.length > 0 && (
          <div className="space-y-4">
            {connections.map((conn) => {
              const isConfirmingDelete = deleteConfirmId === conn.id;
              const action = actionState[conn.id];

              return (
                <Card key={conn.id}>
                  {/* Connection header */}
                  <div className="flex items-center gap-4 px-4 py-3">
                    <div
                      className={`h-2.5 w-2.5 rounded-full flex-shrink-0 ${
                        conn.active ? "bg-green-500" : "bg-gray-400"
                      }`}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{conn.email}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {conn.provider}
                        {conn.lastSyncAt && ` · Last sync: ${formatDate(conn.lastSyncAt)}`}
                        {!conn.lastSyncAt && " · Never synced"}
                      </p>
                    </div>

                    {!isConfirmingDelete && (
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleTest(conn.id)}
                          disabled={action?.loading}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          {action?.loading && action.type === "test" ? "Testing..." : "Test"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleSync(conn.id)}
                          disabled={action?.loading}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          {action?.loading && action.type === "sync" ? "Syncing..." : "Sync now"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleToggleActive(conn)}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          {conn.active ? "Disable" : "Enable"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setDeleteConfirmId(conn.id);
                          }}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          Delete
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Action result */}
                  {action && !action.loading && (action.result || action.error) && (
                    <div className="border-t px-4 py-2">
                      <p
                        className={`text-xs ${
                          action.error ? "text-destructive" : "text-green-600 dark:text-green-400"
                        }`}
                      >
                        {action.error ?? action.result}
                      </p>
                    </div>
                  )}

                  {/* Delete confirmation */}
                  {isConfirmingDelete && (
                    <div className="border-t border-border px-4 py-3 bg-secondary/30 flex items-center justify-between gap-4">
                      <p className="text-sm text-muted-foreground">
                        Delete connection for &quot;{conn.email}&quot;? This will also remove all scan rules and email logs.
                      </p>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteConfirmId(null)}
                          disabled={isDeleting}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => handleDelete(conn.id)}
                          disabled={isDeleting}
                        >
                          {isDeleting ? "Deleting..." : "Confirm delete"}
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Scan Rules section */}
                  <div className="border-t px-4 py-3">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                        Scan Rules
                      </h3>
                      {addRuleForId !== conn.id && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setAddRuleForId(conn.id)}
                          className="text-xs h-7"
                        >
                          Add rule
                        </Button>
                      )}
                    </div>

                    {/* Add rule form */}
                    {addRuleForId === conn.id && (
                      <div className="mb-3">
                        <ScanRuleForm
                          onSubmit={(filter) => handleCreateScanRule(conn.id, filter)}
                          onCancel={() => setAddRuleForId(null)}
                        />
                      </div>
                    )}

                    {/* Rules list */}
                    {conn.scanRules.length === 0 && addRuleForId !== conn.id && (
                      <p className="text-xs text-muted-foreground">
                        No scan rules yet. Add one to filter which emails are scanned.
                      </p>
                    )}
                    {conn.scanRules.length > 0 && (
                      <div className="space-y-1">
                        {conn.scanRules.map((rule) => (
                          <div
                            key={rule.id}
                            className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-secondary/50"
                          >
                            <div
                              className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${
                                rule.active ? "bg-green-500" : "bg-gray-400"
                              }`}
                            />
                            <span className="text-sm flex-1 truncate">
                              {rule.subjectFilter}
                            </span>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-xs h-6 text-muted-foreground hover:text-foreground"
                              onClick={() => handleToggleRule(conn.id, rule.id, rule.active)}
                            >
                              {rule.active ? "Disable" : "Enable"}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-xs h-6 text-muted-foreground hover:text-destructive"
                              onClick={() => handleDeleteRule(conn.id, rule.id)}
                            >
                              Remove
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
