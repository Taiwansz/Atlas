'use client';

import React from 'react';
import type { AuditStatus } from './types';

interface EngineeringScoreDialProps {
  score: number;
  scorePercent: number;
  status: AuditStatus | string;
}

export default function EngineeringScoreDial({
  score,
  scorePercent,
  status,
}: EngineeringScoreDialProps) {
  const safeScore = Number.isFinite(score) ? Math.max(0, Math.min(1000, Math.round(score))) : 0;
  const safePercent = Number.isFinite(scorePercent)
    ? Math.max(0, Math.min(100, Math.round(scorePercent)))
    : Math.round(safeScore / 10);

  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safePercent / 100) * circumference;

  const isPassed = status === 'PASSED';
  const isViolation = status === 'CONSTITUTION_VIOLATION';

  const strokeColor = isPassed ? '#3DB87A' : isViolation ? '#E06B3E' : '#C49A45';
  const pillClass = isPassed
    ? 'pill-emerald-dark'
    : isViolation
    ? 'pill-copper-dark'
    : 'pill-gold-dark';

  const statusLabel = isPassed
    ? 'PASSED'
    : isViolation
    ? 'CONSTITUTION_VIOLATION'
    : 'FAILED_THRESHOLD';

  return (
    <div className="bezel-dark">
      <div className="bezel-inner dial-card">
        <span className="kpi-label">Engineering Score</span>
        <div className="dial-svg-wrap">
          <svg
            width="176"
            height="176"
            viewBox="0 0 176 176"
            role="img"
            aria-label={`Score de engenharia ${safeScore} de 1000 (${safePercent}%)`}
          >
            <circle
              cx="88"
              cy="88"
              r={radius}
              fill="none"
              stroke="rgba(245,243,238,0.09)"
              strokeWidth="12"
            />
            <circle
              cx="88"
              cy="88"
              r={radius}
              fill="none"
              stroke={strokeColor}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              transform="rotate(-90 88 88)"
              className="dial-ring-progress"
            />
            <circle
              cx="88"
              cy="88"
              r="54"
              fill="none"
              stroke="rgba(245,243,238,0.06)"
              strokeWidth="1"
              strokeDasharray="3 4"
            />
          </svg>
          <div className="dial-center">
            <span className="dial-score tabular-nums">{safeScore}</span>
            <span className="dial-denom tabular-nums">/ 1000</span>
            <span className="dial-percent tabular-nums" style={{ color: strokeColor }}>
              {safePercent}%
            </span>
          </div>
        </div>
        <span className={`pill ${pillClass}`}>{statusLabel}</span>
      </div>
    </div>
  );
}
