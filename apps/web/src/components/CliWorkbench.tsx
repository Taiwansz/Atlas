'use client';

import React, { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';

interface CliTab {
  id: string;
  label: string;
  command: string;
  description: string;
  outputLines: { tone: 'ok' | 'muted' | 'copper' | 'default'; text: string }[];
}

const CLI_TABS: CliTab[] = [
  {
    id: 'init',
    label: 'twn init',
    command: 'twn init atlas-core --domain platform --agent cursor',
    description: 'Inicializa blueprint YAML, constituição imutável e adaptador do agente.',
    outputLines: [
      { tone: 'ok', text: '[OK] Workspace inicializado: atlas-core' },
      { tone: 'default', text: '  + .atlas/blueprint.yaml      (contrato topológico)' },
      { tone: 'default', text: '  + .atlas/constitution.md     (regras invioláveis)' },
      { tone: 'default', text: '  + .cursor/rules/atlas.mdc    (adaptador agent-native)' },
      { tone: 'muted', text: '  Próximo passo: execute "twn audit" para gerar baseline AST.' },
    ],
  },
  {
    id: 'audit',
    label: 'twn audit --json',
    command: 'twn audit --json',
    description: 'Executa análise AST de drift, complexidade e violações constitucionais.',
    outputLines: [
      { tone: 'muted', text: '{' },
      { tone: 'default', text: '  "status": "PASSED",' },
      { tone: 'ok', text: '  "engineeringScore": 924,' },
      { tone: 'default', text: '  "scorePercent": 92,' },
      { tone: 'default', text: '  "summary": { "driftCount": 0, "criticalFindings": 0 },' },
      { tone: 'copper', text: '  "mode": "ast-real-scan"' },
      { tone: 'muted', text: '}' },
    ],
  },
  {
    id: 'mcp',
    label: 'twn mcp',
    command: 'twn mcp --transport stdio',
    description: 'Sobe o servidor MCP local expondo topologia, ADRs e auditoria para a IDE.',
    outputLines: [
      { tone: 'ok', text: '[MCP] Transporte stdio pronto (zero portas TCP expostas)' },
      { tone: 'default', text: '  tool  atlas.get_workspace      -> grafo real de módulos' },
      { tone: 'default', text: '  tool  atlas.run_audit          -> score AST + findings' },
      { tone: 'default', text: '  tool  atlas.validate_blueprint -> verificação Zod YAML' },
      { tone: 'default', text: '  tool  atlas.list_decisions     -> ADRs e constituição' },
    ],
  },
  {
    id: 'login',
    label: 'twn login',
    command: 'twn login',
    description: 'Abre o fluxo de autorização de dispositivo (TWN-XXXX) para o terminal.',
    outputLines: [
      { tone: 'copper', text: '[AUTH] Código de dispositivo gerado: TWN-7K4M' },
      { tone: 'default', text: '  Abra: https://atlas.local/device' },
      { tone: 'muted', text: '  Aguardando confirmação do navegador (expira em 15 min)...' },
      { tone: 'ok', text: '[OK] Terminal autenticado com sucesso. Sessão vinculada.' },
    ],
  },
];

export default function CliWorkbench() {
  const [activeId, setActiveId] = useState<string>('init');
  const [copied, setCopied] = useState(false);

  const current = CLI_TABS.find((t) => t.id === activeId) ?? CLI_TABS[0];

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(current.command);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="workbench-grid">
      <div>
        <span className="eyebrow eyebrow-dark">
          <Terminal size={13} aria-hidden="true" />
          CLI & MCP Runtime
        </span>
        <h2 className="section-heading">
          Um terminal determinístico. Zero contexto evaporado.
        </h2>
        <p className="section-lead text-muted-dark">
          O CLI <span className="font-mono">twn</span> ancora o repositório em arquivos auditáveis e publica a arquitetura diretamente para IDEs e agentes via protocolo MCP <span className="font-mono">stdio</span>.
        </p>

        <div className="workbench-tabs" role="tablist" aria-label="Comandos da CLI Atlas">
          {CLI_TABS.map((tab) => {
            const active = tab.id === activeId;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`workbench-tab${active ? ' workbench-tab-active' : ''}`}
                onClick={() => {
                  setActiveId(tab.id);
                  setCopied(false);
                }}
              >
                <span className="workbench-tab-cmd">{tab.label}</span>
                <span className="workbench-tab-desc">{tab.description}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="bezel-dark">
        <div className="bezel-inner">
          <div className="terminal-header">
            <div className="terminal-dots" aria-hidden="true">
              <span className="terminal-dot terminal-dot-copper" />
              <span className="terminal-dot terminal-dot-gold" />
              <span className="terminal-dot terminal-dot-emerald" />
            </div>
            <span className="terminal-title">{current.label} · local stdio</span>
            <button
              type="button"
              className="btn btn-sm btn-ghost-dark"
              onClick={handleCopy}
              aria-label={`Copiar comando ${current.command}`}
            >
              {copied ? (
                <>
                  <Check size={14} aria-hidden="true" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy size={14} aria-hidden="true" />
                  <span>Copiar</span>
                </>
              )}
            </button>
          </div>
          <div className="terminal-body">
            <div>
              <span className="terminal-prompt">$</span>
              <span>{current.command}</span>
            </div>
            <div className="terminal-pre">
              {current.outputLines.map((line, i) => {
                const cls =
                  line.tone === 'ok'
                    ? 'terminal-out-ok'
                    : line.tone === 'muted'
                    ? 'terminal-out-muted'
                    : line.tone === 'copper'
                    ? 'terminal-out-copper'
                    : '';
                return (
                  <div key={i} className={cls}>
                    {line.text}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
