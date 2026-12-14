import React, { useState } from 'react';
import { Compass, RefreshCw } from 'lucide-react';
import type { StudyProgress } from '../types/studySpark';
import pipPortraitUrl from '../assets/images/pip_mascot_vibrant_1796836518062.jpg';

const PIP_PORTRAIT_URL = pipPortraitUrl;

export function PipIllustration({
  size = 'md',
  className = '',
  animate = true,
}: {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  animate?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const dim =
    size === 'sm' ? 'w-11 h-11 rounded-2xl' : size === 'lg' ? 'w-28 h-28 rounded-3xl' : 'w-16 h-16 rounded-2xl';
  const floatClass = animate && size !== 'sm' ? 'animate-pip-float' : '';

  if (imgFailed) {
    return (
      <div
        className={`${dim} bg-gradient-to-br from-[#101B3D] via-[#4263EB] to-[#8157F5] text-[#36C5F0] flex items-center justify-center shrink-0 border border-[#36C5F0]/40 shadow-md ${floatClass} ${className}`}
        aria-label="Pip study companion"
      >
        <svg viewBox="0 0 64 64" className="w-4/5 h-4/5" fill="none" aria-hidden="true">
          <path d="M18 16 L24 22 L19 25 Z" fill="#8157F5" />
          <path d="M46 16 L40 22 L45 25 Z" fill="#8157F5" />
          <circle cx="32" cy="35" r="20" fill="#101B3D" stroke="#36C5F0" strokeWidth="2.4" />
          <circle cx="24.5" cy="30.5" r="6" fill="#E2F1FF" stroke="#36C5F0" strokeWidth="2" />
          <circle cx="39.5" cy="30.5" r="6" fill="#E2F1FF" stroke="#36C5F0" strokeWidth="2" />
          <circle cx="24.5" cy="30.5" r="2.5" fill="#101B3D" />
          <circle cx="39.5" cy="30.5" r="2.5" fill="#101B3D" />
          <path d="M29.5 36.5 L32 41 L34.5 36.5 Z" fill="#FFAA55" />
          <path d="M20 45 Q32 50 44 45" stroke="#16B887" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={PIP_PORTRAIT_URL}
      alt="Pip, your vibrant Study Spark owl companion"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${dim} object-cover shrink-0 border-2 border-[#8157F5]/35 bg-[#EDE8FF] shadow-md ${floatClass} ${className}`}
    />
  );
}

export function DailyGoalRing({
  percent,
  todayMinutes,
  goalMinutes,
  size = 112,
  darkBackdrop = false,
}: {
  percent: number;
  todayMinutes: number;
  goalMinutes: number;
  size?: number;
  darkBackdrop?: boolean;
}) {
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" role="img" aria-label={`Daily study goal ${clamped}% complete`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className={darkBackdrop ? 'text-white/15' : 'text-[#4263EB]/15 dark:text-white/12'}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="url(#sparkVibrantRing)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700 ease-out"
        />
        <defs>
          <linearGradient id="sparkVibrantRing" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#36C5F0" />
            <stop offset="50%" stopColor="#16B887" />
            <stop offset="100%" stopColor="#8157F5" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className={`text-xl font-extrabold tabular-nums leading-none ${darkBackdrop ? 'text-white' : 'text-[#101B3D] dark:text-white'}`}>
          {clamped}%
        </span>
        <span className={`text-[11px] font-semibold tabular-nums mt-1 ${darkBackdrop ? 'text-[#E2F1FF]' : 'text-[#314270] dark:text-[#9DB2E6]'}`}>
          {todayMinutes}/{goalMinutes}m
        </span>
      </div>
    </div>
  );
}

const WAYPOINT_LABELS = [
  'Base Camp',
  'First Spark',
  'Steady Orbit',
  'Deep Focus',
  'Comeback Ridge',
  'Exam Horizon',
];

export function FlightPathVisual({ progress }: { progress: StudyProgress }) {
  const unlocked = Math.max(0, Math.min(WAYPOINT_LABELS.length, progress.waypointsUnlocked));
  const nextGoal = Math.min(WAYPOINT_LABELS.length, progress.waypointsUnlocked + 1);
  const allComplete = unlocked >= WAYPOINT_LABELS.length;

  return (
    <div className="surface-focus-navy rounded-3xl p-6 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <p className="text-xs font-semibold text-[#36C5F0]">Learning trajectory</p>
          <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2 mt-0.5">
            <span className="w-8 h-8 rounded-xl bg-[#36C5F0]/20 text-[#36C5F0] flex items-center justify-center">
              <Compass className="w-4 h-4" />
            </span>
            Flight Path
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[#CBD8FF] tabular-nums">
          <span>{progress.waypointsUnlocked} of 6 waypoints</span>
          <span aria-hidden="true">·</span>
          <span>{progress.completedSessions} sessions</span>
          <span aria-hidden="true">·</span>
          <span>{progress.comebacksCompleted} comebacks</span>
          <span aria-hidden="true">·</span>
          <span>{progress.totalFocusMinutes} focus min</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#FFAA55] font-semibold">{progress.streakDays}d streak</span>
        </div>
      </div>

      {/* Responsive SVG Step Track */}
      <div className="relative overflow-x-auto pb-2">
        <div className="min-w-[560px]">
          <svg
            viewBox="0 0 720 110"
            className="w-full h-24 overflow-visible"
            role="img"
            aria-label={`Flight path showing ${unlocked} of ${WAYPOINT_LABELS.length} study waypoints completed`}
          >
            <path
              d="M 40 74 Q 160 22 280 66 T 520 44 T 680 34"
              fill="none"
              stroke="rgba(226, 241, 255, 0.18)"
              strokeWidth="4"
              strokeDasharray="6 6"
              strokeLinecap="round"
            />
            {unlocked > 0 && (
              <path
                d="M 40 74 Q 160 22 280 66 T 520 44 T 680 34"
                fill="none"
                stroke="url(#flightPathStroke)"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray="800"
                strokeDashoffset={Math.max(0, 800 - unlocked * 135)}
                className="transition-all duration-700"
              />
            )}
            <defs>
              <linearGradient id="flightPathStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#36C5F0" />
                <stop offset="50%" stopColor="#16B887" />
                <stop offset="100%" stopColor="#8157F5" />
              </linearGradient>
            </defs>
            {WAYPOINT_LABELS.map((label, idx) => {
              const coords = [
                { x: 40, y: 74 },
                { x: 168, y: 42 },
                { x: 296, y: 66 },
                { x: 424, y: 62 },
                { x: 552, y: 38 },
                { x: 680, y: 34 },
              ][idx];
              const isDone = idx < unlocked;
              const isNext = idx === unlocked;
              return (
                <g key={label}>
                  {isNext && (
                    <circle
                      cx={coords.x}
                      cy={coords.y}
                      r={16}
                      fill="none"
                      stroke="#36C5F0"
                      strokeWidth="2"
                      className="animate-waypoint-pulse"
                    />
                  )}
                  <circle
                    cx={coords.x}
                    cy={coords.y}
                    r={isNext ? 11 : 9}
                    fill={isDone ? '#16B887' : isNext ? '#36C5F0' : '#1B2B5C'}
                    stroke={isDone ? '#E2FAF1' : isNext ? '#FFFFFF' : '#4263EB'}
                    strokeWidth="2.5"
                  />
                  {isDone && (
                    <path
                      d={`M ${coords.x - 4} ${coords.y} l 3 3 l 5 -6`}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  <text
                    x={coords.x}
                    y={coords.y + 24}
                    textAnchor="middle"
                    className="fill-[#E2F1FF] text-[11px] font-medium"
                  >
                    {label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      <p className="text-xs text-[#CBD8FF] mt-2">
        {allComplete
          ? 'All 6 Flight Path waypoints unlocked. Keep building steady focus sessions, quizzes, and comebacks.'
          : `Complete a Focus Room session, quiz, flashcard deck, summary, timetable task, Kaizen step, or comeback to unlock waypoint #${nextGoal}.`}
      </p>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-skeleton" aria-label="Loading Study Spark workspace">
      <div className="surface-hero-navy rounded-3xl p-6 sm:p-8 grid lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="h-3.5 w-48 rounded-lg bg-white/15" />
          <div className="h-9 w-72 max-w-full rounded-xl bg-white/20" />
          <div className="h-4 w-full max-w-md rounded-lg bg-white/15" />
          <div className="flex gap-3 pt-2">
            <div className="h-11 w-40 rounded-xl bg-[#36C5F0]/40" />
            <div className="h-11 w-32 rounded-xl bg-white/15" />
          </div>
        </div>
        <div className="lg:col-span-5 surface-blue rounded-2xl p-5 flex items-center gap-5">
          <div className="w-24 h-24 rounded-full bg-[#4263EB]/20 shrink-0" />
          <div className="flex-1 space-y-2.5">
            <div className="h-3.5 w-28 rounded bg-[#4263EB]/20" />
            <div className="h-4 w-36 rounded bg-[#101B3D]/20" />
            <div className="h-2.5 w-full rounded-full bg-[#4263EB]/15" />
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-5">
        <div className="surface-pink rounded-3xl p-5 h-44" />
        <div className="surface-blue rounded-3xl p-5 h-44" />
        <div className="surface-emerald rounded-3xl p-5 h-44" />
      </div>
    </div>
  );
}

interface BoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(err: Error): BoundaryState {
    return { hasError: true, message: err.message || 'An unexpected error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F1F3FA] dark:bg-[#0B1228] flex items-center justify-center p-6">
          <div className="max-w-md w-full surface-lavender rounded-3xl p-7 space-y-4">
            <h2 className="text-lg font-bold text-[#101B3D] dark:text-white">Something went wrong</h2>
            <p className="text-sm text-[#314270] dark:text-[#CBD5E1] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4263EB] hover:bg-[#3552CC] text-white text-sm font-semibold"
            >
              <RefreshCw className="w-4 h-4" />
              Reload Study Spark
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
