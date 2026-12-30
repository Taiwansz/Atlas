'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Activity, FileCode2, Compass, ShieldCheck, type LucideIcon } from 'lucide-react';
import AuditTab from './AuditTab';
import BlueprintTab from './BlueprintTab';
import DiscoveryTab from './DiscoveryTab';
import DecisionsTab from './DecisionsTab';
import type {
  AuditResponse,
  DecisionsResponse,
  GraphNode,
  WorkspaceResponse,
} from '../types';

type TabKey = 'audit' | 'blueprint' | 'discovery' | 'adrs';

const TABS: { key: TabKey; label: string; shortLabel: string; icon: LucideIcon }[] = [
  { key: 'audit', label: 'Auditoria AST', shortLabel: 'Auditoria', icon: Activity },
  { key: 'blueprint', label: 'Blueprint Studio', shortLabel: 'Blueprint', icon: FileCode2 },
  { key: 'discovery', label: 'Discovery Socrático', shortLabel: 'Discovery', icon: Compass },
  { key: 'adrs', label: 'ADRs & Governança', shortLabel: 'ADRs', icon: ShieldCheck },
];

function parseTab(value: string | null): TabKey {
  if (value === 'blueprint' || value === 'discovery' || value === 'adrs' || value === 'audit') {
    return value;
  }
  return 'audit';
}

export default function DashboardClient() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<TabKey>(() => parseTab(searchParams.get('tab')));
  const [workspace, setWorkspace] = useState<WorkspaceResponse | null>(null);
  const [blueprintYaml, setBlueprintYaml] = useState('');
  const [audit, setAudit] = useState<AuditResponse | null>(null);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [decisionsData, setDecisionsData] = useState<DecisionsResponse | null>(null);
  const [decisionsLoading, setDecisionsLoading] = useState(true);

  useEffect(() => {
    const paramTab = parseTab(searchParams.get('tab'));
    setActiveTab(paramTab);
  }, [searchParams]);

  const selectTab = (tab: TabKey) => {
    setActiveTab(tab);
    router.replace(`/dashboard?tab=${tab}`, { scroll: false });
  };

  const fetchAudit = useCallback(async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const res = await fetch('/api/audit', { cache: 'no-store' });
      if (!res.ok) throw new Error('Não foi possível executar /api/audit.');
      const data = (await res.json()) as AuditResponse;
      setAudit(data);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Erro ao carregar auditoria.');
    } finally {
      setAuditLoading(false);
    }
  }, []);

  const fetchDecisions = useCallback(async () => {
    setDecisionsLoading(true);
    try {
      const res = await fetch('/api/decisions', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as DecisionsResponse;
      if (data && Array.isArray(data.decisions)) {
        setDecisionsData(data);
      }
    } finally {
      setDecisionsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function loadWorkspace() {
      try {
        const res = await fetch('/api/workspace', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as WorkspaceResponse;
        if (active && data && typeof data === 'object') {
          setWorkspace(data);
          if (data.blueprintYaml) {
            setBlueprintYaml((prev) => (prev ? prev : data.blueprintYaml));
          }
        }
      } catch {
        // Keep empty safe state
      }
    }

    void loadWorkspace();
    void fetchAudit();
    void fetchDecisions();

    return () => {
      active = false;
    };
  }, [fetchAudit, fetchDecisions]);

  const initialNodes: GraphNode[] = useMemo(
    () =>
      (workspace?.modules ?? []).map((m) => ({
        id: m.id,
        label: m.name,
        type: m.category,
        path: m.path,
      })),
    [workspace]
  );

  const initialEdges = workspace?.edges ?? [];

  const handleOpenInBlueprint = (yaml: string) => {
    if (yaml) setBlueprintYaml(yaml);
    selectTab('blueprint');
  };

  return (
    <main className="stage-obsidian band-subpage" style={{ minHeight: '100vh' }}>
      <div className="container">
        {/* Mobile Horizontal Scrollable Tabs */}
        <div className="cp-mobile-tabs" role="tablist" aria-label="Seções do Control Plane">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={`filter-pill filter-pill-dark${active ? ' filter-pill-dark-active' : ''}`}
                onClick={() => selectTab(tab.key)}
                style={{ flexShrink: 0 }}
              >
                <Icon size={15} aria-hidden={true} />
                <span>{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="cp-layout">
          {/* Desktop Sidebar */}
          <aside className="cp-sidebar" aria-label="Navegação do Control Plane">
            <div className="bezel-dark">
              <div className="bezel-inner cp-sidebar-nav" role="tablist" aria-orientation="vertical">
                <div style={{ padding: '6px 10px 8px' }}>
                  <span className="eyebrow eyebrow-dark" style={{ width: '100%', justifyContent: 'flex-start' }}>
                    <span className="eyebrow-dot" aria-hidden="true" />
                    Control Plane
                  </span>
                </div>
                {TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`cp-tab-btn${active ? ' cp-tab-btn-active' : ''}`}
                      onClick={() => selectTab(tab.key)}
                    >
                      <Icon size={17} aria-hidden={true} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bezel-dark">
              <div className="bezel-inner cp-sidebar-meta">
                <div className="cp-meta-row">
                  <span>Workspace</span>
                  <strong style={{ color: '#F5F3EE' }}>{workspace?.projectName || 'local'}</strong>
                </div>
                <div className="cp-meta-row">
                  <span>Módulos</span>
                  <strong className="tabular-nums" style={{ color: '#F5F3EE' }}>
                    {workspace?.counts?.totalModules ?? '--'}
                  </strong>
                </div>
                <div className="cp-meta-row">
                  <span>ADRs</span>
                  <strong className="tabular-nums" style={{ color: '#F5F3EE' }}>
                    {decisionsData?.total ?? workspace?.counts?.adrs ?? '--'}
                  </strong>
                </div>
                <div className="cp-meta-row">
                  <span>Score</span>
                  <strong className="tabular-nums" style={{ color: audit?.status === 'PASSED' ? '#3DB87A' : '#C49A45' }}>
                    {audit ? `${audit.engineeringScore}/1000` : '--'}
                  </strong>
                </div>
              </div>
            </div>
          </aside>

          {/* Active Panel */}
          <div style={{ minWidth: 0 }}>
            {activeTab === 'audit' && (
              <AuditTab
                audit={audit}
                loading={auditLoading}
                error={auditError}
                onRefresh={fetchAudit}
              />
            )}

            {activeTab === 'blueprint' && (
              <BlueprintTab
                yaml={blueprintYaml}
                onYamlChange={setBlueprintYaml}
                initialNodes={initialNodes}
                initialEdges={initialEdges}
              />
            )}

            {activeTab === 'discovery' && (
              <DiscoveryTab onOpenInBlueprint={handleOpenInBlueprint} />
            )}

            {activeTab === 'adrs' && (
              <DecisionsTab
                decisions={decisionsData?.decisions ?? []}
                loading={decisionsLoading}
                onDecisionCreated={fetchDecisions}
              />
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
